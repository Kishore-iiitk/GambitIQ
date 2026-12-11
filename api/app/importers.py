"""Fetch recent games from the public Lichess and Chess.com APIs and normalise them.

Lichess:   GET https://lichess.org/api/games/user/{username}   (NDJSON stream)
Chess.com: GET https://api.chess.com/pub/player/{username}/games/archives, then monthly archives
"""

import json
from datetime import UTC, datetime
from urllib.parse import unquote

import httpx

from .schemas import ImportedGame

LICHESS_GAMES = "https://lichess.org/api/games/user/{username}"
CHESSCOM_ARCHIVES = "https://api.chess.com/pub/player/{username}/games/archives"
CHESSCOM_MAX_ARCHIVES = 3  # look back at most three months

CHESSCOM_DRAWS = {"agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"}


class ImportFailed(Exception):
    """A game import could not be completed."""


class PlayerNotFound(ImportFailed):
    pass


class UpstreamUnavailable(ImportFailed):
    pass


def _check(response: httpx.Response, platform: str, username: str) -> None:
    if response.status_code == 404:
        raise PlayerNotFound(f"No {platform} player named '{username}'.")
    if response.status_code == 429:
        raise UpstreamUnavailable(f"{platform} is rate-limiting requests. Try again in a minute.")
    if response.status_code >= 400:
        raise UpstreamUnavailable(f"{platform} returned an error ({response.status_code}).")


# --- Lichess -------------------------------------------------------------------------------------


def _lichess_player(side: dict) -> tuple[str, int | None]:
    if "user" in side:
        return side["user"].get("name", "Anonymous"), side.get("rating")
    if "aiLevel" in side:
        return f"Stockfish level {side['aiLevel']}", None
    return "Anonymous", None


def _lichess_result(game: dict) -> str:
    if game.get("winner") == "white":
        return "1-0"
    if game.get("winner") == "black":
        return "0-1"
    if game.get("status") in {"created", "started"}:
        return "*"
    return "1/2-1/2"


def normalize_lichess(game: dict) -> ImportedGame | None:
    if game.get("variant") != "standard" or not game.get("pgn"):
        return None
    white, white_elo = _lichess_player(game["players"]["white"])
    black, black_elo = _lichess_player(game["players"]["black"])
    created = game.get("createdAt")
    return ImportedGame(
        id=game["id"],
        platform="lichess",
        url=f"https://lichess.org/{game['id']}",
        white=white,
        black=black,
        white_elo=white_elo,
        black_elo=black_elo,
        result=_lichess_result(game),
        time_class=game.get("speed"),
        played_at=datetime.fromtimestamp(created / 1000, tz=UTC) if created else None,
        opening=(game.get("opening") or {}).get("name"),
        pgn=game["pgn"],
    )


def fetch_lichess(client: httpx.Client, username: str, max_games: int) -> list[ImportedGame]:
    response = client.get(
        LICHESS_GAMES.format(username=username),
        params={"max": max_games, "pgnInJson": "true", "opening": "true", "clocks": "false", "evals": "false"},
        headers={"Accept": "application/x-ndjson"},
    )
    _check(response, "Lichess", username)
    games = (normalize_lichess(json.loads(line)) for line in response.text.splitlines() if line.strip())
    return [g for g in games if g is not None]


# --- Chess.com -----------------------------------------------------------------------------------


def _chesscom_result(game: dict) -> str:
    white, black = game["white"].get("result"), game["black"].get("result")
    if white == "win":
        return "1-0"
    if black == "win":
        return "0-1"
    if white in CHESSCOM_DRAWS or black in CHESSCOM_DRAWS:
        return "1/2-1/2"
    return "*"


def _chesscom_opening(game: dict) -> str | None:
    """Chess.com links the opening page (…/openings/Italian-Game-Two-Knights...); turn the slug into a name.

    Long slugs end with the move order after "...", e.g. "French-Defense-Advance...6.Na3-cxd4"; drop it.
    """
    eco_url = game.get("eco")
    if not eco_url or "/openings/" not in eco_url:
        return None
    slug = unquote(eco_url.rsplit("/openings/", 1)[1]).split("...")[0]
    return slug.replace("-", " ").strip() or None


def normalize_chesscom(game: dict) -> ImportedGame | None:
    if game.get("rules") != "chess" or not game.get("pgn"):
        return None
    end = game.get("end_time")
    return ImportedGame(
        id=game.get("uuid") or game["url"].rsplit("/", 1)[-1],
        platform="chesscom",
        url=game["url"],
        white=game["white"]["username"],
        black=game["black"]["username"],
        white_elo=game["white"].get("rating"),
        black_elo=game["black"].get("rating"),
        result=_chesscom_result(game),
        time_class=game.get("time_class"),
        played_at=datetime.fromtimestamp(end, tz=UTC) if end else None,
        opening=_chesscom_opening(game),
        pgn=game["pgn"],
    )


def fetch_chesscom(client: httpx.Client, username: str, max_games: int) -> list[ImportedGame]:
    response = client.get(CHESSCOM_ARCHIVES.format(username=username.lower()))
    _check(response, "Chess.com", username)

    games: list[ImportedGame] = []
    for archive_url in reversed(response.json().get("archives", [])[-CHESSCOM_MAX_ARCHIVES:]):
        archive = client.get(archive_url)
        _check(archive, "Chess.com", username)
        for raw in reversed(archive.json().get("games", [])):  # newest first
            game = normalize_chesscom(raw)
            if game:
                games.append(game)
            if len(games) >= max_games:
                return games
    return games
