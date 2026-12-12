from tests.conftest import make_payload

# A 64-ply game (knights shuffling), long enough to reach every phase.
LONG_GAME = " ".join(
    f"{n}. {w} {b}"
    for n, (w, b) in enumerate(
        [("Nf3", "Nf6"), ("Ng1", "Ng8")] * 16,
        start=1,
    )
)


def save(client, white, black, result, accuracy, *, moves="1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#",
         date=None, url=None, labels=None, opening=None, depth=14):
    headers = [f'[White "{white}"]', f'[Black "{black}"]', f'[Result "{result}"]']
    if date:
        headers.append(f'[Date "{date}"]')
    payload = make_payload("\n".join(headers) + f"\n\n{moves} {result}")
    payload["accuracy"] = accuracy
    payload["depth"] = depth
    if url:
        payload["source"], payload["sourceUrl"] = "lichess", url
    for m in payload["moves"]:
        m["label"] = "best"
    for ply, label in (labels or {}).items():
        payload["moves"][ply - 1]["label"] = label
    payload["opening"] = opening
    response = client.post("/reviews", json=payload)
    assert response.status_code in (200, 201), response.text
    return response.json()["slug"]


def test_unknown_player_is_404(client):
    response = client.get("/stats/nobody")
    assert response.status_code == 404


def test_record_colours_and_name_matching(client):
    italian = {"eco": "C50", "name": "Italian Game"}
    save(client, "Kishore", "Bob", "1-0", {"white": 90.0, "black": 40.0}, date="2026.01.05", opening=italian)
    save(client, "Carol", "kishore", "1-0", {"white": 80.0, "black": 60.0}, date="2026.01.02", opening=italian)
    save(client, "KISHORE", "Dave", "1/2-1/2", {"white": 75.0, "black": 70.0}, date="2026.01.09")
    save(client, "Bob", "Carol", "0-1", {"white": 50.0, "black": 50.0})  # not Kishore's

    stats = client.get("/stats/kishore").json()
    assert stats["record"] == {"games": 3, "wins": 1, "draws": 1, "losses": 1, "averageAccuracy": 75.0}
    assert stats["player"] in {"Kishore", "kishore", "KISHORE"}
    by_color = {c["color"]: c for c in stats["byColor"]}
    assert by_color["w"]["games"] == 2 and by_color["w"]["averageAccuracy"] == 82.5
    assert by_color["b"] == {"color": "b", "games": 1, "wins": 0, "draws": 0, "losses": 1, "averageAccuracy": 60.0}

    # Oldest first, from the player's side of the board.
    games = stats["games"]
    assert [g["date"] for g in games] == ["2026-01-02", "2026-01-05", "2026-01-09"]
    assert [g["outcome"] for g in games] == ["loss", "win", "draw"]
    assert games[0]["opponent"] == "Carol" and games[0]["color"] == "b"

    openings = {o["name"]: o for o in stats["openings"]}
    assert openings["Italian Game"]["games"] == 2
    assert openings["Italian Game"]["score"] == 0.5
    assert openings["Italian Game"]["eco"] == "C50"
    assert openings["Unknown opening"]["games"] == 1


def test_labels_and_phases_count_only_the_players_moves(client):
    # Kishore is White: odd plies. Ply 6 (Black's) must not count.
    save(client, "Kishore", "Bob", "1-0", {"white": 70.0, "black": 30.0},
         labels={1: "book", 3: "mistake", 5: "blunder", 6: "blunder"})
    stats = client.get("/stats/Kishore").json()
    assert stats["labels"] == {"book": 1, "mistake": 1, "blunder": 1, "best": 1}
    opening = stats["phases"][0]
    assert opening["phase"] == "opening"
    assert (opening["moves"], opening["mistakes"], opening["blunders"]) == (4, 1, 1)
    assert [p["moves"] for p in stats["phases"][1:]] == [0, 0]
    italian = stats["openings"][0]
    assert (italian["mistakes"], italian["blunders"]) == (1, 1)


def test_phases_split_by_ply(client):
    save(client, "Kishore", "Bob", "1/2-1/2", {"white": 70.0, "black": 70.0}, moves=LONG_GAME,
         labels={21: "inaccuracy", 61: "blunder"})
    phases = {p["phase"]: p for p in client.get("/stats/Kishore").json()["phases"]}
    # White plays plies 1, 3, ... 63: ten up to ply 20, twenty up to ply 60, two after.
    assert phases["opening"]["moves"] == 10
    assert phases["middlegame"]["moves"] == 20
    assert phases["middlegame"]["inaccuracies"] == 1
    assert phases["endgame"]["moves"] == 2
    assert phases["endgame"]["blunders"] == 1


def test_resaving_an_online_game_returns_the_same_link(client):
    url = "https://lichess.org/abcd1234"
    first = save(client, "Kishore", "Bob", "1-0", {"white": 90.0, "black": 40.0}, url=url)
    again = save(client, "Kishore", "Bob", "1-0", {"white": 90.0, "black": 40.0}, url=url)
    assert again == first
    deeper = save(client, "Kishore", "Bob", "1-0", {"white": 92.0, "black": 41.0}, url=url, depth=18)
    assert deeper != first

    stats = client.get("/stats/Kishore").json()
    assert stats["record"]["games"] == 1  # only the latest copy counts
    assert stats["record"]["averageAccuracy"] == 92.0
    assert stats["games"][0]["slug"] == deeper
    assert stats["games"][0]["sourceUrl"] == url
