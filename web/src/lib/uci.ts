import type { Color, Score, Side } from "./types";

export interface InfoLine {
  depth: number;
  multipv: number;
  score: Score;
  pv: string[];
  /** True for aspiration-window results (lowerbound/upperbound), which are not exact. */
  bound: boolean;
}

/**
 * Stockfish reports scores from the side to move's point of view.
 * Convert them to White's point of view so every score in the app is comparable.
 */
export function toWhitePov(type: "cp" | "mate", value: number, sideToMove: Color): Score {
  if (type === "cp") {
    // `|| 0` turns -0 into 0.
    return { type: "cp", value: (sideToMove === "w" ? value : -value) || 0 };
  }
  const mover: Side = sideToMove === "w" ? "white" : "black";
  const other: Side = mover === "white" ? "black" : "white";
  // mate N > 0: side to move mates in N. mate N <= 0: side to move gets mated (0 = already mated).
  return { type: "mate", moves: Math.abs(value), winner: value > 0 ? mover : other };
}

/** Parse a UCI `info` line. Returns null for lines without a score (e.g. `info currmove`). */
export function parseInfoLine(line: string, sideToMove: Color): InfoLine | null {
  if (!line.startsWith("info ")) return null;

  const tokens = line.trim().split(/\s+/);
  let depth = 0;
  let multipv = 1;
  let bound = false;
  let scoreType: string | null = null;
  let scoreValue = Number.NaN;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    if (token === "depth") depth = Number(tokens[++i]);
    else if (token === "multipv") multipv = Number(tokens[++i]);
    else if (token === "score") {
      scoreType = tokens[++i];
      scoreValue = Number(tokens[++i]);
    } else if (token === "lowerbound" || token === "upperbound") bound = true;
    else if (token === "pv") {
      pv = tokens.slice(i + 1);
      break;
    }
  }

  if ((scoreType !== "cp" && scoreType !== "mate") || Number.isNaN(scoreValue)) return null;

  return { depth, multipv, bound, pv, score: toWhitePov(scoreType, scoreValue, sideToMove) };
}

/** Side to move from a FEN string. */
export function sideToMoveFromFen(fen: string): Color {
  return fen.split(" ")[1] === "b" ? "b" : "w";
}
