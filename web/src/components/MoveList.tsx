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
  const listRef = useRef<HTMLDivElement>(null);

  // Scroll only the list, and only when the current move is out of view. (scrollIntoView also
  // scrolls the page and forces a full layout on every step, which made stepping stutter.)
  useEffect(() => {
    const list = listRef.current;
    const active = activeRef.current;
    if (!list || !active) return;
    const top = active.offsetTop;
    const bottom = top + active.offsetHeight;
    if (top < list.scrollTop) list.scrollTop = top - 4;
    else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight + 4;
  }, [ply]);

  const cell = (move: GameMove | null) => {
    if (!move) return <span className="px-2 py-1 text-faint">…</span>;
    const active = move.ply === ply;
    const review = reviews[move.ply - 1];
    return (
      <button
        ref={active ? activeRef : undefined}
        onClick={() => onSelectPly(move.ply)}
        aria-current={active ? "true" : undefined}
        className={`flex w-full items-center justify-between gap-1 rounded px-2 py-1 text-left font-mono ${
          active ? "bg-sky-600 text-white" : "text-soft hover:bg-hover"
        }`}
      >
        <span>{move.san}</span>
        {review && <LabelBadge label={review.label} />}
      </button>
    );
  };

  return (
    <div ref={listRef} className="glass relative max-h-72 min-h-32 overflow-y-auto rounded-2xl p-1 text-sm lg:max-h-none lg:flex-1">
      <div className="grid grid-cols-[2.5rem_1fr_1fr] gap-x-1">
        {toRows(moves).map((row) => (
          <div key={row.moveNumber} className="contents">
            <span className="px-1 py-1 text-right text-subtle">{row.moveNumber}.</span>
            {cell(row.white)}
            {cell(row.black)}
          </div>
        ))}
      </div>
    </div>
  );
}
