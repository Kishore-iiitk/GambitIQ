import { describe, expect, it } from "vitest";
import { gameAccuracy } from "./accuracy";

describe("gameAccuracy", () => {
  it("is 100 for both players when nothing changes", () => {
    const { white, black } = gameAccuracy(Array(41).fill(50), "w");
    expect(white).toBeCloseTo(100);
    expect(black).toBeCloseTo(100);
  });

  it("punishes the player who blunders", () => {
    // 40 moves, White drops from 50% to 20% on move 21 (index 20 → 21).
    const wins = Array.from({ length: 41 }, (_, i) => (i <= 20 ? 50 : 20));
    const { white, black } = gameAccuracy(wins, "w");
    expect(white).not.toBeNull();
    expect(black).toBeCloseTo(100);
    expect(white!).toBeLessThan(90);
    expect(white!).toBeGreaterThan(0);
  });

  it("attributes moves correctly when Black moves first", () => {
    // Black's first move drops Black from 50% to 20% (White's chance rises to 80%).
    const wins = [50, 80, 80, 80];
    const { white, black } = gameAccuracy(wins, "b");
    expect(white).toBeCloseTo(100);
    expect(black!).toBeLessThan(90);
  });

  it("returns nulls when there are no moves", () => {
    expect(gameAccuracy([50], "w")).toEqual({ white: null, black: null });
  });
});
