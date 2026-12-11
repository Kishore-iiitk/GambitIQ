"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import ReviewView from "./ReviewView";
import SiteHeader from "./SiteHeader";
import { apiEnabled, ApiError, fetchReview, SLOW_REQUEST_MS, type StoredReview } from "@/lib/api";
import { parsePgn } from "@/lib/pgn";
import type { ParsedGame } from "@/lib/types";

type State =
  | { status: "loading"; slow: boolean }
  | { status: "error"; message: string }
  | { status: "ready"; review: StoredReview; game: ParsedGame };

export default function SharedReview({ slug }: { slug: string }) {
  const [state, setState] = useState<State>(
    apiEnabled
      ? { status: "loading", slow: false }
      : { status: "error", message: "Sharing isn't set up on this site." },
  );

  useEffect(() => {
    if (!apiEnabled) return;
    let alive = true;
    const slowTimer = setTimeout(() => alive && setState({ status: "loading", slow: true }), SLOW_REQUEST_MS);

    fetchReview(slug)
      .then((review) => {
        const game = parsePgn(review.pgn);
        if (game.fens.length !== review.analysis.length) throw new Error("This saved review is damaged.");
        if (alive) setState({ status: "ready", review, game });
      })
      .catch((err) => {
        if (!alive) return;
        const message =
          err instanceof ApiError && err.status === 404
            ? "This review doesn't exist. The link may be mistyped."
            : err instanceof Error
              ? err.message
              : "Couldn't load this review.";
        setState({ status: "error", message });
      })
      .finally(() => clearTimeout(slowTimer));

    return () => {
      alive = false;
      clearTimeout(slowTimer);
    };
  }, [slug]);

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <SiteHeader>
        <Link href="/" className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800">
          Review your game
        </Link>
      </SiteHeader>

      {state.status === "loading" && (
        <p className="text-sm text-zinc-400" aria-live="polite">
          Loading review…
          {state.slow && " Waking up the server. Free hosting sleeps when idle, so this can take up to a minute."}
        </p>
      )}
      {state.status === "error" && (
        <p role="alert" className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
          {state.message}
        </p>
      )}
      {state.status === "ready" && (
        <ReviewView
          game={state.game}
          depth={state.review.depth}
          origin={{ source: state.review.source, url: state.review.sourceUrl ?? undefined }}
          saved={{ results: state.review.analysis, slug: state.review.slug }}
        />
      )}
    </main>
  );
}
