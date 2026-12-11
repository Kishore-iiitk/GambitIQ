# Calibrating GambitIQ's accuracy against Chess.com

**Question:** GambitIQ shows an accuracy score for each player. Players compare it with the number Chess.com gives for the same game. How far apart are they, and can a small model close the gap?

Chess.com's method (CAPS2) is not published, but its public API returns Chess.com's accuracy for almost every game. That gives labelled data: the same game, Chess.com's score, and GambitIQ's analysis.

## Method

1. **Collect** ([collect_games.py](collect_games.py)): rated blitz and rapid games from Chess.com with Chess.com's accuracy for both players. Chess.com has no endpoint that lists ordinary players, so the script walks from player to opponent, steering towards the rating band that has the fewest games. Games between players more than 300 points apart, very short games (< 20 plies) and very long ones (> 160 plies) are skipped.
2. **Analyse** ([web/scripts/analyse-games.mts](../../web/scripts/analyse-games.mts)): every game goes through the web app's own code (the same Stockfish 19 lite build, depth 14, top 3 lines, game-line correction, labels and accuracy), so the comparison is with exactly what a user sees.
3. **Fit** ([fit.py](fit.py)):
   - Re-implement the current accuracy in Python and check it matches the app to within 1e-6 (parity).
   - Measure the current error against Chess.com.
   - Fit candidate models and score them with 5-fold cross-validation, grouped by game so both players of a game are always in the same fold.

## Results

In progress: 299 games collected, 104 analysed so far.

A first pass on 41 games (5-fold cross-validated) already shows the direction:

| Model | Mean absolute error vs Chess.com | Within 5 points | Correlation |
|---|---|---|---|
| Current (Lichess method) | 7.0 | 56% | 0.69 |
| Linear rescale of current | 6.7 | 51% | 0.65 |
| Power mean (tuned win% curve, penalty, averaging) | 4.5 | 66% | 0.87 |
| Power mean + rating | 4.5 | 62% | 0.87 |

Final numbers, figures and the chosen parameters will be added when the analysis completes.

## Reproduce

```bash
cd research
python -m venv .venv && .venv/Scripts/activate      # macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
cd accuracy-calibration
python collect_games.py --out data/games.jsonl --per-band 50

cd ../../web    # analysis, 6 processes in parallel (about 2 hours on 8 cores)
for i in 0 1 2 3 4 5; do
  npx tsx scripts/analyse-games.mts --in ../research/accuracy-calibration/data/games.jsonl \
    --out ../research/accuracy-calibration/data/analysed-$i.jsonl --shard $i --shards 6 &
done; wait

cd ../research/accuracy-calibration
python fit.py     # writes results.json and figures/
```

The raw data (`data/`) is not committed; the scripts regenerate it. Chess.com's game data comes from its [public API](https://www.chess.com/news/view/published-data-api).
