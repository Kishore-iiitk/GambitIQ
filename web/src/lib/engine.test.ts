import { describe, expect, it } from "vitest";
import { StockfishEngine, type EngineTransport } from "./engine";
import { engineThreads, threadingSupported } from "./engineSettings";

/** A scripted engine: answers the UCI handshake and records every command it receives. */
function scriptedTransport() {
  const sent: string[] = [];
  let out: (text: string) => void = () => {};
  const transport: EngineTransport = {
    send(command) {
      sent.push(command);
      if (command === "uci") queueMicrotask(() => out("id name Stockfish\nuciok"));
      if (command === "isready") queueMicrotask(() => out("readyok"));
    },
    listen: (onOutput) => {
      out = onOutput;
    },
    terminate: () => {},
  };
  return { transport, sent };
}

describe("StockfishEngine threads", () => {
  it("sets the thread count after the UCI handshake", async () => {
    const { transport, sent } = scriptedTransport();
    await new StockfishEngine(transport, { threads: 4 }).init();
    expect(sent).toEqual(["uci", "setoption name Threads value 4", "isready"]);
  });

  it("leaves the single-threaded engine alone", async () => {
    const { transport, sent } = scriptedTransport();
    await new StockfishEngine(transport).init();
    expect(sent).toEqual(["uci", "isready"]);
  });
});

describe("engine settings", () => {
  it("falls back to one thread where multi-threading is unavailable", () => {
    // Node has no cross-origin isolated window.
    expect(threadingSupported()).toBe(false);
    expect(engineThreads("game")).toBe(1);
    expect(engineThreads("explore")).toBe(1);
  });
});
