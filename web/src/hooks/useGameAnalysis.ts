"use client";

import { useEffect, useState } from "react";
import { EngineTerminatedError } from "@/lib/engine";
import { createEngine } from "@/lib/engineSettings";
import type { ParsedGame, PositionAnalysis } from "@/lib/types";

export type AnalysisStatus = "loading-engine" | "analyzing" | "done" | "error";

export interface GameAnalysis {
  /** results[i] is the analysis of game.fens[i], or null while pending. */
  results: (PositionAnalysis | null)[];
  status: AnalysisStatus;
  analyzedCount: number;
  error: string | null;
  /** CPU threads the engine uses (1 until the engine starts). */
  threads: number;
}

const MULTI_PV = 3;

/**
 * Analyse every position of `game` with Stockfish, one after another, streaming results
 * so the user can browse while analysis continues.
 * With `preloaded` results (a saved review) the engine is not started at all.
 * The parent should remount this hook (via `key`) for a new game or depth.
 */
export function useGameAnalysis(game: ParsedGame, depth: number, preloaded?: PositionAnalysis[]): GameAnalysis {
  const [results, setResults] = useState<(PositionAnalysis | null)[]>(() => preloaded ?? game.fens.map(() => null));
  const [status, setStatus] = useState<AnalysisStatus>(preloaded ? "done" : "loading-engine");
  const [error, setError] = useState<string | null>(null);
  const [threads, setThreads] = useState(1);

  useEffect(() => {
    if (preloaded) return;
    let cancelled = false;
    const { engine, threads: engineThreads } = createEngine("game");

    (async () => {
      try {
        await engine.newGame();
        if (cancelled) return;
        setThreads(engineThreads);
        setStatus("analyzing");

        for (let i = 0; i < game.fens.length; i++) {
          const analysis = await engine.analyze(game.fens[i], { depth, multiPv: MULTI_PV });
          if (cancelled) return;
          setResults((prev) => {
            const next = prev.slice();
            next[i] = analysis;
            return next;
          });
        }
        setStatus("done");
      } catch (err) {
        if (cancelled || err instanceof EngineTerminatedError) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : String(err));
      }
    })();

    return () => {
      cancelled = true;
      engine.terminate();
    };
  }, [game, depth, preloaded]);

  return {
    results,
    status,
    analyzedCount: results.filter(Boolean).length,
    error,
    threads,
  };
}
