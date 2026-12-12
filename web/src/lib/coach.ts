/**
 * Coach v1: short, plain explanations of a move, built only from engine facts.
 *
 * Every claim is checked against the engine's own line: a tactic is only named when following the
 * line wins material or mates, and material is counted where the line's captures settle.
 */
import { Chess, type PieceSymbol, type Square } from "chess.js";
import type { MoveLabel } from "./classify";
import { materialBalance } from "./material";
import { cachedPvToSan, formatSanLine } from "./san";
import { describePiece, materialSwing, motifsOf, PIECE_NAMES, type Motif, type PieceAt, type Swing } from "./tactics";
import type { Color, GameMove, PositionAnalysis, Score } from "./types";

export interface CoachInput {
  move: GameMove;
  previousMove: GameMove | null;
  label: MoveLabel;
  /** Analysis of the position before the move and after it. */
  before: PositionAnalysis;
  after: PositionAnalysis;
}

const BAD: ReadonlySet<MoveLabel> = new Set(["inaccuracy", "mistake", "blunder"]);
const SIDE = { w: "White", b: "Black" } as const;
const other = (c: Color): Color => (c === "w" ? "b" : "w");

/** Moves to mate for `color` (0 = already mate), or null if the score is not a mate for that side. */
function mateFor(score: Score | undefined, color: Color): number | null {
  if (score?.type !== "mate") return null;
  return score.winner === (color === "w" ? "white" : "black") ? score.moves : null;
}

function line(fen: string, pv: string[], plies: number): string {
  return formatSanLine(cachedPvToSan(fen, pv, Math.max(1, plies)));
}

function san(fen: string, uci: string): string {
  return cachedPvToSan(fen, [uci], 1)[0]?.san ?? uci;
}

/** "the king and the rook", "both rooks", "the king, the rook and the knight". */
function targetList(targets: PieceAt[]): string {
  if (targets.length === 2 && targets[0].type === targets[1].type) return `both ${PIECE_NAMES[targets[0].type]}s`;
  const names = targets.map((t) => `the ${PIECE_NAMES[t.type]}`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0];
}

/** The material a line wins, in words; just "material" when the amount is not certain. */
export function materialWords({ gain, won, lost, exact = true }: Swing & { exact?: boolean }): string {
  if (!exact) return "material";
  if (gain >= 8 && won.includes("q")) return "the queen";
  if (gain === 5 && won.includes("r")) return "a rook";
  if (gain >= 5) return "a lot of material";
  if (gain === 4) return "a piece and a pawn";
  if (gain === 3) return "a piece";
  if (gain === 2) return won.includes("r") && lost.some((p) => p === "n" || p === "b") ? "the exchange" : "two pawns";
  return "a pawn";
}

/** "forking the king and the rook" etc. */
export function motifPhrase(m: Motif): string {
  switch (m.kind) {
    case "fork":
      return `forking ${targetList(m.targets)}`;
    case "pin":
      return `pinning the ${PIECE_NAMES[m.pinned.type]} to the ${PIECE_NAMES[m.behind.type]}`;
    case "skewer":
      return `skewering the ${PIECE_NAMES[m.front.type]} and the ${PIECE_NAMES[m.behind.type]}`;
    case "discovered":
      return m.target.type === "k"
        ? `with a discovered check from the ${PIECE_NAMES[m.by.type]}`
        : `uncovering the ${PIECE_NAMES[m.by.type]}'s attack on the ${PIECE_NAMES[m.target.type]}`;
    case "trapped":
      return `trapping the ${describePiece(m.piece)}`;
    case "pressure":
      return `adding pressure on the pinned ${PIECE_NAMES[m.target.type]}`;
    case "checkmate":
      return "with checkmate";
  }
}

/**
 * The Lichess puzzle theme that trains a motif, so a review can offer matching puzzles.
 * Attacking a pinned piece is practised with pin puzzles.
 */
