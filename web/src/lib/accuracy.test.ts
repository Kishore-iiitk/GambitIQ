import { describe, expect, it } from "vitest";
import { gameAccuracy, moveAccuracy } from "./accuracy";
// Two real Chess.com games with accuracies computed by the Python model that was fitted
// (research/accuracy-calibration/fit.py): the TypeScript port must reproduce them.
import reference from "./accuracy.reference.json";

describe("moveAccuracy", () => {
  it("gives 100 to moves that lose nothing and falls with the winning chance lost", () => {
    expect(moveAccuracy(50, 50)).toBe(100);
    expect(moveAccuracy(55, 70)).toBe(100);
    expect(moveAccuracy(100, 100)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(45.029621, 5);
    expect(moveAccuracy(97.5, 60)).toBeCloseTo(2.316218, 5);
    expect(moveAccuracy(50, 0)).toBeCloseTo(0.589894, 5);
  });
});

describe("gameAccuracy", () => {
  it("matches the fitted Python model on real games", () => {
    for (const game of reference) {
      const { white, black } = gameAccuracy(game.whiteWins, game.firstMover as "w" | "b");
      expect(white).toBeCloseTo(game.white, 9);
      expect(black).toBeCloseTo(game.black, 9);
    }
  });

  it("is 100 for both players when nothing changes", () => {
    const { white, black } = gameAccuracy(Array(41).fill(50), "w");
    expect(white).toBeCloseTo(100);
    expect(black).toBeCloseTo(100);
  });

  it("punishes the player who blunders", () => {
    // 40 moves, White drops from 50% to 20% on move 21 (index 20 → 21).
    const wins = Array.from({ length: 41 }, (_, i) => (i <= 20 ? 50 : 20));
    const { white, black } = gameAccuracy(wins, "w");
    expect(black).toBeCloseTo(100);
    // One blunder in 20 otherwise perfect moves costs about 9 points.
    expect(white!).toBeCloseTo(91.18, 1);
    // A second blunder lowers it further.
    const twice = Array.from({ length: 41 }, (_, i) => (i <= 10 ? 50 : i <= 20 ? 20 : 5));
    expect(gameAccuracy(twice, "w").white!).toBeCloseTo(85.08, 1);
  });

  it("attributes moves correctly when Black moves first", () => {
    // Black's first move drops Black from 50% to 20% (White's chance rises to 80%).
    const { white, black } = gameAccuracy([50, 80, 80, 80], "b");
    expect(white).toBeCloseTo(100);
    expect(black!).toBeLessThan(90);
  });

  it("returns nulls when there are no moves", () => {
    expect(gameAccuracy([50], "w")).toEqual({ white: null, black: null });
  });
});
