import { Chess, type Square } from "chess.js";
import type { Color, GameMove } from "./types";

export const PIECE_VALUES: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** Material of `color` minus material of the opponent, read from a FEN. */
export function materialBalance(fen: string, color: Color): number {
  let balance = 0;
  for (const ch of fen.split(" ")[0]) {
    const value = PIECE_VALUES[ch.toLowerCase()];
    if (value === undefined) continue; // digits and slashes
    const isWhite = ch === ch.toUpperCase();
    balance += (isWhite === (color === "w") ? 1 : -1) * value;
  }
  return balance;
}

/**
 * Static check: after `move`, can the opponent take the moved piece and come out ahead?
 * Returns the material the mover would lose (net of anything the move itself captured).
 * Approximate on purpose: it looks one capture deep and treats any defender as a recapture.
 */
export function hangingLoss(move: GameMove): number {
  const chess = new Chess(move.fenAfter);
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === move.to && m.captured);
  if (captures.length === 0) return 0;

  const movedValue = PIECE_VALUES[move.promotion ?? move.piece];
  const cheapestAttacker = Math.min(...captures.map((m) => PIECE_VALUES[m.piece]));
  const defended = chess.isAttacked(move.to as Square, move.color);
  const lost = defended ? movedValue - cheapestAttacker : movedValue;
  const gained = materialBalance(move.fenAfter, move.color) - materialBalance(move.fenBefore, move.color);
  return lost - gained;
}

/**
 * Engine check: if the opponent's best reply (pv[0]) is a capture, play it and the mover's best
 * answer (pv[1]) and return how much material the mover is down compared with before the move.
 * Only the immediate exchange counts, so later sacrifices in the engine's line are not credited
 * to this move.
 */
export function materialLostToReply(move: GameMove, pv: string[]): number {
  const start = materialBalance(move.fenBefore, move.color);
  const chess = new Chess(move.fenAfter);

  for (const [i, uci] of pv.slice(0, 2).entries()) {
    let played;
    try {
      played = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    } catch {
      break;
    }
    if (i === 0 && !played.captured) return 0;
  }
  return Math.max(0, start - materialBalance(chess.fen(), move.color));
}
