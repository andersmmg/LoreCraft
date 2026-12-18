import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

import * as api from "../lib/api";
import { SECTION_IDS, emptyAnswers, isStepId, type Answers, type StepId } from "./questions";
import type { ReviewEdits } from "./page";

export const QUESTIONNAIRE_META_KEY = "characterQuestionnaire";

export interface QuestionnaireState {
  version: 1;
  step: StepId;
  answers: Answers;
  edits: ReviewEdits;
}

export function emptyQuestionnaire(): QuestionnaireState {
  return { version: 1, step: "name", answers: emptyAnswers(), edits: {} };
}

const clip = (value: unknown, max = 20_000): string =>
  typeof value === "string" ? value.slice(0, max) : "";

export function parseStored(saved: string | null): QuestionnaireState | null {
  if (!saved) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(saved);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.version !== 1) return null;
  const base = emptyQuestionnaire();
  const answers: Answers = {};
  if (value.answers && typeof value.answers === "object" && !Array.isArray(value.answers)) {
    for (const [id, list] of Object.entries(value.answers as Record<string, unknown>)) {
      if (!Array.isArray(list)) continue;
      const values = list.filter((item): item is string => typeof item === "string");
      if (values.length > 0) answers[id] = values.map((item) => clip(item));
    }
  }
  const edits: ReviewEdits = {};
  const rawEdits = value.edits;
  if (rawEdits && typeof rawEdits === "object" && !Array.isArray(rawEdits)) {
    const record = rawEdits as Record<string, unknown>;
    if (typeof record.title === "string") edits.title = clip(record.title, 400);
    if (typeof record.summary === "string") edits.summary = clip(record.summary, 400);
    if (record.infobox && typeof record.infobox === "object" && !Array.isArray(record.infobox)) {
      const fields: Record<string, string> = {};
      for (const [key, field] of Object.entries(record.infobox as Record<string, unknown>)) {
        if (typeof field === "string") fields[key] = clip(field, 2000);
      }
      edits.infobox = fields;
    }
    if (record.sections && typeof record.sections === "object" && !Array.isArray(record.sections)) {
      const sections: Partial<Record<(typeof SECTION_IDS)[number], string>> = {};
      for (const id of SECTION_IDS) {
        const section = (record.sections as Record<string, unknown>)[id];
        if (typeof section === "string") sections[id] = clip(section);
      }
      edits.sections = sections;
    }
  }
  return {
    version: 1,
    step: isStepId(value.step) ? value.step : base.step,
    answers,
    edits,
  };
}

interface QuestionnaireStore {
  state: QuestionnaireState;
  loaded: boolean;
}

export const useQuestionnaire = create<QuestionnaireStore>(() => ({
  state: emptyQuestionnaire(),
  loaded: false,
}));

let saveTimer: number | undefined;
let loading: Promise<void> | null = null;

export function loadQuestionnaire(): Promise<void> {
  if (useQuestionnaire.getState().loaded) return Promise.resolve();
  loading ??= api.project
    .getMeta(QUESTIONNAIRE_META_KEY)
    .then((saved) =>
      useQuestionnaire.setState({
        state: parseStored(saved) ?? emptyQuestionnaire(),
        loaded: true,
      }),
    )
    .catch(() => useQuestionnaire.setState({ state: emptyQuestionnaire(), loaded: true }))
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function updateQuestionnaire(
  change:
    | Partial<QuestionnaireState>
    | ((state: QuestionnaireState) => Partial<QuestionnaireState>),
) {
  useQuestionnaire.setState((s) => ({
    state: { ...s.state, ...(typeof change === "function" ? change(s.state) : change) },
  }));
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void saveQuestionnaireNow(), 500);
}

export async function saveQuestionnaireNow(): Promise<void> {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  if (!useQuestionnaire.getState().loaded) return;
  await api.project
    .setMeta(QUESTIONNAIRE_META_KEY, JSON.stringify(useQuestionnaire.getState().state))
    .catch(() => {});
}

export const questionnaireSavePending = () => saveTimer !== undefined;

export async function forgetStoredQuestionnaire(): Promise<void> {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  await api.project
    .setMeta(QUESTIONNAIRE_META_KEY, JSON.stringify(emptyQuestionnaire()))
    .catch(() => {});
}

export async function startOverQuestionnaire(): Promise<void> {
  useQuestionnaire.setState({ state: emptyQuestionnaire(), loaded: true });
  await saveQuestionnaireNow();
}

export function registerQuestionnaireStore() {
  void listen<{ entity: string }>("data://changed", (event) => {
    if (event.payload.entity !== "all") return;
    window.clearTimeout(saveTimer);
    saveTimer = undefined;
    useQuestionnaire.setState({ state: emptyQuestionnaire(), loaded: false });
  });
}
