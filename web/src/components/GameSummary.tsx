import { memo } from "react";
import { LABELS, type GameReview } from "@/lib/review";
import { LABEL_META, LabelBadge } from "./labels";

interface Props {
  review: GameReview | null;
  whiteName: string;
  blackName: string;
}

const formatAccuracy = (value: number | null | undefined) =>
  value == null ? "…" : value.toFixed(1);

/** Memoised: it only changes when the review does, not on every step through the game. */
export default memo(function GameSummary({
  review,
  whiteName,
  blackName,
}: Props) {
  return (
    <section aria-label="Game summary" className="glass rounded-2xl p-4">
      <h3 className="mb-3 text-sm font-semibold text-soft">Game summary</h3>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-1.5 text-sm">
        <span className="truncate text-center text-muted" title={whiteName}>
          {whiteName}
        </span>
        <span />
        <span className="truncate text-center text-muted" title={blackName}>
          {blackName}
        </span>

        <span className="text-center font-mono text-2xl font-bold text-fg">
          {formatAccuracy(review?.accuracy?.white)}
        </span>
        <span className="text-center text-xs uppercase tracking-wide text-subtle">
          Accuracy
        </span>
        <span className="text-center font-mono text-2xl font-bold text-fg">
          {formatAccuracy(review?.accuracy?.black)}
        </span>

        {LABELS.map((label) => (
          <div key={label} className="contents">
            <span className="text-center font-mono text-soft">
              {review ? review.counts.w[label] : "–"}
            </span>
            <span className="flex items-center gap-2 text-soft">
              <LabelBadge label={label} />
              {LABEL_META[label].name}
            </span>
            <span className="text-center font-mono text-soft">
              {review ? review.counts.b[label] : "–"}
            </span>
          </div>
        ))}
      </div>

      {review?.opening && (
        <p className="mt-3 border-t border-line pt-3 text-xs text-subtle">
          Opening: {review.opening.eco} {review.opening.name}
        </p>
      )}
    </section>
  );
});
