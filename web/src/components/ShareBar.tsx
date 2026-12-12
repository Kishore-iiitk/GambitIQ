"use client";

import { useState } from "react";
import { ApiError, buildReviewPayload, saveReview, SLOW_REQUEST_MS, type GameOrigin } from "@/lib/api";
import type { GameReview } from "@/lib/review";
import type { ParsedGame, PositionAnalysis } from "@/lib/types";

interface Props {
  game: ParsedGame;
  results: (PositionAnalysis | null)[];
  review: GameReview | null;
  depth: number;
  origin: GameOrigin;
  /** Set when this review is already saved (e.g. opened from a shared link). */
  initialSlug?: string;
  analysisDone: boolean;
}

const PLATFORM_NAMES = { lichess: "Lichess", chesscom: "Chess.com" } as const;

export default function ShareBar({ game, results, review, depth, origin, initialSlug, analysisDone }: Props) {
  const [slug, setSlug] = useState<string | null>(initialSlug ?? null);
  const [saving, setSaving] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const ready = analysisDone && review?.accuracy != null;
  const link = slug && typeof window !== "undefined" ? `${window.location.origin}/r/${slug}` : null;

  async function save() {
    if (!review) return;
    setSaving(true);
    setError(null);
    const slowTimer = setTimeout(() => setSlow(true), SLOW_REQUEST_MS);
    try {
      const { slug: saved } = await saveReview(buildReviewPayload(game, results, review, depth, origin));
      setSlug(saved);
      window.history.replaceState(window.history.state, "", `/r/${saved}`); // keep the entry's Back/Forward marker
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save this review.");
    } finally {
      clearTimeout(slowTimer);
      setSaving(false);
      setSlow(false);
    }
  }

  async function copy() {
    if (!link) return;
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      {link ? (
        <>
          <input
            readOnly
            value={link}
            aria-label="Share link"
            onFocus={(e) => e.target.select()}
            className="min-w-0 flex-1 rounded-full border border-line-strong bg-field px-4 py-1.5 font-mono text-xs text-soft"
          />
          <button
            type="button"
            onClick={copy}
            className="rounded-full bg-sky-600 px-4 py-1.5 font-medium text-white transition hover:brightness-110"
          >
            {copied ? "Copied" : "Copy link"}
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={save}
          disabled={!ready || saving}
          title={ready ? undefined : "Available when the analysis is complete"}
          className="rounded-full bg-sky-600 px-4 py-1.5 font-medium text-white transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {saving ? "Saving…" : "Save & share"}
        </button>
      )}
      {origin.url && origin.source !== "paste" && (
        <a href={origin.url} target="_blank" rel="noreferrer" className="text-muted underline hover:text-soft">
          View on {PLATFORM_NAMES[origin.source]}
        </a>
      )}
      {slow && <span className="text-xs text-subtle">Waking up the server, this can take up to a minute…</span>}
      {error && (
        <span role="alert" className="text-err">
          {error}
        </span>
      )}
    </div>
  );
}
