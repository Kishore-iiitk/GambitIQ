"use client";

import { useEffect, useMemo, useReducer, useState } from "react";
import Board from "./Board";
import EngineLines, { SHOWN_MOVES } from "./EngineLines";
import EvalBar from "./EvalBar";
import EvalGraph from "./EvalGraph";
import ExplorePanel from "./ExplorePanel";
import GameHeader, { playerLabel } from "./GameHeader";
import GameSummary from "./GameSummary";
import MoveInsight from "./MoveInsight";
import MoveList from "./MoveList";
import ShareBar from "./ShareBar";
import { useGameAnalysis } from "@/hooks/useGameAnalysis";
import { useGameReview } from "@/hooks/useGameReview";
import { useLiveAnalysis } from "@/hooks/useLiveAnalysis";
import { apiEnabled, type GameOrigin } from "@/lib/api";
import { classifyMove } from "@/lib/classify";
import { cachedCoachNotes } from "@/lib/coach";
import { cachedPvToSan } from "@/lib/san";
import {
  exploreReducer,
  initialExplore,
  playMove,
  shownFen,
  shownMoves,
  uciToInput,
  type ExploreAction,
  type MoveInput,
} from "@/lib/explore";
import type { GameMove, ParsedGame, PositionAnalysis } from "@/lib/types";

interface Props {
  game: ParsedGame;
  depth: number;
  origin: GameOrigin;
  /** A saved review: engine results to show instead of running Stockfish, and its share slug. */
  saved?: { results: PositionAnalysis[]; slug: string };
  /** False while the review is hidden behind the input screen: keyboard shortcuts are then ignored. */
  active?: boolean;
}

