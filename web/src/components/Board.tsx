"use client";

import type { CSSProperties } from "react";
import { Chessboard, type SquareRenderer } from "react-chessboard";
import type { MoveLabel } from "@/lib/classify";
import { LabelBadge } from "./labels";

interface Props {
  fen: string;
  orientation: "white" | "black";
  lastMove: { from: string; to: string } | null;
  /** Label of the last move, shown as a badge on its destination square. */
  lastMoveLabel: MoveLabel | null;
  /** Engine's best move in the current position (UCI), drawn as an arrow. */
  bestMove: string | null;
}

const LAST_MOVE_STYLE = { backgroundColor: "rgba(250, 204, 21, 0.4)" };

export default function Board({ fen, orientation, lastMove, lastMoveLabel, bestMove }: Props) {
  const arrows = bestMove
    ? [{ startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4), color: "rgba(14, 165, 233, 0.85)" }]
    : [];
  const squareStyles: Record<string, CSSProperties> = lastMove
    ? { [lastMove.from]: LAST_MOVE_STYLE, [lastMove.to]: LAST_MOVE_STYLE }
    : {};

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
        allowDragging: false,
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
