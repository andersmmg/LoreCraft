import { describe, expect, it } from "vitest";

import {
  applyReviewEdits,
  buildCharacterPage,
  decideCreation,
  draftDocument,
  findTitleConflict,
} from "./page";

const fullAnswers = {
  name: ["Aria Vale"],
  role: ["Protagonist"],
  species: ["Human"],
  gender: ["Woman"],
  age: ["34"],
  born: ["Year 312"],
  height: ["Tall"],
  eyes: ["Grey"],
  hair: ["Black"],
  appearance: ["A long scar on her left cheek."],
  traits: ["Brave", "Stubborn"],
  personality: ["She hides her doubts."],
  home: ["Silver Gate"],
  affiliation: ["The Watch"],
  parents: ["Rovan Vale", "Mira Vale"],
  spouse: ["Bren Holt"],
  children: ["Tomas Vale"],
  relationships: ["Bren Holt is her rival."],
  biography: ["She grew up at the gate."],
};

const fieldValue = (draft: ReturnType<typeof buildCharacterPage>, key: string) =>
  draft.infobox.fields.find((field) => field.key === key)?.value;

describe("building the Character page", () => {
  it("fills the title, type, summary, infobox and sections from the answers", () => {
    const draft = buildCharacterPage(fullAnswers);
    expect(draft.title).toBe("Aria Vale");
    expect(draft.pageType).toBe("character");
    expect(draft.summary).toBe("Protagonist");

    expect(fieldValue(draft, "born")).toBe("Year 312");
    expect(fieldValue(draft, "died")).toBe("");
    expect(fieldValue(draft, "age")).toBe("34");
    expect(fieldValue(draft, "species")).toBe("Human");
    expect(fieldValue(draft, "gender")).toBe("Woman");
    expect(fieldValue(draft, "height")).toBe("Tall");
    expect(fieldValue(draft, "eyes")).toBe("Grey");
    expect(fieldValue(draft, "hair")).toBe("Black");
    expect(fieldValue(draft, "location")).toBe("Silver Gate");
    expect(fieldValue(draft, "affiliation")).toBe("The Watch");
    expect(fieldValue(draft, "parents")).toBe("Rovan Vale, Mira Vale");
    expect(fieldValue(draft, "spouse")).toBe("Bren Holt");
    expect(fieldValue(draft, "children")).toBe("Tomas Vale");

    expect(draft.sections.appearance).toContain("Height: Tall");
    expect(draft.sections.appearance).toContain("Eyes: Grey");
    expect(draft.sections.appearance).toContain("Hair: Black");
    expect(draft.sections.appearance).toContain("A long scar on her left cheek.");
    expect(draft.sections.personality).toContain("Traits: Brave, Stubborn");
    expect(draft.sections.personality).toContain("She hides her doubts.");
    expect(draft.sections.biography).toBe("She grew up at the gate.");
    expect(draft.sections.relationships).toContain("Parents: Rovan Vale, Mira Vale");
    expect(draft.sections.relationships).toContain("Spouse: Bren Holt");
    expect(draft.sections.relationships).toContain("Children: Tomas Vale");
    expect(draft.sections.relationships).toContain("Bren Holt is her rival.");
  });

  it("joins two parents and several children in order", () => {
    const draft = buildCharacterPage({
      ...fullAnswers,
      children: ["Tomas Vale", "Lena Vale"],
    });
    expect(fieldValue(draft, "parents")).toBe("Rovan Vale, Mira Vale");
    expect(fieldValue(draft, "children")).toBe("Tomas Vale, Lena Vale");
    expect(draft.sections.relationships).toContain("Children: Tomas Vale, Lena Vale");
  });

  it("leaves skipped questions empty", () => {
    const draft = buildCharacterPage({ name: ["Nadia"] });
    expect(draft.title).toBe("Nadia");
    expect(draft.summary).toBe("");
    for (const field of draft.infobox.fields) expect(field.value, field.key).toBe("");
    for (const section of ["appearance", "personality", "biography", "relationships"] as const) {
      expect(draft.sections[section], section).toBe("");
    }
  });

  it("makes a body with the four Character headings in order and only known text", () => {
    const doc = draftDocument(buildCharacterPage(fullAnswers));
    const headings = (doc.content ?? [])
      .filter((node) => node.type === "heading")
      .map((node) => node.content?.[0]?.text);
    expect(headings).toEqual(["Appearance", "Personality", "Biography", "Relationships"]);
    expect((doc.content ?? [])[0]).toEqual({ type: "paragraph" });
    const text = JSON.stringify(doc);
    expect(text).toContain("A long scar on her left cheek.");
    expect(text).toContain("She grew up at the gate.");

    const emptyDoc = draftDocument(buildCharacterPage({ name: ["Nadia"] }));
    const emptyHeadings = (emptyDoc.content ?? []).filter((node) => node.type === "heading");
    expect(emptyHeadings).toHaveLength(4);
    const paragraphs = (emptyDoc.content ?? []).filter((node) => node.type === "paragraph");
    expect(paragraphs).toHaveLength(5);
    expect(paragraphs.every((node) => !node.content?.length)).toBe(true);
  });

  it("applies Review edits over the draft without changing the original", () => {
    const base = buildCharacterPage(fullAnswers);
    const edited = applyReviewEdits(base, {
      title: "Aria of the Gate",
      summary: "The gate warden",
      infobox: { species: "Elf", eyes: "Green" },
      sections: { appearance: "Tall, with a scar.", biography: "A new history." },
    });
    expect(edited.title).toBe("Aria of the Gate");
    expect(edited.summary).toBe("The gate warden");
    expect(fieldValue(edited, "species")).toBe("Elf");
    expect(fieldValue(edited, "eyes")).toBe("Green");
    expect(fieldValue(edited, "hair")).toBe("Black");
    expect(edited.sections.appearance).toBe("Tall, with a scar.");
    expect(edited.sections.biography).toBe("A new history.");
    expect(edited.sections.personality).toBe(base.sections.personality);
    expect(base.title).toBe("Aria Vale");
    expect(fieldValue(base, "species")).toBe("Human");

    const cleared = applyReviewEdits(base, { title: "", summary: "" });
    expect(cleared.title).toBe("");
    expect(cleared.summary).toBe("");
  });
});

