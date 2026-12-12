/** Plays every stored puzzle through the trainer's own rules; exits non-zero if any fails. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fromRow, judge, setup, type PuzzleRow } from "../src/lib/puzzles";

const dir = join(process.cwd(), "public", "puzzles");
let checked = 0;
const bad: string[] = [];
for (const file of readdirSync(dir).filter((f) => f !== "index.json")) {
  for (const row of JSON.parse(readFileSync(join(dir, file), "utf8")) as PuzzleRow[]) {
    const p = fromRow(row);
    try {
      let { fen } = setup(p);
      for (let ply = 1; ply < p.moves.length; ply += 2) {
        const v = judge(p, ply, fen, p.moves[ply]);
        if (v.kind !== "correct") throw new Error(`move ${ply} is ${v.kind}`);
        if (v.solved) break;
        fen = v.reply!.fen;
      }
    } catch (err) {
      bad.push(`${p.id}: ${(err as Error).message}`);
    }
    checked++;
  }
}
console.log(`checked ${checked} puzzles, ${bad.length} failed`);
bad.slice(0, 20).forEach((b) => console.log("  " + b));
process.exit(bad.length ? 1 : 0);
