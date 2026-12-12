# GambitIQ

**Live:** [gambitiq.vercel.app](https://gambitiq.vercel.app)

Chess game review in the browser. Paste a game in PGN (or import one from Lichess or Chess.com) and GambitIQ analyses every position with Stockfish, labels every move from Brilliant to Blunder, and scores both players' accuracy.

A personal coach, a data pipeline and ML models are next. See the [roadmap](ROADMAP.md).

## Features (v0.6)

- Paste a PGN or upload a `.pgn` file (Lichess and Chess.com exports work, including clocks, comments and variations)
- Import your recent games by Lichess or Chess.com username
- Stockfish 19 analysis of every position, top 3 lines each, at a depth you choose
- Move labels: Book, Brilliant, Great, Best, Excellent, Good, Inaccuracy, Mistake, Blunder
- Accuracy for both players, calibrated to match Chess.com's (typically within 3–4 points, [how](research/accuracy-calibration/README.md)), and a game summary
- Opening detection from the Lichess opening database (3,800+ named lines)
- Board with label badge, best-move arrow and last-move highlight; flip; keyboard navigation
- Coach notes on every move, in plain words and checked against the engine's line: what a mistake allows ("White answers Nc7+, forking the king and the rook, and wins a rook"), what the best move would have won, missed and allowed mates; tactics detected: forks, pins, skewers, discovered attacks, trapped pieces, pressure on pinned pieces, back-rank mates
- Explore your own ideas: move pieces (drag or click) or click an engine line, and Stockfish analyses and labels every move of the side line
- Evaluation bar and clickable evaluation graph with markers for key moments
- Save a review and share it with a link; the shared page opens instantly, with no re-analysis
- Player statistics dashboard: accuracy over time, move-quality mix, errors by game phase, results by opening; analyse your last 5–20 games in one go to fill it
- Day and night themes with a glass look; the move buttons stay in one place under the board
- Private by default: the engine runs in your browser, and a game is only sent to the server when you choose to share it

## How moves are labelled

Engine scores become the mover's **winning chance** (Lichess's logistic model). A move's **loss** is how much winning chance it gives away compared with the best move.

| Label | Rule |
|---|---|
| Book | Still inside known opening theory |
| Brilliant | Near-best (loss < 2%), gives up ≥ 2 pawns of material, and the mover is not worse afterwards |
| Great | The engine's top move when the second-best move loses ≥ 15% (not forced, not a recapture, not mate in one) |
| Best | The engine's top move |
| Excellent / Good | Loss < 2% / < 5% |
| Inaccuracy / Mistake / Blunder | Loss < 10% / < 20% / ≥ 20% |

Each position is analysed on its own, so the engine sometimes misjudges a move and only sees the truth one move later. Before labelling, GambitIQ walks the game backwards and re-scores every played move with the evaluation of the position it actually led to, so a correct move is never penalised for the engine's blind spot.

## How the coach explains moves

The coach (`web/src/lib/coach.ts`, `tactics.ts`) never makes claims the engine does not back:

- **Tactics** are found statically on the board (fork, pin, skewer, discovered attack, trapped piece, pressure on a pinned piece, back-rank mate), but only named when the engine's own line then captures one of the tactic's targets. A "fork" that just loses the forking piece is never mentioned.
- **Material** is counted by replaying the engine's line to the point where no capture is pending, at two depths. If they disagree on direction nothing is claimed; if they disagree on the amount the coach just says "wins material".
- **Recaptures** are counted from before the opponent's capture, so taking back is never "winning a piece", and a trade on one square is never called a combination.
- **Mates**: missed mates and allowed mates are shown with the mating line.

## How it works

```text
Browser (Vercel)                                              API (Render)          Postgres (Neon)
┌───────────────────────────────────────────────────────────┐ ┌───────────────────┐ ┌──────────────┐
│ PGN ──► chess.js ──► positions (FEN)                      │ │ FastAPI           │ │ games        │
│                         │                                 │ │  POST /reviews ───┼─► moves        │
│                         ▼                                 │ │  GET  /reviews/id │ └──────────────┘
│                         │                                 │ │  GET  /stats/name │  (SQL aggregates)
│              Stockfish 19 (WebAssembly, Web Worker)       │ │  GET  /import/... ┼─► Lichess and
│                         │  UCI: top 3 lines per position  │ └─────────▲─────────┘   Chess.com APIs
│                         ▼                                 │           │
│   game-line correction → labels · accuracy · opening ─────┼── share ──┘
│                         │                                 │
│                         ▼                                 │
│   board · eval bar · engine lines · eval graph · summary  │
│   stats dashboard (recharts) ◄── GET /stats ──────────────┼
└───────────────────────────────────────────────────────────┘
```

The engine runs client-side so analysis costs nothing to host and scales with the number of users. The API only stores finished reviews (one row per game, one row per move, ready for SQL analysis), fetches games from Lichess and Chess.com, and computes each player's statistics with SQL aggregates over those rows. Engine scores are converted to White's winning chance with the logistic model published by Lichess:

```text
Win% = 50 + 50 · (2 / (1 + e^(−0.00368208 · centipawns)) − 1)
```

## Tech stack

| Part | Choice |
|---|---|
| Web app | Next.js 16, React 19, TypeScript, Tailwind CSS |
| Chess logic | chess.js |
| Board | react-chessboard |
| Engine | Stockfish 19 lite (stockfish.js, WebAssembly) |
| Charts | Recharts |
| API | FastAPI, SQLAlchemy, python-chess, httpx |
| Database | PostgreSQL (Neon); SQLite locally |
| Tests | Vitest, pytest |
| Hosting | Vercel (web), Render (API) |

## Run locally

Requires Node.js 20 or newer.

```bash
cd web
npm install      # also copies the Stockfish engine into public/engine
npm run dev      # http://localhost:3000
npm test         # unit tests
npm run test:engine    # slower: reviews a known game with real Stockfish
npm run data:openings  # rebuild public/data/openings.json from the Lichess opening list
```

The review works without the API. To enable importing and sharing, run the API (see [api/README.md](api/README.md)) and start the web app with `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000`.

## Project layout

```text
GambitIQ/
├── web/        Next.js app (deployed to Vercel)
├── api/        FastAPI service (deployed to Render)
├── render.yaml Render Blueprint for the API
├── ROADMAP.md  build plan: review → labels → backend → data pipeline → ML → coach
└── LICENSE     GPL-3.0
```

## License

GPL-3.0, because GambitIQ ships the Stockfish engine, which is GPL-3.0. See [LICENSE](LICENSE).

Opening names come from [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) (CC0).
