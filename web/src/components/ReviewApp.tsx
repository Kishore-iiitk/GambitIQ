"use client";

import { useState } from "react";
import PgnInput from "./PgnInput";
import ReviewView from "./ReviewView";
import type { ParsedGame } from "@/lib/types";

interface Review {
  id: number;
  game: ParsedGame;
  depth: number;
}

export default function ReviewApp() {
  const [review, setReview] = useState<Review | null>(null);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
            Gambit<span className="text-sky-400">IQ</span>
          </h1>
          <p className="text-sm text-zinc-500">Chess game review powered by Stockfish</p>
        </div>
        {review && (
          <button
            type="button"
            onClick={() => setReview(null)}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800"
          >
            New game
          </button>
        )}
      </header>

      {review ? (
        // `key` remounts the view so analysis restarts cleanly for every new game.
        <ReviewView key={review.id} game={review.game} depth={review.depth} />
      ) : (
        <PgnInput onSubmit={(game, depth) => setReview({ id: Date.now(), game, depth })} />
      )}
    </main>
  );
}
