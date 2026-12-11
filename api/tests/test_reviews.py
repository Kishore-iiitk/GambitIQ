from sqlalchemy import func, select

from app.models import Game, Move
from tests.conftest import make_payload


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_save_and_load_round_trip(client):
    payload = make_payload()
    created = client.post("/reviews", json=payload)
    assert created.status_code == 201
    slug = created.json()["slug"]
    assert 6 <= len(slug) <= 16

    loaded = client.get(f"/reviews/{slug}")
    assert loaded.status_code == 200
    body = loaded.json()
    assert body["pgn"] == payload["pgn"]
    assert body["analysis"] == payload["analysis"]
    assert [m["label"] for m in body["moves"]] == [m["label"] for m in payload["moves"]]
    assert body["accuracy"] == payload["accuracy"]
    assert body["opening"] == payload["opening"]
    assert body["source"] == "paste"


def test_stores_normalised_rows_for_analytics(client):
    slug = client.post("/reviews", json=make_payload()).json()["slug"]
    with client.app.state.sessionmaker() as session:
        game = session.scalar(select(Game).where(Game.slug == slug))
        assert (game.white, game.black, game.white_elo, game.black_elo) == ("Alice", "Bob", 1500, None)
        assert game.result == "1-0"
        assert game.ply_count == 7
        moves = session.scalars(select(Move).where(Move.game_id == game.id).order_by(Move.ply)).all()
        assert [m.san for m in moves] == ["e4", "e5", "Qh5", "Nc6", "Bc4", "Nf6", "Qxf7#"]
        assert [m.color for m in moves] == ["w", "b", "w", "b", "w", "b", "w"]
        blunders = session.scalar(select(func.count()).where(Move.label == "blunder"))
        assert blunders == 1


def test_each_save_gets_its_own_slug(client):
    a = client.post("/reviews", json=make_payload()).json()["slug"]
    b = client.post("/reviews", json=make_payload()).json()["slug"]
    assert a != b


def test_rejects_analysis_that_does_not_match_the_game(client):
    payload = make_payload()
    payload["analysis"] = payload["analysis"][:-1]
    response = client.post("/reviews", json=payload)
    assert response.status_code == 422
    assert "Expected 8 analysed positions" in response.json()["detail"]


def test_rejects_unreadable_pgn(client):
    payload = make_payload()
    payload["pgn"] = "1. e4 e5 2. Ke3"
    assert client.post("/reviews", json=payload).status_code == 422


def test_rejects_unknown_labels_and_bad_moves(client):
    payload = make_payload()
    payload["moves"][0]["label"] = "genius"
    assert client.post("/reviews", json=payload).status_code == 422

    payload = make_payload()
    payload["analysis"][0]["lines"][0]["pv"] = ["<script>"]
    assert client.post("/reviews", json=payload).status_code == 422


def test_rejects_moves_out_of_order(client):
    payload = make_payload()
    payload["moves"][0]["ply"], payload["moves"][1]["ply"] = 2, 1
    assert client.post("/reviews", json=payload).status_code == 422


def test_unknown_and_malformed_slugs(client):
    assert client.get("/reviews/abcdefgh").status_code == 404
    assert client.get("/reviews/bad slug!").status_code == 422


def test_cors_allows_only_the_configured_site(client):
    allowed = client.options(
        "/reviews",
        headers={"Origin": "https://gambitiq.vercel.app", "Access-Control-Request-Method": "POST"},
    )
    assert allowed.headers.get("access-control-allow-origin") == "https://gambitiq.vercel.app"

    other = client.options(
        "/reviews",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in other.headers
