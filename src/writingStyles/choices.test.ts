import { describe, expect, it } from "vitest";

import { POV_OPTIONS, TENSE_OPTIONS, povLabel, tenseLabel } from "../write/bookVoice";
import {
  DIALOGUE_CHOICES,
  DISTANCE_CHOICES,
  POV_CHOICES,
  SPELLING_CHOICES,
  TENSE_CHOICES,
  choiceLabel,
} from "./choices";
import { GUIDE_FIELDS, narrationText } from "./guide";

function fieldOptions(key: string): string[] | undefined {
  return GUIDE_FIELDS.find((field) => field.key === key)?.options;
}

describe("the shared choices", () => {
  it("feeds every writing-style dropdown", () => {
    expect(fieldOptions("pov")).toEqual(POV_CHOICES.map((choice) => choice.value));
    expect(fieldOptions("tense")).toEqual(TENSE_CHOICES.map((choice) => choice.value));
    expect(fieldOptions("distance")).toEqual(DISTANCE_CHOICES.map((choice) => choice.value));
    expect(fieldOptions("spelling")).toEqual([...SPELLING_CHOICES]);
    expect(fieldOptions("dialogue")).toEqual([...DIALOGUE_CHOICES]);
  });

  it("keeps the points of view to the simple ones", () => {
    expect(POV_CHOICES.map((choice) => choice.value)).toEqual([
      "First person",
      "Second person",
      "Third person",
      "Multiple viewpoints, one per chapter",
      "Other",
    ]);
  });

  it("names a book's own setting the way the guide does", () => {
    for (const choice of POV_CHOICES) expect(povLabel(choice.id)).toBe(choiceLabel(choice.value));
    expect(TENSE_OPTIONS.map(tenseLabel)).toEqual(["Past tense", "Present tense"]);
    expect(POV_OPTIONS).toEqual(POV_CHOICES.map((choice) => choice.id));
  });

  it("uses each answer once", () => {
    const values = [
      ...POV_CHOICES.map((choice) => choice.value),
      ...TENSE_CHOICES.map((choice) => choice.value),
      ...DISTANCE_CHOICES.map((choice) => choice.value),
      ...SPELLING_CHOICES,
      ...DIALOGUE_CHOICES,
    ];
    expect(new Set(values).size).toBe(values.length);
  });
});

describe("narrationText", () => {
  it("names the point of view and tense in lower case", () => {
    expect(narrationText({ pov: "First person", tense: "Past tense" })).toBe(
      "first person, past tense",
    );
  });

  it("adds the distance to the point of view", () => {
    expect(
      narrationText({
        pov: "Third person",
        distance: "Deep, right inside one mind",
        tense: "Past tense",
      }),
    ).toBe("third person deep, past tense");
    expect(narrationText({ pov: "Third person", distance: "Distant, like a historian" })).toBe(
      "third person distant",
    );
    expect(
      narrationText({
        pov: "Multiple viewpoints, one per chapter",
        distance: "Close, with some narration of its own",
      }),
    ).toBe("multiple viewpoints close");
  });

  it("leaves out what is not set", () => {
    expect(narrationText({ tense: "Present tense" })).toBe("present tense");
    expect(narrationText({ pov: "Third person" })).toBe("third person");
    expect(narrationText({ distance: "Deep, right inside one mind" })).toBeNull();
  });

  it("keeps anything the writer typed themselves", () => {
    expect(narrationText({ pov: "Second-person plural" })).toBe("second-person plural");
    expect(narrationText({ pov: "Third person", distance: "Camera at arm's length" })).toBe(
      "third person camera at arm's length",
    );
  });

  it("is null when nothing names the narration", () => {
    expect(narrationText({})).toBeNull();
    expect(narrationText({ spelling: "UK English" })).toBeNull();
  });
});
