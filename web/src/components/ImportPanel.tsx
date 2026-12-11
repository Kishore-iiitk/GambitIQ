"use client";

import { useState, type FormEvent } from "react";
import { ApiError, importGames, SLOW_REQUEST_MS, type ImportedGame, type Platform } from "@/lib/api";

interface Props {
  onPick: (game: ImportedGame) => void;
}

const PLATFORMS: { id: Platform; name: string }[] = [
  { id: "lichess", name: "Lichess" },
  { id: "chesscom", name: "Chess.com" },
];

function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function player(name: string, elo: number | null): string {
  return elo ? `${name} (${elo})` : name;
}

export default function ImportPanel({ onPick }: Props) {
  const [platform, setPlatform] = useState<Platform>("lichess");
  const [username, setUsername] = useState("");
  const [games, setGames] = useState<ImportedGame[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function search(event: FormEvent) {
    event.preventDefault();
    const name = username.trim();
    if (!name) return;
    setLoading(true);
    setSlow(false);
    setError(null);
    setGames(null);
    const slowTimer = setTimeout(() => setSlow(true), SLOW_REQUEST_MS);
    try {
      setGames(await importGames(platform, name));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong while importing.");
    } finally {
      clearTimeout(slowTimer);
      setLoading(false);
      setSlow(false);
    }
  }

  return (
    <section aria-label="Import games" className="flex flex-col gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
      <h2 className="text-sm font-medium text-zinc-300">Import your recent games</h2>
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <div className="flex overflow-hidden rounded-md border border-zinc-700" role="radiogroup" aria-label="Platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={platform === p.id}
              onClick={() => setPlatform(p.id)}
              className={`px-3 py-1.5 text-sm ${platform === p.id ? "bg-zinc-700 text-white" : "text-zinc-400 hover:bg-zinc-800"}`}
            >
              {p.name}
            </button>
          ))}
        </div>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Username"
          aria-label="Username"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !username.trim()}
          className="rounded-md border border-zinc-700 px-3 py-1.5 text-sm text-zinc-200 hover:bg-zinc-800 disabled:opacity-40"
        >
          {loading ? "Searching…" : "Find games"}
        </button>
      </form>

      {slow && (
        <p className="text-xs text-zinc-500" aria-live="polite">
          Waking up the server. Free hosting sleeps when idle, so the first request can take up to a minute.
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      {games && games.length === 0 && <p className="text-sm text-zinc-500">No recent standard games found.</p>}
      {games && games.length > 0 && (
        <ul className="flex max-h-72 flex-col divide-y divide-zinc-800 overflow-y-auto rounded-md border border-zinc-800">
          {games.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => onPick(g)}
                className="flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm hover:bg-zinc-800"
              >
                <span className="text-zinc-100">
                  {player(g.white, g.whiteElo)} <span className="text-zinc-500">vs</span> {player(g.black, g.blackElo)}
                  <span className="ml-2 font-mono text-xs text-zinc-400">{g.result}</span>
                </span>
                <span className="text-xs text-zinc-500">
                  {[g.timeClass, formatDate(g.playedAt), g.opening].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
