"""Build the puzzle set the web app's trainer serves.

Reads the Lichess puzzle database (https://database.lichess.org/#puzzles, CC0), keeps well-tested
puzzles in a rating range, balances themes within each 100-point rating band, and writes:

* ``web/public/puzzles/index.json``: the theme list and, per chunk, its rating band and theme counts
* ``web/public/puzzles/<band>-<n>.json``: chunks of puzzles, ``[id, fen, moves, rating, themes]``
* a Parquet file with every selected column, for analysis

The web app reads the chunks as static files, so the trainer needs neither the API nor the database.

Usage (from ``pipeline/``)::

    .venv/Scripts/python puzzles/build_puzzles.py
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
import shutil
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

import zstandard

HERE = Path(__file__).resolve().parent
PIPELINE = HERE.parent
REPO = PIPELINE.parent


@dataclass(frozen=True)
class Puzzle:
    id: str
    fen: str
    moves: str
    rating: int
    rd: int
    popularity: int
    plays: int
    themes: tuple[str, ...]
    game_url: str
    opening: str


def read_puzzles(path: Path):
    """Stream rows out of the compressed CSV without unpacking it to disk (it is ~1 GB unpacked)."""
    with path.open("rb") as raw:
        reader = zstandard.ZstdDecompressor().stream_reader(raw)
        text = io.TextIOWrapper(reader, encoding="utf-8", newline="")
        for row in csv.DictReader(text):
            yield Puzzle(
                id=row["PuzzleId"],
                fen=row["FEN"],
                moves=row["Moves"],
                rating=int(row["Rating"]),
                rd=int(row["RatingDeviation"]),
                popularity=int(row["Popularity"]),
                plays=int(row["NbPlays"]),
                themes=tuple(row["Themes"].split()),
                game_url=row["GameUrl"],
                opening=row.get("OpeningTags", ""),
            )


def is_reliable(p: Puzzle, args: argparse.Namespace) -> bool:
    """Played often enough for its rating to be trusted, and liked by the players who solved it."""
    return (
        args.min_rating <= p.rating <= args.max_rating
        and p.rd <= args.max_rd
        and p.popularity >= args.min_popularity
        and p.plays >= args.min_plays
    )


def band_of(rating: int, args: argparse.Namespace) -> int:
    """Lower edge of the puzzle's 100-point band; the top rating joins the band below it."""
    top = args.max_rating - 100
    return min(args.min_rating + (rating - args.min_rating) // 100 * 100, top)


def balance(candidates: list[Puzzle], size: int, quota: int, rng: random.Random) -> list[Puzzle]:
    """
    Pick up to ``size`` puzzles, rarest themes first: every theme gets up to ``quota`` puzzles
    before the rest is filled at random, so rare motifs are not crowded out by common ones.
    """
    rng.shuffle(candidates)
    frequency = Counter(t for p in candidates for t in p.themes)
    chosen: dict[str, Puzzle] = {}
    have: Counter[str] = Counter()
    for theme, _ in sorted(frequency.items(), key=lambda kv: kv[1]):
        for p in candidates:
            if have[theme] >= quota or len(chosen) >= size:
                break
            if theme in p.themes and p.id not in chosen:
                chosen[p.id] = p
                have.update(p.themes)
    for p in candidates:
        if len(chosen) >= size:
            break
        chosen.setdefault(p.id, p)
    picked = list(chosen.values())
    rng.shuffle(picked)
    return picked


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--src", type=Path, default=PIPELINE / "data" / "lichess_db_puzzle.csv.zst")
    parser.add_argument("--out", type=Path, default=REPO / "web" / "public" / "puzzles")
    parser.add_argument("--parquet", type=Path, default=PIPELINE / "data" / "puzzles.parquet")
    parser.add_argument("--min-rating", type=int, default=1000)
    parser.add_argument("--max-rating", type=int, default=2000)
    parser.add_argument("--max-rd", type=int, default=90, help="highest rating deviation (lower = rating better known)")
    parser.add_argument("--min-popularity", type=int, default=80, help="Lichess popularity, -100 to 100")
    parser.add_argument("--min-plays", type=int, default=500)
    parser.add_argument("--per-band", type=int, default=10_000, help="puzzles kept per 100-point band")
    parser.add_argument("--quota", type=int, default=200, help="puzzles reserved per theme in each band")
    parser.add_argument("--chunk", type=int, default=1_000, help="puzzles per JSON file")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    bands: dict[int, list[Puzzle]] = defaultdict(list)
    total = 0
    for p in read_puzzles(args.src):
        total += 1
        if is_reliable(p, args):
            bands[band_of(p.rating, args)].append(p)
    reliable = sum(len(v) for v in bands.values())
    print(f"read {total:,} puzzles; {reliable:,} reliable in {args.min_rating}-{args.max_rating}")

    rng = random.Random(args.seed)
    selected = {band: balance(bands[band], args.per_band, args.quota, rng) for band in sorted(bands)}

    themes = sorted({t for picked in selected.values() for p in picked for t in p.themes})
    theme_index = {t: i for i, t in enumerate(themes)}

    if args.out.exists():
        shutil.rmtree(args.out)
    args.out.mkdir(parents=True)
    chunks = []
    for band, picked in selected.items():
        for n, start in enumerate(range(0, len(picked), args.chunk)):
            part = picked[start : start + args.chunk]
            name = f"{band}-{n}"
            rows = [[p.id, p.fen, p.moves, p.rating, " ".join(p.themes)] for p in part]
            (args.out / f"{name}.json").write_text(json.dumps(rows, separators=(",", ":")), encoding="utf-8")
            counts = [0] * len(themes)
            for p in part:
                for t in p.themes:
                    counts[theme_index[t]] += 1
            chunks.append({"file": name, "min": band, "max": band + 99 if band + 100 < args.max_rating else args.max_rating,
                           "size": len(part), "themes": counts})
        print(f"  {band}: {len(bands[band]):>7,} reliable -> {len(picked):>6,} kept")

    index = {
        "source": "Lichess puzzle database (CC0), https://database.lichess.org/#puzzles",
        "ratingMin": args.min_rating,
        "ratingMax": args.max_rating,
        "total": sum(c["size"] for c in chunks),
        "themes": themes,
        "chunks": chunks,
    }
    (args.out / "index.json").write_text(json.dumps(index, separators=(",", ":")), encoding="utf-8")

    import pandas as pd  # only needed for the analysis copy

    frame = pd.DataFrame([p.__dict__ for picked in selected.values() for p in picked])
    frame["themes"] = frame["themes"].map(" ".join)
    args.parquet.parent.mkdir(parents=True, exist_ok=True)
    frame.to_parquet(args.parquet, index=False)

    size = sum(f.stat().st_size for f in args.out.iterdir())
    print(f"wrote {index['total']:,} puzzles in {len(chunks)} files ({size / 1e6:.1f} MB) to {args.out}")
    print(f"wrote {args.parquet}")


if __name__ == "__main__":
    main()
