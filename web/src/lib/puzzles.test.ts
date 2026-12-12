import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  fromRow,
  isPromotion,
  judge,
  nextRating,
  pickChunk,
  pickPuzzle,
  setup,
  type Puzzle,
  type PuzzleIndex,
  type PuzzleRow,
} from "./puzzles";

const PUZZLES = join(__dirname, "..", "..", "public", "puzzles");
const index = JSON.parse(readFileSync(join(PUZZLES, "index.json"), "utf8")) as PuzzleIndex;
const chunk = (file: string) => (JSON.parse(readFileSync(join(PUZZLES, `${file}.json`), "utf8")) as PuzzleRow[]).map(fromRow);

/** Seeded random numbers, so picks are repeatable. */
function seeded(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

// Black plays ...b6; then either Qd8# or Ra8# mates on the back rank.
const BACK_RANK: Puzzle = {
  id: "test1",
  fen: "6k1/1p3ppp/8/8/8/8/5PPP/R2Q2K1 b - - 0 1",
  moves: ["b7b6", "d1d8"],
  rating: 1200,
  themes: ["mateIn1", "backRankMate"],
};

describe("puzzle play", () => {
  it("reads a stored row", () => {
    const p = fromRow(["test1", BACK_RANK.fen, "b7b6 d1d8", 1200, "mateIn1 backRankMate"]);
    expect(p).toEqual(BACK_RANK);
  });

  it("starts after the opponent's move, with the other side to solve", () => {
    const start = setup(BACK_RANK);
    expect(start.solver).toBe("w");
    expect(start.lastMove).toEqual({ from: "b7", to: "b6" });
  });

  it("accepts the solution, and any other mate on the last move", () => {
    const { fen } = setup(BACK_RANK);
    expect(judge(BACK_RANK, 1, fen, "d1d8")).toMatchObject({ kind: "correct", solved: true });
    expect(judge(BACK_RANK, 1, fen, "a1a8")).toMatchObject({ kind: "correct", solved: true });
  });

  it("rejects other moves, and refuses illegal ones", () => {
    const { fen } = setup(BACK_RANK);
    expect(judge(BACK_RANK, 1, fen, "d1d7").kind).toBe("wrong");
    expect(judge(BACK_RANK, 1, fen, "a1h8").kind).toBe("illegal");
  });

  it("knows a promotion needs a piece chosen", () => {
    expect(isPromotion("8/4P1k1/8/8/8/8/8/4K3 w - - 0 1", "e7", "e8")).toBe(true);
    expect(isPromotion("8/4P1k1/8/8/8/8/8/4K3 w - - 0 1", "e1", "e2")).toBe(false);
  });

  it("can play every puzzle in the set through to the end", () => {
    // 300 puzzles from each rating band: every stored line must be legal and end solved.
    // (The whole set is checked the same way when it is built; this guards the files in the repo.)
    const firsts = index.chunks.filter((c) => c.file.endsWith("-0"));
    expect(firsts).toHaveLength(10);
    let checked = 0;
    for (const c of firsts) {
      for (const p of chunk(c.file).slice(0, 300)) {
        expect(p.rating).toBeGreaterThanOrEqual(1000);
        expect(p.rating).toBeLessThanOrEqual(2000);
        let { fen } = setup(p);
        for (let ply = 1; ply < p.moves.length; ply += 2) {
          const v = judge(p, ply, fen, p.moves[ply]);
          if (v.kind !== "correct") throw new Error(`${p.id}: move ${ply} judged ${v.kind}`);
          if (v.solved) {
            expect(ply).toBeGreaterThanOrEqual(p.moves.length - 2);
            break;
          }
          fen = v.reply!.fen;
        }
        checked++;
      }
    }
    expect(checked).toBe(3_000);
  }, 60_000);
});

describe("choosing puzzles", () => {
  it("describes the whole set in its index", () => {
    expect(index.ratingMin).toBe(1000);
    expect(index.ratingMax).toBe(2000);
    expect(index.chunks.reduce((sum, c) => sum + c.size, 0)).toBe(index.total);
  });

  it("draws from chunks near the target rating", () => {
    const random = seeded(1);
    for (let i = 0; i < 50; i++) {
      const c = pickChunk(index, 1450, null, random)!;
      expect(c.max).toBeGreaterThanOrEqual(1350);
      expect(c.min).toBeLessThanOrEqual(1550);
    }
  });

  it("only draws chunks that have the theme", () => {
    const t = index.themes.indexOf("smotheredMate");
    const random = seeded(2);
    for (let i = 0; i < 50; i++) expect(pickChunk(index, 1500, "smotheredMate", random)!.themes[t]).toBeGreaterThan(0);
    expect(pickChunk(index, 1500, "noSuchTheme", random)).toBeNull();
  });

  it("picks an unseen puzzle of the theme near the rating, widening when needed", () => {
    const puzzles = chunk("1500-0");
    const forks = puzzles.filter((p) => p.themes.includes("fork"));
    const p = pickPuzzle(puzzles, 1550, "fork", new Set(), seeded(3))!;
    expect(p.themes).toContain("fork");
    expect(Math.abs(p.rating - 1550)).toBeLessThanOrEqual(100);
    const allButOne = new Set(forks.slice(1).map((f) => f.id));
    expect(pickPuzzle(puzzles, 1000, "fork", allButOne, seeded(4))?.id).toBe(forks[0].id);
    expect(pickPuzzle(puzzles, 1500, "fork", new Set(forks.map((f) => f.id)))).toBeNull();
  });
});

describe("rating", () => {
  it("moves half the step against an equal puzzle", () => {
    expect(nextRating(1500, 1500, true, 0)).toBe(1520);
    expect(nextRating(1500, 1500, false, 0)).toBe(1480);
  });

  it("gains little for an easy puzzle and loses more for failing it", () => {
    expect(nextRating(1500, 1100, true, 50) - 1500).toBeLessThan(3);
    expect(1500 - nextRating(1500, 1100, false, 50)).toBeGreaterThan(15);
  });

  it("settles down as more puzzles are played", () => {
    expect(nextRating(1500, 1500, true, 100) - 1500).toBeLessThan(nextRating(1500, 1500, true, 0) - 1500);
  });
});
