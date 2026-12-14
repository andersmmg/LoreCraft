import { describe, expect, it } from "vitest";

import { pauseBeforeAsk, SHORTEST_WAIT_MS } from "./timing";

describe("the wait before asking", () => {
  it("is the whole delay until an answer has been timed", () => {
    expect(pauseBeforeAsk(1000, 0)).toBe(1000);
  });

  it("leaves out the time the last answer took", () => {
    expect(pauseBeforeAsk(1000, 250)).toBe(750);
    expect(pauseBeforeAsk(1500, 900)).toBe(600);
  });

  it("never goes below the shortest wait, even on a slow answer", () => {
    expect(pauseBeforeAsk(300, 500)).toBe(SHORTEST_WAIT_MS);
    expect(pauseBeforeAsk(100, 2000)).toBe(SHORTEST_WAIT_MS);
  });
});
