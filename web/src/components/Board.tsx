"use client";

import { Chessboard } from "react-chessboard";

interface Props {
  fen: string;
  orientation: "white" | "black";
  lastMove: { from: string; to: string } | null;
  /** Engine's best move in the current position (UCI), drawn as an arrow. */
  bestMove: string | null;
}

const LAST_MOVE_STYLE = { backgroundColor: "rgba(250, 204, 21, 0.4)" };

export default function Board({ fen, orientation, lastMove, bestMove }: Props) {
  const arrows = bestMove
    ? [{ startSquare: bestMove.slice(0, 2), endSquare: bestMove.slice(2, 4), color: "rgba(14, 165, 233, 0.85)" }]
    : [];
  const squareStyles = lastMove ? { [lastMove.from]: LAST_MOVE_STYLE, [lastMove.to]: LAST_MOVE_STYLE } : {};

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
      }}
    />
  );
}
