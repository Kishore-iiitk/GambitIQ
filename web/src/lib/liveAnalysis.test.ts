import { describe, expect, it, vi } from "vitest";
import { EngineTerminatedError, type StockfishEngine } from "./engine";
import { LiveAnalyzer } from "./liveAnalysis";
import type { PositionAnalysis } from "./types";

/** A fake engine whose searches finish only when the test says so (or when stopped). */
function fakeEngine() {
  const pending: { fen: string; finish: () => void }[] = [];
  const result = (fen: string, depth: number): PositionAnalysis => ({ fen, depth, lines: [], bestMove: null });
  const engine = {
    analyze: vi.fn(
      (fen: string, { depth }: { depth: number }) =>
        new Promise<PositionAnalysis>((resolve, reject) => {
          pending.push({ fen, finish: () => resolve(result(fen, depth)) });
          terminators.push(() => reject(new EngineTerminatedError()));
        }),
    ),
    stop: vi.fn(() => pending.shift()?.finish()),
    terminate: vi.fn(() => terminators.forEach((t) => t())),
  };
  const terminators: (() => void)[] = [];
  const finishNext = async () => {
    pending.shift()?.finish();
    await new Promise((r) => setTimeout(r, 0));
  };
  return { engine, pending, finishNext };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("LiveAnalyzer", () => {
  it("analyses wanted positions in order and caches them", async () => {
    const { engine, finishNext } = fakeEngine();
    const onResult = vi.fn();
    const live = new LiveAnalyzer(() => engine as unknown as StockfishEngine, { depth: 12, multiPv: 3 }, onResult);

    live.want(["A", "B"]);
    await flush();
    expect(engine.analyze).toHaveBeenCalledTimes(1);
    await finishNext();
    await finishNext();
    expect(onResult.mock.calls.map((c) => c[0])).toEqual(["A", "B"]);
    expect(live.get("A")?.depth).toBe(12);

    live.want(["A"]); // cached: no new search
    await flush();
    expect(engine.analyze).toHaveBeenCalledTimes(2);
  });

  it("abandons a search that is no longer wanted and doesn't cache it", async () => {
    const { engine, finishNext } = fakeEngine();
    const onResult = vi.fn();
    const live = new LiveAnalyzer(() => engine as unknown as StockfishEngine, { depth: 12, multiPv: 3 }, onResult);

    live.want(["A"]);
    await flush();
    live.want(["B"]);
    expect(engine.stop).toHaveBeenCalledTimes(1);
    await flush();
    expect(live.get("A")).toBeUndefined();
    expect(engine.analyze).toHaveBeenLastCalledWith("B", { depth: 12, multiPv: 3 });
    await finishNext();
    expect(onResult.mock.calls.map((c) => c[0])).toEqual(["B"]);
  });

  it("creates the engine only when needed and stops cleanly on dispose", async () => {
    const { engine } = fakeEngine();
    const create = vi.fn(() => engine as unknown as StockfishEngine);
    const live = new LiveAnalyzer(create, { depth: 12, multiPv: 3 }, () => {});
    live.want([]);
    expect(create).not.toHaveBeenCalled();
    live.want(["A"]);
    await flush();
    live.dispose();
    await flush();
    expect(engine.terminate).toHaveBeenCalled();
    live.want(["B"]);
    expect(engine.analyze).toHaveBeenCalledTimes(1);
  });
});
