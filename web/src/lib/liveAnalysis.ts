import { EngineTerminatedError, type AnalyzeOptions, type StockfishEngine } from "./engine";
import type { PositionAnalysis } from "./types";

/**
 * Analyses positions on demand, e.g. while the user explores side lines.
 *
 * `want(fens)` says which positions matter right now, most important first. The analyser works
 * through them one at a time, caches every finished result, and abandons a search as soon as its
 * position is no longer wanted, so the engine always follows what is on screen.
 */
export class LiveAnalyzer {
  private engine: StockfishEngine | null = null;
  private cache = new Map<string, PositionAnalysis>();
  private wanted: string[] = [];
  private running: string | null = null;
  private abandoned = false;
  private looping = false;
  private disposed = false;

  constructor(
    private createEngine: () => StockfishEngine,
    private options: AnalyzeOptions,
    private onResult: (fen: string, analysis: PositionAnalysis) => void,
  ) {}

  get(fen: string): PositionAnalysis | undefined {
    return this.cache.get(fen);
  }

  want(fens: string[]): void {
    if (this.disposed) return;
    this.wanted = fens.filter((f) => !this.cache.has(f));
    if (this.running && !this.wanted.includes(this.running)) {
      this.abandoned = true;
      this.engine?.stop();
    }
    if (!this.looping && this.wanted.length > 0) void this.loop();
  }

  dispose(): void {
    this.disposed = true;
    this.engine?.terminate();
  }

  private async loop(): Promise<void> {
    this.looping = true;
    try {
      this.engine ??= this.createEngine();
      let fen: string | undefined;
      while (!this.disposed && (fen = this.wanted.find((f) => !this.cache.has(f)))) {
        this.running = fen;
        this.abandoned = false;
        const result = await this.engine.analyze(fen, this.options);
        this.running = null;
        // A stopped search is shallower than asked for: don't keep it.
        if (this.abandoned) continue;
        this.cache.set(fen, result);
        this.onResult(fen, result);
      }
    } catch (err) {
      if (!(err instanceof EngineTerminatedError)) console.error(err);
    } finally {
      this.running = null;
      this.looping = false;
    }
  }
}
