import type { Metadata } from "next";
import { Suspense } from "react";
import PuzzleTrainer from "@/components/PuzzleTrainer";
import SiteHeader from "@/components/SiteHeader";

export const metadata: Metadata = {
  title: "Puzzle trainer · GambitIQ",
  description: "Chess puzzles rated 1000 to 2000 from the Lichess puzzle database, by theme, with a rating that follows your progress.",
};

export default function PuzzlesPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <SiteHeader />
      {/* The trainer reads ?theme= from the URL, which is only known in the browser. */}
      <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
        <PuzzleTrainer />
      </Suspense>
    </main>
  );
}
