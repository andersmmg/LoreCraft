import { t } from "../lib/i18n";
import { titleKey } from "../lib/text";
import type { Infobox, PmNode } from "../lib/types";
import { fieldLabel, templateFor, templateInfobox } from "../wiki/templates";
import {
  QUESTIONS,
  SECTION_HEADINGS,
  SECTION_IDS,
  answerText,
  answerValues,
  type Answers,
  type SectionId,
} from "./questions";

export interface CharacterPageDraft {
  title: string;
  pageType: "character";
  summary: string;
  infobox: Infobox;
  sections: Record<SectionId, string>;
}

export interface ReviewEdits {
  title?: string;
  summary?: string;
  infobox?: Record<string, string>;
  sections?: Partial<Record<SectionId, string>>;
}

function infoboxWithValues(infobox: Infobox, edits: Record<string, string> | undefined): Infobox {
  if (!edits) return { ...infobox, fields: infobox.fields.map((field) => ({ ...field })) };
  return {
    ...infobox,
    fields: infobox.fields.map((field) => ({
      ...field,
      value: field.key in edits ? (edits[field.key] ?? "") : field.value,
    })),
  };
}

export function buildCharacterPage(answers: Answers): CharacterPageDraft {
  const infobox = templateInfobox(templateFor("character"));
  const fields = new Map(infobox.fields.map((field) => [field.key, field]));
  let title = "";
  let summary = "";

  for (const question of QUESTIONS) {
    if (question.target.kind === "title") {
      title = answerText(answers, question.id);
    } else if (question.target.kind === "summary") {
      summary = answerText(answers, question.id);
    } else if (question.target.kind === "infobox") {
      const field = fields.get(question.target.key);
      if (field) field.value = answerText(answers, question.id);
    }
  }

  const lookDetails: string[] = [];
  for (const [id, label] of [
    ["height", "Height"],
    ["eyes", "Eyes"],
    ["hair", "Hair"],
  ] as const) {
    const value = answerText(answers, id);
    if (value) lookDetails.push(`${fieldLabel(label)}: ${value}`);
  }
  const appearance = answerText(answers, "appearance");
  const appearanceParts = [lookDetails.join("\n"), appearance].filter(Boolean);

  const traits = answerValues(answers, "traits");
  const traitsLine = traits.length > 0 ? `${t("Traits")}: ${traits.join(", ")}` : "";
  const personality = answerText(answers, "personality");
  const personalityParts = [traitsLine, personality].filter(Boolean);

  const familyDetails: string[] = [];
  for (const [id, label] of [
    ["parents", "Parents"],
    ["spouse", "Spouse"],
    ["children", "Children"],
  ] as const) {
    const value = answerText(answers, id);
    if (value) familyDetails.push(`${fieldLabel(label)}: ${value}`);
  }
  const relationships = answerText(answers, "relationships");
  const relationshipParts = [familyDetails.join("\n"), relationships].filter(Boolean);

  return {
    title,
    pageType: "character",
    summary,
    infobox,
    sections: {
      appearance: appearanceParts.join("\n\n"),
      personality: personalityParts.join("\n\n"),
      biography: answerText(answers, "biography"),
      relationships: relationshipParts.join("\n\n"),
    },
  };
}

export function applyReviewEdits(
  base: CharacterPageDraft,
  edits: ReviewEdits | null | undefined,
): CharacterPageDraft {
  const sections = { ...base.sections };
  if (edits?.sections) {
    for (const id of SECTION_IDS) {
      const value = edits.sections[id];
      if (value !== undefined) sections[id] = value;
    }
  }
  return {
    ...base,
    title: edits?.title !== undefined ? edits.title : base.title,
    summary: edits?.summary !== undefined ? edits.summary : base.summary,
    infobox: infoboxWithValues(base.infobox, edits?.infobox),
    sections,
  };
}

function paragraphsOf(text: string): PmNode[] {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return [{ type: "paragraph" }];
  return lines.map((line) => ({
    type: "paragraph",
    content: [{ type: "text", text: line }],
  }));
}

export function draftDocument(draft: CharacterPageDraft): PmNode {
  const content: PmNode[] = [{ type: "paragraph" }];
  for (const id of SECTION_IDS) {
    content.push(
      {
        type: "heading",
        attrs: { level: 2 },
        content: [{ type: "text", text: SECTION_HEADINGS[id] }],
      },
      ...paragraphsOf(draft.sections[id]),
    );
  }
  return { type: "doc", content };
}

export interface TitleLookup {
  id: string;
  title: string;
  aliases: string[];
}

export interface TitleConflict {
  id: string;
  title: string;
  viaAlias: boolean;
}

export function findTitleConflict(title: string, entries: TitleLookup[]): TitleConflict | null {
  const key = titleKey(title);
  if (!key) return null;
  const exact = entries.find((entry) => titleKey(entry.title) === key);
  if (exact) return { id: exact.id, title: exact.title, viaAlias: false };
  const alias = entries.find((entry) => entry.aliases.some((name) => titleKey(name) === key));
  return alias ? { id: alias.id, title: alias.title, viaAlias: true } : null;
}

export type CreationDecision =
  | { kind: "empty" }
  | { kind: "exists"; conflict: TitleConflict }
  | { kind: "create"; title: string };

export function decideCreation(title: string, entries: TitleLookup[]): CreationDecision {
  const trimmed = title.trim();
  if (!trimmed) return { kind: "empty" };
  const conflict = findTitleConflict(trimmed, entries);
  if (conflict) return { kind: "exists", conflict };
  return { kind: "create", title: trimmed };
}
