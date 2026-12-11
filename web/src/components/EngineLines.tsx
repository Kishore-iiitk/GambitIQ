import type { ReactNode } from "react";
import { Chess } from "chess.js";
import { formatScore } from "@/lib/score";
import { formatSanLine, pvToSan } from "@/lib/san";
import type { PositionAnalysis } from "@/lib/types";
import type { AnalysisStatus } from "@/hooks/useGameAnalysis";

interface Props {
  fen: string;
  analysis: PositionAnalysis | null;
  status: AnalysisStatus;
  /** Play the first move of a line on the board. */
  onPlayMove?: (uci: string) => void;
}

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
    body = <p className="px-2 py-1 text-zinc-300">{over}</p>;
  } else if (!analysis) {
    body = (
      <p className="px-2 py-1 text-zinc-500">
        {status === "loading-engine" ? "Loading Stockfish…" : status === "error" ? "No analysis." : "Analysing…"}
      </p>
    );
  } else {
    body = (
      <ol className="flex flex-col gap-1">
        {analysis.lines.map((line) => (
          <li key={line.multipv}>
            <button
              type="button"
              disabled={!onPlayMove || line.pv.length === 0}
              onClick={() => onPlayMove?.(line.pv[0])}
              title={`Play this line: ${formatSanLine(pvToSan(fen, line.pv, 30))}`}
              className="flex w-full items-start gap-2 rounded px-2 py-1 text-left enabled:hover:bg-zinc-800/60"
            >
              <span className="w-14 shrink-0 rounded bg-zinc-800 px-1.5 py-0.5 text-center font-mono text-xs font-semibold text-zinc-100">
                {formatScore(line.score)}
              </span>
              <span className="truncate font-mono text-xs leading-5 text-zinc-300">{formatSanLine(pvToSan(fen, line.pv, 10))}</span>
            </button>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-2 text-sm" aria-label="Engine lines">
      <header className="mb-1 flex items-center justify-between px-2 text-xs text-zinc-500">
        <span>Stockfish 19 (lite)</span>
        {analysis && !over && <span>depth {analysis.depth}</span>}
      </header>
      {body}
    </section>
  );
}
