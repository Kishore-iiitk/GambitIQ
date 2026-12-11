import { favoursWhite, formatScore, winPercent } from "@/lib/score";
import type { Score } from "@/lib/types";

interface Props {
  score: Score | null;
  orientation: "white" | "black";
}

/** Vertical bar: White's share is White's winning chance. */
export default function EvalBar({ score, orientation }: Props) {
  const white = score ? winPercent(score) : 50;
  const whiteAtBottom = orientation === "white";
  const label = score ? formatScore(score) : "…";
  const labelAtWhiteEnd = score ? favoursWhite(score) : true;
  const labelAtBottom = labelAtWhiteEnd === whiteAtBottom;

  return (
    <div
      className="relative w-9 shrink-0 overflow-hidden rounded-md bg-zinc-800"
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(white)}
      aria-valuetext={label}
    >
      <div
        className="absolute inset-x-0 bg-zinc-100 transition-[height] duration-300"
        style={whiteAtBottom ? { height: `${white}%`, bottom: 0 } : { height: `${white}%`, top: 0 }}
      />
      <span
        className={`absolute inset-x-0 text-center font-mono text-[10px] font-semibold tracking-tighter ${
          labelAtBottom ? "bottom-1" : "top-1"
        } ${labelAtWhiteEnd ? "text-zinc-900" : "text-zinc-100"}`}
      >
        {label}
      </span>
    </div>
  );
}
