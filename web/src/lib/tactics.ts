/**
 * Tactic detectors. Each looks at one move and the position it creates, and reports what the move
 * does: a fork, pin, skewer, discovered attack, trapped piece or checkmate.
 *
 * The detectors are static and approximate on purpose. The coach only reports a motif when the
 * engine's own line confirms it pays off (wins material or mates), so a "fork" that loses the
 * forking piece is never mentioned.
 */
import { Chess, type Color, type Move, type PieceSymbol, type Square } from "chess.js";

/** Piece values for tactics; the king is worth more than anything so it always counts as a target. */
export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

export const PIECE_NAMES: Record<PieceSymbol, string> = {
  p: "pawn",
  n: "knight",
  b: "bishop",
  r: "rook",
  q: "queen",
  k: "king",
};

export interface PieceAt {
  square: Square;
  type: PieceSymbol;
  color: Color;
}

export type Motif =
  | { kind: "checkmate"; backRank: boolean }
  | { kind: "fork"; by: PieceAt; targets: PieceAt[] }
  | { kind: "pin"; by: PieceAt; pinned: PieceAt; behind: PieceAt }
  | { kind: "skewer"; by: PieceAt; front: PieceAt; behind: PieceAt }
  | { kind: "discovered"; by: PieceAt; target: PieceAt }
  | { kind: "trapped"; piece: PieceAt }
  /** Attacks a piece that is already pinned to its king and so cannot step away. */
  | { kind: "pressure"; by: PieceAt; target: PieceAt };

const FILES = "abcdefgh";
const DIAGONALS: [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];
const LINES: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function directions(type: PieceSymbol): [number, number][] {
  if (type === "b") return DIAGONALS;
  if (type === "r") return LINES;
  if (type === "q") return [...DIAGONALS, ...LINES];
  return [];
}

function toSquare(file: number, rank: number): Square | null {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8 ? (`${FILES[file]}${rank + 1}` as Square) : null;
}

/** The pieces met walking from `from` in one direction, nearest first (at most two). */
function ray(chess: Chess, from: Square, [df, dr]: [number, number]): PieceAt[] {
  const found: PieceAt[] = [];
  let file = FILES.indexOf(from[0]) + df;
  let rank = Number(from[1]) - 1 + dr;
  for (let sq = toSquare(file, rank); sq && found.length < 2; sq = toSquare((file += df), (rank += dr))) {
    const piece = chess.get(sq);
    if (piece) found.push({ square: sq, type: piece.type, color: piece.color });
  }
  return found;
}

function pieces(chess: Chess, color?: Color): PieceAt[] {
  return chess
    .board()
    .flat()
    .filter((p): p is NonNullable<typeof p> => p !== null && (!color || p.color === color));
}

const other = (c: Color): Color => (c === "w" ? "b" : "w");

function defended(chess: Chess, target: PieceAt): boolean {
  return chess.attackers(target.square, target.color).length > 0;
}

/** Is `target` worth attacking with a piece of value `attackerValue`? */
function worthAttacking(chess: Chess, target: PieceAt, attackerValue: number): boolean {
  if (target.type === "k") return true;
  if (VALUE[target.type] > attackerValue) return true;
  return VALUE[target.type] >= 3 && !defended(chess, target);
}

/** Play a UCI move on `chess`; null if it is not legal there. */
export function playUci(chess: Chess, uci: string): Move | null {
  try {
    return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return null;
  }
}

function fork(chess: Chess, by: PieceAt): Motif | null {
  if (by.type === "k") return null;
  const targets = pieces(chess, other(by.color)).filter(
    (t) => chess.attackers(t.square, by.color).includes(by.square) && worthAttacking(chess, t, VALUE[by.type]),
  );
  targets.sort((x, y) => VALUE[y.type] - VALUE[x.type]); // most valuable first: "the king and the rook"
  return targets.length >= 2 ? { kind: "fork", by, targets } : null;
}

function pinOrSkewer(chess: Chess, by: PieceAt): Motif | null {
  for (const dir of directions(by.type)) {
    const [front, behind] = ray(chess, by.square, dir);
    if (!front || !behind || front.color === by.color || behind.color === by.color) continue;
    const frontValue = VALUE[front.type];
    const behindValue = VALUE[behind.type];
    // Pin: the piece in front can't move without exposing the king, or a piece worth more than it and the pinner.
    if (front.type !== "k" && behindValue > frontValue && (behind.type === "k" || behindValue > VALUE[by.type])) {
      return { kind: "pin", by, pinned: front, behind };
    }
    // Skewer: the piece in front is worth more and must move, giving up the one behind.
    if (frontValue > behindValue && frontValue > VALUE[by.type] && (behindValue >= 3 || !defended(chess, behind))) {
      return { kind: "skewer", by, front, behind };
    }
  }
  return null;
}

