"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createEngine } from "@/lib/engineSettings";
import { LiveAnalyzer } from "@/lib/liveAnalysis";
import type { PositionAnalysis } from "@/lib/types";

const MULTI_PV = 3;

/**
 * On-demand analysis for positions outside the game (side lines the user explores).
 * Uses its own Stockfish worker, started the first time a position is wanted.
 */
export function useLiveAnalysis(depth: number) {
  const [, setVersion] = useState(0);
  const ref = useRef<LiveAnalyzer | null>(null);

  useEffect(
    () => () => {
      ref.current?.dispose();
      ref.current = null;
    },
    [],
  );

  // Stable across renders; a finished analysis re-renders the component through `setVersion`.
  return useMemo(
    () => ({
      /** Positions to analyse now, most important first. An empty list stops any search. */
      want(fens: string[]) {
        if (fens.length === 0 && !ref.current) return;
        ref.current ??= new LiveAnalyzer(() => createEngine("explore").engine, { depth, multiPv: MULTI_PV }, () =>
          setVersion((v) => v + 1),
        );
        ref.current.want(fens);
      },
      get(fen: string): PositionAnalysis | null {
        return ref.current?.get(fen) ?? null;
      },
    }),
    [depth],
  );
}
