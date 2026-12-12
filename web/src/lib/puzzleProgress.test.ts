import { describe, expect, it } from "vitest";
import { EMPTY_PROGRESS, markSeen, recordResult, weakestThemes } from "./puzzleProgress";
import type { Puzzle } from "./puzzles";

const puzzle = (id: string, themes: string[], rating = 1500): Puzzle => ({ id, fen: "", moves: [], rating, themes });

describe("puzzle progress", () => {
  it("records a solve: rating, streak and skill themes", () => {
    const { progress, change } = recordResult(EMPTY_PROGRESS, puzzle("a", ["fork", "short", "middlegame"]), true);
    expect(change).toBe(20);
    expect(progress).toMatchObject({ rating: 1520, played: 1, solved: 1, streak: 1, bestStreak: 1, recent: ["a"] });
    expect(progress.themes).toEqual({ fork: { solved: 1, played: 1 } });
  });

  it("resets the streak on a miss but keeps the best", () => {
    let p = recordResult(EMPTY_PROGRESS, puzzle("a", ["pin"]), true).progress;
    p = recordResult(p, puzzle("b", ["pin"]), true).progress;
    p = recordResult(p, puzzle("c", ["pin"]), false).progress;
    expect(p).toMatchObject({ streak: 0, bestStreak: 2, played: 3, solved: 2 });
    expect(p.themes.pin).toEqual({ solved: 2, played: 3 });
  });

  it("remembers skipped puzzles without changing the rating", () => {
    const p = markSeen(EMPTY_PROGRESS, "x");
    expect(p.recent).toEqual(["x"]);
    expect(p.rating).toBe(EMPTY_PROGRESS.rating);
  });

  it("lists the weakest themes among those played often enough", () => {
    let p = EMPTY_PROGRESS;
    for (const [id, ok] of [["1", true], ["2", true], ["3", true]] as const) p = recordResult(p, puzzle(id, ["fork"]), ok).progress;
    for (const [id, ok] of [["4", false], ["5", true], ["6", false]] as const) p = recordResult(p, puzzle(id, ["pin"]), ok).progress;
    p = recordResult(p, puzzle("7", ["skewer"]), false).progress;
    expect(weakestThemes(p).map((w) => w.theme)).toEqual(["pin", "fork"]);
  });
});
