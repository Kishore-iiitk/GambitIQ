"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Board from "./Board";
import type { MoveInput } from "@/lib/explore";
import {
  isPromotion,
  judge,
  loadChunk,
  loadIndex,
  pickChunk,
  pickPuzzle,
  playUciMove,
  setup,
  type Puzzle,
  type PuzzleIndex,
} from "@/lib/puzzles";
import { currentProgress, markSeen, recordResult, saveProgress, usePuzzleProgress, weakestThemes } from "@/lib/puzzleProgress";
import { skillThemes, THEME_GROUPS, themeName } from "@/lib/puzzleThemes";
import { formatSanLine, pvToSan } from "@/lib/san";

type Feedback = "start" | "good" | "wrong" | null;

interface Game {
  puzzle: Puzzle;
  solver: "w" | "b";
  /** Shown position; `ply` indexes the next move of puzzle.moves the solver must find. */
  fen: string;
  ply: number;
  lastMove: { from: string; to: string } | null;
  /** Badge on the last move: right or wrong. Null while it is simply the solver's turn. */
  mark: "correct" | "wrong" | null;
  status: "intro" | "playing" | "solved" | "revealed";
  /** A wrong move, a hint or the solution: the puzzle no longer counts as solved. */
  failed: boolean;
  /** Rating change once the result is recorded; null before. */
  change: number | null;
  hint: string | null;
  feedback: Feedback;
}

const SIDE = { w: "White", b: "Black" } as const;
const PROMOTIONS = [
  ["q", "Queen", "♛"],
  ["r", "Rook", "♜"],
  ["b", "Bishop", "♝"],
  ["n", "Knight", "♞"],
] as const;

/** The moves of the solution from the position the solver starts in, e.g. "24. Qg8+ Kxg8 25. Rf8#". */
function solutionText(puzzle: Puzzle): string {
  const start = setup(puzzle);
  return formatSanLine(pvToSan(start.fen, puzzle.moves.slice(1), puzzle.moves.length));
}

