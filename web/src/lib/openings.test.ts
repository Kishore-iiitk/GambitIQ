import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { epd, findBookMoves, type OpeningBook } from "./openings";
import { parsePgn } from "./pgn";
import { SAMPLE_PGN } from "./sampleGames";

const book: OpeningBook = JSON.parse(
  readFileSync(new URL("../../public/data/openings.json", import.meta.url), "utf8"),
);

describe("epd", () => {
  it("drops the move counters", () => {
    expect(epd("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1")).toBe(
      "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -",
    );
  });
});

describe("findBookMoves (real Lichess opening data)", () => {
  it("finds the Philidor Defence in the Opera Game", () => {
    const { inBook, opening } = findBookMoves(parsePgn(SAMPLE_PGN), book);
    expect(inBook.slice(0, 4)).toEqual([true, true, true, true]); // 1. e4 e5 2. Nf3 d6
    expect(inBook.at(-1)).toBe(false);
    expect(opening?.name).toMatch(/Philidor/);
    expect(opening?.eco).toMatch(/^C4/);
  });

  it("never re-enters the book after leaving it", () => {
    const { inBook } = findBookMoves(parsePgn(SAMPLE_PGN), book);
    const firstOut = inBook.indexOf(false);
    expect(inBook.slice(firstOut).every((b) => !b)).toBe(true);
  });

  it("has no book moves for games from a custom position", () => {
    const game = parsePgn('[SetUp "1"]\n[FEN "8/8/8/8/8/8/p7/K6k b - - 0 40"]\n\n40... Kg2 *');
    expect(findBookMoves(game, book)).toEqual({ inBook: [false], opening: null });
  });

  it("stops at the first move outside the book even if a later position is known", () => {
    const tiny: OpeningBook = { names: [["C20", "King's Pawn Game"]], positions: {} };
    const game = parsePgn("1. e4 e5 2. Nf3 *");
    tiny.positions[epd(game.moves[0].fenAfter)] = 0;
    tiny.positions[epd(game.moves[2].fenAfter)] = -1; // 2. Nf3 is known, but 1... e5 is not
    expect(findBookMoves(game, tiny).inBook).toEqual([true, false, false]);
  });
});
