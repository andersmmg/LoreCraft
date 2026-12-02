/**
 * A book's point of view and tense. Both are optional, and empty means "not set". They live
 * in project meta, beside the writing-style choices, so older projects need no change: a
 * project without the key simply has nothing set.
 */

import * as api from "../lib/api";
import { useProject } from "../state/project";
import { POV_CHOICES, TENSE_CHOICES, choiceLabel, type PovId } from "../writingStyles/choices";

export const POV_OPTIONS: readonly PovId[] = POV_CHOICES.map((choice) => choice.id);
export const TENSE_OPTIONS = ["past", "present"] as const;

export type BookPov = PovId;
export type BookTense = (typeof TENSE_OPTIONS)[number];

export interface BookVoice {
  pov?: BookPov;
  tense?: BookTense;
}

/** Project meta key: book id to its voice. */
export const VOICE_KEY = "books.voice";

export function povLabel(pov: BookPov): string {
  const value = POV_CHOICES.find((choice) => choice.id === pov)?.value;
  return value ? choiceLabel(value) : pov;
}

export function tenseLabel(tense: BookTense): string {
  const value = TENSE_CHOICES.find((choice) => choice.id === tense)?.value;
  return value ? choiceLabel(value) : tense;
}

/** Legacy povs to handle. */
const LEGACY_POV: Record<string, BookPov> = {
  "close-third": "third",
  "distant-third": "third",
  omniscient: "third",
};

/** Only known values survive, so a damaged or newer value reads as "not set". */
export function cleanVoice(value: unknown): BookVoice {
  const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const voice: BookVoice = {};
  const pov = raw.pov as BookPov;
  if (POV_OPTIONS.includes(pov)) voice.pov = pov;
  else if (Object.hasOwn(LEGACY_POV, pov)) voice.pov = LEGACY_POV[pov];
  if (TENSE_OPTIONS.includes(raw.tense as BookTense)) voice.tense = raw.tense as BookTense;
  return voice;
}

/** The stored map, read loosely. Anything that is not an object gives an empty map. */
export function parseVoices(stored: string | null | undefined): Record<string, BookVoice> {
  if (!stored) return {};
  try {
    const parsed = JSON.parse(stored) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, BookVoice> = {};
    for (const [bookId, value] of Object.entries(parsed as Record<string, unknown>)) {
      const voice = cleanVoice(value);
      if (voice.pov || voice.tense) out[bookId] = voice;
    }
    return out;
  } catch {
    return {};
  }
}

const hasProject = () => useProject.getState().status.open;

export async function loadBookVoice(bookId: string): Promise<BookVoice> {
  if (!hasProject()) return {};
  return parseVoices(await api.project.getMeta(VOICE_KEY))[bookId] ?? {};
}

// Writes are read-change-write, so they run one by one.
let queue: Promise<unknown> = Promise.resolve();

export function saveBookVoice(bookId: string, voice: BookVoice): Promise<void> {
  const work = async () => {
    const all = parseVoices(await api.project.getMeta(VOICE_KEY));
    const clean = cleanVoice(voice);
    if (clean.pov || clean.tense) all[bookId] = clean;
    else delete all[bookId];
    await api.project.setMeta(VOICE_KEY, JSON.stringify(all));
  };
  const result = queue.then(work, work);
  queue = result.catch(() => {});
  return result;
}
