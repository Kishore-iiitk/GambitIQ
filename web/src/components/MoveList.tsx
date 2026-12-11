"use client";

import { useEffect, useRef } from "react";
import type { MoveReview } from "@/lib/classify";
import type { GameMove } from "@/lib/types";
import { LabelBadge } from "./labels";

interface Props {
  moves: GameMove[];
  /** reviews[i] belongs to moves[i]. */
  reviews: (MoveReview | null)[];
  ply: number;
  onSelectPly: (ply: number) => void;
}

interface Row {
  moveNumber: number;
  white: GameMove | null;
  black: GameMove | null;
}

function toRows(moves: GameMove[]): Row[] {
  const rows: Row[] = [];
  for (const move of moves) {
    let row = rows.at(-1);
    if (!row || row.moveNumber !== move.moveNumber) {
      row = { moveNumber: move.moveNumber, white: null, black: null };
      rows.push(row);
    }
    if (move.color === "w") row.white = move;
    else row.black = move;
  }
  return rows;
}

export default function MoveList({ moves, reviews, ply, onSelectPly }: Props) {
  const activeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [ply]);

  const cell = (move: GameMove | null) => {
    if (!move) return <span className="px-2 py-1 text-zinc-600">…</span>;
    const active = move.ply === ply;
    const review = reviews[move.ply - 1];
    return (
      <button
        ref={active ? activeRef : undefined}
        onClick={() => onSelectPly(move.ply)}
        aria-current={active ? "true" : undefined}
        className={`flex w-full items-center justify-between gap-1 rounded px-2 py-1 text-left font-mono ${
          active ? "bg-sky-600 text-white" : "text-zinc-200 hover:bg-zinc-800"
        }`}
      >
        <span>{move.san}</span>
        {review && <LabelBadge label={review.label} />}
      </button>
    );
  };

  return (
    <div className="max-h-72 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-900/60 p-1 text-sm">
      <div className="grid grid-cols-[2.5rem_1fr_1fr] gap-x-1">
        {toRows(moves).map((row) => (
          <div key={row.moveNumber} className="contents">
            <span className="px-1 py-1 text-right text-zinc-500">{row.moveNumber}.</span>
            {cell(row.white)}
            {cell(row.black)}
          </div>
        ))}
      </div>
    </div>
  );
}
