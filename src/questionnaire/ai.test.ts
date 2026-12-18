import { describe, expect, it } from "vitest";

import { expansionNotes, parseExpansion } from "./ai";
import { buildCharacterPage } from "./page";

describe("AI expansion of answers", () => {
  it("sends only the facts the writer gave", () => {
    const draft = buildCharacterPage({
      name: ["Aria Vale"],
      species: ["Human"],
      eyes: ["Grey"],
      appearance: ["A long scar."],
      biography: ["She guards the gate."],
    });
    const notes = expansionNotes(draft);
    expect(notes).toContain("Name: Aria Vale");
    expect(notes).toContain("Species: Human");
    expect(notes).toContain("Eyes: Grey");
    expect(notes).toContain("Appearance:\nEyes: Grey\n\nA long scar.");
    expect(notes).toContain("Biography:\nShe guards the gate.");
    expect(notes).not.toContain("Personality:");
    expect(notes).not.toContain("Relationships:");
    expect(notes).not.toContain("Parents:");
  });

  it("reads section text from a reply and refuses an empty one", () => {
    expect(
      parseExpansion({
        sections: {
          appearance: "  Tall and grey-eyed.  ",
          personality: "",
          biography: "She guards the gate.",
          relationships: 7,
        },
      }),
    ).toEqual({
      appearance: "Tall and grey-eyed.",
      biography: "She guards the gate.",
    });
    expect(parseExpansion({ appearance: "A long scar." })).toEqual({ appearance: "A long scar." });
    expect(() => parseExpansion({ appearance: " ", biography: "" })).toThrow(/JSON/);
    expect(() => parseExpansion("nothing")).toThrow();
  });
});
