import { parseInfoLine, sideToMoveFromFen, type InfoLine } from "./uci";
import type { PositionAnalysis } from "./types";

/** Copied from node_modules/stockfish into public/engine by scripts/copy-engine.mjs. */
export const ENGINE_URL = "/engine/stockfish-19-lite-single.js";

export interface AnalyzeOptions {
  depth: number;
  multiPv: number;
}

export class EngineTerminatedError extends Error {
  constructor() {
    super("Engine was stopped.");
  }
}

interface Waiter {
  onLine: (line: string) => void;
  reject: (err: Error) => void;
}

/**
 * Thin wrapper around Stockfish running in a Web Worker.
 * Talks UCI over postMessage. Calls to `analyze` must not overlap: await each one.
 */
export class StockfishEngine {
  private worker: Worker;
  private waiters = new Set<Waiter>();
  private initPromise: Promise<void> | null = null;
  private currentMultiPv = 1;
  private terminated = false;

  constructor(url: string = ENGINE_URL) {
    this.worker = new Worker(url);
    this.worker.onmessage = (event: MessageEvent) => {
      const text = typeof event.data === "string" ? event.data : String(event.data);
      for (const line of text.split("\n")) {
        if (!line) continue;
        for (const waiter of [...this.waiters]) waiter.onLine(line);
      }
    };
    this.worker.onerror = (event) => {
      event.preventDefault();
      this.failAll(new Error(`Stockfish failed to load: ${event.message || "unknown error"}`));
    };
  }

  /** Start the UCI handshake. Safe to call more than once. */
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      const ok = this.waitFor((line) => line === "uciok");
      this.send("uci");
      await ok;
      await this.isReady();
    })();
    return this.initPromise;
  }

  /** Clear the engine's hash table; call once before analysing a new game. */
  async newGame(): Promise<void> {
    await this.init();
    this.send("ucinewgame");
    await this.isReady();
  }

  async analyze(fen: string, { depth, multiPv }: AnalyzeOptions): Promise<PositionAnalysis> {
    await this.init();
    if (multiPv !== this.currentMultiPv) {
      this.send(`setoption name MultiPV value ${multiPv}`);
      this.currentMultiPv = multiPv;
      await this.isReady();
    }

    const sideToMove = sideToMoveFromFen(fen);
    const latest = new Map<number, InfoLine>();

    const done = this.waitFor(
      (line) => line.startsWith("bestmove"),
      (line) => {
        const info = parseInfoLine(line, sideToMove);
        if (!info) return;
        const previous = latest.get(info.multipv);
        // Prefer exact scores over aspiration-window bounds, and deeper results over shallower.
        if (previous && (info.bound || info.depth < previous.depth)) return;
        latest.set(info.multipv, info);
      },
    );

    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth}`);
    const bestMoveLine = await done;

    const best = bestMoveLine.split(/\s+/)[1];
    const lines = [...latest.values()]
      .sort((a, b) => a.multipv - b.multipv)
      .map(({ multipv, depth: d, score, pv }) => ({ multipv, depth: d, score, pv }));

    return {
      fen,
      depth: lines.reduce((max, l) => Math.max(max, l.depth), 0),
      lines,
      bestMove: best && best !== "(none)" ? best : null,
    };
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.worker.terminate();
    this.failAll(new EngineTerminatedError());
  }

  private send(command: string): void {
    if (this.terminated) throw new EngineTerminatedError();
    this.worker.postMessage(command);
  }

  private async isReady(): Promise<void> {
    const ready = this.waitFor((line) => line === "readyok");
    this.send("isready");
    await ready;
  }

  /** Resolve with the first line matching `match`; `onEachLine` sees every line until then. */
  private waitFor(match: (line: string) => boolean, onEachLine?: (line: string) => void): Promise<string> {
    if (this.terminated) return Promise.reject(new EngineTerminatedError());
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        onLine: (line) => {
          onEachLine?.(line);
          if (match(line)) {
            this.waiters.delete(waiter);
            resolve(line);
          }
        },
        reject,
      };
      this.waiters.add(waiter);
    });
  }

  private failAll(err: Error): void {
    for (const waiter of this.waiters) waiter.reject(err);
    this.waiters.clear();
  }
}
