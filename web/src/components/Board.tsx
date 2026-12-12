"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Chess, type Square } from "chess.js";
import { Chessboard, type SquareRenderer } from "react-chessboard";
import type { MoveLabel } from "@/lib/classify";
import type { MoveInput } from "@/lib/explore";
import { LabelBadge } from "./labels";

interface Props {
  fen: string;
  orientation: "white" | "black";
  lastMove: { from: string; to: string } | null;
  /** Label of the last move, shown as a badge on its destination square. */
  lastMoveLabel: MoveLabel | null;
  /** Engine's best move in the current position (UCI), drawn as an arrow. */
  bestMove: string | null;
  /** Called when the user moves a piece (drag or click-click). Return false if the move was refused. */
  onMove?: (move: MoveInput) => boolean;
  /** A square to draw attention to, such as the piece a puzzle hint points at. */
  highlight?: string | null;
}

const LAST_MOVE_STYLE: CSSProperties = { backgroundColor: "rgba(250, 204, 21, 0.4)" };
const SELECTED_STYLE: CSSProperties = { backgroundColor: "rgba(14, 165, 233, 0.45)" };
const TARGET_STYLE: CSSProperties = { background: "radial-gradient(circle, rgba(15, 23, 42, 0.35) 22%, transparent 24%)" };
const HINT_STYLE: CSSProperties = { boxShadow: "inset 0 0 0 4px rgba(14, 165, 233, 0.9)", backgroundColor: "rgba(14, 165, 233, 0.25)" };
const CAPTURE_STYLE: CSSProperties = { background: "radial-gradient(circle, transparent 58%, rgba(15, 23, 42, 0.35) 60%)" };

export default function Board({ fen, orientation, lastMove, lastMoveLabel, bestMove, onMove, highlight = null }: Props) {
  // The selection belongs to one position; moving on (by any means) clears it.
  const [selection, setSelection] = useState<{ fen: string; square: string } | null>(null);
  const selected = selection?.fen === fen ? selection.square : null;
  const turn = fen.split(" ")[1];

  const targets = useMemo(() => {
    if (!selected) return new Map<string, boolean>();
    const moves = new Chess(fen).moves({ square: selected as Square, verbose: true });
    return new Map(moves.map((m) => [m.to as string, Boolean(m.captured)]));
  }, [fen, selected]);

  const arrows = bestMove
    ? [{ startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4), color: "rgba(14, 165, 233, 0.85)" }]
    : [];
  const squareStyles: Record<string, CSSProperties> = {};
  if (lastMove) {
    squareStyles[lastMove.from] = LAST_MOVE_STYLE;
    squareStyles[lastMove.to] = LAST_MOVE_STYLE;
  }
  if (highlight) squareStyles[highlight] = { ...squareStyles[highlight], ...HINT_STYLE };
  if (selected) squareStyles[selected] = SELECTED_STYLE;
  for (const [square, capture] of targets) {
    squareStyles[square] = { ...squareStyles[square], ...(capture ? CAPTURE_STYLE : TARGET_STYLE) };
  }

  const ownPiece = (pieceType: string | undefined) => Boolean(onMove && pieceType?.[0] === turn);

  // The library falls back to its default square whenever the renderer returns nothing,
  // so only the last move's destination square is customised.
  const renderSquare = (({ square, children }) =>
    lastMove && lastMoveLabel && square === lastMove.to ? (
      <div style={{ width: "100%", height: "100%", position: "relative", ...squareStyles[square] }}>
        {children}
        <span className="pointer-events-none absolute right-0.5 top-0.5 z-10">
          <LabelBadge label={lastMoveLabel} size="lg" />
        </span>
      </div>
    ) : undefined) as SquareRenderer;

  return (
    <Chessboard
      options={{
        id: "review-board",
        position: fen,
        boardOrientation: orientation,
        allowDragging: Boolean(onMove),
        canDragPiece: ({ piece }) => ownPiece(piece.pieceType),
        onPieceDrop: ({ sourceSquare, targetSquare }) => {
          setSelection(null);
          return Boolean(onMove && targetSquare && targetSquare !== sourceSquare && onMove({ from: sourceSquare, to: targetSquare }));
        },
        onSquareClick: ({ piece, square }) => {
          if (!onMove) return;
          if (selected && targets.has(square)) {
            setSelection(null);
            onMove({ from: selected, to: square });
          } else if (ownPiece(piece?.pieceType) && square !== selected) {
            setSelection({ fen, square });
          } else {
            setSelection(null);
          }
        },
        arrows,
        squareStyles,
        animationDurationInMs: 150,
        lightSquareStyle: { backgroundColor: "#dfe3e8" },
        darkSquareStyle: { backgroundColor: "#7b8da6" },
        boardStyle: { borderRadius: "6px", overflow: "hidden" },
        squareRenderer: renderSquare,
      }}
    />
  );
}
