import type { MoveReview } from "@/lib/classify";
import { cachedCoachNotes } from "@/lib/coach";
import type { Opening } from "@/lib/openings";
import { formatSanLine, pvToSan } from "@/lib/san";
import type { GameMove, PositionAnalysis } from "@/lib/types";
import { LABEL_META, LabelBadge } from "./labels";

interface Props {
  move: GameMove | null;
  review: MoveReview | null;
  opening: Opening | null;
  /** The move before `move` (to recognise recaptures), and the engine's view either side of `move`. */
  previous: GameMove | null;
  before: PositionAnalysis | null;
  after: PositionAnalysis | null;
}

const pct = (x: number) => `${Math.round(x)}%`;

function explanation(review: MoveReview, move: GameMove): string | null {
  const best = review.bestMove ? formatSanLine(pvToSan(move.fenBefore, [review.bestMove], 1)) : null;
  switch (review.label) {
    case "brilliant":
      return "Gives up material for a strong continuation.";
    case "great":
      return review.winAfter >= 50
        ? "The only move that keeps the advantage. Every alternative is much worse."
        : "The only move that holds. Every alternative is much worse.";
    case "best":
    case "book":
      return null;
    default:
      return best ? `Best was ${best}.` : null;
  }
}

export default function MoveInsight({ move, review, opening, previous, before, after }: Props) {
  let content;
  if (!move) {
    content = (
      <p className="text-soft">
        Starting position
        {opening && (
          <span className="text-subtle">
            {" "}
            · {opening.eco} {opening.name}
          </span>
        )}
      </p>
    );
  } else if (!review) {
    content = <p className="text-subtle">Analysing {move.san}…</p>;
  } else {
    const meta = LABEL_META[review.label];
    const moveText = `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}`;
    const coached = before && after ? cachedCoachNotes({ move, previousMove: previous, label: review.label, before, after }) : [];
    const fallback = explanation(review, move);
    const notes = coached.length ? coached : fallback ? [fallback] : [];
    content = (
      <div className="flex items-start gap-3">
        <LabelBadge label={review.label} size="lg" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-medium text-fg">
            {moveText} <span style={{ color: meta.background }}>{meta.phrase}</span>
          </p>
          {notes.map((note) => (
            <p key={note} className="text-muted">
              {note}
            </p>
          ))}
          <p className="text-xs text-subtle">
            Win chance {pct(review.winBefore)} → {pct(review.winAfter)}
            {review.loss >= 1 && <span> (−{pct(review.loss)})</span>}
          </p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Move review" aria-live="polite" className="glass min-h-[4.5rem] shrink-0 rounded-2xl p-3 text-sm">
      {content}
    </section>
  );
}
