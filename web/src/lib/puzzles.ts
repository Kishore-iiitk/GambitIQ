import { Chess } from "chess.js";

/**
 * Puzzles come from the Lichess puzzle database (CC0). The pipeline in pipeline/puzzles/ keeps a
 * balanced, well-tested selection and writes it as static JSON files under /puzzles/, so the
 * trainer needs neither the API nor the database.
 *
 * In a Lichess puzzle the FEN is the position *before* the opponent's move: moves[0] is that move,
 * and the solver then plays moves[1], moves[3], … while the opponent answers with moves[2], ….
 */
export interface Puzzle {
  id: string;
  fen: string;
  moves: string[];
  rating: number;
  themes: string[];
}

/** How a puzzle is stored in a chunk file: [id, fen, moves, rating, themes]. */
export type PuzzleRow = [string, string, string, number, string];

export interface PuzzleChunk {
  file: string;
  min: number;
  max: number;
  size: number;
  /** Puzzles per theme, aligned with PuzzleIndex.themes. */
  themes: number[];
}

export interface PuzzleIndex {
  source: string;
  ratingMin: number;
  ratingMax: number;
  total: number;
  themes: string[];
  chunks: PuzzleChunk[];
}

export function fromRow([id, fen, moves, rating, themes]: PuzzleRow): Puzzle {
  return { id, fen, moves: moves.split(" "), rating, themes: themes ? themes.split(" ") : [] };
}

// --- loading -----------------------------------------------------------------------------------

let indexPromise: Promise<PuzzleIndex> | null = null;
const chunkPromises = new Map<string, Promise<Puzzle[]>>();

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  return (await res.json()) as T;
}

export function loadIndex(): Promise<PuzzleIndex> {
  indexPromise ??= getJson<PuzzleIndex>("/puzzles/index.json").catch((err) => {
    indexPromise = null; // let the next call retry
    throw err;
  });
  return indexPromise;
}

export function loadChunk(file: string): Promise<Puzzle[]> {
  let hit = chunkPromises.get(file);
  if (!hit) {
    hit = getJson<PuzzleRow[]>(`/puzzles/${file}.json`).then((rows) => rows.map(fromRow));
    hit.catch(() => chunkPromises.delete(file));
    chunkPromises.set(file, hit);
  }
  return hit;
}

// --- choosing a puzzle -------------------------------------------------------------------------

/** Puzzles are picked within this many points of the target rating, widening if none are left. */
const RATING_WINDOWS = [100, 200, 400, 1000];

/**
 * The chunk to draw the next puzzle from: one whose rating band is near the target and that has
 * puzzles of the wanted theme, chosen with probability proportional to how many it has.
 */
export function pickChunk(index: PuzzleIndex, target: number, theme: string | null, random = Math.random): PuzzleChunk | null {
  const t = theme ? index.themes.indexOf(theme) : -1;
  if (theme && t < 0) return null;
  const weight = (c: PuzzleChunk) => (t >= 0 ? c.themes[t] : c.size);
  for (const window of RATING_WINDOWS) {
    const near = index.chunks.filter((c) => c.max >= target - window && c.min <= target + window && weight(c) > 0);
    if (!near.length) continue;
    let roll = random() * near.reduce((sum, c) => sum + weight(c), 0);
    for (const c of near) {
      roll -= weight(c);
      if (roll < 0) return c;
    }
    return near[near.length - 1];
  }
  return null;
}

/** A random puzzle near the target rating, of the theme if one is given, that has not been seen recently. */
export function pickPuzzle(
  puzzles: Puzzle[],
  target: number,
  theme: string | null,
  seen: ReadonlySet<string>,
  random = Math.random,
): Puzzle | null {
  const fresh = puzzles.filter((p) => !seen.has(p.id) && (!theme || p.themes.includes(theme)));
  for (const window of RATING_WINDOWS) {
    const near = fresh.filter((p) => Math.abs(p.rating - target) <= window);
    if (near.length) return near[Math.floor(random() * near.length)];
  }
  return null;
}

// --- playing -----------------------------------------------------------------------------------

export interface Played {
  fen: string;
  /** The move in UCI, with the promotion piece if any. */
  uci: string;
  from: string;
  to: string;
  checkmate: boolean;
}

/** Play a UCI move; null if it is illegal. */
export function playUciMove(fen: string, uci: string): Played | null {
  const chess = new Chess(fen);
  try {
    const m = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return { fen: chess.fen(), uci: m.lan, from: m.from, to: m.to, checkmate: chess.isCheckmate() };
  } catch {
    return null;
  }
}

/** True if moving from → to in `fen` is a pawn promotion (so the piece must be chosen first). */
export function isPromotion(fen: string, from: string, to: string): boolean {
  const chess = new Chess(fen);
  const piece = chess.get(from as never);
  if (piece?.type !== "p") return false;
  return chess.moves({ verbose: true }).some((m) => m.from === from && m.to === to && Boolean(m.promotion));
}

/** The puzzle's starting point: the position after the opponent's first move, and who solves it. */
export function setup(puzzle: Puzzle): { fen: string; lastMove: { from: string; to: string }; solver: "w" | "b" } {
  const first = playUciMove(puzzle.fen, puzzle.moves[0]);
  if (!first) throw new Error(`Puzzle ${puzzle.id}: its first move is illegal`);
  return { fen: first.fen, lastMove: { from: first.from, to: first.to }, solver: first.fen.split(" ")[1] as "w" | "b" };
}

export type Verdict =
  | { kind: "illegal" }
  | { kind: "wrong"; played: Played }
  /** `reply` is the opponent's answer, absent when the puzzle is solved. */
  | { kind: "correct"; played: Played; reply: Played | null; solved: boolean };

/**
 * Judge the solver's move at `ply` (an index into puzzle.moves). Besides the stored solution, any
 * move that gives checkmate is accepted, as on Lichess: a puzzle ending in mate can have several.
 */
export function judge(puzzle: Puzzle, ply: number, fen: string, uci: string): Verdict {
  const played = playUciMove(fen, uci);
  if (!played) return { kind: "illegal" };
  const expected = puzzle.moves[ply];
  if (played.uci !== expected && !played.checkmate) return { kind: "wrong", played };
  const solved = played.checkmate || ply + 1 >= puzzle.moves.length;
  if (solved) return { kind: "correct", played, reply: null, solved: true };
  const reply = playUciMove(played.fen, puzzle.moves[ply + 1]);
  return { kind: "correct", played, reply, solved: reply === null || ply + 2 >= puzzle.moves.length };
}

// --- rating ------------------------------------------------------------------------------------

export const START_RATING = 1500;

/**
 * Elo update after a puzzle. The step shrinks as more puzzles are played, so the first few move
 * the rating quickly towards the player's level and later ones only fine-tune it.
 */
export function nextRating(rating: number, puzzleRating: number, solved: boolean, played: number): number {
  const k = played < 10 ? 40 : played < 30 ? 28 : 20;
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  return Math.round(rating + k * ((solved ? 1 : 0) - expected));
}
