# GambitIQ Roadmap

GambitIQ starts as a chess game review app and grows into an end-to-end data product: data pipeline, statistics, machine learning and a coach built from scratch (no paid LLM APIs).

## Architecture

```
Browser (Vercel)                         API (Render)              DB (Neon / Supabase)
┌─────────────────────────────┐   JSON   ┌──────────────────┐     ┌──────────┐
│ PGN → chess.js              │ ───────► │ FastAPI          │ ──► │ Postgres │
│ Stockfish WASM (Web Worker) │ ◄─────── │ ML models, stats │     └──────────┘
│ Board, eval graph, labels   │          │ coach            │
└─────────────────────────────┘          └──────────────────┘
```

Stockfish runs in the user's browser, not on the server. Free server tiers (e.g. Render: 0.1 CPU, 512 MB) are far too slow for engine analysis; the browser uses the visitor's own CPU, costs nothing and scales with users.

## Where Stockfish is used

| Phase | Role |
|---|---|
| 1. Review | Analyses every position live in the browser (top 3 lines) |
| 2. Labels & accuracy | Its scores become win%, accuracy and move labels; the top 3 lines make "Great" detectable |
| 3. Backend | Results are stored with saved games, so shared reviews load instantly |
| 4. Coach v1 | Confirms detected tactics (is the piece really lost? was there a mate?) |
| 5. Pipeline | Mostly not needed: Lichess dumps already include evals; used only to fill gaps |
| 6. ML | Defines the labels models learn from (blunders, accuracy, missed tactics) |
| 7. DL | Training targets for the position network |
| 8. Coach v3 | Supplies the facts the commentary model turns into sentences |

Where it runs: **browser** for live reviews; **local machine / Colab** (native binary via `python-chess`) for bulk data; **never** on the free API server.

## Move labels

Scores are converted to the mover's winning chance (Lichess formula):

```
Win%      = 50 + 50 · (2 / (1 + e^(−0.00368208 · cp)) − 1)     (cp capped at ±1000)
loss      = mover's Win% before the move − mover's Win% after it
```

Labels use this loss. **Accuracy** uses a model calibrated against Chess.com's own scores on 299 games ([research/accuracy-calibration](research/accuracy-calibration/README.md)):

```
win′      = 100 / (1 + e^(−0.002845 · cp))                       (gentler curve than Lichess)
move acc  = 100 · e^(−0.1027 · (win′ before − win′ after))        (per move; best move = 100)
game acc  = power mean of move accuracies, exponent 0.2711       (between average and geometric mean)
```

Mean absolute difference from Chess.com on held-out games: 3.6 points (7.0 with the Lichess formula used before).

**Game-line correction.** Each position is analysed separately, so the engine can misjudge a move at one position and only see the truth one move later (e.g. in the Opera Game it rates 15...Nxd7 at +3.5, then finds mate in 2 after it). Before labelling, the game is walked backwards: the played move's score at each position is replaced by the (already corrected) score of the position it led to, and the best line is re-picked. Labels and accuracy use the corrected scores; the eval bar, graph and engine lines show the engine's raw output.

Labels are checked in this order; the first match wins:

| Label | Rule (starting thresholds, to be tuned on real data) |
|---|---|
| **Book** | Every move so far is in the opening database (`lichess-org/chess-openings`) |
| **Brilliant** | Loss < 2%, gives up ≥ 2 pawns of material, mover not worse afterwards (win% ≥ 50). Sacrifice = the moved piece can be taken at a loss, or the opponent's best reply captures and the mover's best answer leaves them ≥ 2 down |
| **Great** | Engine's top move **and** the only one that holds: 2nd-best line loses ≥ 15% win chance; not forced, not a recapture, not mate in one |
| **Best** | Matches the engine's top move |
| **Excellent** | loss < 2% |
| **Good** | loss 2–5% |
| **Inaccuracy** | loss 5–10% |
| **Mistake** | loss 10–20% |
| **Blunder** | loss ≥ 20% |

## Phases