export function motifTheme(m: Motif): string {
  switch (m.kind) {
    case "fork":
      return "fork";
    case "pin":
    case "pressure":
      return "pin";
    case "skewer":
      return "skewer";
    case "discovered":
      return m.target.type === "k" ? "discoveredCheck" : "discoveredAttack";
    case "trapped":
      return "trappedPiece";
    case "checkmate":
      return m.backRank ? "backRankMate" : "mate";
  }
}

/** Lichess groups every mate in five or more moves as mateIn5. */
const mateTheme = (moves: number) => `mateIn${Math.min(Math.max(moves, 1), 5)}`;

const capitalize = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * How far material is counted. A move is credited with what changes hands in the next few plies
 * (itself, the reply, one more capture and its recapture), not with captures deep in the engine line.
 */
const HORIZON = 4;
/** A refutation line starts one ply earlier, with the move being refuted. */
const REFUTATION_HORIZON = HORIZON + 1;
/** Material is counted again this many plies further on; only the smaller of the two results is claimed. */
const RECHECK = 8;

/** Piece types a motif aims at; the line must go on to capture one of them for the motif to count. */
function aims(m: Motif): PieceSymbol[] {
  switch (m.kind) {
    case "fork":
      return m.targets.map((t) => t.type);
    case "pin":
      return [m.pinned.type, m.behind.type];
    case "skewer":
      return [m.front.type, m.behind.type];
    case "discovered":
      return m.target.type === "k" ? (["p", "n", "b", "r", "q"] as PieceSymbol[]) : [m.target.type];
    case "trapped":
      return [m.piece.type];
    case "pressure":
      return [m.target.type];
    case "checkmate":
      return [];
  }
}

/**
 * Material change for the side making a line's first move, counted from before the opponent's
 * last capture when that capture is still being answered, so a recapture is not "winning a piece".
 */
function netSwing(fen: string, pv: string[], previous: GameMove | null, plies = HORIZON): Swing {
  const swing = materialSwing(fen, pv, plies);
  if (!previous?.captured) return swing;
  const me = other(previous.color);
  const offset = materialBalance(fen, me) - materialBalance(previous.fenBefore, me);
  return { ...swing, gain: swing.gain + offset, lost: [...swing.lost, previous.captured as Swing["lost"][number]] };
}

type Claim = Swing & { exact: boolean };

/**
 * Material won (or lost) along a line, claimed conservatively. It is counted at the horizon and again
 * further on: when the two disagree in direction nothing is claimed, and when they differ in amount
 * the smaller is kept but not stated (an intermediate check can push a recapture past any horizon,
 * and engine lines often stop mid-exchange).
 */
function stableSwing(fen: string, pv: string[], previous: GameMove | null, plies = HORIZON): Claim {
  const near = netSwing(fen, pv, previous, plies);
  const far = netSwing(fen, pv, previous, plies + RECHECK);
  if (Math.sign(near.gain) !== Math.sign(far.gain)) return { ...near, gain: 0, exact: true };
  const smaller = Math.abs(near.gain) <= Math.abs(far.gain) ? near : far;
  return { ...smaller, exact: near.gain === far.gain };
}

/**
 * The tactic `pv[0]` plays, if the engine's continuation confirms it: the line wins material, and
 * it does so by later capturing one of the tactic's targets (not just with the first move's capture).
 */
function confirmedMotif(fen: string, pv: string[]): Motif | null {
  if (!pv.length) return null;
  const swing = materialSwing(fen, pv, HORIZON);
  if (swing.gain < 1 || !swing.later.length) return null; // nothing won after the first move: no tactic to name
  return motifsOf(fen, pv[0]).find((m) => aims(m).some((type) => swing.later.includes(type))) ?? null;
}

