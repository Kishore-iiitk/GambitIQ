"use client";

import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatScore, winPercent } from "@/lib/score";
import type { GameMove, PositionAnalysis } from "@/lib/types";

interface Props {
  moves: GameMove[];
  results: (PositionAnalysis | null)[];
  ply: number;
  onSelectPly: (ply: number) => void;
}

interface Point {
  ply: number;
  white: number | null;
  label: string;
  evalText: string;
}

export default function EvalGraph({ moves, results, ply, onSelectPly }: Props) {
  const data: Point[] = results.map((result, i) => {
    const score = result?.lines[0]?.score;
    const move = i > 0 ? moves[i - 1] : null;
    return {
      ply: i,
      white: score ? winPercent(score) : null,
      label: move ? `${move.moveNumber}${move.color === "w" ? "." : "..."} ${move.san}` : "Start",
      evalText: score ? formatScore(score) : "…",
    };
  });

  return (
    <div className="h-32 w-full rounded-lg bg-zinc-800" aria-label="Evaluation graph">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          onClick={(state) => {
            const index = Number(state?.activeTooltipIndex);
            if (Number.isInteger(index)) onSelectPly(index);
          }}
          style={{ cursor: "pointer" }}
        >
          <XAxis dataKey="ply" hide />
          <YAxis domain={[0, 100]} hide />
          <ReferenceLine y={50} stroke="#71717a" strokeDasharray="3 3" />
          <ReferenceLine x={ply} stroke="#0ea5e9" strokeWidth={2} />
          <Tooltip
            cursor={{ stroke: "#a1a1aa" }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as Point | undefined;
              if (!active || !point) return null;
              return (
                <div className="rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-xs text-zinc-200">
                  {point.label} <span className="ml-1 font-mono text-zinc-400">{point.evalText}</span>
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
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
