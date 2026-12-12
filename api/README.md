# GambitIQ API

FastAPI service that stores reviewed games and imports games from Lichess and Chess.com. See the [main README](../README.md) for the overview.

Stockfish still runs in the browser. The API receives finished reviews and checks them before saving: the PGN must parse, and the number of analysed positions and labelled moves must match the game.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/reviews` | Save a finished review; returns its share `slug`. Saving the same online game again at the same depth returns the existing slug |
| `GET` | `/reviews/{slug}` | Load a saved review |
| `GET` | `/import/{lichess\|chesscom}/{username}?max=20` | A player's recent standard games, newest first |
| `GET` | `/stats/{player}` | A player's statistics: record, accuracy by colour and over time, move labels, errors by phase, openings, games list |
| `GET` | `/health` | Health check |

Interactive docs are served at `/docs`.

## Data model

```text
games  1 ── n  moves
─────────────  ────────────────────────────
slug (share)   ply, color, san, uci
source, pgn    label (Book … Blunder)
players, elos  win_before, win_after, loss
result, date   accuracy, best_move
opening, ECO
accuracy (W/B)
analysis (JSON: engine lines per position)
```

`moves` has one row per move, so statistics are plain SQL aggregates:

- A player is matched by name, case-insensitively, as White or Black (a `UNION ALL` of both sides gives one row per game from the player's point of view).
- When the same online game was saved more than once, only the latest copy counts.
- Game phase is by ply: opening up to move 10, middlegame moves 11–30, endgame after that.
- Grouping is done on subquery columns, because Postgres does not match `GROUP BY` expressions that carry bound parameters.

## Run locally

Tested with Python 3.14.

```bash
cd api
python -m venv .venv
.venv/Scripts/activate            # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:create_app --factory --reload   # http://127.0.0.1:8000/docs
pytest
```

The tests use in-memory SQLite. To run them against Postgres as in production:

```bash
docker run -d --rm --name gambitiq-pgtest -e POSTGRES_PASSWORD=test -e POSTGRES_DB=gambitiq -p 55432:5432 postgres:17-alpine
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/gambitiq pytest
docker stop gambitiq-pgtest
```

Without `DATABASE_URL` the API uses a local SQLite file (`gambitiq.db`). To use it from the web app, start the web app with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000`.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./gambitiq.db` | Postgres connection string in production (Neon's `postgresql://…` works as is) |
| `ALLOWED_ORIGINS` | `http://localhost:3000` | Comma-separated sites allowed to call the API |
| `ALLOWED_ORIGIN_REGEX` | none | Optional pattern, e.g. to allow Vercel preview URLs |
| `HTTP_USER_AGENT` | `gambitiq-api` | Sent to Lichess and Chess.com |

## Deploy

`render.yaml` in the repo root is a Render Blueprint for this service (free plan). The database is a free Neon Postgres project. Free Render services sleep after 15 minutes without traffic, so the first request after a pause takes up to a minute. The web app tells the user when this happens.
