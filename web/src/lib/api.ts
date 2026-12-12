import type { GameAccuracy } from "./accuracy";
import type { MoveLabel, MoveReview } from "./classify";
import { ENGINE_NAME } from "./engine";
import type { Opening } from "./openings";
import type { GameReview } from "./review";
import type { ParsedGame, PositionAnalysis } from "./types";

/** Set NEXT_PUBLIC_API_URL to enable saving, sharing and importing. Without it those features stay hidden. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || null;
export const apiEnabled = API_URL !== null;

export type Platform = "lichess" | "chesscom";
export type GameSource = "paste" | Platform;

export interface GameOrigin {
  source: GameSource;
  url?: string;
}

export interface ReviewPayload {
  pgn: string;
  source: GameSource;
  sourceUrl: string | null;
  engine: string;
  depth: number;
  analysis: PositionAnalysis[];
  moves: MoveReview[];
  accuracy: GameAccuracy;
  opening: Opening | null;
}

export interface StoredReview extends ReviewPayload {
  slug: string;
  createdAt: string;
}

export interface ImportedGame {
  id: string;
  platform: Platform;
  url: string;
  white: string;
  black: string;
  whiteElo: number | null;
  blackElo: number | null;
  result: string;
  timeClass: string | null;
  playedAt: string | null;
  opening: string | null;
  pgn: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Free hosting sleeps when idle; tell the user after a few seconds instead of looking frozen. */
export const SLOW_REQUEST_MS = 3000;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (!API_URL) throw new ApiError("The GambitIQ server is not configured on this site.");
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    });
  } catch {
    throw new ApiError("Couldn't reach the GambitIQ server. Check your connection and try again.");
  }
  if (!response.ok) {
    let message = `The server returned an error (${response.status}).`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // keep the generic message
    }
    throw new ApiError(message, response.status);
  }
  return response.json() as Promise<T>;
}

/** Engine lines are trimmed to keep saved reviews small; the UI shows at most 30 moves anyway. */
const MAX_SAVED_PV = 20;

export function buildReviewPayload(
  game: ParsedGame,
  results: (PositionAnalysis | null)[],
  review: GameReview,
  depth: number,
  origin: GameOrigin,
): ReviewPayload {
  if (results.some((r) => r === null) || review.moves.some((m) => m === null) || !review.accuracy) {
    throw new Error("The review is not complete yet.");
  }
  return {
    pgn: game.pgn,
    source: origin.source,
    sourceUrl: origin.url ?? null,
    engine: ENGINE_NAME,
    depth,
    analysis: (results as PositionAnalysis[]).map((r) => ({
      ...r,
      lines: r.lines.map((l) => ({ ...l, pv: l.pv.slice(0, MAX_SAVED_PV) })),
    })),
    moves: review.moves as MoveReview[],
    accuracy: review.accuracy,
    opening: review.opening,
  };
}

export function saveReview(payload: ReviewPayload): Promise<{ slug: string }> {
  return request("/reviews", { method: "POST", body: JSON.stringify(payload) });
}

export function fetchReview(slug: string): Promise<StoredReview> {
  return request(`/reviews/${encodeURIComponent(slug)}`);
}

export function importGames(platform: Platform, username: string, max = 20): Promise<ImportedGame[]> {
  return request(`/import/${platform}/${encodeURIComponent(username)}?max=${max}`);
}

// --- Player statistics (GET /stats/{player}) ---------------------------------------------------

export type Outcome = "win" | "draw" | "loss";
export type Phase = "opening" | "middlegame" | "endgame";

export interface PlayerRecord {
  games: number;
  wins: number;
  draws: number;
  losses: number;
  averageAccuracy: number | null;
}

export interface GamePoint {
  slug: string;
  /** YYYY-MM-DD */
  date: string;
  color: "w" | "b";
  accuracy: number | null;
  outcome: Outcome | null;
  opponent: string | null;
  elo: number | null;
  opponentElo: number | null;
  opening: string | null;
  plies: number;
  sourceUrl: string | null;
}

export interface PhaseStats {
  phase: Phase;
  moves: number;
  averageAccuracy: number | null;
  inaccuracies: number;
  mistakes: number;
  blunders: number;
}

export interface OpeningStats {
  eco: string | null;
  name: string;
  games: number;
  /** Points per game for the player: win 1, draw 0.5. */
  score: number;
  averageAccuracy: number | null;
  mistakes: number;
  blunders: number;
}

export interface PlayerStats {
  player: string;
  record: PlayerRecord;
  byColor: (PlayerRecord & { color: "w" | "b" })[];
  labels: Partial<Record<MoveLabel, number>>;
  phases: PhaseStats[];
  openings: OpeningStats[];
  /** Oldest first. */
  games: GamePoint[];
}

/** The player's statistics, or null when no saved game has their name yet. */
export async function fetchStats(player: string): Promise<PlayerStats | null> {
  try {
    return await request<PlayerStats>(`/stats/${encodeURIComponent(player)}`);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}
