# GambitIQ

Chess game review in the browser. Paste a game in PGN and GambitIQ analyses every position with Stockfish: the engine's best lines, an evaluation bar and an evaluation graph for the whole game.

Move-by-move labels (Brilliant, Great, Best, … Blunder), accuracy for both players and a personal coach are next. See the [roadmap](ROADMAP.md).

## Features (v0.1)

- Paste a PGN or upload a `.pgn` file (Lichess and Chess.com exports work, including clocks, comments and variations)
- Stockfish 19 analysis of every position, top 3 lines each, at a depth you choose
- Results stream in while you browse; nothing waits for the full game
- Board with best-move arrow and last-move highlight, flip, keyboard navigation
- Evaluation bar and clickable evaluation graph (White's winning chance per move)
- Private by design: the engine runs in your browser, your games never leave your device

## How it works

```
Browser
┌───────────────────────────────────────────────────────────┐
│ PGN ──► chess.js ──► positions (FEN)                      │
│                         │                                 │
│                         ▼                                 │
│              Stockfish 19 (WebAssembly, Web Worker)       │
│                         │  UCI: top 3 lines per position  │
│                         ▼                                 │
│   board · eval bar · engine lines · eval graph (Recharts) │
└───────────────────────────────────────────────────────────┘
```

The engine runs client-side so analysis costs nothing to host and scales with the number of users. Engine scores are converted to White's winning chance with the logistic model published by Lichess:

```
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
| Tests | Vitest |
| Hosting | Vercel |

## Run locally

Requires Node.js 20 or newer.

```bash
cd web
npm install      # also copies the Stockfish engine into public/engine
npm run dev      # http://localhost:3000
npm test         # unit tests
```

## Project layout

```
GambitIQ/
├── web/        Next.js app (deployed to Vercel)
├── ROADMAP.md  build plan: review → labels → backend → data pipeline → ML → coach
└── LICENSE     GPL-3.0
```

## License

GPL-3.0, because GambitIQ ships the Stockfish engine, which is GPL-3.0. See [LICENSE](LICENSE).
