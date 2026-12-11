import { describe, expect, it } from "vitest";
import { parsePgn } from "./pgn";
import { refineWithGameLine, reviewGame } from "./review";
import type { PositionAnalysis, Score } from "./types";

const cp = (value: number): Score => ({ type: "cp", value });
const mate = (moves: number, winner: "white" | "black"): Score => ({ type: "mate", moves, winner });

function analysis(fen: string, lines: [string, Score][]): PositionAnalysis {
  return {
    fen,
    depth: 14,
    lines: lines.map(([move, score], i) => ({ multipv: i + 1, depth: 14, score, pv: [move] })),
    bestMove: lines[0]?.[0] ?? null,
  };
}

// 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6?? 4. Qxf7#  (Black's 3... Nf6 allows mate)
const game = parsePgn("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");
const f = game.fens;

/** Engine output where position 5 (Black to move) wrongly rates 3... Nf6 as fine. */
const raw: PositionAnalysis[] = [
  analysis(f[0], [["e2e4", cp(30)], ["d2d4", cp(25)]]),
  analysis(f[1], [["e7e5", cp(30)], ["c7c5", cp(35)]]),
  analysis(f[2], [["g1f3", cp(40)], ["d1h5", cp(0)]]),
  analysis(f[3], [["b8c6", cp(0)], ["g8f6", cp(20)]]),
  analysis(f[4], [["f1c4", cp(10)], ["g1f3", cp(5)]]),
  analysis(f[5], [["g8f6", cp(0)], ["d8e7", cp(10)]]), // misses Qxf7#
  analysis(f[6], [["h5f7", mate(1, "white")], ["h5e5", cp(300)]]),
  analysis(f[7], [["", mate(0, "white")]]),
];

describe("refineWithGameLine", () => {
  const refined = refineWithGameLine(game, raw);

  it("re-scores the played move with what the engine saw one move later", () => {
    const nf6 = refined[5]!.lines.find((l) => l.pv[0] === "g8f6")!;
    expect(nf6.score).toEqual(mate(0, "white"));
  });

  it("re-picks the best move once the played move turns out bad", () => {
    expect(refined[5]!.bestMove).toBe("d8e7");
  });

  it("leaves positions without analysis alone", () => {
    const partial = refineWithGameLine(game, [...raw.slice(0, 5), null, null, null]);
    expect(partial[4]).toEqual(raw[4]);
  });
});

describe("reviewGame", () => {
  const review = reviewGame(game, raw, null);

  it("labels the move that allows mate as a blunder, even though the engine first liked it", () => {
    expect(review.moves[5]?.label).toBe("blunder");
  });

  it("counts labels per side and computes accuracy once complete", () => {
    expect(review.counts.b.blunder).toBe(1);
    expect(review.accuracy?.white).toBeGreaterThan(review.accuracy!.black!);
  });

  it("has no accuracy while analysis is incomplete", () => {
    expect(reviewGame(game, [...raw.slice(0, 7), null], null).accuracy).toBeNull();
  });
});
