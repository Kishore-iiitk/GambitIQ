import { Chess } from "chess.js";
import { hangingLoss, materialLostToReply } from "./material";
import { winPercent } from "./score";
import type { Color, GameMove, PositionAnalysis, Score } from "./types";

export type MoveLabel =
  | "book"
  | "brilliant"
  | "great"
  | "best"
  | "excellent"
  | "good"
  | "inaccuracy"
  | "mistake"
  | "blunder";

/** Starting thresholds, in percentage points of the mover's winning chance. Tune on real data. */
export const THRESHOLDS = {
  excellent: 2,
  good: 5,
  inaccuracy: 10,
  mistake: 20,
  /** Great: the second-best move must be at least this much worse than the best. */
  greatGap: 15,
  /** Brilliant: at least this much material (pawns) must be given up. */
  sacrifice: 2,
} as const;

export interface MoveReview {
  ply: number;
  label: MoveLabel;
  /** Mover's winning chance before and after the move (0-100). */
  winBefore: number;
  winAfter: number;
  /** winBefore - winAfter, never negative. */
  loss: number;
  /** Per-move accuracy (0-100), Lichess formula. */
  accuracy: number;
  /** Engine's best move in the position before this move (UCI). */
  bestMove: string | null;
}

export interface ClassifyInput {
  move: GameMove;
  previousMove: GameMove | null;
  /** Analysis of the position before the move (needs MultiPV ≥ 2 for "great"). */
  before: PositionAnalysis;
  /** Analysis of the position after the move. */
  after: PositionAnalysis;
  inBook: boolean;
}

/** Winning chance (0-100) from the point of view of `color`. */
export function moverWin(score: Score, color: Color): number {
  const white = winPercent(score);
  return color === "w" ? white : 100 - white;
}

/** Lichess per-move accuracy from the mover's winning chance before and after. */
export function moveAccuracy(winBefore: number, winAfter: number): number {
  if (winAfter >= winBefore) return 100;
  const drop = winBefore - winAfter;
  const raw = 103.1668100711649 * Math.exp(-0.04354415386753951 * drop) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, raw));
}

function sameScore(a: Score, b: Score): boolean {
  if (a.type === "cp" && b.type === "cp") return a.value === b.value;
  if (a.type === "mate" && b.type === "mate") return a.moves === b.moves && a.winner === b.winner;
  return false;
}

/** True if the move recaptures on the square where the opponent just captured. */
function isRecapture(move: GameMove, previous: GameMove | null): boolean {
  return Boolean(move.captured && previous?.captured && previous.to === move.to);
}

export function isSacrifice(move: GameMove, after: PositionAnalysis): boolean {
  if (hangingLoss(move) >= THRESHOLDS.sacrifice) return true;
  return materialLostToReply(move, after.lines[0]?.pv ?? []) >= THRESHOLDS.sacrifice;
}

/**
 * Label one move. Checked in order; the first rule that matches wins:
 * Book → Brilliant → Great → Best → Excellent → Good → Inaccuracy → Mistake → Blunder.
 *
 * - Brilliant: near-best (loss < 2%), gives up ≥ 2 pawns of material, mover not worse afterwards.
 * - Great: the engine's top move when the second-best loses ≥ 15% win chance. Not counted for
 *   forced moves, recaptures or mate in one.
 */
export function classifyMove({ move, previousMove, before, after, inBook }: ClassifyInput): MoveReview {
  const color = move.color;
  const top = before.lines[0];
  const winBefore = top ? moverWin(top.score, color) : 50;
  const winAfter = after.lines[0] ? moverWin(after.lines[0].score, color) : winBefore;
  const loss = Math.max(0, winBefore - winAfter);

  const playedLine = before.lines.find((l) => l.pv[0] === move.uci);
  const isBest =
    before.bestMove === move.uci || Boolean(playedLine && top && sameScore(playedLine.score, top.score));
  const legalMoves = new Chess(move.fenBefore).moves().length;

  const review = (label: MoveLabel): MoveReview => ({
    ply: move.ply,
    label,
    winBefore,
    winAfter,
    loss,
    accuracy: moveAccuracy(winBefore, winAfter),
    bestMove: before.bestMove,
  });

  if (inBook) return review("book");

  if (legalMoves > 1 && loss < THRESHOLDS.excellent && winAfter >= 50 && isSacrifice(move, after)) {
    return review("brilliant");
  }

  const deliversMate = move.san.endsWith("#");
  if (isBest && legalMoves > 1 && before.lines.length >= 2 && !deliversMate && !isRecapture(move, previousMove)) {
    const gap = moverWin(before.lines[0].score, color) - moverWin(before.lines[1].score, color);
    if (gap >= THRESHOLDS.greatGap) return review("great");
  }

  if (isBest) return review("best");
  if (loss < THRESHOLDS.excellent) return review("excellent");
  if (loss < THRESHOLDS.good) return review("good");
  if (loss < THRESHOLDS.inaccuracy) return review("inaccuracy");
  if (loss < THRESHOLDS.mistake) return review("mistake");
  return review("blunder");
}
