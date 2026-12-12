import type { ReactElement } from "react";
import type { MoveReview } from "@/lib/classify";
import { cachedCoachReport } from "@/lib/coach";
import { themeName } from "@/lib/puzzleThemes";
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
  const best = review.bestMove
    ? formatSanLine(pvToSan(move.fenBefore, [review.bestMove], 1))
    : null;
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

export default function MoveInsight({
  move,
  review,
  opening,
  previous,
  before,
  after,
}: Props) {
  let content;
  let accent: string | null = null;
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
    accent = meta.background;
    const moveText = `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}`;
    const report =
      before && after
        ? cachedCoachReport({
            move,
            previousMove: previous,
            label: review.label,
            before,
            after,
          })
        : null;
    const coached = report?.notes ?? [];
    const practise = report?.themes.slice(0, 2) ?? [];
    const fallback = explanation(review, move);
    const notes = coached.length ? coached : fallback ? [fallback] : [];
    content = (
      <div className="flex items-start gap-3">
        <LabelBadge label={review.label} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="text-base leading-6 font-semibold text-fg">
            {moveText} {meta.phrase}
          </p>
          {notes.length > 0 && (
            <div className="flex flex-col gap-1" aria-label="Coach">
              <span className="text-[10px] font-semibold tracking-[0.12em] text-subtle uppercase">
                Coach
              </span>
              {notes.map((note) => (
                <p key={note} className="flex gap-2 leading-5 text-fg">
                  <span
                    aria-hidden
                    className="mt-[7px] size-1.5 shrink-0 rounded-full"
                    style={{ background: meta.background }}
                  />
                  <span>{emphasiseMoves(note)}</span>
                </p>
              ))}
            </div>
          )}
          {practise.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">Practise:</span>
              {practise.map((theme) => (
                // A new tab, so the review stays open here.
                <a
                  key={theme}
                  href={`/puzzles?theme=${theme}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full border px-2.5 py-0.5 font-medium text-fg transition-colors hover:bg-hover"
                  style={{ borderColor: `color-mix(in srgb, ${meta.background} 55%, transparent)` }}
                >
                  {themeName(theme)} puzzles ↗
                </a>
              ))}
            </div>
          )}
          <WinChance
            before={review.winBefore}
            after={review.winAfter}
            loss={review.loss}
            color={accent}
          />
        </div>
      </div>
    );
  }

  return (
    <section
      aria-label="Move review"
      aria-live="polite"
      className={`relative min-h-[5.5rem] shrink-0 overflow-hidden rounded-2xl p-3.5 pl-5 text-sm ${accent ? "border shadow-[var(--shadow)] backdrop-blur-xl" : "glass"}`}
      style={
        accent
          ? {
              // Tinted with the label's colour so the explanation stands out from the other panels.
              background: `color-mix(in srgb, ${accent} 13%, var(--panel-strong))`,
              borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
            }
          : undefined
      }
    >
      {accent && (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1.5"
          style={{ background: accent }}
        />
      )}
      {content}
    </section>
  );
}

/** Moves and squares in bold, so "White answers Nc7+ …" can be scanned at a glance. */
const MOVE_TOKEN =
  /(\d+\.(?:\.\.)? )?(O-O(?:-O)?[+#]?|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?)/g;

function emphasiseMoves(text: string) {
  const parts: (string | ReactElement)[] = [];
  let last = 0;
  for (const match of text.matchAll(MOVE_TOKEN)) {
    const at = match.index ?? 0;
    // Only whole words: not the "a" in "a pawn" (a token must end on a rank digit or check sign anyway).
    if (at > 0 && /[A-Za-z]/.test(text[at - 1])) continue;
    parts.push(
      text.slice(last, at),
      <strong key={at} className="font-semibold">
        {match[0]}
      </strong>,
    );
    last = at + match[0].length;
  }
  parts.push(text.slice(last));
  return parts;
}

function WinChance({
  before,
  after,
  loss,
  color,
}: {
  before: number;
  after: number;
  loss: number;
  color: string;
}) {
  return (
    <div className="flex items-center gap-2 text-xs text-muted">
      <span className="shrink-0">Win chance</span>
      <span
        className="relative h-1.5 w-full max-w-40 overflow-hidden rounded-full bg-chip"
        aria-hidden
      >
        <span
          className="absolute inset-y-0 left-0 rounded-full"
          style={{ width: `${after}%`, background: color }}
        />
        <span
          className="absolute inset-y-0 w-0.5 bg-fg/60"
          style={{ left: `calc(${before}% - 1px)` }}
        />
      </span>
      <span className="shrink-0 font-mono">
        {pct(before)} → {pct(after)}
        {loss >= 1 && <span className="text-err"> −{pct(loss)}</span>}
      </span>
    </div>
  );
}