/** Why the opponent's reply hurts: a named tactic, a piece left undefended, or just the material. */
function refutation(move: GameMove, reply: string[], previous: GameMove | null, themes: string[]): string | null {
  if (!reply.length) return null;
  const loss = stableSwing(move.fenBefore, [move.uci, ...reply], previous, REFUTATION_HORIZON);
  if (loss.gain > -1) return null;
  const them = SIDE[other(move.color)];
  const lost: Claim = { gain: -loss.gain, won: loss.lost, lost: loss.won, later: [], worst: 0, exact: loss.exact };
  const replySan = san(move.fenAfter, reply[0]);

  if (reply[0].length === 5) return `${them} answers ${replySan}, promoting, and wins ${materialWords(lost)}.`;
  const motif = confirmedMotif(move.fenAfter, reply);
  if (motif) {
    themes.push(motifTheme(motif));
    return `${them} answers ${replySan}, ${motifPhrase(motif)}, and wins ${materialWords(lost)}.`;
  }

  // A capture of something that had no defender: say which piece was left hanging.
  const target = pieceOn(move.fenAfter, reply[0].slice(2, 4));
  if (target && target.color === move.color && !isDefended(move.fenAfter, target)) {
    themes.push("hangingPiece");
    return `This leaves the ${describePiece(target)} undefended: ${them} takes it with ${replySan}.`;
  }
  return `${them} answers ${replySan} and wins ${materialWords(lost)}.`;
}

/** What the engine preferred, and what it would have won. */
function bestInstead(move: GameMove, best: string[], played: Claim, previous: GameMove | null, themes: string[] = []): string | null {
  if (!best.length || best[0] === move.uci) return null;
  const bestSan = san(move.fenBefore, best[0]);
  const swing = stableSwing(move.fenBefore, best, previous);
  const better = swing.gain >= 1 && swing.gain > played.gain;
  const motif = better ? confirmedMotif(move.fenBefore, best) : null;
  if (motif) {
    themes.push(motifTheme(motif));
    return `Best was ${bestSan}, ${motifPhrase(motif)} and winning ${materialWords(swing)}.`;
  }
  if (better) return `Best was ${bestSan}, winning ${materialWords(swing)}.`;
  return `Best was ${bestSan}.`;
}

export interface CoachReport {
  notes: string[];
  /**
   * Lichess puzzle themes for what went wrong: the tactic that punished the move, the one that was
   * missed, or the mate that was allowed or missed. Empty for good moves.
   */
  themes: string[];
}

/**
 * Up to two sentences explaining the move. Empty for book moves, quiet best moves and great moves
 * that win nothing (the review's own wording covers those).
 */
export function coachNotes(input: CoachInput): string[] {
  return coachReport(input).notes;
}

/** The coach's notes on a move, and the puzzle themes that would train what it shows. */
export function coachReport(input: CoachInput): CoachReport {
  const themes: string[] = [];
  const notes = explain(input, themes);
  return { notes, themes: [...new Set(themes)] };
}

