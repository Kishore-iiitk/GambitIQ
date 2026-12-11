# GambitIQ web app

Next.js front end for GambitIQ. See the [main README](../README.md) for the overview.

```bash
npm install   # copies the Stockfish engine into public/engine (scripts/copy-engine.mjs)
npm run dev   # http://localhost:3000
npm test      # Vitest unit tests
npm run lint
npm run build
```

| Path | Purpose |
|---|---|
| `src/lib/pgn.ts` | PGN → moves and positions (chess.js) |
| `src/lib/engine.ts` | Stockfish Web Worker wrapper (UCI) |
| `src/lib/uci.ts` | Parses engine `info` lines, converts scores to White's view |
| `src/lib/score.ts` | Win% (Lichess formula) and score formatting |
| `src/lib/san.ts` | Engine lines (UCI) → readable SAN |
| `src/hooks/useGameAnalysis.ts` | Analyses a game position by position, streaming results |
| `src/components/` | Board, eval bar, eval graph, move list, engine lines |
