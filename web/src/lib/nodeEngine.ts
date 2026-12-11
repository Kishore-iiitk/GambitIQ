// Node-only: runs the same Stockfish WASM build as the browser, for tests and research scripts.
// Never import this from app code.
import { createRequire } from "node:module";
import type { EngineTransport } from "./engine";

const require = createRequire(import.meta.url);

export function nodeTransport(): EngineTransport {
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
