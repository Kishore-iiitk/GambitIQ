import type { Color } from "./types";

export interface GameAccuracy {
  white: number | null;
  black: number | null;
}

/**
 * Accuracy model calibrated against Chess.com's own accuracy scores.
 *
 * Fitted on 299 rated Chess.com games (598 player scores) analysed exactly as this app does
 * (Stockfish 19 lite, depth 14). With 5-fold cross-validation the mean absolute difference from
 * Chess.com is 3.6 points, down from 7.0 with the Lichess formula used before.
 * Method, data and figures: research/accuracy-calibration.
 */
export const ACCURACY_MODEL = {
  /** Steepness of the centipawn → winning chance curve (Lichess uses 0.00368208). */
  slope: 0.002845,
  /** How fast a move's accuracy falls with the winning chance it gives away. */
  decay: 0.1027,
  /** Power-mean exponent for the game score: 1 = average, 0 = geometric, -1 = harmonic. */
  q: 0.2711,
} as const;

/** Constant of the Lichess win% curve, which `winPercent` (score.ts) uses for display. */
const LICHESS_K = 0.00368208;
/** Mates (win% 0 or 100) count as this many centipawns. */
const MAX_CP = 3000;

/** Re-express a Lichess win% (0-100) on the calibrated curve. */
function calibratedWin(lichessWin: number): number {
  const x = Math.max(-0.99999, Math.min(0.99999, (lichessWin - 50) / 50));
  const cp = Math.max(-MAX_CP, Math.min(MAX_CP, Math.log((1 + x) / (1 - x)) / LICHESS_K));
  return 100 / (1 + Math.exp(-ACCURACY_MODEL.slope * cp));
}

/**
 * Accuracy (0-100) of one move, from the mover's winning chance before and after it
 * (Lichess win%, as stored on each move review). The best move scores 100.
 */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  const loss = Math.max(0, calibratedWin(winBefore) - calibratedWin(winAfter));
  return 100 * Math.exp(-ACCURACY_MODEL.decay * loss);
}

/** Power mean of move accuracies (each floored at 1 so one 0 can't zero the game). */
function powerMean(values: number[], q: number): number {
  const xs = values.map((v) => Math.max(1, v));
  if (Math.abs(q) < 1e-6) return Math.exp(xs.reduce((s, x) => s + Math.log(x), 0) / xs.length);
  return (xs.reduce((s, x) => s + x ** q, 0) / xs.length) ** (1 / q);
}

/**
 * Game accuracy per player: the power mean of that player's move accuracies.
 *
 * @param whiteWins White's winning chance (0-100) for every position, starting position first.
 * @param firstMover Colour that made the first move of the game.
 */
export function gameAccuracy(whiteWins: number[], firstMover: Color): GameAccuracy {
  const moves = whiteWins.length - 1;
  const perColor: Record<Color, number[]> = { w: [], b: [] };
  for (let i = 0; i < moves; i++) {
    const color: Color = (i % 2 === 0) === (firstMover === "w") ? "w" : "b";
    const before = color === "w" ? whiteWins[i] : 100 - whiteWins[i];
    const after = color === "w" ? whiteWins[i + 1] : 100 - whiteWins[i + 1];
    perColor[color].push(moveAccuracy(before, after));
  }
  const score = (xs: number[]) => (xs.length ? powerMean(xs, ACCURACY_MODEL.q) : null);
  return { white: score(perColor.w), black: score(perColor.b) };
}