function explain({ move, previousMove, label, before, after }: CoachInput, themes: string[]): string[] {
  if (label === "book") return [];
  const me = move.color;
  const them = other(me);
  const bestPv = before.lines[0]?.pv ?? [];
  const reply = after.lines[0]?.pv ?? [];

  // Only a mating move needs the detectors here (to tell a back-rank mate); SAN marks mate with "#".
  const mate = move.san.endsWith("#") ? motifsOf(move.fenBefore, move.uci).find((m) => m.kind === "checkmate") : undefined;
  if (mate) {
    return [
      mate.backRank ? "Checkmate on the back rank: the king is shut in by its own pieces." : "Checkmate.",
    ];
  }

  const hadMate = mateFor(before.lines[0]?.score, me);
  const stillMate = mateFor(after.lines[0]?.score, me);
  const facedMate = mateFor(before.lines[0]?.score, them);
  const allowsMate = mateFor(after.lines[0]?.score, them);

  if (allowsMate !== null && allowsMate > 0 && facedMate === null) {
    themes.push(mateTheme(allowsMate));
    const notes = [`This allows mate in ${allowsMate}: ${line(move.fenAfter, reply, allowsMate * 2 - 1)}.`];
    const best = bestInstead(move, bestPv, { gain: 0, won: [], lost: [], later: [], worst: 0, exact: true }, previousMove, themes);
    return best ? [...notes, best] : notes;
  }
  if (hadMate !== null && stillMate === null) {
    themes.push(mateTheme(hadMate));
    return [`Missed mate in ${hadMate}: ${line(move.fenBefore, bestPv, hadMate * 2 - 1)}.`];
  }
  // Already being mated: material no longer matters, and the review's label says enough.
  if (allowsMate !== null) return [];
  if (stillMate !== null && stillMate > 0 && !BAD.has(label)) {
    return [`Leads to a forced mate: ${line(move.fenBefore, [move.uci, ...reply], stillMate * 2 + 1)}.`];
  }

  const played = stableSwing(move.fenBefore, [move.uci, ...reply], previousMove);
  const dipped = materialSwing(move.fenBefore, [move.uci, ...reply], HORIZON).worst < 0;

  if (BAD.has(label)) {
    // When no material story can be told with certainty, still say what to look out for.
    const why =
      refutation(move, reply, previousMove, themes) ??
      (label !== "inaccuracy" && reply[0] ? `${SIDE[them]}'s strongest reply is ${san(move.fenAfter, reply[0])}.` : null);
    return [why, bestInstead(move, bestPv, played, previousMove, themes)].filter(
      (s): s is string => s !== null,
    );
  }

  const notes: string[] = [];
  const motif = confirmedMotif(move.fenBefore, [move.uci, ...reply]);
  if (label === "brilliant") {
    notes.push(`A sacrifice that works: ${line(move.fenBefore, [move.uci, ...reply], 7)}.`);
  } else if (motif && played.gain >= 1) {
    notes.push(`${capitalize(motifPhrase(motif))}, winning ${materialWords(played)}.`);
  } else if (played.gain >= 1 && dipped && move.captured) {
    notes.push(`A combination: material goes back first, then comes out ahead. ${line(move.fenBefore, [move.uci, ...reply], HORIZON)}.`);
  } else if (played.gain >= 1 && !dipped) {
    notes.push(`Wins ${materialWords(played)}.`);
  }
  if (label === "excellent" || label === "good") {
    const best = bestInstead(move, bestPv, played, previousMove);
    if (best) notes.push(best);
  }
  return notes.slice(0, 2);
}

const NOTES_CACHE = new Map<string, CoachReport>();
const NOTES_CACHE_SIZE = 1000;

function scoreKey(a: PositionAnalysis): string {
  const top = a.lines[0];
  if (!top) return "-";
  const score = top.score.type === "cp" ? `cp${top.score.value}` : `m${top.score.moves}${top.score.winner}`;
  return `${score}:${top.pv.join(" ")}`;
}

/** coachNotes, cached: the same move with the same engine view always gets the same notes. */
export function cachedCoachNotes(input: CoachInput): string[] {
  return cachedCoachReport(input).notes;
}

/** coachReport, cached. */
export function cachedCoachReport(input: CoachInput): CoachReport {
  const { move, previousMove, label, before, after } = input;
  const key = [move.fenBefore, move.uci, label, previousMove?.uci ?? "", scoreKey(before), scoreKey(after)].join("|");
  let hit = NOTES_CACHE.get(key);
  if (!hit) {
    hit = coachReport(input);
    if (NOTES_CACHE.size >= NOTES_CACHE_SIZE) NOTES_CACHE.delete(NOTES_CACHE.keys().next().value!);
    NOTES_CACHE.set(key, hit);
  }
  return hit;
}

// --- small board helpers -------------------------------------------------------------------------

function pieceOn(fen: string, square: string): PieceAt | null {
  const piece = new Chess(fen).get(square as Square);
  return piece ? { square: square as Square, type: piece.type, color: piece.color } : null;
}

function isDefended(fen: string, p: PieceAt): boolean {
  return new Chess(fen).attackers(p.square, p.color).length > 0;
}
