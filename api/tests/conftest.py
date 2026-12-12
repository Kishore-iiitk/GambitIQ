import io
import os
from collections.abc import Callable

import chess.pgn
import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import Settings, normalize_database_url
from app.db import Base
from app.main import create_app

SCHOLARS_MATE = """[Event "Casual game"]
[White "Alice"]
[Black "Bob"]
[WhiteElo "1500"]
[BlackElo "?"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0"""


def make_payload(pgn: str = SCHOLARS_MATE) -> dict:
    """A valid review payload, shaped exactly like the front end sends it."""
    game = chess.pgn.read_game(io.StringIO(pgn))
    board = game.board()
    fens, ucis = [board.fen()], []
    for move in game.mainline_moves():
        ucis.append(move.uci())
        board.push(move)
        fens.append(board.fen())

    analysis = [
        {
            "fen": fen,
            "depth": 14,
            "lines": [{"multipv": 1, "depth": 14, "score": {"type": "cp", "value": 25}, "pv": ucis[i : i + 3]}],
            "bestMove": ucis[i] if i < len(ucis) else None,
        }
        for i, fen in enumerate(fens)
    ]
    analysis[-1]["lines"][0]["score"] = {"type": "mate", "moves": 0, "winner": "white"}
    moves = [
        {"ply": i + 1, "label": "best", "winBefore": 52.3, "winAfter": 52.3, "loss": 0, "accuracy": 100, "bestMove": u}
        for i, u in enumerate(ucis)
    ]
    moves[5]["label"] = "blunder"  # 3... Nf6??
    return {
        "pgn": pgn,
        "engine": "stockfish-19-lite",
        "depth": 14,
        "analysis": analysis,
        "moves": moves,
        "accuracy": {"white": 95.1, "black": 41.7},
        "opening": {"eco": "C20", "name": "King's Pawn Game: Wayward Queen Attack"},
    }


Handler = Callable[[httpx.Request], httpx.Response]


@pytest.fixture
def upstream() -> dict[str, Handler]:
    """Tests put a handler here to fake Lichess / Chess.com responses."""
    return {}


@pytest.fixture
def client(upstream: dict[str, Handler]) -> TestClient:
    def route(request: httpx.Request) -> httpx.Response:
        handler = upstream.get("handler")
        if handler is None:
            raise AssertionError(f"Unexpected outgoing request: {request.url}")
        return handler(request)

    # TEST_DATABASE_URL runs the suite against a real Postgres (see README); its tables are dropped after each test.
    url = normalize_database_url(os.getenv("TEST_DATABASE_URL", "sqlite:///:memory:"))
    settings = Settings(database_url=url, allowed_origins=["https://gambitiq.vercel.app"])
    app = create_app(settings, http_client=httpx.Client(transport=httpx.MockTransport(route)))
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        if not url.startswith("sqlite"):
            Base.metadata.drop_all(app.state.sessionmaker.kw["bind"])
