import Link from "next/link";
import type { ReactNode } from "react";
import ThemeToggle from "./ThemeToggle";
import { apiEnabled } from "@/lib/api";

/** Floating glass bar that stays at the top while the page scrolls. */
export default function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="glass sticky top-3 z-30 flex items-center justify-between gap-4 rounded-2xl px-4 py-2.5">
      <Link href="/" className="group flex items-center gap-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small static SVG needs no image optimisation */}
        <img src="/logo.svg" alt="" width={28} height={36} className="h-9 w-auto shrink-0 drop-shadow-sm dark:drop-shadow-[0_0_5px_rgba(186,214,255,0.45)]" />
        <span className="text-xl font-bold tracking-tight text-fg">
          Gambit<span className="text-accent">IQ</span>
        </span>
        <span className="hidden text-sm text-subtle group-hover:text-muted sm:inline">Chess game review powered by Stockfish</span>
      </Link>
      <nav className="flex items-center gap-2">
        <Link
          href="/puzzles"
          className="rounded-full px-3 py-1.5 text-sm text-soft transition-colors hover:bg-hover hover:text-fg"
        >
          Puzzles
        </Link>
        {apiEnabled && (
          <Link
            href="/stats"
            className="rounded-full px-3 py-1.5 text-sm text-soft transition-colors hover:bg-hover hover:text-fg"
          >
            Stats
          </Link>
        )}
        {children}
        <ThemeToggle />
      </nav>
    </header>
  );
}
