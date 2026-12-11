"use client";

import { useEffect, useMemo, useState } from "react";
import { loadOpeningBook, type OpeningBook } from "@/lib/openings";
import { reviewGame, type GameReview } from "@/lib/review";
import type { ParsedGame, PositionAnalysis } from "@/lib/types";

type BookState = { status: "loading" } | { status: "ready"; book: OpeningBook } | { status: "failed" };

/** Labels and accuracy for a game, recomputed as engine results stream in. */
export function useGameReview(game: ParsedGame, results: (PositionAnalysis | null)[]): GameReview | null {
  const [bookState, setBookState] = useState<BookState>({ status: "loading" });

  useEffect(() => {
    let alive = true;
    loadOpeningBook()
      .then((book) => alive && setBookState({ status: "ready", book }))
      .catch(() => alive && setBookState({ status: "failed" }));
    return () => {
      alive = false;
    };
  }, []);

  return useMemo(() => {
    // Wait for the (small) opening book so book moves don't flicker between labels.
    if (bookState.status === "loading") return null;
    return reviewGame(game, results, bookState.status === "ready" ? bookState.book : null);
  }, [game, results, bookState]);
}
