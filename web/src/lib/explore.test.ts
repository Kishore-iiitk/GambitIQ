import { describe, expect, it } from "vitest";
import { exploreReducer, initialExplore, playMove, shownFen, shownMoves, uciToInput, type ExploreAction, type ExploreState } from "./explore";
import { parsePgn } from "./pgn";

const game = parsePgn("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *");
const run = (actions: ExploreAction[], from: ExploreState = initialExplore) =>
  actions.reduce((s, a) => exploreReducer(s, a, game.moves), from);
const play = (fen: string, from: string, to: string): ExploreAction => ({ type: "play", move: playMove(fen, { from, to })! });

describe("playMove", () => {
  it("plays legal moves and numbers them like the game", () => {
    const m = playMove(game.fens[2], { from: "g1", to: "f3" })!;
    expect(m).toMatchObject({ san: "Nf3", uci: "g1f3", ply: 3, moveNumber: 2, color: "w", fenBefore: game.fens[2] });
    expect(m.fenAfter).toBe(game.fens[3]);
    expect(playMove(game.fens[1], { from: "e5", to: "e4" })).toBeNull();
    expect(playMove(game.fens[1], { from: "e7", to: "e4" })).toBeNull();
  });

  it("promotes to a queen unless told otherwise", () => {
    const fen = "8/4P1k1/8/8/8/8/6K1/8 w - - 0 50";
    expect(playMove(fen, { from: "e7", to: "e8" })).toMatchObject({ san: "e8=Q", uci: "e7e8q", ply: 99 });
    expect(playMove(fen, uciToInput("e7e8n"))?.san).toBe("e8=N+");
  });
});

describe("exploreReducer", () => {
  it("follows the game when the game's move is played", () => {
    const s = run([{ type: "goto", ply: 2 }, play(game.fens[2], "g1", "f3")]);
    expect(s).toEqual({ ply: 3, variation: null, index: 0 });
  });

  it("starts a side line for any other move and steps through it", () => {
    let s = run([{ type: "goto", ply: 2 }, play(game.fens[2], "f1", "c4")]);
    expect(s.ply).toBe(2);
    expect(s.variation?.moves.map((m) => m.san)).toEqual(["Bc4"]);
    expect(shownMoves(s, game.moves).last?.san).toBe("Bc4");
    expect(shownMoves(s, game.moves).previous?.san).toBe("e5");

    s = run([play(shownFen(s, game.fens), "g8", "f6"), play(shownFen(run([play(shownFen(s, game.fens), "g8", "f6")], s), game.fens), "d2", "d3")], s);
    expect(s.variation?.moves.map((m) => m.san)).toEqual(["Bc4", "Nf6", "d3"]);
    expect(s.index).toBe(3);

    s = run([{ type: "back" }, { type: "back" }], s);
    expect(s.index).toBe(1);
    expect(shownFen(s, game.fens)).toBe(s.variation!.moves[0].fenAfter);

    // Replaying the same move moves forward; a different move replaces the rest of the line.
    s = run([play(shownFen(s, game.fens), "g8", "f6")], s);
    expect(s.index).toBe(2);
    expect(s.variation?.moves).toHaveLength(3);
    s = run([{ type: "back" }, play(shownFen(run([{ type: "back" }], s), game.fens), "f8", "c5")], s);
    expect(s.variation?.moves.map((m) => m.san)).toEqual(["Bc4", "Bc5"]);

    s = run([{ type: "forward" }, { type: "forward" }], s);
    expect(s.index).toBe(2);
  });

  it("leaves the side line when going back past its start, jumping or exiting", () => {
    const inLine = run([{ type: "goto", ply: 2 }, play(game.fens[2], "f1", "c4")]);
    expect(run([{ type: "back" }], inLine)).toMatchObject({ ply: 2, index: 0 });
    expect(run([{ type: "back" }, { type: "back" }], inLine)).toEqual({ ply: 1, variation: null, index: 0 });
    expect(run([{ type: "exit" }], inLine)).toEqual({ ply: 2, variation: null, index: 0 });
    expect(run([{ type: "goto", ply: 99 }], inLine)).toEqual({ ply: 6, variation: null, index: 0 });
  });

  it("jumps to any move of the side line", () => {
    const s = run([{ type: "goto", ply: 2 }, play(game.fens[2], "f1", "c4")]);
    expect(run([{ type: "seek", index: 0 }], s).index).toBe(0);
    expect(run([{ type: "seek", index: 9 }], s).index).toBe(1);
    expect(run([{ type: "seek", index: 1 }], initialExplore)).toBe(initialExplore);
  });

  it("re-enters a side line with forward from its start", () => {
    const s = run([{ type: "goto", ply: 2 }, play(game.fens[2], "f1", "c4"), { type: "back" }, { type: "forward" }]);
    expect(s.index).toBe(1);
  });
});
