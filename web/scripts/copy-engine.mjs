// Copies the Stockfish WASM engine from node_modules into public/engine so the
// browser can load it as a Web Worker. Runs automatically after `npm install`
// and before `npm run build` (see package.json).
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = join(root, "node_modules", "stockfish");
const dest = join(root, "public", "engine");

const files = [
  ["bin/stockfish-19-lite-single.js", "stockfish-19-lite-single.js"],
  ["bin/stockfish-19-lite-single.wasm", "stockfish-19-lite-single.wasm"],
  // Multi-threaded build: needs a cross-origin isolated page (headers in next.config.ts).
  ["bin/stockfish-19-lite.js", "stockfish-19-lite.js"],
  ["bin/stockfish-19-lite.wasm", "stockfish-19-lite.wasm"],
  // Stockfish is GPL-3.0: ship its licence next to the engine.
  ["Copying.txt", "COPYING.txt"],
];

mkdirSync(dest, { recursive: true });
for (const [from, to] of files) copyFileSync(join(pkg, from), join(dest, to));
console.log(`Copied Stockfish engine to ${dest}`);
