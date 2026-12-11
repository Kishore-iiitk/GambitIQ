import { ENGINE_URL, ENGINE_URL_THREADED, StockfishEngine, workerTransport } from "./engine";

const STORAGE_KEY = "gambitiq.multiThread";
const listeners = new Set<() => void>();

/** Multi-threading needs a cross-origin isolated page (SharedArrayBuffer) and more than two cores. */
export function threadingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    window.crossOriginIsolated === true &&
    typeof SharedArrayBuffer !== "undefined" &&
    availableThreads() > 1
  );
}

/** Cores the engine may use: all but one, which stays free for the page. At most 7. */
export function availableThreads(): number {
  const cores = typeof navigator !== "undefined" ? (navigator.hardwareConcurrency ?? 1) : 1;
  return Math.max(1, Math.min(7, cores - 1));
}

/** The user's choice; on unless they turned it off. */
export function multiThreadPreferred(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setMultiThreadPreferred(on: boolean): void {
  try {
    localStorage.setItem(STORAGE_KEY, on ? "on" : "off");
  } catch {
    // Storage blocked (private mode): the choice lasts for this page only.
  }
  listeners.forEach((l) => l());
}

export function subscribeEngineSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Threads for an engine. The game analysis gets every available core; side-line exploring gets
 * at most two, because it usually runs while the game analysis is still going.
 */
export function engineThreads(role: "game" | "explore"): number {
  if (!threadingSupported() || !multiThreadPreferred()) return 1;
  const cores = availableThreads();
  return role === "game" ? cores : Math.min(2, cores);
}

export function createEngine(role: "game" | "explore"): { engine: StockfishEngine; threads: number } {
  const threads = engineThreads(role);
  const url = threads > 1 ? ENGINE_URL_THREADED : ENGINE_URL;
  return { engine: new StockfishEngine(workerTransport(url), { threads }), threads };
}
