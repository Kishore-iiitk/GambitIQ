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
