"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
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

/** The last search is remembered on this device, so the form is filled in on the next visit. */
const LAST_SEARCH_KEY = "gambitiq.import";

function rememberedSearch(): { platform: Platform; username: string } | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LAST_SEARCH_KEY) ?? "null");
    if (saved && (saved.platform === "lichess" || saved.platform === "chesscom") && typeof saved.username === "string") {
      return saved;
    }
  } catch {
    // storage unavailable or corrupt: start empty
  }
  return null;
}

const noSubscription = () => () => {};

export default function ImportPanel({ onPick }: Props) {
  // The page is prerendered without this device's storage. On the client the panel starts again
  // (new key) with the remembered search filled in; useSyncExternalStore keeps hydration consistent.
  const onClient = useSyncExternalStore(noSubscription, () => true, () => false);
  return <Panel key={onClient ? "client" : "server"} onPick={onPick} initial={onClient ? rememberedSearch() : null} />;
}

function Panel({ onPick, initial }: Props & { initial: { platform: Platform; username: string } | null }) {
  const [platform, setPlatform] = useState<Platform>(initial?.platform ?? "lichess");
  const [username, setUsername] = useState(initial?.username ?? "");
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
      try {
        localStorage.setItem(LAST_SEARCH_KEY, JSON.stringify({ platform, username: name }));
      } catch {
        // not remembering is fine
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong while importing.");
    } finally {
      clearTimeout(slowTimer);
      setLoading(false);
      setSlow(false);
    }
  }

  return (
    <section aria-label="Import games" className="flex flex-col gap-3 glass rounded-2xl p-4">
      <h2 className="text-sm font-medium text-soft">Import your recent games</h2>
      <form onSubmit={search} className="flex flex-wrap gap-2">
        <div className="flex overflow-hidden rounded-full border border-line-strong bg-chip" role="radiogroup" aria-label="Platform">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={platform === p.id}
              onClick={() => setPlatform(p.id)}
              className={`px-3 py-1.5 text-sm ${platform === p.id ? "bg-sky-600 text-white" : "text-muted hover:bg-hover"}`}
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
          className="min-w-0 flex-1 rounded-full border border-line-strong bg-field px-4 py-1.5 text-sm text-fg placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !username.trim()}
          className="rounded-full border border-line-strong bg-chip px-3.5 py-1.5 transition-colors text-sm text-soft hover:bg-hover disabled:opacity-40"
        >
          {loading ? "Searching…" : "Find games"}
        </button>
      </form>

      {slow && (
        <p className="text-xs text-subtle" aria-live="polite">
          Waking up the server. Free hosting sleeps when idle, so the first request can take up to a minute.
        </p>
      )}
      {error && (
        <p role="alert" className="alert-error">
          {error}
        </p>
      )}
      {games && games.length === 0 && <p className="text-sm text-subtle">No recent standard games found.</p>}
      {games && games.length > 0 && (
        <ul className="flex max-h-72 flex-col divide-y divide-line overflow-y-auto rounded-xl border border-line">
          {games.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => onPick(g)}
                className="flex w-full flex-col gap-0.5 px-3 py-2 text-left text-sm hover:bg-hover"
              >
                <span className="text-fg">
                  {player(g.white, g.whiteElo)} <span className="text-subtle">vs</span> {player(g.black, g.blackElo)}
                  <span className="ml-2 font-mono text-xs text-muted">{g.result}</span>
                </span>
                <span className="text-xs text-subtle">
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
