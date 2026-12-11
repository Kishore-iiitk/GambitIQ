import { describe, expect, it } from "vitest";
import { parseInfoLine, sideToMoveFromFen, toWhitePov } from "./uci";

describe("parseInfoLine", () => {
  const line =
    "info depth 14 seldepth 20 multipv 2 score cp -35 nodes 120000 nps 800000 hashfull 10 time 150 pv e7e5 g1f3 b8c6";

  it("reads depth, multipv, score and pv (White to move keeps the sign)", () => {
    expect(parseInfoLine(line, "w")).toEqual({
      depth: 14,
      multipv: 2,
      bound: false,
      pv: ["e7e5", "g1f3", "b8c6"],
      score: { type: "cp", value: -35 },
    });
  });

  it("flips the score to White's view when Black is to move", () => {
    expect(parseInfoLine(line, "b")?.score).toEqual({ type: "cp", value: 35 });
  });

  it("does not confuse seldepth with depth", () => {
    expect(parseInfoLine(line, "w")?.depth).toBe(14);
  });

  it("flags aspiration-window bounds", () => {
    expect(parseInfoLine("info depth 10 score cp 50 lowerbound pv e2e4", "w")?.bound).toBe(true);
  });

  it("parses the engine's output for an already-mated position", () => {
    // Fool's mate: White to move and mated. Stockfish prints this with no multipv field.
    expect(parseInfoLine("info depth 0 score mate 0", "w")).toMatchObject({
      multipv: 1,
      score: { type: "mate", moves: 0, winner: "black" },
    });
  });

  it("ignores lines without a score", () => {
    expect(parseInfoLine("info depth 5 currmove e2e4 currmovenumber 1", "w")).toBeNull();
    expect(parseInfoLine("bestmove e2e4 ponder e7e5", "w")).toBeNull();
  });
});

describe("toWhitePov", () => {
  it("mate for the side to move", () => {
    expect(toWhitePov("mate", 3, "b")).toEqual({ type: "mate", moves: 3, winner: "black" });
  });

  it("side to move getting mated", () => {
    expect(toWhitePov("mate", -2, "b")).toEqual({ type: "mate", moves: 2, winner: "white" });
  });

  it("never returns negative zero", () => {
    const score = toWhitePov("cp", 0, "b");
    expect(score.type === "cp" && Object.is(score.value, -0)).toBe(false);
  });
});

describe("sideToMoveFromFen", () => {
  it("reads the active colour", () => {
    expect(sideToMoveFromFen("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")).toBe("b");
    expect(sideToMoveFromFen("8/8/8/8/8/8/8/K6k w - - 0 1")).toBe("w");
  });
});
