import { describe, expect, it } from "vitest";

import { isTypingClick } from "./typingClickGuard";

describe("isTypingClick", () => {
  it("ignores a click that comes before the delay is over", () => {
    expect(isTypingClick(100, 50, 120)).toBe(true);
  });

  it("allows a click once the delay has passed", () => {
    expect(isTypingClick(200, 50, 120)).toBe(false);
  });

  it("counts a click exactly at the delay as meant", () => {
    expect(isTypingClick(170, 50, 120)).toBe(false);
  });

  it("does nothing when the delay is off", () => {
    expect(isTypingClick(51, 50, 0)).toBe(false);
  });
});
