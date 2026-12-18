import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import {
  applySurfaceOverride,
  builtinThemes,
  DEFAULT_THEME_ROUNDING,
  parseCustomTheme,
  THEME_TOKENS,
  type ThemeMode,
  type ThemeTokens,
} from "../lib/themes";
import {
  channels,
  contrast,
  difference,
  highContrastBorderFailures,
  over,
  themeContrastFailures,
} from "../lib/themeContrast";

const source = readFileSync(resolve(process.cwd(), "src/styles/themes.scss"), "utf8");
const accentSource = readFileSync(resolve(process.cwd(), "src/styles/accent.scss"), "utf8");

function tokensOf(theme: string, mode: ThemeMode): ThemeTokens {
  const found = builtinThemes.find((entry) => entry.id === theme);
  if (!found) throw new Error(`No built-in theme ${theme}`);
  return found.tokens[mode];
}

const VARIANTS = builtinThemes.flatMap((theme) =>
  (["dark", "light"] as const).map((mode) => ({ theme: theme.id, mode })),
);

describe("themes", () => {
  it("computes contrast the way WCAG does", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
    expect(contrast("#fff", "#000")).toBeCloseTo(21, 5);
  });

  it.each(VARIANTS)("$theme in $mode defines the same tokens as every other", ({ theme, mode }) => {
    expect(Object.keys(tokensOf(theme, mode)).sort()).toEqual([...THEME_TOKENS].sort());
  });

  it("uses the default corner rounding for every built-in theme", () => {
    for (const theme of builtinThemes) expect(theme.rounding).toBe(DEFAULT_THEME_ROUNDING);
  });

  it("defines shared corner radius tokens that follow the rounding scale", () => {
    expect(source).toMatch(/--radius-scale:\s*1;/);
    const radii: Record<string, string> = {
      "--radius-2xs": "0.0625rem",
      "--radius-xs": "0.09375rem",
      "--radius-sm": "0.125rem",
      "--radius-md": "0.1875rem",
      "--radius-lg": "0.25rem",
      "--radius-xl": "0.3125rem",
      "--radius-2xl": "0.375rem",
      "--radius-3xl": "0.5rem",
      "--radius-4xl": "0.625rem",
      "--radius-5xl": "0.75rem",
    };
    for (const [name, value] of Object.entries(radii)) {
      expect(source).toContain(`${name}: calc(${value} * var(--radius-scale));`);
    }
  });

  it.each(VARIANTS)("$theme in $mode keeps text at 4.5:1 or better", ({ theme, mode }) => {
    expect(themeContrastFailures(tokensOf(theme, mode), 4.5)).toEqual([]);
  });

  it.each(VARIANTS)("$theme in $mode has a focus ring that can be seen", ({ theme, mode }) => {
    const tokens = tokensOf(theme, mode);
    for (const surface of ["--bg", "--bg-sunken", "--surface", "--surface-2"]) {
      expect(
        contrast(tokens["--accent"]!, tokens[surface as keyof ThemeTokens]!),
      ).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(VARIANTS)(
    "$theme in $mode keeps search matches and comment highlights readable",
    ({ theme, mode }) => {
      const tokens = tokensOf(theme, mode);
      expect(contrast(tokens["--bg"]!, tokens["--warning"]!)).toBeGreaterThanOrEqual(4.5);
      for (const share of [0.2, 0.34, 0.45]) {
        expect(
          contrast(tokens["--text"]!, over(tokens["--warning"]!, share, tokens["--bg"]!)),
        ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );

  it.each(VARIANTS)(
    "$theme in $mode tells links to missing pages from other links",
    ({ theme, mode }) => {
      const tokens = tokensOf(theme, mode);
      expect(difference(tokens["--link"]!, tokens["--link-red"]!)).toBeGreaterThanOrEqual(20);
    },
  );

  it.each(["dark", "light"] as const)("high contrast in %s keeps text at 7:1 or better", (mode) => {
    expect(themeContrastFailures(tokensOf("contrast", mode), 7)).toEqual([]);
  });

  it.each(["dark", "light"] as const)("high contrast in %s has borders that stand out", (mode) => {
    expect(highContrastBorderFailures(tokensOf("contrast", mode))).toEqual([]);
  });
});

describe("lorekeeper", () => {
  it.each(["dark", "light"] as const)(
    "in %s keeps the accent, states and highlights apart",
    (mode) => {
      const tokens = tokensOf("lorekeeper", mode);
      const marks: Record<string, string> = {
        accent: tokens["--accent"]!,
        danger: tokens["--danger"]!,
        warning: tokens["--warning"]!,
        success: tokens["--success"]!,
        "missing page": tokens["--link-red"]!,
        selection: tokens["--selection"]!,
        "search match": over(tokens["--warning"]!, 0.34, tokens["--bg"]!),
        comment: over(tokens["--warning"]!, 0.2, tokens["--bg"]!),
        insertion: tokens["--ins-bg"]!,
        deletion: tokens["--del-bg"]!,
      };
      const groups = [
        ["accent", "danger", "warning", "success"],
        ["accent", "missing page"],
        ["accent", "selection", "search match"],
        ["selection", "comment", "insertion", "deletion"],
      ];
      const tooClose: string[] = [];
      for (const group of groups) {
        for (const [i, a] of group.entries()) {
          for (const b of group.slice(i + 1)) {
            const apart = difference(marks[a]!, marks[b]!);
            if (apart < 15) tooClose.push(`${a} and ${b}: ${apart.toFixed(1)}`);
          }
        }
      }
      expect(tooClose).toEqual([]);
    },
  );

  it("dashes links to missing pages, so they do not depend on telling two reds apart", () => {
    expect(source).toMatch(
      /:root\[data-theme=["']lorekeeper["']\] \.wiki-link-red \{[^}]*text-decoration-style: dashed/,
    );
  });
});

describe("custom themes", () => {
  const minimal = `
name = "Test theme"
description = "A test theme"

[dark]
accent = "#3366cc"
surface = "#1a1f25"
`;

  it("derives the missing mode and keeps both modes readable", () => {
    const entry = parseCustomTheme("test.toml", minimal);
    expect(entry?.valid).toBe(true);
    if (!entry || !entry.valid) return;
    expect(entry.id).toBe("custom:test");
    expect(entry.rounding).toBe(DEFAULT_THEME_ROUNDING);
    expect(entry.tokens.dark["--accent"]).toBe("#3366cc");
    expect(entry.tokens.light["--accent"]).toMatch(/^#[0-9a-f]{6}$/);
    expect(themeContrastFailures(entry.tokens.dark, 4.5)).toEqual([]);
    expect(themeContrastFailures(entry.tokens.light, 4.5)).toEqual([]);
  });

  it("reads corner rounding from a custom theme and rejects bad values", () => {
    const rounded = (value: string) =>
      parseCustomTheme(
        "rounded.toml",
        `name = "Rounded"\ndescription = "Rounded theme"\nrounding = ${value}\n[dark]\naccent = "#3366cc"\nsurface = "#1a1f25"\n`,
      );
    for (const [value, expected] of [
      ["0", 0],
      ["1.5", 1.5],
      ["2", 2],
    ] as const) {
      const entry = rounded(value);
      expect(entry?.valid).toBe(true);
      if (entry && entry.valid) expect(entry.rounding).toBe(expected);
    }
    for (const value of ["-0.1", "2.1", '"1"']) {
      const entry = rounded(value);
      expect(entry?.valid).toBe(false);
      if (entry && !entry.valid) expect(entry.reason).toBe("Invalid rounding");
    }
  });

  it("ignores files without a name and description", () => {
    expect(parseCustomTheme("empty.toml", "dark = { accent = '#3366cc' }")).toBeNull();
    expect(parseCustomTheme("bad.toml", "not toml [")).toBeNull();
  });

  it("disables a file with invalid or missing colors and gives a reason", () => {
    const bad = parseCustomTheme(
      "bad.toml",
      'name = "Bad"\ndescription = "Bad colors"\n[dark]\naccent = "red"\n',
    );
    expect(bad?.valid).toBe(false);
    if (bad && !bad.valid) expect(bad.reason).toBe("Invalid color: accent");

    const missing = parseCustomTheme(
      "missing.toml",
      'name = "Missing"\ndescription = "No colors"\n[dark]\n',
    );
    expect(missing?.valid).toBe(false);
    if (missing && !missing.valid) expect(missing.reason).toBe("Missing colors");
  });

  it("disables a theme whose explicit token fails contrast", () => {
    const low = parseCustomTheme(
      "low.toml",
      `name = "Low"
description = "Low contrast"
[dark]
accent = "#3366cc"
surface = "#1a1f25"
[dark.tokens]
text = "#111111"
`,
    );
    expect(low?.valid).toBe(false);
    if (low && !low.valid) expect(low.reason).toBe("Text contrast is too low");
  });

  it("shifts surface tints while keeping text and contrast", () => {
    const base = tokensOf("encyclopedia", "dark");
    const shifted = applySurfaceOverride(base, "#ff0000");
    expect(shifted["--surface"]).not.toBe(base["--surface"]);
    expect(shifted["--text"]).toBe(base["--text"]);
    expect(themeContrastFailures(shifted, 4.5)).toEqual([]);
  });

  it("keeps a copied Typewriter theme's tokens and fonts identical to the built-in", () => {
    const builtin = builtinThemes.find((theme) => theme.id === "typewriter")!;
    const text = readFileSync(resolve(process.cwd(), "src/themes/typewriter.toml"), "utf8").replace(
      'name = "Typewriter"',
      'name = "My Typewriter"',
    );
    const copy = parseCustomTheme("my-typewriter.toml", text);
    expect(copy?.valid).toBe(true);
    if (!copy || !copy.valid) return;
    expect(copy.name).toBe("My Typewriter");
    expect(copy.tokens).toEqual(builtin.tokens);
    expect(copy.fonts).toEqual(builtin.fonts);
    expect(copy.rounding).toBe(builtin.rounding);
  });

  it("uses accent override styling only for an accent override, not every custom theme", () => {
    expect(accentSource).toContain(':root[data-accent="custom"]');
    expect(accentSource).not.toContain('data-theme-kind="custom"');
  });
});

describe("surface override", () => {
  const surfaceTokens = [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--border",
    "--border-strong",
    "--infobox-bg",
  ] as const;

  const toLinear = (value: number) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  const oklch = (hex: string) => {
    const [r0, g0, b0] = channels(hex);
    const r = toLinear(r0 / 255);
    const g = toLinear(g0 / 255);
    const b = toLinear(b0 / 255);
    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);
    const lightness = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
    const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
    const b_ = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
    let h = (Math.atan2(b_, a) * 180) / Math.PI;
    if (h < 0) h += 360;
    return { l: lightness, c: Math.hypot(a, b_), h };
  };
  const hueDistance = (a: number, b: number) => {
    const apart = Math.abs(a - b) % 360;
    return apart > 180 ? 360 - apart : apart;
  };

  it.each(["dark", "light"] as const)(
    "moves Midnight Ink surfaces to picks close to its blue in %s",
    (mode) => {
      const base = tokensOf("midnight", mode);
      const original = base["--surface"];
      const picks = ["#1b2455", "#222a55", "#2a3570", "#3366cc"];
      for (const pick of picks) {
        const shifted = applySurfaceOverride(base, pick);
        expect(themeContrastFailures(shifted, 4.5), pick).toEqual([]);
        expect(difference(base["--surface"], shifted["--surface"]), pick).toBeGreaterThanOrEqual(2);
        for (const name of surfaceTokens) {
          expect(
            hueDistance(oklch(shifted[name]).h, oklch(pick).h),
            `${pick} ${name}`,
          ).toBeLessThanOrEqual(6);
          expect(
            Math.abs(oklch(shifted[name]).l - oklch(base[name]).l),
            `${pick} ${name}`,
          ).toBeLessThanOrEqual(0.15);
        }
        expect(shifted["--text"]).toBe(base["--text"]);
        for (const name of ["--danger", "--success", "--warning"] as const) {
          expect(shifted[name], `${pick} ${name}`).toBe(base[name]);
        }
      }
      expect(base["--surface"]).toBe(original);
    },
  );

  it.each([
    ["dark", "#00ff00"],
    ["dark", "#ffff00"],
    ["dark", "#ff8800"],
    ["dark", "#00ffff"],
    ["light", "#ff0000"],
    ["light", "#800080"],
    ["light", "#00ff00"],
  ] as const)("keeps the picked tint on %s surfaces for %s", (mode, pick) => {
    const base = tokensOf("midnight", mode);
    const shifted = applySurfaceOverride(base, pick);
    expect(themeContrastFailures(shifted, 4.5)).toEqual([]);
    expect(difference(base["--surface"], shifted["--surface"])).toBeGreaterThanOrEqual(6);
    expect(hueDistance(oklch(shifted["--surface"]).h, oklch(pick).h)).toBeLessThanOrEqual(6);
    expect(
      Math.abs(oklch(shifted["--surface"]).l - oklch(base["--surface"]).l),
    ).toBeLessThanOrEqual(0.15);
  });

  it("leaves the theme tokens untouched without a valid override", () => {
    const base = tokensOf("midnight", "dark");
    const original = base["--surface"];
    expect(applySurfaceOverride(base, "")).toBe(base);
    expect(applySurfaceOverride(base, "not-a-color")).toBe(base);
    expect(base["--surface"]).toBe(original);
  });
});
