import { create } from "zustand";

import type { CheckId, ProseMatch } from "./analyze";

function keyOf(check: CheckId, text: string): string {
  return `${check}\u0000${text.toLowerCase()}`;
}

export function matchKey(match: ProseMatch): string {
  return keyOf(match.check, match.term ?? match.text);
}

export function isIgnored(check: CheckId, text: string, keys: readonly string[]): boolean {
  return keys.includes(keyOf(check, text));
}

export const useIgnored = create<{ keys: readonly string[] }>(() => ({ keys: [] }));

export function ignoreMatches(matches: readonly ProseMatch[]) {
  const keys = new Set(useIgnored.getState().keys);
  const before = keys.size;
  for (const match of matches) keys.add(matchKey(match));
  if (keys.size !== before) useIgnored.setState({ keys: [...keys] });
}

export function clearIgnored() {
  if (useIgnored.getState().keys.length > 0) useIgnored.setState({ keys: [] });
}
