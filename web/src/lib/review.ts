import { gameAccuracy, type GameAccuracy } from "./accuracy";
import { classifyMove, moverWin, type MoveLabel, type MoveReview } from "./classify";
import { findBookMoves, type Opening, type OpeningBook } from "./openings";
import { winPercent } from "./score";
import { sideToMoveFromFen } from "./uci";
import type { Color, ParsedGame, PositionAnalysis } from "./types";

export const LABELS: MoveLabel[] = [
  "brilliant",
  "great",
  "best",
  "excellent",
  "good",
  "book",
  "inaccuracy",
  "mistake",
  "blunder",
];

export interface GameReview {
  /** moves[i] reviews game.moves[i]; null until both surrounding positions are analysed. */
  moves: (MoveReview | null)[];
  opening: Opening | null;
  /** Null until every position is analysed. */
  accuracy: GameAccuracy | null;
  counts: Record<Color, Record<MoveLabel, number>>;
}

const emptyCounts = (): Record<MoveLabel, number> =>
  Object.fromEntries(LABELS.map((l) => [l, 0])) as Record<MoveLabel, number>;

/**
 * Correct the engine's view of each played move with what it saw one move later.
 *
 * Each position is analysed on its own, so the engine can misjudge a move at position i (e.g. miss
 * a mate two moves deep) and only discover the truth at position i+1. Walking backwards, we replace
 * the score of the played move at position i with the (already corrected) score of position i+1,
 * then re-pick the best line. This is sound: the played move's true value is exactly the value of
 * the position it leads to, and the later analysis looks one move deeper along that line.
 */
export function refineWithGameLine(game: ParsedGame, results: (PositionAnalysis | null)[]): (PositionAnalysis | null)[] {
  const refined = results.slice();
  for (let i = game.moves.length - 1; i >= 0; i--) {
    const current = results[i];
    const next = refined[i + 1];
    if (!current || !next?.lines[0] || current.lines.length === 0) continue;

    const played = game.moves[i].uci;
    const nextScore = next.lines[0].score;
    const lines = current.lines.map((l) => (l.pv[0] === played ? { ...l, score: nextScore } : l));
    if (!lines.some((l) => l.pv[0] === played)) {
      lines.push({ multipv: lines.length + 1, depth: current.depth, score: nextScore, pv: [played] });
    }

    const mover = sideToMoveFromFen(current.fen);
    lines.sort((a, b) => moverWin(b.score, mover) - moverWin(a.score, mover)); // stable: ties keep engine order
    refined[i] = { ...current, lines, bestMove: lines[0].pv[0] ?? current.bestMove };
  }
  return refined;
}

/**
 * Label every analysed move and compute accuracy.
 * @param book Opening book, or null if it is unavailable (book moves then get engine labels).
 */
export function reviewGame(
  game: ParsedGame,
  results: (PositionAnalysis | null)[],
  book: OpeningBook | null,
): GameReview {
  const { inBook, opening } = book ? findBookMoves(game, book) : { inBook: game.moves.map(() => false), opening: null };
  const counts = { w: emptyCounts(), b: emptyCounts() };
  const refined = refineWithGameLine(game, results);

  const moves = game.moves.map((move, i) => {
    const before = refined[i];
    const after = refined[i + 1];
    if (!before || !after) return null;
    const review = classifyMove({ move, previousMove: game.moves[i - 1] ?? null, before, after, inBook: inBook[i] });
    counts[move.color][review.label]++;
    return review;
  });

  const complete = refined.every((r) => r && r.lines.length > 0);
  const accuracy = complete
    ? gameAccuracy(
        refined.map((r) => winPercent(r!.lines[0].score)),
        game.moves[0].color,
      )
    : null;

  return { moves, opening, accuracy, counts };
}
