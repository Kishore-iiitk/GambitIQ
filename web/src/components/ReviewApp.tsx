"use client";

import { useState } from "react";
import PgnInput from "./PgnInput";
import ReviewView from "./ReviewView";
import SiteHeader from "./SiteHeader";
import type { GameOrigin } from "@/lib/api";
import type { ParsedGame } from "@/lib/types";

interface Review {
  id: number;
  game: ParsedGame;
  depth: number;
  origin: GameOrigin;
}

export default function ReviewApp() {
  const [review, setReview] = useState<Review | null>(null);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <SiteHeader>
        {review && (
          <button
            type="button"
            onClick={() => {
              setReview(null);
              window.history.replaceState(null, "", "/");
            }}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800"
          >
            New game
          </button>
        )}
      </SiteHeader>

      {review ? (
        // `key` remounts the view so analysis restarts cleanly for every new game.
        <ReviewView key={review.id} game={review.game} depth={review.depth} origin={review.origin} />
      ) : (
        <PgnInput onSubmit={(game, depth, origin) => setReview({ id: Date.now(), game, depth, origin })} />
      )}
    </main>
  );
}
