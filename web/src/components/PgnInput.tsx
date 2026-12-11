"use client";

import { useState, useSyncExternalStore, type ChangeEvent, type FormEvent } from "react";
import ImportPanel from "./ImportPanel";
import { apiEnabled, type GameOrigin, type ImportedGame } from "@/lib/api";
import {
  availableThreads,
  multiThreadPreferred,
  setMultiThreadPreferred,
  subscribeEngineSettings,
  threadingSupported,
} from "@/lib/engineSettings";
import { parsePgn, PgnError } from "@/lib/pgn";
import { SAMPLE_PGN } from "@/lib/sampleGames";
import type { ParsedGame } from "@/lib/types";

export const DEPTH_OPTIONS = [
  { depth: 12, label: "Fast", hint: "depth 12" },
  { depth: 14, label: "Balanced", hint: "depth 14" },
  { depth: 16, label: "Deep", hint: "depth 16" },
  { depth: 18, label: "Deepest", hint: "depth 18, slow" },
] as const;

export const DEFAULT_DEPTH = 14;

interface Props {
  onSubmit: (game: ParsedGame, depth: number, origin: GameOrigin) => void;
}

export default function PgnInput({ onSubmit }: Props) {
  const [pgn, setPgn] = useState("");
  const [depth, setDepth] = useState<number>(DEFAULT_DEPTH);
  const [error, setError] = useState<string | null>(null);
  // Browser-only facts: during server rendering the option is simply hidden.
  const canUseThreads = useSyncExternalStore(subscribeEngineSettings, threadingSupported, () => false);
  const useThreads = useSyncExternalStore(subscribeEngineSettings, multiThreadPreferred, () => true);

  function submit(text: string, origin: GameOrigin) {
    try {
      onSubmit(parsePgn(text), depth, origin);
    } catch (err) {
      setError(err instanceof PgnError ? err.message : "Something went wrong reading this PGN.");
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit(pgn, { source: "paste" });
  }

  function handlePick(game: ImportedGame) {
    setPgn(game.pgn);
    submit(game.pgn, { source: game.platform, url: game.url });
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPgn(await file.text());
    setError(null);
    event.target.value = "";
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      {apiEnabled && <ImportPanel onPick={handlePick} />}
      <form onSubmit={handleSubmit} className="flex w-full flex-col gap-4">
        <label htmlFor="pgn" className="text-sm font-medium text-zinc-300">
          Paste your game in PGN format
        </label>
        <textarea
          id="pgn"
          value={pgn}
          onChange={(e) => {
            setPgn(e.target.value);
            setError(null);
          }}
          rows={12}
          spellCheck={false}
          placeholder={'[White "You"]\n[Black "Opponent"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 ...'}
          className="w-full resize-y rounded-lg border border-zinc-700 bg-zinc-900 p-3 font-mono text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-sky-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            onClick={() => {
              setPgn(SAMPLE_PGN);
              setError(null);
            }}
            className="rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
          >
            Load sample game
          </button>
          <label className="cursor-pointer rounded-md border border-zinc-700 px-3 py-1.5 text-zinc-300 hover:bg-zinc-800">
            Upload .pgn
            <input type="file" accept=".pgn,.txt,text/plain" onChange={handleFile} className="sr-only" />
          </label>

          <label className="ml-auto flex items-center gap-2 text-zinc-400">
            Analysis
            <select
              value={depth}
              onChange={(e) => setDepth(Number(e.target.value))}
              className="rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-zinc-100"
            >
              {DEPTH_OPTIONS.map((o) => (
                <option key={o.depth} value={o.depth}>
                  {o.label} ({o.hint})
                </option>
              ))}
            </select>
          </label>
        </div>

        {canUseThreads && (
          <label className="flex cursor-pointer items-center justify-end gap-2 text-xs text-zinc-400">
            <input
              type="checkbox"
              checked={useThreads}
              onChange={(e) => setMultiThreadPreferred(e.target.checked)}
              className="accent-sky-500"
            />
            Use {availableThreads()} CPU cores (faster)
          </label>
        )}

        {error && (
          <p role="alert" className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-sm text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={!pgn.trim()}
          className="rounded-lg bg-sky-600 px-4 py-2.5 font-semibold text-white hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Review game
        </button>
        <p className="text-center text-xs text-zinc-500">
          Analysis runs in your browser with Stockfish. Your game is only sent to the server if you choose to share it.
        </p>
      </form>
    </div>
  );
}