/** Targets each line piece of `color` attacks along its lines, as "from>to" keys. */
function lineAttacks(chess: Chess, color: Color, skip: Square): Map<string, { by: PieceAt; target: PieceAt }> {
  const out = new Map<string, { by: PieceAt; target: PieceAt }>();
  for (const by of pieces(chess, color)) {
    if (by.square === skip) continue;
    for (const dir of directions(by.type)) {
      const [target] = ray(chess, by.square, dir);
      if (target && target.color !== color) out.set(`${by.square}>${target.square}`, { by, target });
    }
  }
  return out;
}

function discovered(before: Chess, after: Chess, move: Move): Motif | null {
  if (move.isKingsideCastle() || move.isQueensideCastle()) return null; // the rook's new lines are not a discovery
  const old = lineAttacks(before, move.color, move.from);
  for (const [key, { by, target }] of lineAttacks(after, move.color, move.to)) {
    if (old.has(key)) continue;
    if (target.type === "k" || VALUE[target.type] >= 5 || worthAttacking(after, target, VALUE[by.type])) {
      return { kind: "discovered", by, target };
    }
  }
  return null;
}

/** Is `piece` pinned to its own king (moving it would expose the king)? */
function pinnedToKing(chess: Chess, piece: PieceAt): boolean {
  const king = pieces(chess, piece.color).find((p) => p.type === "k");
  if (!king) return false;
  const without = new Chess(chess.fen(), { skipValidation: true });
  without.remove(piece.square);
  return without.isAttacked(king.square, other(piece.color)) && !chess.isAttacked(king.square, other(piece.color));
}

function pressure(chess: Chess, by: PieceAt): Motif | null {
  if (by.type === "k") return null;
  const target = pieces(chess, other(by.color)).find(
    (t) => t.type !== "p" && chess.attackers(t.square, by.color).includes(by.square) && pinnedToKing(chess, t),
  );
  return target ? { kind: "pressure", by, target } : null;
}

/** An enemy piece that is attacked, would lose material where it stands, and has no safe square. */
function trapped(chess: Chess, mover: Color): Motif | null {
  const enemy = other(mover);
  if (chess.inCheck()) return null; // in check every piece is short of moves; that is not a trap
  for (const piece of pieces(chess, enemy)) {
    if (piece.type === "k" || piece.type === "p" || pinnedToKing(chess, piece)) continue; // a pinned piece is not "trapped"
    const attackers = chess.attackers(piece.square, mover);
    if (!attackers.length) continue;
    const cheapest = Math.min(...attackers.map((s) => VALUE[chess.get(s)!.type]));
    if (cheapest >= VALUE[piece.type] && defended(chess, piece)) continue; // not actually threatened

    const escapes = chess.moves({ square: piece.square, verbose: true });
    const safe = escapes.some((m) => {
      if (m.captured && VALUE[m.captured] >= VALUE[piece.type]) return true;
      chess.move(m); // tried in place and taken back: much cheaper than copying the board
      try {
        const hitters = chess.attackers(m.to, mover);
        if (!hitters.length) return true;
        const cheapestHitter = Math.min(...hitters.map((s) => VALUE[chess.get(s)!.type]));
        return cheapestHitter >= VALUE[piece.type] && chess.attackers(m.to, enemy).length > 0;
      } finally {
        chess.undo();
      }
    });
    if (!safe) return { kind: "trapped", piece };
  }
  return null;
}

function backRankMate(chess: Chess): boolean {
  const loser = chess.turn();
  const king = pieces(chess, loser).find((p) => p.type === "k")!;
  const backRank = loser === "w" ? "1" : "8";
  if (king.square[1] !== backRank) return false;
  return chess
    .attackers(king.square, other(loser))
    .some((s) => ["r", "q"].includes(chess.get(s)!.type) && s[1] === backRank);
}

const MOTIF_CACHE = new Map<string, Motif[]>();

/** What `uci` does when played in `fen`, most forcing first. Empty when it is quiet or illegal. */
export function motifsOf(fen: string, uci: string): Motif[] {
  const key = `${fen}|${uci}`;
  let hit = MOTIF_CACHE.get(key);
  if (!hit) {
    hit = findMotifs(fen, uci);
    if (MOTIF_CACHE.size >= 1000) MOTIF_CACHE.delete(MOTIF_CACHE.keys().next().value!);
    MOTIF_CACHE.set(key, hit);
  }
  return hit;
}

function findMotifs(fen: string, uci: string): Motif[] {
  const before = new Chess(fen);
  const after = new Chess(fen);
  const move = playUci(after, uci);
  if (!move) return [];
  if (after.isCheckmate()) return [{ kind: "checkmate", backRank: backRankMate(after) }];

  const piece = after.get(move.to)!;
  const by: PieceAt = { square: move.to, type: piece.type, color: piece.color };
  return [
    fork(after, by),
    pinOrSkewer(after, by),
    pressure(after, by),
    discovered(before, after, move),
    trapped(after, move.color),
  ].filter(
    (m): m is Motif => m !== null,
  );
}

