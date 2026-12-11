import type { Score } from "./types";

/**
 * White's winning chance (0-100) from an engine score.
 * Logistic curve published by Lichess, fitted on real games:
 *   Win% = 50 + 50 * (2 / (1 + e^(-0.00368208 * cp)) - 1)
 * Centipawns are capped at ±1000 because beyond that the game is decided anyway.
 */
export function winPercent(score: Score): number {
  if (score.type === "mate") return score.winner === "white" ? 100 : 0;
  const cp = Math.max(-1000, Math.min(1000, score.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** Human-readable score: "+0.35", "-1.20", "M3", "-M2", or the result if already mated. */
export function formatScore(score: Score): string {
  if (score.type === "mate") {
    if (score.moves === 0) return score.winner === "white" ? "1-0" : "0-1";
    return `${score.winner === "white" ? "" : "-"}M${score.moves}`;
  }
  const pawns = score.value / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

/** True if the score favours White (used to decide which side of the eval bar shows the label). */
export function favoursWhite(score: Score): boolean {
  return score.type === "mate" ? score.winner === "white" : score.value >= 0;
}
