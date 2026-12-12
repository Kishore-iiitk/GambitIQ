import { describe, expect, it } from "vitest";
import { moveAccuracy } from "./accuracy";
import { classifyMove, moverWin, type ClassifyInput } from "./classify";
import { parsePgn } from "./pgn";
import { SAMPLE_PGN } from "./sampleGames";
import type { PositionAnalysis, Score } from "./types";

const cp = (value: number): Score => ({ type: "cp", value });
const mate = (moves: number, winner: "white" | "black"): Score => ({ type: "mate", moves, winner });

/** Build an analysis whose lines are [firstMove, score] pairs (best first). */
function analysis(fen: string, lines: [string, Score][], pvTail: string[] = []): PositionAnalysis {
  return {
    fen,
    depth: 14,
    lines: lines.map(([move, score], i) => ({ multipv: i + 1, depth: 14, score, pv: i === 0 ? [move, ...pvTail] : [move] })),
    bestMove: lines[0]?.[0] ?? null,
  };
}

const opening = parsePgn("1. e4 e5 2. Nf3 d6 *");
const [e4, e5] = opening.moves;

function input(over: Partial<ClassifyInput> & Pick<ClassifyInput, "move" | "before" | "after">): ClassifyInput {
  return { previousMove: null, inBook: false, ...over };
}

describe("moverWin / moveAccuracy", () => {
  it("views the score from the mover's side", () => {
    expect(moverWin(cp(100), "w")).toBeCloseTo(59.1, 1);
    expect(moverWin(cp(100), "b")).toBeCloseTo(40.9, 1);
  });

  it("follows the Lichess accuracy curve", () => {
    expect(moveAccuracy(50, 50)).toBe(100);
    expect(moveAccuracy(50, 60)).toBe(100);
    expect(moveAccuracy(60, 50)).toBeCloseTo(45.03, 2);
    expect(moveAccuracy(100, 0)).toBeLessThan(0.01);
  });
});

describe("classifyMove", () => {
  it("labels book moves first", () => {
    const before = analysis(e4.fenBefore, [["d2d4", cp(30)]]);
    const after = analysis(e4.fenAfter, [["e7e5", cp(-200)]]);
    expect(classifyMove(input({ move: e4, before, after, inBook: true })).label).toBe("book");
  });

  it("labels the engine's top move as best", () => {
    const before = analysis(e4.fenBefore, [["e2e4", cp(30)], ["d2d4", cp(25)]]);
    const after = analysis(e4.fenAfter, [["e7e5", cp(30)]]);
    expect(classifyMove(input({ move: e4, before, after })).label).toBe("best");
  });

  it("treats an equally scored alternative line as best", () => {
    const before = analysis(e4.fenBefore, [["d2d4", cp(30)], ["e2e4", cp(30)]]);
    const after = analysis(e4.fenAfter, [["e7e5", cp(28)]]);
    expect(classifyMove(input({ move: e4, before, after })).label).toBe("best");
  });

  it.each([
    [20, "excellent"],
    [-10, "good"],
    [-50, "inaccuracy"],
    [-120, "mistake"],
    [-400, "blunder"],
  ] as const)("White's move to %i cp (best was +0.30) → %s", (afterCp, expected) => {
    const before = analysis(e4.fenBefore, [["d2d4", cp(30)], ["c2c4", cp(28)]]);
    const after = analysis(e4.fenAfter, [["e7e5", cp(afterCp)]]);
    expect(classifyMove(input({ move: e4, before, after })).label).toBe(expected);
  });

  it("scores Black's moves from Black's side", () => {
    const before = analysis(e5.fenBefore, [["c7c5", cp(30)], ["e7e6", cp(35)]]);
    const blunder = analysis(e5.fenAfter, [["g1f3", cp(400)]]);
    const fine = analysis(e5.fenAfter, [["g1f3", cp(25)]]);
    expect(classifyMove(input({ move: e5, previousMove: e4, before, after: blunder })).label).toBe("blunder");
    expect(classifyMove(input({ move: e5, previousMove: e4, before, after: fine })).label).toBe("excellent");
  });

  it("labels the only move that holds as great", () => {
    const before = analysis(e4.fenBefore, [["e2e4", cp(0)], ["d2d4", cp(-300)]]);
    const after = analysis(e4.fenAfter, [["e7e5", cp(0)]]);
    expect(classifyMove(input({ move: e4, before, after })).label).toBe("great");
  });

  it("does not call a recapture great", () => {
    const game = parsePgn("1. e4 d5 2. exd5 Qxd5 *");
    const [, , exd5, qxd5] = game.moves;
    const before = analysis(qxd5.fenBefore, [["d8d5", cp(0)], ["g8f6", cp(300)]]);
    const after = analysis(qxd5.fenAfter, [["b1c3", cp(0)]]);
    expect(classifyMove(input({ move: qxd5, previousMove: exd5, before, after })).label).toBe("best");
  });

  describe("on the Opera Game", () => {
    const game = parsePgn(SAMPLE_PGN);
    const qb8 = game.moves.find((m) => m.san === "Qb8+")!;
    const rd8 = game.moves.find((m) => m.san === "Rd8#")!;

    it("calls the queen sacrifice 16. Qb8+ brilliant", () => {
      const before = analysis(qb8.fenBefore, [["b3b8", mate(2, "white")], ["d1d7", cp(500)]]);
      const after = analysis(qb8.fenAfter, [["d7b8", mate(1, "white")]], ["d1d8"]);
      expect(classifyMove(input({ move: qb8, before, after })).label).toBe("brilliant");
    });

    it("calls mate in one best, not great", () => {
      const before = analysis(rd8.fenBefore, [["d1d8", mate(1, "white")], ["d1d2", cp(-300)]]);
      const after = analysis(rd8.fenAfter, [["", mate(0, "white")]]);
      expect(classifyMove(input({ move: rd8, before, after })).label).toBe("best");
    });

    it("does not call a quiet best move brilliant", () => {
      const nc3 = game.moves.find((m) => m.san === "Nc3")!;
      const before = analysis(nc3.fenBefore, [["b1c3", cp(250)], ["e1g1", cp(240)]]);
      const after = analysis(nc3.fenAfter, [["c7c6", cp(250)]], ["c1g5"]);
      expect(classifyMove(input({ move: nc3, before, after })).label).toBe("best");
    });
  });
});
