import { Chess, type Move } from "chess.js";
import type { GameMove, ParsedGame } from "./types";

export class PgnError extends Error {}

/** Convert a chess.js move into the app's move record. */
export function toGameMove(m: Move, ply: number): GameMove {
  return {
    ply,
    moveNumber: Number(m.before.split(" ")[5]) || 1,
    color: m.color,
    san: m.san,
    uci: m.from + m.to + (m.promotion ?? ""),
    from: m.from,
    to: m.to,
    piece: m.piece,
    ...(m.captured && { captured: m.captured }),
    ...(m.promotion && { promotion: m.promotion }),
    fenBefore: m.before,
    fenAfter: m.after,
  };
}

/** If several games are pasted, keep only the first one. */
function firstGame(text: string): string {
  const starts = [...text.matchAll(/^\s*\[Event\s/gm)].map((m) => m.index ?? 0);
  return starts.length > 1 ? text.slice(0, starts[1]) : text;
}

export function parsePgn(input: string): ParsedGame {
  const text = firstGame(input.trim());
  if (!text) throw new PgnError("Paste a PGN first.");

  const chess = new Chess();
  try {
    chess.loadPgn(text);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new PgnError(`Couldn't read this PGN. ${reason}`);
  }

  const history = chess.history({ verbose: true });
  if (history.length === 0) throw new PgnError("This PGN has no moves to review.");

  const moves: GameMove[] = history.map((m, i) => toGameMove(m, i + 1));

  return {
    pgn: text.trim(),
    headers: chess.getHeaders(),
    moves,
    fens: [moves[0].fenBefore, ...moves.map((m) => m.fenAfter)],
  };
}
