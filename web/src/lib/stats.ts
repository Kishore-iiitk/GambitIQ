import type { GamePoint, PhaseStats } from "./api";

/** Mean of the last `window` values at each point (fewer at the start); null where there is nothing to average. */
export function rollingAverage(values: (number | null)[], window: number): (number | null)[] {
  return values.map((_, i) => {
    const recent = values.slice(Math.max(0, i - window + 1), i + 1).filter((v): v is number => v !== null);
    return recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null;
  });
}

/** How often something happens per 100 moves, or null without moves. */
export function per100(count: number, moves: number): number | null {
  return moves > 0 ? (count / moves) * 100 : null;
}

export interface PhaseRates {
  phase: PhaseStats["phase"];
  moves: number;
  averageAccuracy: number | null;
  inaccuracy: number | null;
  mistake: number | null;
  blunder: number | null;
}

export function phaseRates(phases: PhaseStats[]): PhaseRates[] {
  return phases.map((p) => ({
    phase: p.phase,
    moves: p.moves,
    averageAccuracy: p.averageAccuracy,
    inaccuracy: per100(p.inaccuracies, p.moves),
    mistake: per100(p.mistakes, p.moves),
    blunder: per100(p.blunders, p.moves),
  }));
}

/** Points as a percentage, the way chess scores are usually quoted (a draw is half a point). */
export function scorePercent(wins: number, draws: number, games: number): number | null {
  return games > 0 ? ((wins + draws / 2) / games) * 100 : null;
}

/** Source URLs of games already saved, so a batch import can skip them. */
export function savedUrls(games: GamePoint[]): Set<string> {
  return new Set(games.map((g) => g.sourceUrl).filter((u): u is string => !!u));
}
