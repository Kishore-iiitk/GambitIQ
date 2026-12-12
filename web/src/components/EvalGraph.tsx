"use client";

import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
const MARKED: ReadonlySet<MoveLabel> = new Set(["brilliant", "great", "mistake", "blunder"]);

export default function EvalGraph({ moves, results, reviews, ply, onSelectPly }: Props) {
  const data: Point[] = results.map((result, i) => {
    const score = result?.lines[0]?.score;
    const move = i > 0 ? moves[i - 1] : null;
    const review = i > 0 ? reviews[i - 1] : null;
    return {
      ply: i,
      white: score ? winPercent(score) : null,
      label: move ? `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}` : "Start",
      evalText: score ? formatScore(score) : "…",
      moveLabel: review?.label ?? null,
    };
  });

  return (
    <div className="h-32 w-full overflow-hidden rounded-2xl bg-[#262931] shadow-[var(--shadow)] ring-1 ring-line" aria-label="Evaluation graph">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 6, right: 6, bottom: 6, left: 6 }}
          onClick={(state) => {
            const index = Number(state?.activeTooltipIndex);
            if (Number.isInteger(index)) onSelectPly(index);
          }}
          style={{ cursor: "pointer" }}
        >
          <XAxis dataKey="ply" hide />
          <YAxis domain={[0, 100]} hide />
          <ReferenceLine y={50} stroke="#8a8a94" strokeDasharray="3 3" />
          <ReferenceLine x={ply} stroke="#0ea5e9" strokeWidth={2} />
          <Tooltip
            cursor={{ stroke: "#a1a1aa" }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded-lg border border-line bg-panel-strong px-2 py-1 text-xs text-soft shadow-[var(--shadow)] backdrop-blur-xl">
                  {point.label} <span className="ml-1 font-mono text-muted">{point.evalText}</span>
                  {point.moveLabel && (
                    <span className="ml-1" style={{ color: LABEL_META[point.moveLabel].background }}>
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
              if (!label || !MARKED.has(label) || cx == null || cy == null) return null;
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
    </div>
  );
}
