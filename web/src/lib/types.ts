export type Side = "white" | "black";
export type Color = "w" | "b";

/**
 * An engine evaluation, always from White's point of view.
 * - `cp`: centipawns (100 = one pawn); positive means White is better.
 * - `mate`: forced mate for `winner` in `moves` moves; `moves === 0` means
 *   the position is already checkmate.
 */
export type Score =
  | { type: "cp"; value: number }
  | { type: "mate"; moves: number; winner: Side };

/** One principal variation (candidate line) reported by the engine. */
export interface EngineLine {
  /** 1 = engine's best line, 2 = second best, ... */
  multipv: number;
  depth: number;
  score: Score;
  /** Moves in UCI notation, e.g. ["e2e4", "e7e5"]. */
  pv: string[];
}

export interface PositionAnalysis {
  fen: string;
  depth: number;
  /** Best line first. Empty only if the engine reported nothing. */
  lines: EngineLine[];
  /** Engine's best move in UCI, or null when the side to move has no legal moves. */
  bestMove: string | null;
}

export interface GameMove {
  /** 1-based half-move index: ply 1 is the first move of the game. */
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: string;
  to: string;
  /** Piece that moved: p, n, b, r, q, k. */
  piece: string;
  /** Piece captured by this move, if any. */
  captured?: string;
  /** Piece promoted to, if any. */
  promotion?: string;
  fenBefore: string;
  fenAfter: string;
}

export interface ParsedGame {
  /** The PGN text of this game (only the first game if several were pasted). */
  pgn: string;
  headers: Record<string, string>;
  moves: GameMove[];
  /** fens[0] is the starting position; fens[i] is the position after move i. */
  fens: string[];
}
