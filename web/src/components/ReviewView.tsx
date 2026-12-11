"use client";

import { useEffect, useState } from "react";
import Board from "./Board";
import EngineLines from "./EngineLines";
import EvalBar from "./EvalBar";
import EvalGraph from "./EvalGraph";
import GameHeader, { playerLabel } from "./GameHeader";
import MoveList from "./MoveList";
import { useGameAnalysis } from "@/hooks/useGameAnalysis";
import type { ParsedGame } from "@/lib/types";

interface Props {
  game: ParsedGame;
  depth: number;
}

export default function ReviewView({ game, depth }: Props) {
  const { results, status, analyzedCount, error } = useGameAnalysis(game, depth);
  const [ply, setPly] = useState(0);
  const [orientation, setOrientation] = useState<"white" | "black">("white");

  const lastPly = game.moves.length;
  const goTo = (target: number) => setPly(Math.max(0, Math.min(lastPly, target)));
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const step: Record<string, (p: number) => number> = {
        ArrowLeft: (p) => p - 1,
        ArrowRight: (p) => p + 1,
        Home: () => 0,
        End: () => lastPly,
      };
      if (step[event.key]) {
        event.preventDefault();
        setPly((p) => Math.max(0, Math.min(lastPly, step[event.key](p))));
      } else if (event.key === "f") {
        setOrientation((o) => (o === "white" ? "black" : "white"));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lastPly]);

  const fen = game.fens[ply];
  const analysis = results[ply];
  const lastMove = ply > 0 ? game.moves[ply - 1] : null;
  const total = game.fens.length;
  const topLabel = playerLabel(game.headers, orientation === "white" ? "Black" : "White");
  const bottomLabel = playerLabel(game.headers, orientation === "white" ? "White" : "Black");

  return (
    <div className="flex flex-col gap-4">
      <GameHeader headers={game.headers} />

      <AnalysisProgress status={status} done={analyzedCount} total={total} depth={depth} error={error} />

      <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <PlayerTag label={topLabel} />
          <div className="flex gap-2">
            <EvalBar score={analysis?.lines[0]?.score ?? null} orientation={orientation} />
            <div className="w-[min(82vw,560px)]">
              <Board
                fen={fen}
                orientation={orientation}
                lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
                bestMove={analysis?.bestMove ?? null}
              />
            </div>
          </div>
          <PlayerTag label={bottomLabel} />
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <EngineLines fen={fen} analysis={analysis} status={status} />
          <MoveList moves={game.moves} ply={ply} onSelectPly={goTo} />
          <div className="flex gap-2" role="group" aria-label="Move navigation">
            <NavButton label="First move" onClick={() => goTo(0)}>⏮</NavButton>
            <NavButton label="Previous move" onClick={() => goTo(ply - 1)}>◀</NavButton>
            <NavButton label="Next move" onClick={() => goTo(ply + 1)}>▶</NavButton>
            <NavButton label="Last move" onClick={() => goTo(lastPly)}>⏭</NavButton>
            <NavButton label="Flip board" onClick={flip}>⇅</NavButton>
          </div>
          <p className="text-xs text-zinc-500">Keys: ← → to step, Home/End to jump, F to flip.</p>
        </div>
      </div>

      <EvalGraph moves={game.moves} results={results} ply={ply} onSelectPly={goTo} />
    </div>
  );
}

function PlayerTag({ label }: { label: string }) {
  return <div className="pl-11 text-sm font-medium text-zinc-300">{label}</div>;
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex-1 rounded-md border border-zinc-700 bg-zinc-900 py-2 text-zinc-200 hover:bg-zinc-800"
    >
      {children}
    </button>
  );
}

function AnalysisProgress({
  status,
  done,
  total,
  depth,
  error,
}: {
  status: string;
  done: number;
  total: number;
  depth: number;
  error: string | null;
}) {
  if (status === "error") {
    return (
      <p role="alert" className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
        Analysis stopped: {error}
      </p>
    );
  }
  const percent = Math.round((done / total) * 100);
  const text =
    status === "loading-engine"
      ? "Loading Stockfish…"
      : status === "done"
        ? `Analysis complete · ${total} positions · depth ${depth}`
        : `Analysing position ${Math.min(done + 1, total)} of ${total} · depth ${depth}`;
  return (
    <div className="flex flex-col gap-1">
      <div className="text-xs text-zinc-400" aria-live="polite">
        {text}
      </div>
      <div className="h-1 w-full overflow-hidden rounded bg-zinc-800">
        <div className="h-full bg-sky-500 transition-[width] duration-300" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
