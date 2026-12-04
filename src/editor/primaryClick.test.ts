import { describe, expect, it } from "vitest";

import { isPrimaryClick } from "./primaryClick";

describe("isPrimaryClick", () => {
  it("tells a left click from the click WebKit ends a right press with", () => {
    expect(isPrimaryClick({ button: 0 })).toBe(true);

    window.dispatchEvent(new MouseEvent("click"));
    window.dispatchEvent(new MouseEvent("mousedown", { button: 2 }));
    expect(isPrimaryClick({ button: 0 })).toBe(false);

    window.dispatchEvent(new MouseEvent("click"));
    window.dispatchEvent(new MouseEvent("mousedown", { button: 0 }));
    expect(isPrimaryClick({ button: 0 })).toBe(true);
    expect(isPrimaryClick({ button: 2 })).toBe(false);
  });
});
