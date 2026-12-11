import { describe, expect, it } from "vitest";
import { favoursWhite, formatScore, winPercent } from "./score";

describe("winPercent", () => {
  it("is 50% for an equal position", () => {
    expect(winPercent({ type: "cp", value: 0 })).toBeCloseTo(50);
  });

  it("is symmetric between the two sides", () => {
    const white = winPercent({ type: "cp", value: 150 });
    const black = winPercent({ type: "cp", value: -150 });
    expect(white + black).toBeCloseTo(100);
    expect(white).toBeGreaterThan(50);
  });

  it("matches the Lichess curve (+1 pawn ≈ 59.1%)", () => {
    expect(winPercent({ type: "cp", value: 100 })).toBeCloseTo(59.1, 1);
  });

  it("caps at ±1000 centipawns", () => {
    expect(winPercent({ type: "cp", value: 5000 })).toBe(winPercent({ type: "cp", value: 1000 }));
  });

  it("treats forced mate as 100% / 0%", () => {
    expect(winPercent({ type: "mate", moves: 4, winner: "white" })).toBe(100);
    expect(winPercent({ type: "mate", moves: 1, winner: "black" })).toBe(0);
  });
});

describe("formatScore", () => {
  it.each([
    [{ type: "cp", value: 35 } as const, "+0.35"],
    [{ type: "cp", value: -120 } as const, "-1.20"],
    [{ type: "cp", value: 0 } as const, "0.00"],
    [{ type: "mate", moves: 3, winner: "white" } as const, "M3"],
    [{ type: "mate", moves: 2, winner: "black" } as const, "-M2"],
    [{ type: "mate", moves: 0, winner: "white" } as const, "1-0"],
  ])("%o → %s", (score, expected) => {
    expect(formatScore(score)).toBe(expected);
  });
});

describe("favoursWhite", () => {
  it("follows the sign / mate winner", () => {
    expect(favoursWhite({ type: "cp", value: -1 })).toBe(false);
    expect(favoursWhite({ type: "mate", moves: 2, winner: "white" })).toBe(true);
  });
});
