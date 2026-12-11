import { Chess, type Square } from "chess.js";
import { toGameMove } from "./pgn";
import type { GameMove } from "./types";

export interface MoveInput {
  from: string;
  to: string;
  /** Piece to promote to (q, r, b, n). Pawns reaching the last rank become queens if omitted. */
  promotion?: string;
}

/** Ply number (1-based) of the move about to be played in `fen`. */
function nextPly(fen: string): number {
  const [, turn, , , , fullmove] = fen.split(" ");
  return (Number(fullmove) - 1) * 2 + (turn === "b" ? 2 : 1);
}

/** Play a move from `fen`; returns null if it is illegal. */
export function playMove(fen: string, { from, to, promotion }: MoveInput): GameMove | null {
  const chess = new Chess(fen);
  const isPromotion = chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && m.promotion);
  try {
    const move = chess.move({ from, to, ...(isPromotion && { promotion: promotion ?? "q" }) });
    return toGameMove(move, nextPly(fen));
  } catch {
    return null;
  }
}

/** Parse a UCI move such as "e7e8q". */
export function uciToInput(uci: string): MoveInput {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), ...(uci.length > 4 && { promotion: uci[4] }) };
}

/**
 * Where the user is: a position in the game (`ply`), optionally inside a side line they are
 * exploring from that position. `index` counts how many side-line moves are shown (0 = none).
 */
export interface ExploreState {
  ply: number;
  variation: { startPly: number; moves: GameMove[] } | null;
  index: number;
}

export type ExploreAction =
  | { type: "goto"; ply: number }
  | { type: "play"; move: GameMove }
  | { type: "back" }
  | { type: "forward" }
  /** Show the side line up to move `index` (0 = its starting position). */
  | { type: "seek"; index: number }
  | { type: "exit" };

export const initialExplore: ExploreState = { ply: 0, variation: null, index: 0 };

export function exploreReducer(state: ExploreState, action: ExploreAction, gameMoves: GameMove[]): ExploreState {
  const lastPly = gameMoves.length;
  const onGame = (ply: number): ExploreState => ({ ply: Math.max(0, Math.min(lastPly, ply)), variation: null, index: 0 });
  const { ply, variation, index } = state;

  switch (action.type) {
    case "goto":
      return onGame(action.ply);

    case "exit":
      return onGame(ply);

    case "play": {
      const { move } = action;
      if (!variation || index === 0) {
        // Playing the game's own next move just follows the game.
        if (gameMoves[ply]?.uci === move.uci) return onGame(ply + 1);
        return { ply, variation: { startPly: ply, moves: [move] }, index: 1 };
      }
      if (variation.moves[index]?.uci === move.uci) return { ...state, index: index + 1 };
      return { ply, variation: { ...variation, moves: [...variation.moves.slice(0, index), move] }, index: index + 1 };
    }

    case "back":
      if (!variation) return onGame(ply - 1);
      if (index > 0) return { ...state, index: index - 1 };
      return onGame(ply - 1);

    case "forward":
      if (!variation) return onGame(ply + 1);
      return { ...state, index: Math.min(variation.moves.length, index + 1) };

    case "seek":
      if (!variation) return state;
      return { ...state, index: Math.max(0, Math.min(variation.moves.length, action.index)) };
  }
}

/** The move that led to the shown position, and the one before it (for recapture checks). */
export function shownMoves(state: ExploreState, gameMoves: GameMove[]): { last: GameMove | null; previous: GameMove | null } {
  const { ply, variation, index } = state;
  if (variation && index > 0) {
    const last = variation.moves[index - 1];
    const previous = index > 1 ? variation.moves[index - 2] : (gameMoves[ply - 1] ?? null);
    return { last, previous };
  }
  return { last: gameMoves[ply - 1] ?? null, previous: gameMoves[ply - 2] ?? null };
}

export function shownFen(state: ExploreState, gameFens: string[]): string {
  const { ply, variation, index } = state;
  return variation && index > 0 ? variation.moves[index - 1].fenAfter : gameFens[ply];
}
