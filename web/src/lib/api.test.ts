import { describe, expect, it } from "vitest";
import { buildReviewPayload } from "./api";
import { parsePgn } from "./pgn";
import { reviewGame } from "./review";
import type { PositionAnalysis } from "./types";

const game = parsePgn("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");

const longPv = Array.from({ length: 30 }, () => "e2e4");
const results: PositionAnalysis[] = game.fens.map((fen, i) => ({
  fen,
  depth: 14,
  lines: [{ multipv: 1, depth: 14, score: { type: "cp", value: 20 }, pv: i < 7 ? [game.moves[i].uci, ...longPv] : [] }],
  bestMove: i < 7 ? game.moves[i].uci : null,
}));

describe("buildReviewPayload", () => {
  it("packs a complete review for the API, trimming long engine lines", () => {
    const review = reviewGame(game, results, null);
    const payload = buildReviewPayload(game, results, review, 14, { source: "lichess", url: "https://lichess.org/abc" });

    expect(payload.pgn).toBe(game.pgn);
    expect(payload.source).toBe("lichess");
    expect(payload.sourceUrl).toBe("https://lichess.org/abc");
    expect(payload.engine).toBe("stockfish-19-lite");
    expect(payload.analysis).toHaveLength(8);
    expect(payload.moves).toHaveLength(7);
    expect(payload.analysis[0].lines[0].pv).toHaveLength(20);
    expect(results[0].lines[0].pv).toHaveLength(31); // input untouched
  });

  it("refuses an incomplete review", () => {
    const partial = [...results.slice(0, 7), null];
    expect(() => buildReviewPayload(game, partial, reviewGame(game, partial, null), 14, { source: "paste" })).toThrow();
  });
});
