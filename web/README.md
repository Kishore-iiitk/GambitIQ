# GambitIQ web app

Next.js front end for GambitIQ. See the [main README](../README.md) for the overview.

```bash
npm install   # copies the Stockfish engine into public/engine (scripts/copy-engine.mjs)
npm run dev   # http://localhost:3000
npm test      # Vitest unit tests
npm run test:engine    # slower: real Stockfish on a known game
npm run data:openings  # rebuild the opening book
npm run lint
npm run build
```

Set `NEXT_PUBLIC_API_URL` (e.g. in `.env.local`) to the API's address to turn on importing and sharing. It is read at build time, so on Vercel a change needs a redeploy.

| Path | Purpose |
|---|---|
| `src/lib/pgn.ts` | PGN → moves and positions (chess.js) |
| `src/lib/engine.ts` | Stockfish Web Worker wrapper (UCI) |
| `src/lib/uci.ts` | Parses engine `info` lines, converts scores to White's view |
| `src/lib/score.ts` | Win% (Lichess formula) and score formatting |
| `src/lib/classify.ts` | Move labels (Book … Blunder) and per-move accuracy |
| `src/lib/material.ts` | Material counting and sacrifice detection |
| `src/lib/accuracy.ts` | Game accuracy per player (Lichess method) |
| `src/lib/openings.ts` | Opening book lookup (`public/data/openings.json`) |
| `src/lib/review.ts` | Game-line correction, labels, counts, accuracy for a whole game |
| `src/lib/san.ts` | Engine lines (UCI) → readable SAN |
| `src/lib/api.ts` | API client: save and load reviews, import games |
| `src/hooks/useGameAnalysis.ts` | Analyses a game position by position, streaming results |
| `src/hooks/useGameReview.ts` | Loads the opening book and builds the review as results arrive |
| `src/components/` | Board, eval bar, eval graph, move list, engine lines, move insight, summary, import panel, share bar |
| `src/app/r/[slug]/` | Shared review page |
| `scripts/build-openings.mjs` | Builds the opening book from the Lichess opening list (CC0) |
