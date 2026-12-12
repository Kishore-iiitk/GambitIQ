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

299 rated games (blitz and rapid, about 50 per rating band from under 700 to 2300+), 598 player scores. The Python re-implementation matches the app's accuracy to within 1e-13.

All errors are in accuracy points against Chess.com, measured on held-out games (5-fold cross-validation, grouped by game):

| Model | Mean abs. error | RMSE | Bias | Correlation | Within 5 points |
|---|---|---|---|---|---|
| Current app (Lichess method) | 6.95 | 9.95 | +1.89 | 0.747 | 49% |
| Linear rescale of current | 6.36 | 8.76 | -0.04 | 0.738 | 52% |
| **Power mean (chosen)** | 3.62 | 4.83 | -0.06 | 0.929 | 74% |
| Power mean + player rating | 3.65 | 4.86 | -0.08 | 0.928 | 76% |

![GambitIQ vs Chess.com accuracy, before and after](figures/accuracy-vs-chesscom.png)

**The model.** Three parameters, each with a plain meaning:

1. **Winning-chance curve:** `win′ = 100 / (1 + e^(−s · cp))` with s = 0.002845. This is gentler than Lichess's 0.00368, so a given advantage counts as a smaller winning chance.
2. **Per-move accuracy:** `100 · e^(−k · loss′)`, where loss′ is the winning chance given away on that curve, with k = 0.1027.
3. **Game accuracy:** the power mean of the player's move accuracies with exponent q = 0.2711, between an ordinary average (q = 1) and a geometric mean (q = 0). One blunder pulls the score down more than an average would, but less than a harmonic mean.

The app ships s = 0.002845, k = 0.1027, q = 0.2711. Rounded this way, the parameters give the same error as the full-precision fit.

**Findings**

- The Lichess formula was off by 7 points on average and scored players about 2 points too high, with large misses (up to 50 points) in games decided by blunders. Rescaling it linearly barely helps (6.4), so the gap comes from how moves are scored and averaged, not from an offset.
- The calibrated model roughly halves the error in every rating band and in both time controls, and removes the bias.
- Adding player rating (letting k vary with rating) does not help, so the model needs nothing but the moves. That matters because pasted games often have no ratings.
- The error is largest for players under 700. Their games swing wildly, so small differences between our depth-14 analysis and Chess.com's deeper server analysis matter more.

| Rating | Players | Current | Calibrated |
|---|---|---|---|
| 0-700 | 101 | 9.36 | 5.22 |
| 700-1100 | 96 | 7.96 | 3.67 |
| 1100-1500 | 104 | 7.16 | 3.65 |
| 1500-1900 | 100 | 6.4 | 3.27 |
| 1900-2300 | 97 | 6.29 | 2.91 |
| 2300-4000 | 100 | 4.51 | 2.96 |

| Time control | Players | Current | Calibrated |
|---|---|---|---|
| blitz | 322 | 6.81 | 3.53 |
| rapid | 276 | 7.11 | 3.72 |

![Error by player rating](figures/error-by-rating.png)

**Limits.** Chess.com's method is not public and it analyses deeper than a browser can, so an exact match is not possible. The fit uses blitz and rapid games only. In-sample error (3.46) is close to the cross-validated error (3.62), so the 3-parameter model is not overfitting.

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
