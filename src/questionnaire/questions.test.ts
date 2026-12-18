import { describe, expect, it } from "vitest";

import { templateFor } from "../wiki/templates";
import {
  QUESTIONS,
  QUESTION_TEXT_KEYS,
  REVIEW_STEP,
  SECTION_IDS,
  STEP_IDS,
  answerText,
  answerValues,
  isStepId,
  questionForStep,
  questionOptions,
  type Question,
} from "./questions";

const stringsOf = (question: Question): string[] => [
  question.title,
  question.prompt,
  ...(question.hint ? [question.hint] : []),
  ...(question.placeholder ? [question.placeholder] : []),
  ...(question.options ?? []),
];

describe("character questionnaire questions", () => {
  it("starts with the character's name and ends with Review", () => {
    expect(QUESTIONS[0]!.id).toBe("name");
    expect(QUESTIONS[0]!.target).toEqual({ kind: "title" });
    expect(STEP_IDS[0]).toBe("name");
    expect(STEP_IDS.at(-1)).toBe(REVIEW_STEP);
    expect(questionForStep("name")?.id).toBe("name");
    expect(questionForStep("review")).toBeUndefined();
    expect(isStepId("name")).toBe(true);
    expect(isStepId("review")).toBe(true);
    expect(isStepId("nowhere")).toBe(false);
  });

  it("has unique ids and no required answer", () => {
    const ids = QUESTIONS.map((question) => question.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const question of QUESTIONS) {
      expect(question.title, question.id).toBeTruthy();
      expect(question.prompt, question.id).toBeTruthy();
      expect(question.type, question.id).toMatch(/^(text|textarea|choice|multi|page|pair|list)$/);
      expect("required" in question, question.id).toBe(false);
    }
  });

  it("covers every Character template field and section", () => {
    const template = templateFor("character");
    const fields = new Set<string>(
      QUESTIONS.flatMap((question) =>
        question.target.kind === "infobox" ? [question.target.key] : [],
      ),
    );
    for (const field of template.fields) {
      expect(fields.has(field.key), field.key).toBe(true);
    }
    const sections = new Set(
      QUESTIONS.flatMap((question) =>
        question.target.kind === "section" ? [question.target.section] : [],
      ),
    );
    expect([...sections].sort()).toEqual([...SECTION_IDS].sort());
    expect(template.sections).toEqual(["Appearance", "Personality", "Biography", "Relationships"]);
  });

  it("offers choices for multiple choice questions and lets the writer type their own", () => {
    const choices = QUESTIONS.filter(
      (question) => question.type === "choice" || question.type === "multi",
    );
    expect(choices.length).toBeGreaterThanOrEqual(4);
    expect(choices.map((question) => question.id)).toEqual(
      expect.arrayContaining(["role", "species", "gender", "eyes", "traits"]),
    );
    for (const question of choices) {
      expect(question.options?.length, question.id).toBeGreaterThanOrEqual(1);
      expect(question.allowOther, question.id).toBe(true);
      expect(new Set(question.options).size, question.id).toBe(question.options?.length);
    }
  });

  it("uses the requested gender, eye and hair options", () => {
    expect(questionForStep("gender")?.options).toEqual([
      "None",
      "Male",
      "Female",
      "Nonbinary",
      "Woman",
      "Man",
      "Boy",
      "Girl",
    ]);
    expect(questionForStep("eyes")?.options).toEqual(["Brown", "Blue", "Green", "Hazel", "Grey"]);
    expect(questionForStep("hair")?.options).toEqual([
      "Blond",
      "Dark blond",
      "Medium brown",
      "Dark brown",
      "Black",
      "Auburn",
      "Red",
      "Gray",
      "White",
    ]);
  });

  it("uses e.g. placeholders and only the requested hints", () => {
    expect(questionForStep("age")).toMatchObject({
      hint: "A number, if known.",
      placeholder: "e.g. 34",
    });
    expect(questionForStep("born")?.hint).toBeUndefined();
    expect(questionForStep("born")?.placeholder).toBe("e.g. Year 312");
    expect(questionForStep("died")?.hint).toBe("(or leave empty)");
    expect(questionForStep("died")?.placeholder).toBe("e.g. Year 340");
    expect(questionForStep("height")?.placeholder).toBe("e.g. tall and thin, or 180 cm");
    for (const question of QUESTIONS) {
      const placeholder = "placeholder" in question ? question.placeholder : "";
      expect(placeholder, question.id).not.toMatch(/such as/i);
    }
  });

  it("offers Human and the project's species pages as species choices", () => {
    const species = questionForStep("species")!;
    expect(questionOptions(species, []).map((option) => option.label)).toEqual(["Human"]);
    const entries = [
      { title: "Silver Gate", pageType: "place" },
      { title: "Human", pageType: "species" },
      { title: "Elf", pageType: "species" },
    ];
    const options = questionOptions(species, entries).map((option) => option.label);
    expect(options[0]).toBe("Human");
    expect(options).toContain("Elf");
    expect(options).not.toContain("Silver Gate");
    expect(options.filter((label) => label.toLowerCase() === "human")).toHaveLength(1);
  });

  it("suggests page titles for page questions", () => {
    expect(questionForStep("home")).toMatchObject({ type: "page", pageTypes: ["place"] });
    expect(questionForStep("affiliation")).toMatchObject({ type: "page" });
    expect(questionForStep("affiliation")?.pageTypes).toBeUndefined();
    expect(questionForStep("parents")).toMatchObject({ type: "pair", pageTypes: ["character"] });
    expect(questionForStep("parents")?.hint).toBeUndefined();
    expect(questionForStep("spouse")).toMatchObject({ type: "page", pageTypes: ["character"] });
    expect(questionForStep("children")).toMatchObject({ type: "list", pageTypes: ["character"] });
    expect(questionForStep("children")?.hint).toBeUndefined();
  });

  it("has a translation key for every question string", () => {
    const keys = new Set(QUESTION_TEXT_KEYS);
    for (const question of QUESTIONS) {
      for (const text of stringsOf(question)) {
        expect(keys.has(text), `${question.id}: ${text}`).toBe(true);
      }
    }
  });

  it("reads trimmed answers and joins lists", () => {
    const answers = { name: ["  Aria Vale  "], traits: ["Brave", " ", "Stubborn"], empty: [] };
    expect(answerValues(answers, "name")).toEqual(["Aria Vale"]);
    expect(answerText(answers, "name")).toBe("Aria Vale");
    expect(answerValues(answers, "traits")).toEqual(["Brave", "Stubborn"]);
    expect(answerText(answers, "traits")).toBe("Brave, Stubborn");
    expect(answerValues(answers, "empty")).toEqual([]);
    expect(answerText(answers, "missing")).toBe("");
  });
});
