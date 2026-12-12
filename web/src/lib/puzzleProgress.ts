import { useSyncExternalStore } from "react";
import { nextRating, START_RATING, type Puzzle } from "./puzzles";
import { skillThemes } from "./puzzleThemes";

/** The solver's puzzle record, kept in the browser (there are no accounts). */
export interface PuzzleProgress {
  rating: number;
  played: number;
  solved: number;
  streak: number;
  bestStreak: number;
  /** Solved / played per skill theme. */
  themes: Record<string, { solved: number; played: number }>;
  /** Recently played puzzle ids, newest last, so they are not served again soon. */
  recent: string[];
}

export const EMPTY_PROGRESS: PuzzleProgress = {
  rating: START_RATING,
  played: 0,
  solved: 0,
  streak: 0,
  bestStreak: 0,
  themes: {},
  recent: [],
};

const KEY = "gambitiq.puzzles";
const RECENT = 1000;

/** The record after one more puzzle, and how much the rating moved. */
export function recordResult(p: PuzzleProgress, puzzle: Puzzle, solved: boolean): { progress: PuzzleProgress; change: number } {
  const rating = nextRating(p.rating, puzzle.rating, solved, p.played);
  const themes = { ...p.themes };
  for (const t of skillThemes(puzzle.themes)) {
    const was = themes[t] ?? { solved: 0, played: 0 };
    themes[t] = { solved: was.solved + (solved ? 1 : 0), played: was.played + 1 };
  }
  const streak = solved ? p.streak + 1 : 0;
  const progress: PuzzleProgress = {
    rating,
    played: p.played + 1,
    solved: p.solved + (solved ? 1 : 0),
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
    themes,
    recent: [...p.recent.filter((id) => id !== puzzle.id), puzzle.id].slice(-RECENT),
  };
  return { progress, change: rating - p.rating };
}

/** The record with a puzzle noted as seen but not played (skipped), so it is not served again soon. */
export function markSeen(p: PuzzleProgress, id: string): PuzzleProgress {
  return { ...p, recent: [...p.recent.filter((r) => r !== id), id].slice(-RECENT) };
}

/** Themes with the lowest success rate among those played at least `min` times. */
export function weakestThemes(p: PuzzleProgress, min = 3, count = 5): { theme: string; solved: number; played: number }[] {
  return Object.entries(p.themes)
    .filter(([, r]) => r.played >= min)
    .map(([theme, r]) => ({ theme, ...r }))
    .sort((a, b) => a.solved / a.played - b.solved / b.played || b.played - a.played)
    .slice(0, count);
}

// --- browser storage, shared by every component that reads it ------------------------------------

const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedValue: PuzzleProgress = EMPTY_PROGRESS;

function parse(raw: string | null): PuzzleProgress {
  if (!raw) return EMPTY_PROGRESS;
  try {
    const value = JSON.parse(raw) as Partial<PuzzleProgress>;
    return { ...EMPTY_PROGRESS, ...value };
  } catch {
    return EMPTY_PROGRESS;
  }
}

function read(): PuzzleProgress {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked (private mode); the trainer still works for the visit.
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedValue = parse(raw);
  }
  return cachedValue;
}

export function saveProgress(p: PuzzleProgress): void {
  const raw = JSON.stringify(p);
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Not stored: keep it for this visit.
  }
  cachedRaw = raw;
  cachedValue = p;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => e.key === KEY && listener(); // another tab
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** The saved record; the empty one during server rendering. */
export function usePuzzleProgress(): PuzzleProgress {
  return useSyncExternalStore(subscribe, read, () => EMPTY_PROGRESS);
}

/** The latest record, outside React (e.g. inside an async handler). */
export function currentProgress(): PuzzleProgress {
  return read();
}
