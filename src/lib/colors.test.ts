import { describe, expect, it } from "vitest";

import { coverColorValue, hexToHsv, hsvToHex, isHexColor, normalizeHex } from "./colors";

describe("hex colors", () => {
  it("accepts six digits with or without the hash", () => {
    expect(normalizeHex("#3366CC")).toBe("#3366cc");
    expect(normalizeHex("3366cc")).toBe("#3366cc");
  });

  it("rejects anything that is not a color", () => {
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#abc")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex("url(evil)")).toBeNull();
    expect(isHexColor("#3366cc")).toBe(true);
    expect(isHexColor("#abc")).toBe(false);
  });

  it("keeps only real colors for a cover", () => {
    expect(coverColorValue("#abc")).toBeUndefined();
    expect(coverColorValue("warning")).toBeUndefined();
    expect(coverColorValue("")).toBeUndefined();
  });
});

describe("hsv colors", () => {
  it("turns a hex color into hue, saturation and brightness", () => {
    expect(hexToHsv("#ff0000")).toEqual({ h: 0, s: 1, v: 1 });
    expect(hexToHsv("#00ff00")).toEqual({ h: 120, s: 1, v: 1 });
    expect(hexToHsv("#0000ff")).toEqual({ h: 240, s: 1, v: 1 });
    expect(hexToHsv("#ffffff")).toEqual({ h: 0, s: 0, v: 1 });
    expect(hexToHsv("#000000")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv("not a color")).toEqual({ h: 0, s: 0, v: 0 });
    expect(hsvToHex({ h: 210, s: 0.75, v: 0.8 })).toBe("#3380cc");
  });

  it("round-trips the colors a picker emits", () => {
    for (const hex of ["#3366cc", "#abcdef", "#010203", "#ff00ff", "#808080"]) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  it("wraps hue and keeps saturation and brightness in range", () => {
    expect(hsvToHex({ h: 360, s: 1, v: 1 })).toBe("#ff0000");
    expect(hsvToHex({ h: -120, s: 2, v: 1 })).toBe("#0000ff");
    expect(hsvToHex({ h: 0, s: -1, v: 2 })).toBe("#ffffff");
  });
});
