import { describe, expect, it } from "vitest";
import { formatSanLine, pvToSan } from "./san";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const AFTER_E4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";

describe("pvToSan / formatSanLine", () => {
  it("numbers a line that starts with White", () => {
    expect(formatSanLine(pvToSan(START, ["e2e4", "e7e5", "g1f3"]))).toBe("1. e4 e5 2. Nf3");
  });

  it("uses '...' when the line starts with Black", () => {
    expect(formatSanLine(pvToSan(AFTER_E4, ["c7c5", "g1f3"]))).toBe("1... c5 2. Nf3");
  });

  it("stops at an illegal move instead of throwing", () => {
    expect(pvToSan(START, ["e2e4", "e2e4"]).map((m) => m.san)).toEqual(["e4"]);
  });

  it("respects the move limit", () => {
    expect(pvToSan(START, ["e2e4", "e7e5", "g1f3", "b8c6"], 2)).toHaveLength(2);
  });
});
