import { describe, expect, it } from "vitest";

import { midSentence } from "./suggest";

describe("midSentence", () => {
  it("wants the middle of a sentence, not the start or the end of one", () => {
    expect(midSentence("The dark")).toBe(true);
    expect(midSentence("The dark ")).toBe(true);
    expect(midSentence("She walked to the edge of the")).toBe(true);
    expect(midSentence("The dark.")).toBe(false);
    expect(midSentence("The dark. ")).toBe(false);
    expect(midSentence('He stopped."')).toBe(false);
    expect(midSentence("Really? ")).toBe(false);
    expect(midSentence("Wait…")).toBe(false);
    expect(midSentence("Suddenly!")).toBe(false);
  });

  it("needs something to go on", () => {
    expect(midSentence("")).toBe(false);
    expect(midSentence("   ")).toBe(false);
    expect(midSentence("The")).toBe(false);
  });

  it("does not treat a comma or a colon as the end", () => {
    expect(midSentence("He looked up,")).toBe(true);
    expect(midSentence("She said it:")).toBe(true);
  });
});
