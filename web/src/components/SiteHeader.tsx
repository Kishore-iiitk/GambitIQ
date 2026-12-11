import Link from "next/link";
import type { ReactNode } from "react";

export default function SiteHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="flex items-center justify-between gap-4">
      <Link href="/" className="group">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
          Gambit<span className="text-sky-400">IQ</span>
        </h1>
        <p className="text-sm text-zinc-500 group-hover:text-zinc-400">Chess game review powered by Stockfish</p>
      </Link>
      {children}
    </header>
  );
}
