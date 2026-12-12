import { Chess } from "chess.js";
import type { Color } from "./types";

export interface SanMove {
  san: string;
  moveNumber: number;
  color: Color;
}

/** Convert an engine line (UCI moves) into SAN, starting from `fen`. Stops at the first illegal move. */
export function pvToSan(fen: string, pv: string[], maxMoves = 12): SanMove[] {
  const chess = new Chess(fen);
  const out: SanMove[] = [];
  for (const uci of pv.slice(0, maxMoves)) {
    const color = chess.turn();
    const moveNumber = chess.moveNumber();
    try {
      const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      out.push({ san: move.san, moveNumber, color });
    } catch {
      break;
    }
  }
  return out;
}

/** "12. Nf3 Nc6 13. Bb5" or, when Black starts, "12... Nc6 13. Bb5". */
export function formatSanLine(moves: SanMove[]): string {
  return moves
    .map((m, i) => {
      if (m.color === "w") return `${m.moveNumber}. ${m.san}`;
      return i === 0 ? `${m.moveNumber}... ${m.san}` : m.san;
    })
    .join(" ");
}

const SAN_CACHE = new Map<string, SanMove[]>();
const SAN_CACHE_SIZE = 2000;

/**
 * pvToSan with a cache. Converting to SAN makes chess.js generate every legal move at each step,
 * which is slow enough to make stepping through a game stutter; engine lines repeat as you go back
 * and forth, so each one is converted once.
 */
export function cachedPvToSan(fen: string, pv: string[], maxMoves = 12): SanMove[] {
  const key = `${fen}|${maxMoves}|${pv.join(" ")}`;
  let hit = SAN_CACHE.get(key);
  if (!hit) {
    hit = pvToSan(fen, pv, maxMoves);
    if (SAN_CACHE.size >= SAN_CACHE_SIZE) SAN_CACHE.delete(SAN_CACHE.keys().next().value!);
    SAN_CACHE.set(key, hit);
  }
  return hit;
}
