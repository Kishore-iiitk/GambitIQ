import type { Metadata } from "next";
import { Suspense } from "react";
import SharedReview from "@/components/SharedReview";

export const metadata: Metadata = {
  title: "Shared game review · GambitIQ",
  description: "A chess game reviewed move by move with Stockfish on GambitIQ.",
};

// The slug is only known at request time; with Cache Components, reading it must sit inside Suspense.
export default function SharedReviewPage({ params }: PageProps<"/r/[slug]">) {
  return (
    <Suspense fallback={<p className="mx-auto w-full max-w-6xl px-4 py-6 text-sm text-zinc-400">Loading review…</p>}>
      {params.then(({ slug }) => (
        <SharedReview slug={slug} />
      ))}
    </Suspense>
  );
}
