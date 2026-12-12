import type { ReactNode } from "react";
import { Chess } from "chess.js";
import { formatScore } from "@/lib/score";
import { cachedPvToSan, formatSanLine } from "@/lib/san";
import type { PositionAnalysis } from "@/lib/types";
import type { AnalysisStatus } from "@/hooks/useGameAnalysis";

interface Props {
  fen: string;
  analysis: PositionAnalysis | null;
  status: AnalysisStatus;
  /** Play the first move of a line on the board. */
  onPlayMove?: (uci: string) => void;
}

/** Moves of each line shown in the panel. */
export const SHOWN_MOVES = 10;

function gameOverText(fen: string): string | null {
  const chess = new Chess(fen);
  if (chess.isCheckmate()) return `Checkmate. ${chess.turn() === "w" ? "Black" : "White"} wins.`;
  if (chess.isStalemate()) return "Stalemate. The game is drawn.";
  return null;
}

export default function EngineLines({ fen, analysis, status, onPlayMove }: Props) {
  let body: ReactNode;

  const over = gameOverText(fen);
  if (over) {
    body = <p className="px-2 py-1 text-soft">{over}</p>;
  } else if (!analysis) {
    body = (
      <p className="px-2 py-1 text-subtle">
        {status === "loading-engine" ? "Loading Stockfish…" : status === "error" ? "No analysis." : "Analysing…"}
      </p>
    );
  } else {
    body = (
      <ol className="flex flex-col gap-1">
        {analysis.lines.map((line) => {
          const shown = cachedPvToSan(fen, line.pv, SHOWN_MOVES);
          return (
          <li key={line.multipv}>
            <button
              type="button"
              disabled={!onPlayMove || line.pv.length === 0}
              onClick={() => onPlayMove?.(line.pv[0])}
              // The longer line for the tooltip is only worked out when the pointer arrives.
              onMouseEnter={(e) => {
                e.currentTarget.title = `Play this line: ${formatSanLine(cachedPvToSan(fen, line.pv, 30))}`;
              }}
              className="flex w-full items-start gap-2 rounded px-2 py-1 text-left enabled:hover:bg-hover"
            >
              <span className="w-14 shrink-0 rounded bg-chip px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-fg">
                {formatScore(line.score)}
              </span>
              <span className="truncate font-mono text-xs leading-5 text-soft">{formatSanLine(shown)}</span>
            </button>
          </li>
          );
        })}
      </ol>
    );
  }

  return (
    <section className="glass min-h-[7.25rem] shrink-0 rounded-2xl p-2 text-sm" aria-label="Engine lines">
      <header className="mb-1 flex items-center justify-between px-2 text-xs text-subtle">
        <span>Stockfish 19 (lite)</span>
        {analysis && !over && <span>depth {analysis.depth}</span>}
      </header>
      {body}
    </section>
  );
}
