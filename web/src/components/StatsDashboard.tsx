"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ApiError, fetchStats, importGames, type GamePoint, type Platform, type PlayerStats } from "@/lib/api";
import { analyseAndSave, type BatchProgress } from "@/lib/batch";
import type { MoveLabel } from "@/lib/classify";
import { LABELS } from "@/lib/review";
import { phaseRates, rollingAverage, savedUrls, scorePercent } from "@/lib/stats";
import { LABEL_META } from "./labels";

const PLATFORMS: { id: Platform; name: string }[] = [
  { id: "lichess", name: "Lichess" },
  { id: "chesscom", name: "Chess.com" },
];
const BATCH_SIZES = [5, 10, 20];
const BATCH_DEPTH = 12; // the "Fast" setting: about a minute for three games
const TREND_WINDOW = 5;
const OUTCOME_COLOR = { win: "#22c55e", draw: "#94a3b8", loss: "#ef4444" } as const;

type Loaded = { player: string; version: number } & (
  | { stats: PlayerStats | null; error: null }
  | { stats: null; error: string }
);

export default function StatsDashboard() {
  const router = useRouter();
  const params = useSearchParams();
  const player = params.get("player")?.trim() ?? "";
  const platform: Platform = params.get("platform") === "chesscom" ? "chesscom" : "lichess";

  const [nameInput, setNameInput] = useState(player);
  const [platformInput, setPlatformInput] = useState<Platform>(platform);
  const [version, setVersion] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);

  useEffect(() => {
    if (!player) return;
    let alive = true;
    fetchStats(player)
      .then((stats) => alive && setLoaded({ player, version, stats, error: null }))
      .catch(
        (err) =>
          alive &&
          setLoaded({
            player,
            version,
            stats: null,
            error: err instanceof ApiError ? err.message : "Could not load the statistics.",
          }),
      );
    return () => {
      alive = false;
    };
  }, [player, version]);

  // Keep showing the last result for this player while it refreshes after a batch save.
  const current = loaded && loaded.player === player ? loaded : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    const name = nameInput.trim();
    if (!name) return;
    router.replace(`/stats?player=${encodeURIComponent(name)}&platform=${platformInput}`);
  }

  return (
    <div className="flex flex-col gap-5">
      <form onSubmit={submit} className="glass flex flex-wrap items-center gap-2 rounded-2xl p-4">
        <h1 className="mr-2 text-lg font-semibold text-fg">Player statistics</h1>
        <PlatformPicker value={platformInput} onChange={setPlatformInput} />
        <input
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="Username"
          aria-label="Username"
          maxLength={100}
          className="min-w-0 flex-1 rounded-full border border-line-strong bg-field px-4 py-1.5 text-sm text-fg placeholder:text-faint focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!nameInput.trim()}
          className="rounded-full bg-sky-600 px-4 py-1.5 text-sm font-medium text-white transition hover:brightness-110 disabled:opacity-40"
        >
          Show stats
        </button>
      </form>

      {!player && (
        <p className="text-sm text-muted">
          Enter a username to see accuracy over time, where mistakes happen and how each opening goes. Statistics
          come from the games saved on GambitIQ; you can analyse your recent games here in one go.
        </p>
      )}

      {player && !current && <p className="text-sm text-muted">Loading statistics…</p>}
      {current?.error && (
        <p role="alert" className="alert-error">
          {current.error}
        </p>
      )}

      {player && current && !current.error && (
        <>
          <BatchPanel
            key={`${player}|${platform}`}
            player={player}
            platform={platform}
            saved={current.stats ? savedUrls(current.stats.games) : new Set()}
            onSaved={() => setVersion((v) => v + 1)}
          />
          {current.stats ? (
            <Dashboard stats={current.stats} />
          ) : (
            <p className="text-sm text-muted">
              No saved games for <span className="font-medium text-soft">{player}</span> yet. Analyse a few recent
              games above, or save a review from the home page.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function PlatformPicker({ value, onChange }: { value: Platform; onChange: (p: Platform) => void }) {
  return (
    <div className="flex overflow-hidden rounded-full border border-line-strong bg-chip" role="radiogroup" aria-label="Platform">
      {PLATFORMS.map((p) => (
        <button
          key={p.id}
          type="button"
          role="radio"
          aria-checked={value === p.id}
          onClick={() => onChange(p.id)}
          className={`px-3 py-1.5 text-sm ${value === p.id ? "bg-sky-600 text-white" : "text-muted hover:bg-hover"}`}
        >
          {p.name}
        </button>
      ))}
    </div>
  );
}

// --- Batch analysis --------------------------------------------------------------------------------

type BatchState =
  | { status: "idle" }
  | { status: "importing" }
  | { status: "running"; progress: BatchProgress | null; total: number; skipped: number }
  | { status: "done"; message: string }
  | { status: "error"; message: string };

function BatchPanel({
  player,
  platform,
  saved,
  onSaved,
}: {
  player: string;
  platform: Platform;
  saved: Set<string>;
  onSaved: () => void;
}) {
  const [count, setCount] = useState(10);
  const [state, setState] = useState<BatchState>({ status: "idle" });
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const platformName = PLATFORMS.find((p) => p.id === platform)!.name;
  const busy = state.status === "importing" || state.status === "running";

  async function run() {
    const controller = new AbortController();
    abort.current = controller;
    setState({ status: "importing" });
    try {
      const recent = await importGames(platform, player, count);
      const todo = recent.filter((g) => !saved.has(g.url));
      const skipped = recent.length - todo.length;
      setState({ status: "running", progress: null, total: todo.length, skipped });
      const result = await analyseAndSave(todo, BATCH_DEPTH, {
        signal: controller.signal,
        onProgress: (progress) => setState({ status: "running", progress, total: todo.length, skipped }),
        onSaved,
      });
      const parts = [`Found ${plural(recent.length, "recent standard game")}`, `saved ${result.saved} new`];
      if (skipped) parts.push(`${skipped} already saved`);
      if (result.failed.length) parts.push(`${result.failed.length} could not be saved (${result.failed[0].reason})`);
      if (controller.signal.aborted) parts.push("stopped early");
      setState({ status: "done", message: `${parts.join(" · ")}.` });
    } catch (err) {
      setState({ status: "error", message: err instanceof Error ? err.message : "The batch analysis failed." });
    }
  }

  let status: ReactNode = (
    <span className="text-subtle">
      Imports your latest {platformName} games, analyses them in this browser (depth {BATCH_DEPTH}) and saves them.
    </span>
  );
  let percent: number | null = null;
  if (state.status === "importing") status = <span className="text-muted">Fetching games from {platformName}…</span>;
  if (state.status === "running") {
    const p = state.progress;
    percent = p ? ((p.game + p.position / p.positions) / p.games) * 100 : 0;
    status = (
      <span className="text-muted" aria-live="polite">
        {p ? `Game ${p.game + 1} of ${p.games} · position ${p.position + 1} of ${p.positions}` : "Starting Stockfish…"}
        {state.skipped > 0 && ` · ${state.skipped} already saved`}
      </span>
    );
  }
  if (state.status === "done") status = <span className="text-soft">{state.message}</span>;
  if (state.status === "error") status = <span className="text-err">{state.message}</span>;

  return (
    <section aria-label="Analyse recent games" className="glass flex flex-col gap-3 rounded-2xl p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-medium text-soft">Analyse my recent games</h2>
        <label className="flex items-center gap-2 text-muted">
          Games
          <select
            value={count}
            disabled={busy}
            onChange={(e) => setCount(Number(e.target.value))}
            className="rounded-full border border-line-strong bg-field px-3 py-1 text-fg"
          >
            {BATCH_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {busy ? (
          <button
            type="button"
            onClick={() => abort.current?.abort()}
            className="rounded-full border border-line-strong bg-chip px-4 py-1.5 text-soft transition-colors hover:bg-hover"
          >
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={run}
            className="rounded-full bg-sky-600 px-4 py-1.5 font-medium text-white transition hover:brightness-110"
          >
            Analyse
          </button>
        )}
      </div>
      <p className="text-xs">{status}</p>
      {percent !== null && (
        <div className="h-1 w-full overflow-hidden rounded-full bg-chip">
          <div className="h-full rounded-full bg-sky-600 transition-[width] duration-300" style={{ width: `${percent}%` }} />
        </div>
      )}
    </section>
  );
}

// --- Dashboard -------------------------------------------------------------------------------------

function Dashboard({ stats }: { stats: PlayerStats }) {
  const { record } = stats;
  const white = stats.byColor.find((c) => c.color === "w");
  const black = stats.byColor.find((c) => c.color === "b");
  const score = scorePercent(record.wins, record.draws, record.games);

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Games" value={String(record.games)} detail={stats.player} />
        <Tile
          label="Record"
          value={`${record.wins} / ${record.draws} / ${record.losses}`}
          detail={score === null ? "wins / draws / losses" : `W / D / L · score ${score.toFixed(0)}%`}
        />
        <Tile
          label="Average accuracy"
          value={record.averageAccuracy === null ? "–" : `${record.averageAccuracy.toFixed(1)}%`}
          detail="per game, all saved games"
        />
        <Tile
          label="As White / Black"
          value={`${fmt(white?.averageAccuracy)} / ${fmt(black?.averageAccuracy)}`}
          detail={`${plural(white?.games ?? 0, "game")} / ${plural(black?.games ?? 0, "game")}`}
        />
      </div>

      <Panel title="Accuracy over time" note={`Each dot is a game, coloured by result; the line is the average of the last ${TREND_WINDOW}.`}>
        <AccuracyChart games={stats.games} />
      </Panel>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Move quality" note="Share of the player's own moves with each label.">
          <LabelBars labels={stats.labels} />
        </Panel>
        <Panel title="Errors by game phase" note="Per 100 of the player's moves. Opening: moves 1–10, middlegame: 11–30, endgame: after 30.">
          <PhaseChart stats={stats} />
        </Panel>
      </div>

      <Panel title="Openings" note="The ten most played. Score counts a draw as half a point.">
        <OpeningTable stats={stats} />
      </Panel>

      <Panel title="Games" note="Newest first. Open a game to see its full review.">
        <GameList games={stats.games} />
      </Panel>
    </div>
  );
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function fmt(value: number | null | undefined): string {
  return value == null ? "–" : value.toFixed(1);
}

function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function Tile({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="glass flex flex-col gap-1 rounded-2xl p-4">
      <span className="text-xs text-subtle">{label}</span>
      <span className="font-mono text-2xl font-semibold text-fg">{value}</span>
      <span className="truncate text-xs text-muted">{detail}</span>
    </div>
  );
}

function Panel({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="glass flex min-w-0 flex-col gap-3 rounded-2xl p-4">
      <header>
        <h2 className="text-sm font-medium text-soft">{title}</h2>
        <p className="text-xs text-subtle">{note}</p>
      </header>
      {children}
    </section>
  );
}

function ChartTooltip({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-panel-strong px-2.5 py-1.5 text-xs text-soft shadow-[var(--shadow)] backdrop-blur-xl">
      {children}
    </div>
  );
}

interface TrendPoint extends GamePoint {
  n: number;
  trend: number | null;
}

function AccuracyChart({ games }: { games: GamePoint[] }) {
  const router = useRouter();
  const data: TrendPoint[] = useMemo(() => {
    const trend = rollingAverage(
      games.map((g) => g.accuracy),
      TREND_WINDOW,
    );
    return games.map((g, i) => ({ ...g, n: i + 1, trend: trend[i] }));
  }, [games]);

  if (data.length < 2) return <p className="text-sm text-subtle">Save at least two games to see a trend.</p>;

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 8, right: 12, bottom: 0, left: -12 }}
          onClick={(state) => {
            const point = data[Number(state?.activeTooltipIndex)];
            if (point) router.push(`/r/${point.slug}`);
          }}
          style={{ cursor: "pointer" }}
        >
          <CartesianGrid vertical={false} />
          <XAxis dataKey="n" tickLine={false} axisLine={false} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ stroke: "var(--line-strong)" }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as TrendPoint | undefined;
              if (!active || !p) return null;
              return (
                <ChartTooltip>
                  <div className="font-medium text-fg">
                    {p.accuracy === null ? "–" : `${p.accuracy.toFixed(1)}%`}{" "}
                    <span className="font-normal text-muted">
                      {p.outcome ?? "unfinished"} as {p.color === "w" ? "White" : "Black"}
                    </span>
                  </div>
                  <div>
                    vs {p.opponent ?? "unknown"} · {formatDate(p.date)}
                  </div>
                  {p.trend !== null && <div className="text-muted">Average of last {TREND_WINDOW}: {p.trend.toFixed(1)}%</div>}
                </ChartTooltip>
              );
            }}
          />
          <Legend
            verticalAlign="top"
            height={28}
            content={() => (
              <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs text-muted">
                {(["win", "draw", "loss"] as const).map((o) => (
                  <span key={o} className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-full" style={{ background: OUTCOME_COLOR[o] }} />
                    {o[0].toUpperCase() + o.slice(1)}
                  </span>
                ))}
                <span className="flex items-center gap-1.5">
                  <span className="h-0.5 w-4 rounded-full bg-accent" />
                  Average of last {TREND_WINDOW}
                </span>
              </div>
            )}
          />
          <Line
            dataKey="accuracy"
            stroke="none"
            isAnimationActive={false}
            dot={({ cx, cy, payload, index }) =>
              cx == null || cy == null || (payload as TrendPoint).accuracy === null ? (
                <g key={index} />
              ) : (
                <circle
                  key={index}
                  cx={cx}
                  cy={cy}
                  r={4.5}
                  fill={OUTCOME_COLOR[(payload as TrendPoint).outcome ?? "draw"]}
                  stroke="var(--page)"
                  strokeWidth={2}
                />
              )
            }
            activeDot={{ r: 6, stroke: "var(--page)", strokeWidth: 2 }}
          />
          <Line
            dataKey="trend"
            stroke="var(--accent)"
            strokeWidth={2}
            dot={false}
            activeDot={false}
            connectNulls
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

function LabelBars({ labels }: { labels: PlayerStats["labels"] }) {
  const total = Object.values(labels).reduce((a, b) => a + (b ?? 0), 0);
  if (!total) return <p className="text-sm text-subtle">No moves yet.</p>;
  return (
    <ul className="flex flex-col gap-1.5 text-sm" aria-label="Moves by label">
      {LABELS.map((label: MoveLabel) => {
        const count = labels[label] ?? 0;
        const share = (count / total) * 100;
        return (
          <li key={label} className="grid grid-cols-[6.5rem_1fr_5.5rem] items-center gap-3">
            <span className="flex items-center gap-2 text-soft">
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: LABEL_META[label].background }} />
              {LABEL_META[label].name}
            </span>
            <span className="h-2.5 overflow-hidden rounded-full bg-chip">
              <span
                className="block h-full rounded-full"
                style={{ width: `${share}%`, background: LABEL_META[label].background }}
              />
            </span>
            <span className="text-right font-mono text-xs text-muted">
              {share.toFixed(1)}% <span className="text-faint">({count})</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const ERROR_LABELS = ["inaccuracy", "mistake", "blunder"] as const;
const ERROR_PLURALS = { inaccuracy: "Inaccuracies", mistake: "Mistakes", blunder: "Blunders" } as const;
const PHASE_NAMES = { opening: "Opening", middlegame: "Middlegame", endgame: "Endgame" } as const;

function PhaseChart({ stats }: { stats: PlayerStats }) {
  const data = phaseRates(stats.phases).map((p) => ({ ...p, name: PHASE_NAMES[p.phase] }));
  return (
    <div className="flex flex-col gap-2">
      <div className="h-52 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barGap={2} barCategoryGap="22%">
            <CartesianGrid vertical={false} />
            <XAxis dataKey="name" tickLine={false} axisLine={false} />
            <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip
              cursor={{ fill: "var(--hover)" }}
              content={({ active, payload }) => {
                const p = payload?.[0]?.payload as (typeof data)[number] | undefined;
                if (!active || !p) return null;
                return (
                  <ChartTooltip>
                    <div className="font-medium text-fg">
                      {p.name} · {p.moves} moves
                    </div>
                    {ERROR_LABELS.map((l) => (
                      <div key={l}>
                        {ERROR_PLURALS[l]}: {p[l] === null ? "–" : `${p[l]!.toFixed(1)} per 100 moves`}
                      </div>
                    ))}
                  </ChartTooltip>
                );
              }}
            />
            <Legend
              verticalAlign="top"
              height={28}
              content={() => (
                <div className="flex justify-end gap-4 text-xs text-muted">
                  {ERROR_LABELS.map((l) => (
                    <span key={l} className="flex items-center gap-1.5">
                      <span className="size-2.5 rounded-sm" style={{ background: LABEL_META[l].background }} />
                      {ERROR_PLURALS[l]}
                    </span>
                  ))}
                </div>
              )}
            />
            {ERROR_LABELS.map((l) => (
              <Bar key={l} dataKey={l} fill={LABEL_META[l].background} radius={[4, 4, 0, 0]} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-center text-xs">
        {data.map((p) => (
          <div key={p.phase}>
            <dt className="text-subtle">{p.name} move accuracy</dt>
            <dd className="font-mono text-soft">{p.averageAccuracy === null ? "–" : `${p.averageAccuracy.toFixed(1)}%`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

function OpeningTable({ stats }: { stats: PlayerStats }) {
  if (!stats.openings.length) return <p className="text-sm text-subtle">No openings yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-subtle">
          <tr className="border-b border-line">
            <th className="py-2 pr-3 font-normal">Opening</th>
            <th className="px-3 py-2 text-right font-normal">Games</th>
            <th className="px-3 py-2 text-right font-normal">Score</th>
            <th className="px-3 py-2 text-right font-normal">Accuracy</th>
            <th className="py-2 pl-3 text-right font-normal">Blunders / game</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {stats.openings.map((o) => (
            <tr key={o.name}>
              <td className="py-2 pr-3 text-soft">
                {o.eco && <span className="mr-2 font-mono text-xs text-subtle">{o.eco}</span>}
                {o.name}
              </td>
              <td className="px-3 py-2 text-right font-mono text-soft">{o.games}</td>
              <td className="px-3 py-2 text-right font-mono text-soft">{(o.score * 100).toFixed(0)}%</td>
              <td className="px-3 py-2 text-right font-mono text-soft">{fmt(o.averageAccuracy)}</td>
              <td className="py-2 pl-3 text-right font-mono text-soft">{(o.blunders / o.games).toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const OUTCOME_TEXT = { win: "Won", draw: "Drew", loss: "Lost" } as const;

function GameList({ games }: { games: GamePoint[] }) {
  const [showAll, setShowAll] = useState(false);
  const newest = [...games].reverse();
  const shown = showAll ? newest : newest.slice(0, 10);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col divide-y divide-line text-sm">
        {shown.map((g) => (
          <li key={g.slug}>
            <Link href={`/r/${g.slug}`} className="-mx-2 flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-hover">
              <span
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: OUTCOME_COLOR[g.outcome ?? "draw"] }}
                aria-hidden
              />
              <span className="min-w-0 flex-1 truncate text-soft">
                {g.outcome ? OUTCOME_TEXT[g.outcome] : "Played"} as {g.color === "w" ? "White" : "Black"} vs{" "}
                {g.opponent ?? "unknown"}
                {g.opponentElo && <span className="text-subtle"> ({g.opponentElo})</span>}
                {g.opening && <span className="hidden text-subtle md:inline"> · {g.opening}</span>}
              </span>
              <span className="hidden text-xs text-subtle sm:inline">{formatDate(g.date)}</span>
              <span className="w-14 text-right font-mono text-soft">{fmt(g.accuracy)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {newest.length > shown.length && (
        <button type="button" onClick={() => setShowAll(true)} className="self-start text-xs text-accent hover:underline">
          Show all {newest.length} games
        </button>
      )}
    </div>
  );
}
