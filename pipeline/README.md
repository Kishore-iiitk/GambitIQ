# Data pipelines

## Puzzles (`puzzles/build_puzzles.py`)

Builds the puzzle set served by the web app's trainer from the [Lichess puzzle database](https://database.lichess.org/#puzzles) (CC0).

1. **Extract**: stream `lichess_db_puzzle.csv.zst` (about 300 MB compressed, 1 GB unpacked) row by row; it is never unpacked to disk.
2. **Filter**: keep puzzles in the rating range (default 1000–2000) whose rating is well established and that players liked: rating deviation ≤ 90, popularity ≥ 80, at least 500 plays.
3. **Balance**: within each 100-point band, rarest themes first, reserve up to 200 puzzles per theme, then fill to 10,000 at random (seeded, so a rebuild gives the same set).
4. **Load**: write `web/public/puzzles/` (an index with theme counts per file, and files of 1,000 puzzles) and a Parquet copy in `pipeline/data/` for analysis.

Last run (December 2026 database):

| | |
|---|---|
| Puzzles in the database | 6,217,718 |
| Reliable, rated 1000–2000 | 1,859,030 |
| Kept | 100,000 (10,000 per band) |
| Themes | 73 |
| Output | 100 files, 14.5 MB (about 50 KB each compressed) |

To widen the range later, run with e.g. `--min-rating 600 --max-rating 2600`; the trainer reads the range from the index. Then run `npm run check:puzzles` in `web/` to play every puzzle through.

```bash
cd pipeline
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # .venv/bin/pip on macOS / Linux
curl -LO --output-dir data https://database.lichess.org/lichess_db_puzzle.csv.zst
.venv/Scripts/python puzzles/build_puzzles.py
```

`data/` is not committed.
