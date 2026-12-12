import type { MoveReview } from "@/lib/classify";
import type { GameMove } from "@/lib/types";
import { LabelBadge } from "./labels";

interface Props {
  /** The game move the side line branches from (null: the starting position). */
  from: GameMove | null;
  moves: GameMove[];
  reviews: (MoveReview | null)[];
  index: number;
  onSeek: (index: number) => void;
  onExit: () => void;
}

const moveText = (m: GameMove, first: boolean) =>
  m.color === "w" ? `${m.moveNumber}. ${m.san}` : first ? `${m.moveNumber}... ${m.san}` : m.san;

export default function ExplorePanel({ from, moves, reviews, index, onSeek, onExit }: Props) {
  return (
    <section aria-label="Side line" className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm shadow-[var(--shadow)] backdrop-blur-xl">
      <header className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs text-sky-700 dark:text-sky-200/80">
          Exploring a side line from {from ? moveText(from, true) : "the starting position"}
        </span>
        <button
          type="button"
          onClick={onExit}
          className="rounded-full border border-sky-500/40 px-3 py-1 text-xs font-medium text-sky-700 hover:bg-sky-500/15 dark:text-sky-100"
        >
          Back to game
        </button>
      </header>
      <ol className="flex flex-wrap gap-1 font-mono text-xs">
        {moves.map((m, i) => (
          <li key={`${i}-${m.uci}`}>
            <button
              type="button"
              onClick={() => onSeek(i + 1)}
              aria-current={index === i + 1 ? "true" : undefined}
              className={`flex items-center gap-1 rounded px-1.5 py-1 ${
                index === i + 1 ? "bg-sky-600 text-white" : "text-soft hover:bg-hover"
              }`}
            >
              {moveText(m, i === 0)}
              {reviews[i] && <LabelBadge label={reviews[i]!.label} />}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