export default function ReviewView({ game, depth, origin, saved, active = true }: Props) {
  const { results, status, analyzedCount, error } = useGameAnalysis(game, depth, saved?.results);
  const review = useGameReview(game, results);
  const live = useLiveAnalysis(depth);
  const [nav, dispatch] = useReducer(
    (state: typeof initialExplore, action: ExploreAction) => exploreReducer(state, action, game.moves),
    initialExplore,
  );
  const [orientation, setOrientation] = useState<"white" | "black">("white");

  const { ply, variation } = nav;
  const lastPly = game.moves.length;
  const goTo = (target: number) => dispatch({ type: "goto", ply: target });
  const flip = () => setOrientation((o) => (o === "white" ? "black" : "white"));

  useEffect(() => {
    if (!active) return;
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const actions: Record<string, ExploreAction> = {
        ArrowLeft: { type: "back" },
        ArrowRight: { type: "forward" },
        Home: { type: "goto", ply: 0 },
        End: { type: "goto", ply: lastPly },
        Escape: { type: "exit" },
      };
      if (actions[event.key]) {
        event.preventDefault();
        dispatch(actions[event.key]);
      } else if (event.key === "f") {
        setOrientation((o) => (o === "white" ? "black" : "white"));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lastPly, active]);

  // Once the analysis is done, prepare every move's engine lines and coach notes in idle time,
  // so stepping through the game never has to work them out on the spot.
  useEffect(() => {
    if (status !== "done" || !review) return;
    let cancelled = false;
    let i = 0;
    const idle: (cb: (d: { timeRemaining(): number }) => void) => unknown =
      typeof window.requestIdleCallback === "function"
        ? (cb) => window.requestIdleCallback(cb)
        : (cb) => setTimeout(() => cb({ timeRemaining: () => 8 }), 50);
    const work = (deadline: { timeRemaining(): number }) => {
      while (!cancelled && i < results.length && deadline.timeRemaining() > 2) {
        const here = results[i];
        if (here) for (const line of here.lines) cachedPvToSan(here.fen, line.pv, SHOWN_MOVES);
        const move = game.moves[i];
        const label = review.moves[i]?.label;
        const next = results[i + 1];
        if (move && label && here && next) {
          cachedCoachNotes({ move, previousMove: game.moves[i - 1] ?? null, label, before: here, after: next });
        }
        i++;
      }
      if (!cancelled && i < results.length) idle(work);
    };
    idle(work);
    return () => {
      cancelled = true;
    };
  }, [status, review, results, game]);

  // Analysis of any position: the game's own analysis first, then side-line analysis.
  const gameIndexByFen = useMemo(() => new Map(game.fens.map((f, i) => [f, i])), [game]);
  const analysisFor = (f: string): PositionAnalysis | null => {
    const i = gameIndexByFen.get(f);
    return (i !== undefined ? results[i] : null) ?? live.get(f);
  };

  const fen = shownFen(nav, game.fens);
  const inSideLine = variation !== null && nav.index > 0;
  const { last: lastMove, previous: previousMove } = shownMoves(nav, game.moves);
  const analysis = inSideLine ? analysisFor(fen) : results[ply];

  // While exploring, analyse the position on screen, and the one before it so the move can be labelled.
  const wantedFens = inSideLine ? [fen, lastMove!.fenBefore].filter((f) => !analysisFor(f)) : [];
  const wantedKey = wantedFens.join("|");
  useEffect(() => {
    live.want(wantedKey ? wantedKey.split("|") : []);
  }, [live, wantedKey]);

  const labelSideMove = (move: GameMove, previous: GameMove | null) => {
    const before = analysisFor(move.fenBefore);
    const after = analysisFor(move.fenAfter);
    return before && after ? classifyMove({ move, previousMove: previous, before, after, inBook: false }) : null;
  };
  const sideReviews = variation
    ? variation.moves.map((m, i) => labelSideMove(m, i > 0 ? variation.moves[i - 1] : (game.moves[variation.startPly - 1] ?? null)))
    : [];
  const lastReview = inSideLine ? sideReviews[nav.index - 1] : ply > 0 ? (review?.moves[ply - 1] ?? null) : null;

  const handleMove = (input: MoveInput): boolean => {
    const move = playMove(fen, input);
    if (!move) return false;
    dispatch({ type: "play", move });
    return true;
  };
  const total = game.fens.length;
  const whiteName = playerLabel(game.headers, "White");
  const blackName = playerLabel(game.headers, "Black");
  const accuracy = review?.accuracy;
  const top = orientation === "white" ? { name: blackName, acc: accuracy?.black } : { name: whiteName, acc: accuracy?.white };
  const bottom = orientation === "white" ? { name: whiteName, acc: accuracy?.white } : { name: blackName, acc: accuracy?.black };
  const reviews = review?.moves ?? game.moves.map(() => null);

  return (
    <div className="flex flex-col gap-4">
      <GameHeader headers={game.headers} />

      <AnalysisProgress status={status} done={analyzedCount} total={total} depth={depth} error={error} />

      {apiEnabled && (
        <ShareBar
          game={game}
          results={results}
          review={review}
          depth={depth}
          origin={origin}
          initialSlug={saved?.slug}
          analysisDone={status === "done"}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <PlayerTag label={top.name} accuracy={top.acc} />
          <div className="flex gap-2">
            <EvalBar score={analysis?.lines[0]?.score ?? null} orientation={orientation} />
            <div className="w-[min(82vw,560px)]">
              <Board
                fen={fen}
                orientation={orientation}
                lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
                lastMoveLabel={lastReview?.label ?? null}
                bestMove={analysis?.bestMove ?? null}
                onMove={handleMove}
              />
            </div>
          </div>
          <PlayerTag label={bottom.name} accuracy={bottom.acc} />
          {/* Always in the same place: under the board, and pinned to the bottom of the screen on phones. */}
          <div
            className="glass sticky bottom-3 z-20 mt-1 flex gap-1.5 rounded-2xl p-1.5 lg:static"
            role="group"
            aria-label="Move navigation"
          >
            <NavButton label="First move" onClick={() => goTo(0)}>⏮</NavButton>
            <NavButton label="Previous move" onClick={() => dispatch({ type: "back" })}>◀</NavButton>
            <NavButton label="Next move" onClick={() => dispatch({ type: "forward" })}>▶</NavButton>
            <NavButton label="Last move" onClick={() => goTo(lastPly)}>⏭</NavButton>
            <NavButton label="Flip board" onClick={flip}>⇅</NavButton>
          </div>
        </div>

        {/* On wide screens this column is exactly as tall as the board column; the move list scrolls inside it. */}
        <div className="relative min-w-0">
          <div className="flex flex-col gap-3 lg:absolute lg:inset-0">
            <MoveInsight
              move={lastMove}
              review={lastReview ?? null}
              opening={review?.opening ?? null}
              previous={previousMove}
              before={lastMove ? (inSideLine ? analysisFor(lastMove.fenBefore) : results[ply - 1]) : null}
              after={analysis}
            />
            {variation && (
              <ExplorePanel
                from={game.moves[variation.startPly - 1] ?? null}
                moves={variation.moves}
                reviews={sideReviews}
                index={nav.index}
                onSeek={(index) => dispatch({ type: "seek", index })}
                onExit={() => dispatch({ type: "exit" })}
              />
            )}
            <EngineLines
              fen={fen}
              analysis={analysis}
              status={inSideLine ? "analyzing" : status}
              onPlayMove={(uci) => handleMove(uciToInput(uci))}
            />
            <MoveList moves={game.moves} reviews={reviews} ply={ply} onSelectPly={goTo} />
          </div>
        </div>
      </div>

      <p className="-mt-1 text-xs text-subtle">
        Move pieces or click an engine line to explore other moves. Keys: ← → to step, Home/End to jump, Esc to return
        to the game, F to flip.
      </p>

      <EvalGraph moves={game.moves} results={results} reviews={reviews} ply={ply} onSelectPly={goTo} />

      <GameSummary review={review} whiteName={whiteName} blackName={blackName} />
    </div>
  );
}

function PlayerTag({ label, accuracy }: { label: string; accuracy: number | null | undefined }) {
  return (
    <div className="flex items-center justify-between pl-11 text-sm font-medium text-soft">
      <span className="truncate">{label}</span>
      {accuracy != null && (
        <span className="rounded-full bg-chip px-2.5 py-0.5 font-mono text-xs text-soft" title="Accuracy">
          {accuracy.toFixed(1)}%
        </span>
      )}
    </div>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex-1 rounded-xl py-2 text-lg leading-none text-soft transition-colors hover:bg-hover hover:text-fg active:scale-95"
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
      <p role="alert" className="alert-error">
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
      <div className="text-xs text-muted" aria-live="polite">
        {text}
      </div>
      <div className="h-1 w-full overflow-hidden rounded-full bg-chip">
        <div className="h-full rounded-full bg-sky-600 transition-[width] duration-300" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