describe("name conflicts", () => {
  const entries = [
    { id: "p-aria", title: "Aria Vale", aliases: ["Aria", "The Warden"] },
    { id: "p-gate", title: "Silver Gate", aliases: [] },
  ];

  it("finds an existing page by title, ignoring case and extra spaces", () => {
    expect(findTitleConflict("  aria   vale ", entries)).toEqual({
      id: "p-aria",
      title: "Aria Vale",
      viaAlias: false,
    });
    expect(findTitleConflict("New Name", entries)).toBeNull();
    expect(findTitleConflict("   ", entries)).toBeNull();
  });

  it("finds an existing page through another name", () => {
    expect(findTitleConflict("the warden", entries)).toEqual({
      id: "p-aria",
      title: "Aria Vale",
      viaAlias: true,
    });
  });

  it("decides to open the existing page or pick a different name, never to overwrite", () => {
    expect(decideCreation("", entries)).toEqual({ kind: "empty" });
    expect(decideCreation("Silver Gate", entries)).toEqual({
      kind: "exists",
      conflict: { id: "p-gate", title: "Silver Gate", viaAlias: false },
    });
    expect(decideCreation("Aria", entries)).toEqual({
      kind: "exists",
      conflict: { id: "p-aria", title: "Aria Vale", viaAlias: true },
    });
    expect(decideCreation("  New Character  ", entries)).toEqual({
      kind: "create",
      title: "New Character",
    });
  });
});
