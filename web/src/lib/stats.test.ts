import { describe, expect, it } from "vitest";
import type { GamePoint } from "./api";
import { per100, phaseRates, rollingAverage, savedUrls, scorePercent } from "./stats";

describe("rollingAverage", () => {
  it("averages the last n values, using what exists at the start", () => {
    expect(rollingAverage([80, 90, 70, 100], 3)).toEqual([80, 85, 80, (90 + 70 + 100) / 3]);
  });

  it("skips missing values and stays null when a window has none", () => {
    expect(rollingAverage([null, 60, null, null, null], 2)).toEqual([null, 60, 60, null, null]);
  });
});

describe("rates", () => {
  it("counts per 100 moves", () => {
    expect(per100(3, 60)).toBe(5);
    expect(per100(2, 0)).toBeNull();
  });

  it("turns phase counts into rates", () => {
    const [rates] = phaseRates([
      { phase: "opening", moves: 50, averageAccuracy: 91.2, inaccuracies: 5, mistakes: 2, blunders: 1 },
    ]);
    expect(rates).toEqual({ phase: "opening", moves: 50, averageAccuracy: 91.2, inaccuracy: 10, mistake: 4, blunder: 2 });
  });

  it("scores a draw as half a point", () => {
    expect(scorePercent(2, 1, 4)).toBe(62.5);
    expect(scorePercent(0, 0, 0)).toBeNull();
  });
});

it("collects the source URLs of saved games", () => {
  const game = (sourceUrl: string | null) => ({ sourceUrl }) as GamePoint;
  expect(savedUrls([game("https://lichess.org/a"), game(null), game("https://lichess.org/a")])).toEqual(
    new Set(["https://lichess.org/a"]),
  );
});
