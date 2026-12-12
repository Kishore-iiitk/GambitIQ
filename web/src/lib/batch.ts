import { buildReviewPayload, saveReview, type ImportedGame } from "./api";
import { StockfishEngine } from "./engine";
import { loadOpeningBook, type OpeningBook } from "./openings";
import { parsePgn } from "./pgn";
import { reviewGame } from "./review";
import type { PositionAnalysis } from "./types";

const MULTI_PV = 3; // same as a normal review, so a batch-saved game looks the same when opened

export interface BatchProgress {
  /** Index of the game being analysed. */
  game: number;
  games: number;
  /** Positions analysed in the current game. */
  position: number;
  positions: number;
}

export interface BatchResult {
  saved: number;
  failed: { game: ImportedGame; reason: string }[];
}

/**
 * Analyse games one after another in the browser and save each review.
 * Stops between positions when `signal` is aborted; games saved until then stay saved.
 */
export async function analyseAndSave(
  games: ImportedGame[],
  depth: number,
  { onProgress, onSaved, signal }: { onProgress?: (p: BatchProgress) => void; onSaved?: () => void; signal?: AbortSignal } = {},
): Promise<BatchResult> {
  const result: BatchResult = { saved: 0, failed: [] };
  if (!games.length) return result;

  const engine = new StockfishEngine();
  const book: OpeningBook | null = await loadOpeningBook().catch(() => null);
  try {
    for (const [index, imported] of games.entries()) {
      if (signal?.aborted) break;
      let game;
      try {
        game = parsePgn(imported.pgn);
      } catch (err) {
        result.failed.push({ game: imported, reason: err instanceof Error ? err.message : "Unreadable PGN" });
        continue;
      }

      await engine.newGame();
      const results: PositionAnalysis[] = [];
      for (const fen of game.fens) {
        if (signal?.aborted) break;
        onProgress?.({ game: index, games: games.length, position: results.length, positions: game.fens.length });
        results.push(await engine.analyze(fen, { depth, multiPv: MULTI_PV }));
      }
      if (signal?.aborted) break;

      try {
        const review = reviewGame(game, results, book);
        await saveReview(buildReviewPayload(game, results, review, depth, { source: imported.platform, url: imported.url }));
        result.saved++;
        onSaved?.();
      } catch (err) {
        result.failed.push({ game: imported, reason: err instanceof Error ? err.message : "Could not save" });
      }
    }
  } finally {
    engine.terminate();
  }
  return result;
}
