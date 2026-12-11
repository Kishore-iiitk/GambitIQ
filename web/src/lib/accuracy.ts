import { moveAccuracy } from "./classify";
import type { Color } from "./types";

export interface GameAccuracy {
  white: number | null;
  black: number | null;
}

function mean(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function standardDeviation(xs: number[]): number {
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
}

/**
 * Game accuracy per player, following the method Lichess publishes:
 * the average of (1) a volatility-weighted mean of per-move accuracies, where moves in sharp,
 * swingy phases count more, and (2) a harmonic mean, which punishes big mistakes.
 *
 * @param whiteWins White's winning chance (0-100) for every position, starting position first.
 * @param firstMover Colour that made the first move of the game.
 */
export function gameAccuracy(whiteWins: number[], firstMover: Color): GameAccuracy {
  const moves = whiteWins.length - 1;
  if (moves < 1) return { white: null, black: null };

  const windowSize = Math.max(2, Math.min(8, Math.floor(moves / 10)));
  const windows: number[][] = [];
  for (let k = 0; k < Math.min(windowSize, whiteWins.length) - 2; k++) windows.push(whiteWins.slice(0, windowSize));
  for (let i = 0; i + windowSize <= whiteWins.length; i++) windows.push(whiteWins.slice(i, i + windowSize));
  const weights = windows.map((w) => Math.max(0.5, Math.min(12, standardDeviation(w))));

  const perColor: Record<Color, { accuracy: number; weight: number }[]> = { w: [], b: [] };
  for (let i = 0; i < moves; i++) {
    const color: Color = (i % 2 === 0) === (firstMover === "w") ? "w" : "b";
    const before = color === "w" ? whiteWins[i] : 100 - whiteWins[i];
    const after = color === "w" ? whiteWins[i + 1] : 100 - whiteWins[i + 1];
    perColor[color].push({ accuracy: moveAccuracy(before, after), weight: weights[i] });
  }

  const combine = (entries: { accuracy: number; weight: number }[]): number | null => {
    if (entries.length === 0) return null;
    const weighted =
      entries.reduce((sum, e) => sum + e.accuracy * e.weight, 0) / entries.reduce((sum, e) => sum + e.weight, 0);
    const harmonic = entries.length / entries.reduce((sum, e) => sum + 1 / Math.max(1, e.accuracy), 0);
    return (weighted + harmonic) / 2;
  };

  return { white: combine(perColor.w), black: combine(perColor.b) };
}
