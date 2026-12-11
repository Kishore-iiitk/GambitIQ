import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { parsePgn, PgnError } from "./pgn";
import { SAMPLE_PGN } from "./sampleGames";

describe("parsePgn", () => {
  it("parses the sample game into moves and positions", () => {
    const game = parsePgn(SAMPLE_PGN);
    expect(game.moves).toHaveLength(33);
    expect(game.fens).toHaveLength(34);
    expect(game.headers.White).toBe("Paul Morphy");
    expect(game.moves[0]).toMatchObject({ ply: 1, moveNumber: 1, color: "w", san: "e4", uci: "e2e4" });
    expect(game.moves.at(-1)).toMatchObject({ moveNumber: 17, color: "w", san: "Rd8#" });
    expect(new Chess(game.fens.at(-1)).isCheckmate()).toBe(true);
  });

  it("keeps each move's before/after positions consistent", () => {
    const game = parsePgn(SAMPLE_PGN);
    game.moves.forEach((move, i) => {
      expect(move.fenBefore).toBe(game.fens[i]);
      expect(move.fenAfter).toBe(game.fens[i + 1]);
    });
  });

  it("accepts moves without headers, with clock comments, NAGs and variations", () => {
    const game = parsePgn("1. e4 {[%clk 0:09:58]} e5 (1... c5 2. Nf3) 2. Nf3 $1 Nc6 3. Bb5 a6?! *");
    expect(game.moves.map((m) => m.san)).toEqual(["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]);
  });

  it("records promotions in UCI", () => {
    const game = parsePgn('[SetUp "1"]\n[FEN "8/P7/8/8/8/8/8/K6k w - - 0 1"]\n\n1. a8=Q *');
    expect(game.moves[0].uci).toBe("a7a8q");
  });

  it("supports games starting from a custom position with Black to move", () => {
    const game = parsePgn('[SetUp "1"]\n[FEN "8/8/8/8/8/8/p7/K6k b - - 0 40"]\n\n40... Kg2 *');
    expect(game.moves[0]).toMatchObject({ moveNumber: 40, color: "b" });
  });

  it("takes only the first game when several are pasted", () => {
    const two = `[Event "A"]\n\n1. e4 e5 *\n\n[Event "B"]\n\n1. d4 d5 2. c4 *`;
    expect(parsePgn(two).moves.map((m) => m.san)).toEqual(["e4", "e5"]);
  });

  it("rejects empty and invalid input with a friendly error", () => {
    expect(() => parsePgn("   ")).toThrow(PgnError);
    expect(() => parsePgn("1. e4 e5 2. Ke3")).toThrow(PgnError);
  });
});