export interface Swing {
  /** Material the side to move in `fen` gains (negative: loses) once the line's captures settle. */
  gain: number;
  /** Pieces that side captured up to that point. */
  won: PieceSymbol[];
  /** Pieces it lost. */
  lost: PieceSymbol[];
  /** Pieces it captured after its first move and the reply: what a tactic played first goes on to win. */
  later: PieceSymbol[];
  /** The lowest gain after any reply by the opponent (0 or less): below 0 means material was given up first. */
  worst: number;
}

/**
 * A bare board for replaying engine lines quickly. Engine moves are legal by construction, so there is
 * no need for chess.js to generate every legal move at each step just to count material.
 */
class LineBoard {
  private squares = new Map<string, string>(); // "e4" -> "P" / "n" ...
  turn: Color;

  constructor(fen: string) {
    const [placement, turn] = fen.split(" ");
    placement.split("/").forEach((row, r) => {
      let file = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) file += Number(ch);
        else this.squares.set(`${FILES[file++]}${8 - r}`, ch);
      }
    });
    this.turn = turn === "b" ? "b" : "w";
  }

  occupied(square: string): boolean {
    return this.squares.has(square);
  }

  /** Material of `color` minus the opponent's. */
  balance(color: Color): number {
    let total = 0;
    for (const ch of this.squares.values()) {
      const white = ch === ch.toUpperCase();
      const value = ch.toLowerCase() === "k" ? 0 : VALUE[ch.toLowerCase() as PieceSymbol];
      total += white === (color === "w") ? value : -value;
    }
    return total;
  }

  /** Play a UCI move; returns the captured piece type, or null if there is no piece to move. */
  play(uci: string): { color: Color; captured: PieceSymbol | null } | null {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const piece = this.squares.get(from);
    if (!piece) return null;
    const color: Color = piece === piece.toUpperCase() ? "w" : "b";
    let captured = this.squares.get(to);
    const type = piece.toLowerCase();
    if (type === "p" && from[0] !== to[0] && !captured) {
      // en passant: the captured pawn stands beside the moving one
      const passed = `${to[0]}${from[1]}`;
      captured = this.squares.get(passed);
      this.squares.delete(passed);
    }
    if (type === "k" && Math.abs(FILES.indexOf(from[0]) - FILES.indexOf(to[0])) === 2) {
      const kingside = to[0] === "g";
      const rookFrom = `${kingside ? "h" : "a"}${from[1]}`;
      const rookTo = `${kingside ? "f" : "d"}${from[1]}`;
      const rook = this.squares.get(rookFrom);
      if (rook) {
        this.squares.delete(rookFrom);
        this.squares.set(rookTo, rook);
      }
    }
    this.squares.delete(from);
    const promoted = uci[4];
    this.squares.set(to, promoted ? (color === "w" ? promoted.toUpperCase() : promoted) : piece);
    this.turn = color === "w" ? "b" : "w";
    return { color, captured: captured ? (captured.toLowerCase() as PieceSymbol) : null };
  }
}

/**
 * Follow an engine line and measure the material result for the side to move, at the last point
 * where no capture is pending, so an exchange in progress is never cut in half.
 */
export function materialSwing(fen: string, pv: string[], maxPlies = 8): Swing {
  const board = new LineBoard(fen);
  const me = board.turn;
  const start = board.balance(me);
  const won: PieceSymbol[] = [];
  const lost: PieceSymbol[] = [];
  const later: PieceSymbol[] = [];
  let worst = 0;
  let settled: Swing = { gain: 0, won: [], lost: [], later: [], worst: 0 };

  for (const [i, uci] of pv.slice(0, maxPlies).entries()) {
    const move = board.play(uci);
    if (!move) break;
    if (move.captured) (move.color === me ? won : lost).push(move.captured);
    if (move.captured && move.color === me && i >= 2) later.push(move.captured);
    // A dip counts only when it is not taken straight back on the same square (a plain trade).
    const recaptured = pv[i + 1]?.slice(2, 4) === uci.slice(2, 4);
    if (move.color !== me && !recaptured) worst = Math.min(worst, board.balance(me) - start);
    const next = pv[i + 1]; // look past the horizon too: never stop in the middle of an exchange
    const nextCaptures = next !== undefined && board.occupied(next.slice(2, 4));
    if (!nextCaptures) {
      const gain = board.balance(me) - start;
      settled = { gain, won: [...won], lost: [...lost], later: [...later], worst };
    }
  }
  return settled;
}

export function describePiece(p: PieceAt): string {
  return p.type === "k" ? "king" : `${PIECE_NAMES[p.type]} on ${p.square}`;
}
