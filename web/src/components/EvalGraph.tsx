"use client";

import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { MoveLabel, MoveReview } from "@/lib/classify";
import { formatScore, winPercent } from "@/lib/score";
import type { GameMove, PositionAnalysis } from "@/lib/types";
import { LABEL_META } from "./labels";

interface Props {
  moves: GameMove[];
  results: (PositionAnalysis | null)[];
  reviews: (MoveReview | null)[];
  ply: number;
  onSelectPly: (ply: number) => void;
}

interface Point {
  ply: number;
  white: number | null;
  label: string;
  evalText: string;
  moveLabel: MoveLabel | null;
}

/** Only moves worth spotting at a glance get a marker on the graph. */
const MARKED: ReadonlySet<MoveLabel> = new Set([
  "brilliant",
  "great",
  "mistake",
  "blunder",
]);

const MARGIN = 6;

/**
 * The chart is drawn once per analysis update; the marker for the current move is a plain element
 * over it, so stepping through the game does not redraw the chart.
 */
export default function EvalGraph({
  moves,
  results,
  reviews,
  ply,
  onSelectPly,
}: Props) {
  const data = useMemo(
    () => buildPoints(moves, results, reviews),
    [moves, results, reviews],
  );
  const select = useRef(onSelectPly);
  useEffect(() => {
    select.current = onSelectPly;
  });
  const onSelect = useCallback((index: number) => select.current(index), []);
  const position = data.length > 1 ? ply / (data.length - 1) : 0;

  return (
    <div
      className="relative h-32 w-full overflow-hidden rounded-2xl bg-[#262931] shadow-[var(--shadow)] ring-1 ring-line"
      aria-label="Evaluation graph"
    >
      <Chart data={data} onSelect={onSelect} />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-[#0ea5e9]"
        style={{
          left: `calc(${MARGIN}px + (100% - ${2 * MARGIN}px) * ${position})`,
        }}
      />
    </div>
  );
}

function buildPoints(
  moves: GameMove[],
  results: (PositionAnalysis | null)[],
  reviews: (MoveReview | null)[],
): Point[] {
  return results.map((result, i) => {
    const score = result?.lines[0]?.score;
    const move = i > 0 ? moves[i - 1] : null;
    const review = i > 0 ? reviews[i - 1] : null;
    return {
      ply: i,
      white: score ? winPercent(score) : null,
      label: move
        ? `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}`
        : "Start",
      evalText: score ? formatScore(score) : "…",
      moveLabel: review?.label ?? null,
    };
  });
}

const Chart = memo(function Chart({
  data,
  onSelect,
}: {
  data: Point[];
  onSelect: (ply: number) => void;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart
        data={data}
        margin={{ top: MARGIN, right: MARGIN, bottom: MARGIN, left: MARGIN }}
        onClick={(state) => {
          const index = Number(state?.activeTooltipIndex);
          if (Number.isInteger(index)) onSelect(index);
        }}
        style={{ cursor: "pointer" }}
      >
        <XAxis dataKey="ply" hide />
        <YAxis domain={[0, 100]} hide />
        <ReferenceLine y={50} stroke="#8a8a94" strokeDasharray="3 3" />
        <Tooltip
          cursor={{ stroke: "#a1a1aa" }}
          content={({ active, payload }) => {
            const point = payload?.[0]?.payload as Point | undefined;
            if (!active || !point) return null;
            return (
              <div className="rounded-lg border border-line bg-panel-strong px-2 py-1 text-xs text-soft shadow-[var(--shadow)] backdrop-blur-xl">
                {point.label}{" "}
                <span className="ml-1 font-mono text-muted">
                  {point.evalText}
                </span>
                {point.moveLabel && (
                  <span
                    className="ml-1"
                    style={{ color: LABEL_META[point.moveLabel].background }}
                  >
                    {LABEL_META[point.moveLabel].name}
                  </span>
                )}
              </div>
            );
          }}
        />
        <Area
          type="linear"
          dataKey="white"
          baseValue={0}
          stroke="#e4e4e7"
          strokeWidth={1}
          fill="#e4e4e7"
          fillOpacity={0.9}
          isAnimationActive={false}
          connectNulls={false}
          dot={({ cx, cy, payload, index }) => {
            const label = (payload as Point).moveLabel;
            if (!label || !MARKED.has(label) || cx == null || cy == null)
              return null;
            return (
              <circle
                key={index}
                cx={cx}
                cy={cy}
                r={4}
                fill={LABEL_META[label].background}
                stroke="#18181b"
                strokeWidth={1.5}
              />
            );
          }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
});
