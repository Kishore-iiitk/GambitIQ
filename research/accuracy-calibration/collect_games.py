"""Collect Chess.com games that carry Chess.com's own accuracy scores, across rating levels.

Chess.com's public API attaches `accuracies: {white, black}` to analysed games. These are the
target GambitIQ's accuracy is calibrated against.

Chess.com has no endpoint that lists ordinary players, so we sample by walking from player to
opponent: take a few games from the current player, then move to recent opponents whose rating is
closest to the band that is most short of games, until every rating band has its quota.

    python collect_games.py --out data/games.jsonl --per-band 60
"""

from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path

import httpx

API = "https://api.chess.com/pub"
HEADERS = {"User-Agent": "gambitiq-research (accuracy calibration)"}
BANDS = [(0, 700), (700, 1100), (1100, 1500), (1500, 1900), (1900, 2300), (2300, 4000)]
MAX_RATING_GAP = 300
TIME_CLASSES = {"blitz", "rapid"}
MIN_PLIES, MAX_PLIES = 20, 160
GAMES_PER_PLAYER = 3


def band_of(rating: int) -> int:
    return next(i for i, (lo, hi) in enumerate(BANDS) if lo <= rating < hi)


def plies(pgn: str) -> int:
    """Rough ply count from the move text: count SAN tokens after the headers."""
    moves = pgn.split("\n\n", 1)[-1]
    tokens = [t for t in moves.replace("\n", " ").split() if not t[0].isdigit() and not t.startswith(("{", "[", "%"))]
    return sum(1 for t in tokens if t not in {"1-0", "0-1", "1/2-1/2", "*"} and not t.endswith("]}"))


def recent_games(client: httpx.Client, username: str) -> list[dict]:
    r = client.get(f"{API}/player/{username}/games/archives")
    if r.status_code != 200:
        return []
    archives = r.json().get("archives", [])
    games: list[dict] = []
    for url in reversed(archives[-2:]):
        r = client.get(url)
        if r.status_code == 200:
            games.extend(r.json().get("games", []))
        time.sleep(0.3)
    return games


def usable(game: dict) -> bool:
    return (
        game.get("rules") == "chess"
        and game.get("rated") is True
        and game.get("time_class") in TIME_CLASSES
        and abs(game["white"]["rating"] - game["black"]["rating"]) <= MAX_RATING_GAP
        and "accuracies" in game
        and bool(game.get("pgn"))
        and MIN_PLIES <= plies(game["pgn"]) <= MAX_PLIES
    )


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", type=Path, default=Path("data/games.jsonl"))
    parser.add_argument("--per-band", type=int, default=50)
    parser.add_argument("--seed-player", default="gothamchess")
    parser.add_argument("--max-players", type=int, default=600)
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    random.seed(args.seed)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    counts = [0] * len(BANDS)
    seen_players: set[str] = set()
    seen_games: set[str] = set()
    queue = [args.seed_player.lower()]

    with httpx.Client(headers=HEADERS, timeout=30, follow_redirects=True) as client, args.out.open("w", encoding="utf-8") as out:
        while queue and len(seen_players) < args.max_players and min(counts) < args.per_band:
            player = queue.pop()
            if player in seen_players:
                continue
            seen_players.add(player)
            games = recent_games(client, player)
            random.shuffle(games)

            taken = 0
            for g in games:
                if taken >= GAMES_PER_PLAYER or not usable(g) or g["url"] in seen_games:
                    continue
                # Band by the average rating of the two players.
                avg = (g["white"]["rating"] + g["black"]["rating"]) // 2
                b = band_of(avg)
                if counts[b] >= args.per_band:
                    continue
                record = {
                    "url": g["url"],
                    "time_class": g["time_class"],
                    "white_rating": g["white"]["rating"],
                    "black_rating": g["black"]["rating"],
                    "accuracy_white": g["accuracies"]["white"],
                    "accuracy_black": g["accuracies"]["black"],
                    "pgn": g["pgn"],
                }
                out.write(json.dumps(record) + "\n")
                out.flush()
                seen_games.add(g["url"])
                counts[b] += 1
                taken += 1

            # Walk on towards the band that most needs games, plus one random opponent so the walk
            # doesn't get stuck in one region.
            opponents = []
            for g in games:
                if g.get("rules") != "chess":
                    continue
                me_white = g["white"]["username"].lower() == player
                opp = g["black"] if me_white else g["white"]
                opponents.append((opp["rating"], opp["username"].lower()))
            opponents = [o for o in sorted(set(opponents)) if o[1] not in seen_players]
            neediest = min(range(len(BANDS)), key=lambda i: counts[i])
            target = (BANDS[neediest][0] + min(BANDS[neediest][1], 2800)) / 2
            closest = sorted(opponents, key=lambda o: abs(o[0] - target), reverse=True)[-2:]
            wildcard = random.sample(opponents, min(1, len(opponents)))
            # The queue is a stack: the closest opponent is visited next.
            queue.extend(name for _, name in wildcard + closest)

            print(f"{len(seen_players):4d} players  bands {counts}  ({player})", flush=True)

    print("done", counts)


if __name__ == "__main__":
    main()
