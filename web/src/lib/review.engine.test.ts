// Runs real Stockfish (Node build of the same WASM engine) over a known game.
// Slow, so it only runs with `npm run test:engine`.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { StockfishEngine, type EngineTransport } from "./engine";
import type { OpeningBook } from "./openings";
import { parsePgn } from "./pgn";
import { reviewGame } from "./review";
import { SAMPLE_PGN } from "./sampleGames";
import type { PositionAnalysis } from "./types";

const require = createRequire(import.meta.url);

function nodeTransport(): EngineTransport {
  let onOutput: (text: string) => void = () => {};
  const engine = require("stockfish")("lite-single", (line: string) => onOutput(line));
  return {
    send: (command) => engine.processCommand(command),
    listen: (out) => {
      onOutput = out;
    },
    terminate: () => engine.terminate?.(),
  };
}

const book: OpeningBook = JSON.parse(
  readFileSync(new URL("../../public/data/openings.json", import.meta.url), "utf8"),
);

describe.runIf(process.env.npm_lifecycle_event === "test:engine")("review of the Opera Game with Stockfish", () => {
  it("labels the famous moves sensibly", { timeout: 300_000 }, async () => {
    const game = parsePgn(SAMPLE_PGN);
    const engine = new StockfishEngine(nodeTransport());
    const results: PositionAnalysis[] = [];
    await engine.newGame();
    for (const fen of game.fens) results.push(await engine.analyze(fen, { depth: 14, multiPv: 3 }));
    engine.terminate();

    const review = reviewGame(game, results, book);
    console.table(
      game.moves.map((m, i) => ({
        move: `${m.moveNumber}${m.color === "w" ? "." : "..."} ${m.san}`,
        label: review.moves[i]?.label,
        loss: review.moves[i]?.loss.toFixed(1),
      })),
    );
    console.log("accuracy", review.accuracy, "opening", review.opening);

    const label = (san: string) => review.moves[game.moves.findIndex((m) => m.san === san)]?.label;
    expect(review.moves.slice(0, 4).map((r) => r?.label)).toEqual(["book", "book", "book", "book"]);
    expect(label("Qb8+")).toBe("brilliant");
    expect(label("Rd8#")).toBe("best");
    // Castling is not a sacrifice, even though a sacrifice follows later in the engine's line.
    expect(label("O-O-O")).not.toBe("brilliant");
    // The engine misjudges the position after 15. Bxd7+; the game-line correction must not
    // penalise the move that leads to forced mate.
    expect(label("Bxd7+")).toBe("best");
    expect(review.accuracy!.white!).toBeGreaterThan(review.accuracy!.black!);
  });
});
