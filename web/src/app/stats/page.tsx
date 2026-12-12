import type { Metadata } from "next";
import { Suspense } from "react";
import SiteHeader from "@/components/SiteHeader";
import StatsDashboard from "@/components/StatsDashboard";
import { apiEnabled } from "@/lib/api";

export const metadata: Metadata = {
  title: "Player statistics · GambitIQ",
  description: "Accuracy over time, mistakes by game phase and results by opening, from games reviewed on GambitIQ.",
};

export default function StatsPage() {
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6">
      <SiteHeader />
      {apiEnabled ? (
        // The dashboard reads ?player= from the URL, which is only known in the browser.
        <Suspense fallback={<p className="text-sm text-muted">Loading…</p>}>
          <StatsDashboard />
        </Suspense>
      ) : (
        <p className="text-sm text-muted">Statistics need the GambitIQ server, which is not configured on this site.</p>
      )}
    </main>
  );
}
