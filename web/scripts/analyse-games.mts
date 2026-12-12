// Analyse a batch of games exactly as the web app does (same Stockfish build, depth and MultiPV),
// for research such as calibrating accuracy against Chess.com.
//
//   npx tsx scripts/analyse-games.mts --in games.jsonl --out analysed-0.jsonl --shard 0 --shards 6
//
// Input: JSON lines with at least a `pgn` field (other fields are copied through).
// Output: the input record plus `analysis` (one entry per position) and the app's `review`
// (labels, win% before/after per move, accuracy). Re-running resumes where it stopped.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ACCURACY_MODEL } from "@/lib/accuracy";
import { StockfishEngine } from "@/lib/engine";
import { nodeTransport } from "@/lib/nodeEngine";
import type { OpeningBook } from "@/lib/openings";
import { parsePgn } from "@/lib/pgn";
import { refineWithGameLine, reviewGame } from "@/lib/review";
import { winPercent } from "@/lib/score";
import type { PositionAnalysis } from "@/lib/types";

const { values } = parseArgs({
  options: {
    in: { type: "string" },
    out: { type: "string" },
    depth: { type: "string", default: "14" },
    shard: { type: "string", default: "0" },
    shards: { type: "string", default: "1" },
  },
});
if (!values.in || !values.out) throw new Error("--in and --out are required");
const depth = Number(values.depth);
const shard = Number(values.shard);
const shards = Number(values.shards);

const book: OpeningBook = JSON.parse(readFileSync(new URL("../public/data/openings.json", import.meta.url), "utf8"));
const records = readFileSync(values.in, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const done = new Set(
  existsSync(values.out)
    ? readFileSync(values.out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).pgn as string)
    : [],
);

const engine = new StockfishEngine(nodeTransport());
const mine = records.filter((_, i) => i % shards === shard);
let n = 0;

for (const record of mine) {
  n++;
  if (done.has(record.pgn)) continue;
  let game;
  try {
    game = parsePgn(record.pgn);
  } catch (err) {
    console.error(`skip (bad PGN): ${record.url ?? n}: ${err}`);
    continue;
  }
  const started = Date.now();
  await engine.newGame();
  const analysis: PositionAnalysis[] = [];
  for (const fen of game.fens) analysis.push(await engine.analyze(fen, { depth, multiPv: 3 }));

  const review = reviewGame(game, analysis, book);
  const refinedWhiteWins = refineWithGameLine(game, analysis).map((r) => winPercent(r!.lines[0].score));
  appendFileSync(
    values.out,
    JSON.stringify({
      ...record,
      depth,
      analysis,
      review: {
        // Which accuracy formula the app used, so research scripts can check they agree with it.
        accuracyModel: ACCURACY_MODEL,
        accuracy: review.accuracy,
        whiteWins: refinedWhiteWins,
        moves: review.moves.map((m, i) => ({
          color: game.moves[i].color,
          label: m!.label,
          winBefore: m!.winBefore,
          winAfter: m!.winAfter,
        })),
      },
    }) + "\n",
  );
  console.log(`[${shard}] ${n}/${mine.length} ${game.moves.length} plies in ${((Date.now() - started) / 1000).toFixed(0)}s`);
}
engine.terminate();
console.log(`[${shard}] finished`);
