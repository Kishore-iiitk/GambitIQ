// Builds public/data/openings.json from the Lichess opening list
// (https://github.com/lichess-org/chess-openings, CC0 public domain).
//
// Output: { names: [[eco, name], ...], positions: { "<epd>": nameIndex | -1 } }
// Every position along every named line is a "book" position; -1 marks book
// positions that have no name of their own.
//
// Run with: npm run data:openings
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";

const SOURCE = "https://raw.githubusercontent.com/lichess-org/chess-openings/master";
const FILES = ["a.tsv", "b.tsv", "c.tsv", "d.tsv", "e.tsv"];
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "data", "openings.json");

/** FEN without the move counters, so transpositions match. */
const epd = (fen) => fen.split(" ").slice(0, 4).join(" ");

const names = [];
const positions = {};
let lines = 0;

for (const file of FILES) {
  const res = await fetch(`${SOURCE}/${file}`);
  if (!res.ok) throw new Error(`Download failed: ${file} (${res.status})`);
  const rows = (await res.text()).trim().split("\n").slice(1); // skip header: eco, name, pgn

  for (const row of rows) {
    const [eco, name, pgn] = row.split("\t");
    const chess = new Chess();
    chess.loadPgn(pgn);
    const history = chess.history({ verbose: true });

    history.forEach((move, i) => {
      const key = epd(move.after);
      if (i === history.length - 1) {
        // End of a named line: name it, unless a shorter or earlier line already did.
        if (positions[key] === undefined || positions[key] === -1) {
          positions[key] = names.push([eco, name]) - 1;
        }
      } else if (positions[key] === undefined) {
        positions[key] = -1;
      }
    });
    lines++;
  }
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ names, positions }));
console.log(`${lines} opening lines → ${Object.keys(positions).length} book positions, ${names.length} names → ${out}`);
