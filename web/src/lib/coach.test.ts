import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import type { MoveLabel } from "./classify";
import { coachNotes, coachReport } from "./coach";
import { toGameMove } from "./pgn";
import type { GameMove, PositionAnalysis, Score } from "./types";

function move(fen: string, uci: string): GameMove {
  const m = new Chess(fen).move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  return toGameMove(m, 1);
}

const cp = (value: number): Score => ({ type: "cp", value });
const mate = (moves: number, winner: "white" | "black"): Score => ({ type: "mate", moves, winner });

function analysis(fen: string, pv: string[], score: Score = cp(0)): PositionAnalysis {
  return { fen, depth: 14, lines: [{ multipv: 1, depth: 14, score, pv }], bestMove: pv[0] ?? null };
}

function notes(m: GameMove, label: MoveLabel, best: string[], reply: string[], scores: [Score, Score] = [cp(0), cp(0)], previousMove: GameMove | null = null) {
  return coachNotes({
    move: m,
    previousMove,
    label,
    before: analysis(m.fenBefore, best, scores[0]),
    after: analysis(m.fenAfter, reply, scores[1]),
  });
}

describe("coachNotes", () => {
  it("names the piece a blunder leaves undefended", () => {
    const m = move("4k3/8/8/4n3/8/8/8/4K1R1 b - - 0 1", "e5g4");
    expect(notes(m, "blunder", ["e8d7"], ["g1g4"])).toEqual([
      "This leaves the knight on g4 undefended: White takes it with Rxg4.",
      "Best was Kd7.",
    ]);
  });

  it("explains a fork the opponent gets", () => {
    const m = move("r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1", "h7h6");
    expect(notes(m, "blunder", ["a8c8"], ["d5c7", "e8d7", "c7a8"])).toEqual([
      "White answers Nc7+, forking the king and the rook, and wins a rook.",
      "Best was Rc8.",
    ]);
  });

  it("praises a fork that wins material", () => {
    const m = move("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "d5c7");
    expect(notes(m, "best", ["d5c7"], ["e8d7", "c7a8"])).toEqual(["Forking the king and the rook, winning a rook."]);
  });

  it("does not credit a fork when the material comes from the capture itself", () => {
    // Bxd7+ takes a rook and checks with the queen on e6 in line, but Nxd7 just recaptures.
    const m = move("1n2k3/3r4/4q3/1B6/8/8/8/3R3K w - - 0 1", "b5d7");
    const result = notes(m, "best", ["b5d7"], ["b8d7", "h1g1"]);
    expect(result.join(" ")).not.toMatch(/fork/i);
  });

  it("stays quiet about material when the mover is being mated", () => {
    // Nxa2 wins a pawn, but Rd8 mates either way.
    const m = move("6k1/5ppp/8/8/8/2n5/P7/3R2K1 b - - 0 1", "c3a2");
    expect(notes(m, "best", ["c3a2"], ["d1d8"], [mate(1, "white"), mate(1, "white")])).toEqual([]);
  });

  it("says both rooks when a fork hits two rooks", () => {
    const m = move("r3r1k1/8/8/3N4/8/8/8/6K1 w - - 0 1", "d5c7");
    expect(notes(m, "best", ["d5c7"], ["e8e7", "c7a8"])).toEqual(["Forking both rooks, winning a rook."]);
  });

  it("points out a missed mate", () => {
    const m = move("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "g1f2");
    expect(notes(m, "mistake", ["a1a8"], ["g8f8"], [mate(1, "white"), cp(500)])).toEqual(["Missed mate in 1: 1. Ra8#."]);
  });

  it("warns when a move allows mate", () => {
    const m = move("6k1/1p3ppp/2P5/8/8/8/8/1R4K1 b - - 0 1", "b7c6");
    expect(notes(m, "blunder", ["h7h6"], ["b1b8"], [cp(100), mate(1, "white")])).toEqual([
      "This allows mate in 1: 2. Rb8#.",
      "Best was h6.",
    ]);
  });

  it("names a back-rank checkmate", () => {
    const m = move("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "a1a8");
    expect(notes(m, "best", ["a1a8"], [], [mate(1, "white"), mate(0, "white")])).toEqual([
      "Checkmate on the back rank: the king is shut in by its own pieces.",
    ]);
  });

  it("does not call a recapture winning a piece", () => {
    const previous = move("4k3/8/8/2b5/3N4/4P3/8/4K3 b - - 0 1", "c5d4");
    const m = move(previous.fenAfter, "e3d4");
    expect(notes(m, "best", ["e3d4"], ["e8d7"], [cp(0), cp(0)], previous)).toEqual([]);
  });

  it("names the strongest reply to a mistake when no material is won", () => {
    const m = move("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "f2f3");
    expect(notes(m, "mistake", ["e2e4"], ["e7e5"])).toEqual(["Black's strongest reply is e5.", "Best was e4."]);
  });

  it("says nothing about a quiet book move", () => {
    const m = move("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", "e2e4");
    expect(notes(m, "book", ["e2e4"], ["e7e5"])).toEqual([]);
  });
});

describe("coachReport themes", () => {
  function report(m: GameMove, label: MoveLabel, best: string[], reply: string[], scores: [Score, Score] = [cp(0), cp(0)]) {
    return coachReport({ move: m, previousMove: null, label, before: analysis(m.fenBefore, best, scores[0]), after: analysis(m.fenAfter, reply, scores[1]) });
  }

  it("offers fork puzzles after walking into a fork", () => {
    const m = move("r3k3/7p/8/3N4/8/8/8/4K3 b - - 0 1", "h7h6");
    expect(report(m, "blunder", ["a8c8"], ["d5c7", "e8d7", "c7a8"]).themes).toEqual(["fork"]);
  });

  it("offers hanging-piece puzzles after leaving a piece undefended", () => {
    const m = move("4k3/8/8/4n3/8/8/8/4K1R1 b - - 0 1", "e5g4");
    expect(report(m, "blunder", ["e8d7"], ["g1g4"]).themes).toEqual(["hangingPiece"]);
  });

  it("offers mate puzzles for a missed or allowed mate", () => {
    const missed = move("6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1", "g1f2");
    expect(report(missed, "mistake", ["a1a8"], ["g8f8"], [mate(1, "white"), cp(500)]).themes).toEqual(["mateIn1"]);
    const allowed = move("6k1/1p3ppp/2P5/8/8/8/8/1R4K1 b - - 0 1", "b7c6");
    expect(report(allowed, "blunder", ["h7h6"], ["b1b8"], [cp(100), mate(1, "white")]).themes).toEqual(["mateIn1"]);
  });

  it("offers nothing for a good move", () => {
    const m = move("r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1", "d5c7");
    expect(report(m, "best", ["d5c7"], ["e8d7", "c7a8"]).themes).toEqual([]);
  });
});
