import { parseInfoLine, sideToMoveFromFen, type InfoLine } from "./uci";
import type { PositionAnalysis } from "./types";

/** Copied from node_modules/stockfish into public/engine by scripts/copy-engine.mjs. */
export const ENGINE_URL = "/engine/stockfish-19-lite-single.js";
/** Same engine, multi-threaded; only works on a cross-origin isolated page. */
export const ENGINE_URL_THREADED = "/engine/stockfish-19-lite.js";
/** Stored with saved reviews so analyses from different engines can be told apart. */
export const ENGINE_NAME = "stockfish-19-lite";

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

/** How the engine is reached: a Web Worker in the browser, the npm module in Node tests. */
export interface EngineTransport {
  send(command: string): void;
  /** Register the handler that receives the engine's output, one call per message. */
  listen(onOutput: (text: string) => void, onError: (err: Error) => void): void;
  terminate(): void;
}

export function workerTransport(url: string = ENGINE_URL): EngineTransport {
  const worker = new Worker(url);
  return {
    send: (command) => worker.postMessage(command),
    listen(onOutput, onError) {
      worker.onmessage = (event: MessageEvent) =>
        onOutput(typeof event.data === "string" ? event.data : String(event.data));
      worker.onerror = (event) => {
        event.preventDefault();
        onError(new Error(`Stockfish failed to load: ${event.message || "unknown error"}`));
      };
    },
    terminate: () => worker.terminate(),
  };
}

/**
 * Thin wrapper around Stockfish speaking UCI.
 * Calls to `analyze` must not overlap: await each one.
 */
export class StockfishEngine {
  private transport: EngineTransport;
  private waiters = new Set<Waiter>();
  private initPromise: Promise<void> | null = null;
  private currentMultiPv = 1;
  private terminated = false;
  private searching = false;
  private threads: number;

  /** `threads` > 1 needs the multi-threaded build (ENGINE_URL_THREADED). */
  constructor(transport: EngineTransport = workerTransport(), { threads = 1 }: { threads?: number } = {}) {
    this.transport = transport;
    this.threads = threads;
    transport.listen(
      (text) => {
        for (const line of text.split("\n")) {
          if (!line) continue;
          for (const waiter of [...this.waiters]) waiter.onLine(line);
        }
      },
      (err) => this.failAll(err),
    );
  }

  /** Start the UCI handshake. Safe to call more than once. */
  init(): Promise<void> {
    this.initPromise ??= (async () => {
      const ok = this.waitFor((line) => line === "uciok");
      this.send("uci");
      await ok;
      if (this.threads > 1) this.send(`setoption name Threads value ${this.threads}`);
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
    this.searching = true;
    let bestMoveLine: string;
    try {
      bestMoveLine = await done;
    } finally {
      this.searching = false;
    }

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

  /** End the current search early; its `analyze` call resolves with what was found so far. */
  stop(): void {
    if (this.searching && !this.terminated) this.transport.send("stop");
  }

  terminate(): void {
    if (this.terminated) return;
    this.terminated = true;
    this.transport.terminate();
    this.failAll(new EngineTerminatedError());
  }

  private send(command: string): void {
    if (this.terminated) throw new EngineTerminatedError();
    this.transport.send(command);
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
