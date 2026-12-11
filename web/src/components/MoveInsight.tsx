import type { MoveReview } from "@/lib/classify";
import type { Opening } from "@/lib/openings";
import { formatSanLine, pvToSan } from "@/lib/san";
import type { GameMove } from "@/lib/types";
import { LABEL_META, LabelBadge } from "./labels";

interface Props {
  move: GameMove | null;
  review: MoveReview | null;
  opening: Opening | null;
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

export default function MoveInsight({ move, review, opening }: Props) {
  let content;
  if (!move) {
    content = (
      <p className="text-zinc-300">
        Starting position
        {opening && (
          <span className="text-zinc-500">
            {" "}
            · {opening.eco} {opening.name}
          </span>
        )}
      </p>
    );
  } else if (!review) {
    content = <p className="text-zinc-500">Analysing {move.san}…</p>;
  } else {
    const meta = LABEL_META[review.label];
    const moveText = `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}`;
    const detail = explanation(review, move);
    content = (
      <div className="flex items-start gap-3">
        <LabelBadge label={review.label} size="lg" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="font-medium text-zinc-100">
            {moveText} <span style={{ color: meta.background }}>{meta.phrase}</span>
          </p>
          {detail && <p className="text-zinc-400">{detail}</p>}
          <p className="text-xs text-zinc-500">
            Win chance {pct(review.winBefore)} → {pct(review.winAfter)}
            {review.loss >= 1 && <span> (−{pct(review.loss)})</span>}
          </p>
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Move review" aria-live="polite" className="min-h-[4.5rem] rounded-lg border border-zinc-800 bg-zinc-900/60 p-3 text-sm">
      {content}
    </section>
  );
}
