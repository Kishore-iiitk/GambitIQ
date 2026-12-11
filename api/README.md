# GambitIQ API

FastAPI service that stores reviewed games and imports games from Lichess and Chess.com. See the [main README](../README.md) for the overview.

Stockfish still runs in the browser. The API receives finished reviews and checks them before saving: the PGN must parse, and the number of analysed positions and labelled moves must match the game.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/reviews` | Save a finished review; returns its share `slug` |
| `GET` | `/reviews/{slug}` | Load a saved review |
| `GET` | `/import/{lichess\|chesscom}/{username}?max=20` | A player's recent standard games, newest first |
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

`moves` has one row per move so later phases can answer questions in plain SQL, such as blunder rate by opening or by game phase.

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