### Phase 1: Review in the browser ✅
- [x] Next.js app, PGN paste / file upload, robust parsing (clocks, comments, variations, custom start positions)
- [x] Stockfish 19 lite (WASM, Web Worker), top 3 lines per position, selectable depth (default 14)
- [x] Board with best-move arrow, last-move highlight, flip, keyboard navigation
- [x] Evaluation bar, engine lines, clickable evaluation graph
- [x] Unit tests (Vitest)
- [x] Deploy to Vercel: [gambitiq.vercel.app](https://gambitiq.vercel.app)

### Phase 2: Labels & accuracy ✅
- [x] Win% loss per move, per-move and game accuracy for both players
- [x] Book detection and opening name from the openings dataset
- [x] Brilliant / Great / Best … Blunder classification
- [x] Game-line correction for engine blind spots
- [x] Label badges on moves and board, move explanation, summary table per player, graph markers
- [x] Tests on known games (`npm run test:engine` reviews the Opera Game with real Stockfish)

### Phase 3: Backend & database
- [x] FastAPI service on Render; Postgres on Neon (Render's free Postgres expires after 30 days)
- [x] Save reviews with shareable links
- [x] Import games by Lichess / Chess.com username (public APIs)
- [x] Personal stats dashboard (SQL analytics: accuracy over time, blunders by opening and game phase), with batch analysis of recent games

### Phase 4: Coach v1 (rule-based) ✅
- [x] Tactic detectors: hanging pieces, forks, pins, skewers, discovered attacks, back-rank threats, missed mates, trapped pieces
- [x] Template explanations grounded in engine facts: a tactic is only named when the engine's line goes on to win one of its targets, and an amount of material only when it holds at two depths of the line

### Phase 5: Data pipeline
- [x] Puzzle ETL: Lichess puzzle database (6.2M) → quality filter → theme-balanced 100k selection (1000–2000) → static JSON for the trainer + Parquet for analysis ([pipeline/puzzles](pipeline/puzzles/build_puzzles.py))
- [x] Puzzle trainer: by theme, hints, solutions, Elo puzzle rating, weakest themes; reviews link to puzzles of the tactic the coach found
- [ ] Games sample (one-off, only when the ML phase needs it): one Lichess month with `%eval` / `%clk` → Parquet. No monthly schedule: the analysis does not need fresh games
- [ ] EDA notebooks; win-probability curve fitted per rating band vs the Lichess constant
- [x] Accuracy calibrated against Chess.com: 299 rated games, 5-fold CV, error 7.0 → 3.6 points ([write-up](research/accuracy-calibration/README.md))

### Phase 6: Coach v2 & ML
- [ ] Weakness profile per player (motif, phase, opening, time pressure)
- [ ] Puzzle recommender targeting weak themes at the right difficulty (the trainer already serves puzzles by theme near the player's rating; next: choose the theme from review history)
- [ ] Rating estimator from a single game (LightGBM), with a model card

### Phase 7: Deep learning
- [ ] Board-plane network (8×8×12) predicting blunder risk / human move; trained on Kaggle/Colab, exported to ONNX

### Phase 8: Coach v3 (optional)
- [ ] Small fine-tuned commentary model (e.g. Flan-T5-small) turning structured facts into sentences; hosted on Hugging Face Spaces

## Data science skills covered

| Skill | Where |
|---|---|
| Python | FastAPI, python-chess, pipelines, training |
| Statistics | Logistic win-probability, calibration by rating, hypothesis tests (e.g. time pressure vs blunders) |
| SQL | Games / moves / openings schema, analytical queries, window functions |
| Data handling | PGN parsing, mate scores, multi-GB compressed dumps, Parquet |
| Visualisation | Eval graph, dashboards, EDA notebooks |
| ETL | Lichess dumps → features → warehouse, scheduled |
| ML | Rating estimator, blunder-risk model, recommender, clustering |
| DL | Position network (PyTorch → ONNX) |
| NLP | Coach v3 commentary model |

## Free hosting

| Service | Use | Note |
|---|---|---|
| Vercel (Hobby) | Web app | Root Directory = `web` |
| Render (free) | FastAPI | Sleeps after 15 min idle; ~1 min cold start |
| Neon / Supabase | Postgres | Free tiers |
| Kaggle / Colab | Model training | Free GPUs |
| Hugging Face Spaces | Larger models | Free CPU tier with more RAM than Render |
