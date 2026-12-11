import json

import httpx

LICHESS_GAMES = [
    {
        "id": "abc12345",
        "variant": "standard",
        "speed": "blitz",
        "status": "mate",
        "winner": "white",
        "createdAt": 1765400000000,
        "players": {"white": {"user": {"name": "Alice"}, "rating": 1812}, "black": {"user": {"name": "Bob"}, "rating": 1790}},
        "opening": {"eco": "C50", "name": "Italian Game"},
        "pgn": '[Event "Rated blitz game"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 1-0',
    },
    {
        "id": "x960game",
        "variant": "chess960",
        "players": {"white": {"user": {"name": "Alice"}}, "black": {"user": {"name": "Carol"}}},
        "pgn": "1. e4 *",
    },
    {
        "id": "vsAIgame",
        "variant": "standard",
        "speed": "rapid",
        "status": "draw",
        "createdAt": 1765300000000,
        "players": {"white": {"aiLevel": 4}, "black": {"user": {"name": "Alice"}, "rating": 1800}},
        "pgn": "1. d4 d5 1/2-1/2",
    },
]


def chesscom_game(n: int, rules: str = "chess", white_result: str = "win", black_result: str = "checkmated") -> dict:
    return {
        "url": f"https://www.chess.com/game/live/{n}",
        "uuid": f"uuid-{n}",
        "pgn": f'[Event "Live Chess"]\n\n1. e4 e5 {n % 2 and "1-0" or "1/2-1/2"}',
        "time_class": "rapid",
        "end_time": 1765000000 + n,
        "rules": rules,
        "eco": "https://www.chess.com/openings/Kings-Pawn-Opening-Kings-Knight",
        "white": {"username": "alice", "rating": 1500 + n, "result": white_result},
        "black": {"username": "bob", "rating": 1400 + n, "result": black_result},
    }


def test_lichess_import_normalises_and_filters(client, upstream):
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"], seen["accept"] = request.url, request.headers["accept"]
        return httpx.Response(200, text="\n".join(json.dumps(g) for g in LICHESS_GAMES) + "\n")

    upstream["handler"] = handler
    response = client.get("/import/lichess/Alice?max=5")
    assert response.status_code == 200
    games = response.json()

    assert seen["url"].path == "/api/games/user/Alice"
    assert seen["url"].params["max"] == "5"
    assert seen["accept"] == "application/x-ndjson"

    assert [g["id"] for g in games] == ["abc12345", "vsAIgame"]  # chess960 skipped
    first, second = games
    assert first == {
        "id": "abc12345",
        "platform": "lichess",
        "url": "https://lichess.org/abc12345",
        "white": "Alice",
        "black": "Bob",
        "whiteElo": 1812,
        "blackElo": 1790,
        "result": "1-0",
        "timeClass": "blitz",
        "playedAt": "2025-12-10T20:53:20Z",
        "opening": "Italian Game",
        "pgn": LICHESS_GAMES[0]["pgn"],
    }
    assert second["white"] == "Stockfish level 4"
    assert second["result"] == "1/2-1/2"


def test_lichess_errors_become_clear_http_errors(client, upstream):
    upstream["handler"] = lambda r: httpx.Response(404)
    not_found = client.get("/import/lichess/nobody")
    assert not_found.status_code == 404
    assert "No Lichess player named 'nobody'" in not_found.json()["detail"]

    upstream["handler"] = lambda r: httpx.Response(429)
    assert client.get("/import/lichess/busy").status_code == 503


def test_chesscom_import_reads_newest_archives_first(client, upstream):
    archives = {
        "https://api.chess.com/pub/player/alice/games/2026/10": [chesscom_game(1), chesscom_game(2)],
        "https://api.chess.com/pub/player/alice/games/2026/11": [
            chesscom_game(3),
            chesscom_game(4, rules="chess960"),
            chesscom_game(5, white_result="agreed", black_result="agreed"),
        ],
    }

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if url.endswith("/games/archives"):
            return httpx.Response(200, json={"archives": list(archives)})
        return httpx.Response(200, json={"games": archives[url]})

    upstream["handler"] = handler
    games = client.get("/import/chesscom/Alice?max=3").json()

    assert [g["id"] for g in games] == ["uuid-5", "uuid-3", "uuid-2"]  # newest first, chess960 skipped
    assert games[0]["result"] == "1/2-1/2"
    assert games[1]["result"] == "1-0"
    assert games[1]["opening"] == "Kings Pawn Opening Kings Knight"
    assert games[1]["whiteElo"] == 1503
    assert games[1]["platform"] == "chesscom"


def test_chesscom_opening_names_drop_the_move_list():
    from app.importers import _chesscom_opening

    game = {"eco": "https://www.chess.com/openings/French-Defense-Advance-Paulsen-Attack...6.Na3-cxd4-7.cxd4"}
    assert _chesscom_opening(game) == "French Defense Advance Paulsen Attack"
    assert _chesscom_opening({}) is None


def test_chesscom_unknown_player(client, upstream):
    upstream["handler"] = lambda r: httpx.Response(404, json={"code": 0, "message": "User not found."})
    assert client.get("/import/chesscom/ghost").status_code == 404


def test_network_failure_is_a_bad_gateway(client, upstream):
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("unreachable", request=request)

    upstream["handler"] = handler
    assert client.get("/import/lichess/Alice").status_code == 502


def test_rejects_bad_usernames_and_platforms(client):
    assert client.get("/import/lichess/a").status_code == 422
    assert client.get("/import/lichess/bad%20name").status_code == 422
    assert client.get("/import/fics/alice").status_code == 422
    assert client.get("/import/lichess/alice?max=500").status_code == 422