export default function PuzzleTrainer() {
  const router = useRouter();
  const theme = useSearchParams().get("theme");
  const progress = usePuzzleProgress();

  const [index, setIndex] = useState<PuzzleIndex | null>(null);
  const [game, setGameState] = useState<Game | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null);

  // Handlers read the latest game from a ref, so timers and clicks never act on a stale copy.
  const gameRef = useRef<Game | null>(null);
  const setGame = (next: Game) => {
    gameRef.current = next;
    setGameState(next);
  };

  // Every new puzzle starts a new generation; timers from an older one do nothing.
  const generation = useRef(0);
  const timers = useRef<number[]>([]);
  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => {
    const mine = generation.current;
    timers.current.push(window.setTimeout(() => mine === generation.current && fn(), ms));
  };

  const loadNext = useCallback(async () => {
    const mine = ++generation.current;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    try {
      const idx = await loadIndex();
      if (mine !== generation.current) return;
      setIndex(idx);
      setError(null);
      setPromotion(null);

      const p = currentProgress();
      const target = Math.min(Math.max(p.rating, idx.ratingMin), idx.ratingMax);
      let puzzle: Puzzle | null = null;
      // Try a few chunks; if everything near the target has been seen, allow repeats.
      for (const seen of [new Set(p.recent), new Set<string>()]) {
        for (let i = 0; i < 5 && !puzzle; i++) {
          const chunk = pickChunk(idx, target, theme);
          if (!chunk) break;
          puzzle = pickPuzzle(await loadChunk(chunk.file), target, theme, seen);
        }
        if (puzzle) break;
      }
      if (mine !== generation.current) return;
      if (!puzzle) {
        setError(theme ? `There are no ${themeName(theme)} puzzles in this set yet.` : "No puzzles could be found.");
        return;
      }

      // Show the position first, then the opponent's move that sets the puzzle.
      const start = setup(puzzle);
      const first: Game = {
        puzzle,
        solver: start.solver,
        fen: puzzle.fen,
        ply: 1,
        lastMove: null,
        mark: null,
        status: "intro",
        failed: false,
        change: null,
        hint: null,
        feedback: null,
      };
      gameRef.current = first;
      setGameState(first);
      timers.current.push(
        window.setTimeout(() => {
          if (mine !== generation.current || !gameRef.current) return;
          const next: Game = { ...gameRef.current, fen: start.fen, lastMove: start.lastMove, status: "playing", feedback: "start" };
          gameRef.current = next;
          setGameState(next);
        }, 600),
      );
    } catch (err) {
      if (mine === generation.current) setError(err instanceof Error ? err.message : "Could not load puzzles.");
    }
  }, [theme]);

  // Load the first puzzle, and a new one whenever the theme in the URL changes.
  useEffect(() => {
    const start = window.setTimeout(() => void loadNext(), 0);
    const gen = generation;
    const pending = timers;
    return () => {
      window.clearTimeout(start);
      gen.current++;
      pending.current.forEach((t) => window.clearTimeout(t));
    };
  }, [loadNext]);

  /** Record the puzzle's result once; later calls return the change already recorded. */
  const record = (g: Game, solved: boolean): number => {
    if (g.change !== null) return g.change;
    const { progress: next, change } = recordResult(currentProgress(), g.puzzle, solved);
    saveProgress(next);
    return change;
  };

  const play = (g: Game, uci: string): boolean => {
    const verdict = judge(g.puzzle, g.ply, g.fen, uci);
    if (verdict.kind === "illegal") return false;
    const shown = { from: verdict.played.from, to: verdict.played.to };

    if (verdict.kind === "wrong") {
      // A wrong move counts against the rating straight away; the solver can still find the answer.
      const change = record(g, false);
      const back = { fen: g.fen, lastMove: g.lastMove };
      setGame({ ...g, fen: verdict.played.fen, lastMove: shown, mark: "wrong", failed: true, change, hint: null, feedback: "wrong" });
      later(() => setGame({ ...gameRef.current!, ...back, mark: null }), 800);
      return true;
    }

    const moved: Game = { ...g, fen: verdict.played.fen, lastMove: shown, mark: "correct", hint: null };
    if (verdict.solved || !verdict.reply) {
      setGame({ ...moved, status: "solved", change: record(g, !g.failed), feedback: null });
      return true;
    }
    const reply = verdict.reply;
    setGame({ ...moved, feedback: "good" });
    later(
      () => setGame({ ...gameRef.current!, fen: reply.fen, lastMove: { from: reply.from, to: reply.to }, ply: g.ply + 2, mark: null }),
      450,
    );
    return true;
  };

  const onMove = (m: MoveInput): boolean => {
    const g = gameRef.current;
    if (!g || g.status !== "playing" || g.mark !== null || g.fen.split(" ")[1] !== g.solver) return false;
    if (!m.promotion && isPromotion(g.fen, m.from, m.to)) {
      setPromotion({ from: m.from, to: m.to });
      return false;
    }
    return play(g, `${m.from}${m.to}${m.promotion ?? ""}`);
  };

  const choosePromotion = (piece: string) => {
    const g = gameRef.current;
    const p = promotion;
    setPromotion(null);
    if (g && p) play(g, `${p.from}${p.to}${piece}`);
  };

  const ready = game?.status === "playing" && game.mark === null;

  const hint = () => {
    const g = gameRef.current;
    if (!g || !ready) return;
    setGame({ ...g, hint: g.puzzle.moves[g.ply].slice(0, 2), failed: true });
  };

  const showSolution = () => {
    const g = gameRef.current;
    if (!g || !ready) return;
    setPromotion(null);
    const change = record(g, false);
    setGame({ ...g, status: "revealed", failed: true, change, hint: null, feedback: null });
    g.puzzle.moves.slice(g.ply).forEach((uci, i) => {
      later(() => {
        const cur = gameRef.current!;
        const step = playUciMove(cur.fen, uci);
        if (step) setGame({ ...cur, fen: step.fen, lastMove: { from: step.from, to: step.to }, mark: null });
      }, 350 + i * 650);
    });
  };

  const next = () => {
    const g = gameRef.current;
    // Skipping an unfinished puzzle costs nothing, but it is not served again soon.
    if (g && g.change === null) saveProgress(markSeen(currentProgress(), g.puzzle.id));
    clearTimers();
    void loadNext();
  };

  const chooseTheme = (value: string) => {
    router.replace(value ? `/puzzles?theme=${encodeURIComponent(value)}` : "/puzzles", { scroll: false });
  };

  const done = game?.status === "solved" || game?.status === "revealed";

  return (
    <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)]">
      <div className="flex flex-col gap-2">
        <div className="relative w-[min(92vw,560px)]" data-puzzle={game?.puzzle.id}>
          {game ? (
            <Board
              fen={game.fen}
              orientation={game.solver === "w" ? "white" : "black"}
              lastMove={game.lastMove}
              lastMoveLabel={game.mark === "correct" ? "best" : game.mark === "wrong" ? "blunder" : null}
              bestMove={null}
              highlight={game.hint}
              onMove={onMove}
            />
          ) : (
            <div className="aspect-square w-full animate-pulse rounded-md bg-chip" />
          )}
          {promotion && game && (
            <div className="absolute inset-0 z-20 flex items-center justify-center rounded-md bg-black/40 backdrop-blur-[2px]">
              <div className="glass flex gap-2 rounded-2xl p-3" role="dialog" aria-label="Promote to">
                {PROMOTIONS.map(([piece, name, symbol]) => (
                  <button
                    key={piece}
                    type="button"
                    title={name}
                    aria-label={name}
                    onClick={() => choosePromotion(piece)}
                    className={`flex h-14 w-14 items-center justify-center rounded-xl text-4xl transition-colors hover:bg-hover ${
                      game.solver === "w" ? "text-white [text-shadow:0_0_2px_#000,0_0_2px_#000]" : "text-black"
                    }`}
                  >
                    {symbol}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <p className="text-xs text-subtle">
          Puzzles from the{" "}
          <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noreferrer" className="underline hover:text-muted">
            Lichess puzzle database
          </a>{" "}
          (CC0). Drag or click a piece to move.
        </p>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        {error ? (
          <p role="alert" className="alert-error">
            {error}
          </p>
        ) : (
          <StatusCard game={game} />
        )}

        <div className="glass flex gap-1.5 rounded-2xl p-1.5">
          <ControlButton onClick={hint} disabled={!ready || Boolean(game?.hint)}>
            Hint
          </ControlButton>
          <ControlButton onClick={showSolution} disabled={!ready}>
            Solution
          </ControlButton>
          <button
            type="button"
            onClick={next}
            className={`flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition-colors active:scale-95 ${
              done || error ? "bg-sky-600 text-white hover:bg-sky-700" : "text-soft hover:bg-hover hover:text-fg"
            }`}
          >
            {done ? "Next puzzle →" : "Skip"}
          </button>
        </div>

        <ThemePicker index={index} theme={theme} onChange={chooseTheme} />
        <RecordCard progress={progress} lastChange={done ? game?.change ?? null : null} />
      </div>
    </div>
  );
}

function ControlButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex-1 rounded-xl px-3 py-2 text-sm font-medium text-soft transition-colors hover:bg-hover hover:text-fg active:scale-95 disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  );
}

const TONES = {
  neutral: null,
  good: "#22c55e",
  bad: "#ef4444",
  info: "#0ea5e9",
} as const;

function StatusCard({ game }: { game: Game | null }) {
  let tone: keyof typeof TONES = "neutral";
  let title = "Loading puzzle…";
  let detail: ReactNode = null;

  if (game) {
    const side = SIDE[game.solver];
    if (game.status === "intro") {
      title = "Get ready";
      detail = `${SIDE[game.solver === "w" ? "b" : "w"]} is about to move.`;
    } else if (game.status === "playing") {
      if (game.feedback === "wrong") {
        tone = "bad";
        title = "That's not the move";
        detail = "Try again, or take a hint.";
      } else if (game.feedback === "good") {
        tone = "good";
        title = "Good move, keep going";
        detail = `Find the next best move for ${side}.`;
      } else {
        title = "Your turn";
        detail = game.hint ? "The highlighted piece is the one to move." : `Find the best move for ${side}.`;
      }
    } else if (game.status === "solved") {
      tone = game.failed ? "info" : "good";
      title = game.failed ? "Solved, with some help" : "Solved!";
    } else {
      tone = "info";
      title = "Here is the solution";
    }
  }

  const accent = TONES[tone];
  const style: CSSProperties | undefined = accent
    ? {
        background: `color-mix(in srgb, ${accent} 13%, var(--panel-strong))`,
        borderColor: `color-mix(in srgb, ${accent} 40%, transparent)`,
      }
    : undefined;
  const done = game && (game.status === "solved" || game.status === "revealed");

  return (
    <section className={`relative overflow-hidden rounded-2xl border p-4 pl-5 ${accent ? "" : "glass"}`} style={style} aria-live="polite">
      {accent && <span className="absolute inset-y-0 left-0 w-1.5" style={{ background: accent }} />}
      <div className="flex items-center gap-2.5">
        {game && (
          <span
            className={`h-4 w-4 shrink-0 rounded-full border border-line-strong ${game.solver === "w" ? "bg-white" : "bg-zinc-900"}`}
            title={`You play ${SIDE[game.solver]}`}
          />
        )}
        <h2 className="text-base font-semibold text-fg">{title}</h2>
        {done && game.change !== null && (
          <span className={`ml-auto font-mono text-sm font-semibold ${game.change >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-err"}`}>
            {game.change >= 0 ? `+${game.change}` : `−${-game.change}`}
          </span>
        )}
      </div>
      {detail && <p className="mt-1.5 text-sm text-soft">{detail}</p>}
      {done && game && (
        <div className="mt-3 flex flex-col gap-2 text-sm">
          <p className="text-fg">
            <span className="text-muted">Solution: </span>
            <span className="font-mono">{solutionText(game.puzzle)}</span>
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-muted">Rated {game.puzzle.rating}</span>
            {skillThemes(game.puzzle.themes).map((t) => (
              <Link
                key={t}
                href={`/puzzles?theme=${t}`}
                className="rounded-full bg-chip px-2.5 py-0.5 text-xs text-soft transition-colors hover:bg-hover hover:text-fg"
                title={`Practise ${themeName(t).toLowerCase()} puzzles`}
              >
                {themeName(t)}
              </Link>
            ))}
            <a
              href={`https://lichess.org/training/${game.puzzle.id}`}
              target="_blank"
              rel="noreferrer"
              className="ml-auto text-xs text-muted underline hover:text-fg"
            >
              Open on Lichess ↗
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

function ThemePicker({ index, theme, onChange }: { index: PuzzleIndex | null; theme: string | null; onChange: (t: string) => void }) {
  const counts = useMemo(() => {
    const totals = new Map<string, number>();
    index?.themes.forEach((t, i) => totals.set(t, index.chunks.reduce((sum, c) => sum + c.themes[i], 0)));
    return totals;
  }, [index]);
  const groups = THEME_GROUPS.map((g) => ({ ...g, themes: g.themes.filter(([key]) => (counts.get(key) ?? 0) > 0) })).filter(
    (g) => g.themes.length,
  );
  const listed = new Set(groups.flatMap((g) => g.themes.map(([key]) => key)));

  return (
    <label className="glass flex flex-col gap-1.5 rounded-2xl p-4">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">Theme</span>
      <select
        value={theme ?? ""}
        onChange={(e) => onChange(e.target.value)}
        disabled={!index}
        className="rounded-xl border border-line bg-field px-3 py-2 text-sm text-fg"
      >
        <option value="">All themes (mixed)</option>
        {theme && !listed.has(theme) && <option value={theme}>{themeName(theme)}</option>}
        {groups.map((g) => (
          <optgroup key={g.name} label={g.name}>
            {g.themes.map(([key, name]) => (
              <option key={key} value={key}>
                {name} ({(counts.get(key) ?? 0).toLocaleString()})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {index && (
        <span className="text-xs text-subtle">
          {index.total.toLocaleString()} puzzles rated {index.ratingMin}–{index.ratingMax}
        </span>
      )}
    </label>
  );
}

function RecordCard({ progress, lastChange }: { progress: ReturnType<typeof usePuzzleProgress>; lastChange: number | null }) {
  const weak = weakestThemes(progress);
  const rate = progress.played ? Math.round((progress.solved / progress.played) * 100) : null;
  return (
    <section className="glass flex flex-col gap-3 rounded-2xl p-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">Your puzzle rating</div>
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold tabular-nums text-fg">{progress.rating}</span>
            {lastChange !== null && lastChange !== 0 && (
              <span className={`font-mono text-sm ${lastChange > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-err"}`}>
                {lastChange > 0 ? `+${lastChange}` : `−${-lastChange}`}
              </span>
            )}
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-4 text-right text-sm">
          <Stat label="Solved" value={rate === null ? "–" : `${progress.solved}/${progress.played}`} />
          <Stat label="Streak" value={progress.streak} />
          <Stat label="Best" value={progress.bestStreak} />
        </dl>
      </div>
      {weak.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted">Weakest themes</span>
          {weak.map((w) => (
            <Link
              key={w.theme}
              href={`/puzzles?theme=${w.theme}`}
              className="group flex items-center gap-3 rounded-lg px-1 py-0.5 text-sm hover:bg-hover"
            >
              <span className="flex-1 truncate text-fg">{themeName(w.theme)}</span>
              <span className="text-xs text-muted tabular-nums">
                {w.solved}/{w.played}
              </span>
              <span className="text-xs text-accent opacity-0 transition-opacity group-hover:opacity-100">Practise →</span>
            </Link>
          ))}
        </div>
      )}
      {progress.played === 0 && (
        <p className="text-xs text-subtle">Everyone starts at 1500. Your rating, streak and weakest themes are saved in this browser.</p>
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums text-fg">{value}</dd>
    </div>
  );
}
