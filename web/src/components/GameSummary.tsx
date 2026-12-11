import { LABELS, type GameReview } from "@/lib/review";
import { LABEL_META, LabelBadge } from "./labels";

interface Props {
  review: GameReview | null;
  whiteName: string;
  blackName: string;
}

const formatAccuracy = (value: number | null | undefined) => (value == null ? "…" : value.toFixed(1));

export default function GameSummary({ review, whiteName, blackName }: Props) {
  return (
    <section aria-label="Game summary" className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
      <h3 className="mb-3 text-sm font-semibold text-zinc-300">Game summary</h3>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-x-4 gap-y-1.5 text-sm">
        <span className="truncate text-center text-zinc-400" title={whiteName}>
          {whiteName}
        </span>
        <span />
        <span className="truncate text-center text-zinc-400" title={blackName}>
          {blackName}
        </span>

        <span className="text-center font-mono text-2xl font-bold text-zinc-50">
          {formatAccuracy(review?.accuracy?.white)}
        </span>
        <span className="text-center text-xs uppercase tracking-wide text-zinc-500">Accuracy</span>
        <span className="text-center font-mono text-2xl font-bold text-zinc-50">
          {formatAccuracy(review?.accuracy?.black)}
        </span>

        {LABELS.map((label) => (
          <div key={label} className="contents">
            <span className="text-center font-mono text-zinc-200">{review ? review.counts.w[label] : "–"}</span>
            <span className="flex items-center gap-2 text-zinc-300">
              <LabelBadge label={label} />
              {LABEL_META[label].name}
            </span>
            <span className="text-center font-mono text-zinc-200">{review ? review.counts.b[label] : "–"}</span>
          </div>
        ))}
      </div>

      {review?.opening && (
        <p className="mt-3 border-t border-zinc-800 pt-3 text-xs text-zinc-500">
          Opening: {review.opening.eco} {review.opening.name}
        </p>
      )}
    </section>
  );
}
