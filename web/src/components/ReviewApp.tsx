"use client";

import { useEffect, useState } from "react";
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

type View = "input" | "review";

/** Marks the history entries this page creates, so the browser's Back and Forward move between the two views. */
const HISTORY_KEY = "gambitiq";

export default function ReviewApp() {
  const [review, setReview] = useState<Review | null>(null);
  const [view, setView] = useState<View>("input");

  useEffect(() => {
    const onPop = (event: PopStateEvent) => setView(event.state?.[HISTORY_KEY] === "review" ? "review" : "input");
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function open(next: Review) {
    setReview(next);
    setView("review");
    window.history.pushState({ [HISTORY_KEY]: "review" }, "", "/");
  }

  function newGame() {
    setView("input");
    window.history.pushState({ [HISTORY_KEY]: "input" }, "", "/");
  }

  function backToReview() {
    // Normally the review is the previous history entry: step back to it so Back/Forward stay in order.
    if (window.history.state?.[HISTORY_KEY] === "input") {
      window.history.back();
    } else {
      setView("review");
      window.history.pushState({ [HISTORY_KEY]: "review" }, "", "/");
    }
  }

  const buttonClass =
    "rounded-full border border-line-strong bg-chip px-3.5 py-1.5 text-sm text-soft transition-colors hover:bg-hover";

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <SiteHeader>
        {review && view === "review" && (
          <button type="button" onClick={newGame} className={buttonClass}>
            New game
          </button>
        )}
        {review && view === "input" && (
          <button type="button" onClick={backToReview} className={buttonClass}>
            ← Back to review
          </button>
        )}
      </SiteHeader>

      {/* Both views stay mounted, so going back finds the review (with its analysis) and the imported
          games exactly as they were. Only one is shown at a time. */}
      <div hidden={view !== "input"}>
        <PgnInput onSubmit={(game, depth, origin) => open({ id: Date.now(), game, depth, origin })} />
      </div>
      {review && (
        <div hidden={view !== "review"}>
          {/* `key` remounts the view so analysis restarts cleanly for every new game. */}
          <ReviewView
            key={review.id}
            game={review.game}
            depth={review.depth}
            origin={review.origin}
            active={view === "review"}
          />
        </div>
      )}
    </main>
  );
}
