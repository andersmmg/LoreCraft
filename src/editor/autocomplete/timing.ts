export const SHORTEST_WAIT_MS = 100;

export function pauseBeforeAsk(delayMs: number, measuredMs: number): number {
  if (!(measuredMs > 0)) return delayMs;
  return Math.max(SHORTEST_WAIT_MS, Math.round(delayMs - measuredMs));
}
