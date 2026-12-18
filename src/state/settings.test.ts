import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  app: { setTheme: vi.fn(async () => true) },
  settings: { update: vi.fn(async () => ({})) },
  themes: { list: vi.fn(async () => ({ folder: "", files: [] })) },
}));

vi.mock("../lib/api", () => api);

import { accentColors, checkboxTick, linkColors, selectionColor } from "../lib/colors";
import { DEFAULT_SETTINGS } from "../lib/settings";
import {
  applySurfaceOverride,
  parseCustomTheme,
  resolveActiveTheme,
  THEME_TOKENS,
} from "../lib/themes";
import { useSettings } from "./settings";
import { useThemes } from "./themes";

function expectedLinks(accent: string, mode: "dark" | "light", minimum = 4.5) {
  const active = resolveActiveTheme("encyclopedia", []);
  const surfaces = ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"].map(
    (name) => active.tokens[mode][name as keyof (typeof active.tokens)["dark"]],
  );
  return linkColors(accent, mode, minimum, surfaces)!;
}

describe("theme override settings", () => {
  beforeEach(() => {
    api.app.setTheme.mockReset();
    api.settings.update.mockReset();
    useThemes.setState({ custom: [], loaded: false });
    useSettings.setState({ settings: DEFAULT_SETTINGS });
  });

  afterEach(() => {
    const root = document.documentElement;
    for (const name of [
      ...THEME_TOKENS,
      "--article-font",
      "--font-heading",
      "--font-ui",
      "--font-body",
      "--font-prose",
      "--font-mono",
      "--font-chrome",
      "--writing-font",
      "--writing-line-height",
      "--writing-page-width",
      "--ui-scale",
      "--content-scale",
      "--radius-scale",
      "--accent-control",
      "--checkbox-tick",
    ]) {
      root.style.removeProperty(name);
    }
    delete root.dataset.accent;
    delete root.dataset.themeKind;
    delete root.dataset.theme;
    delete root.dataset.mode;
    delete root.dataset.paragraphs;
  });

  it("applies saved overrides to the root and clears them when reset", async () => {
    useSettings.getState().hydrate({
      appearance: {
        overrides: {
          wikiFont: "georgia",
          headingFont: "eb-garamond",
          accentColor: "#3366cc",
          uiFont: "inter",
        },
      },
    });
    const root = document.documentElement;
    expect(root.style.getPropertyValue("--article-font")).toContain("Georgia");
    expect(root.style.getPropertyValue("--font-heading")).toContain("EB Garamond");
    expect(root.style.getPropertyValue("--font-ui")).toContain("Inter");
    expect(root.style.getPropertyValue("--accent")).toBe("#3366cc");
    expect(root.style.getPropertyValue("--accent-text")).toBe("#ffffff");
    expect(root.style.getPropertyValue("--accent-hover")).toMatch(/^#[0-9a-f]{6}$/);
    const settings = useSettings.getState().settings;
    const links = expectedLinks("#3366cc", settings.appearance.mode);
    expect(root.style.getPropertyValue("--link")).toBe(links.link);
    expect(root.style.getPropertyValue("--link-hover")).toBe(links.linkHover);
    expect(root.style.getPropertyValue("--selection")).toBe(
      selectionColor(
        "#3366cc",
        settings.appearance.mode,
        4.5,
        root.style.getPropertyValue("--text"),
      ),
    );
    expect(root.style.getPropertyValue("--accent-control")).toBe(links.link);
    expect(root.style.getPropertyValue("--checkbox-tick")).toBe(checkboxTick("#ffffff"));
    expect(root.dataset.accent).toBe("custom");

    await useSettings.getState().update({ appearance: { overrides: { accentColor: "" } } });
    expect(root.style.getPropertyValue("--accent")).toBe("#6d8fe0");
    expect(root.style.getPropertyValue("--link")).toBe("#88a3e8");
    expect(root.style.getPropertyValue("--link-hover")).toBe("#b0c3f2");
    expect(root.style.getPropertyValue("--selection")).toBe("#2f4a80");
    expect(root.style.getPropertyValue("--accent-control")).toBe("");
    expect(root.style.getPropertyValue("--checkbox-tick")).toBe("");
    expect(root.dataset.accent).toBeUndefined();
    expect(api.settings.update).toHaveBeenCalledWith({
      appearance: { overrides: { accentColor: "" } },
    });
  });

  it("derives link colors for the current mode and leaves theme links without an accent", async () => {
    const root = document.documentElement;
    useSettings.getState().hydrate({});
    expect(root.style.getPropertyValue("--link")).toBe("#88a3e8");
    expect(root.style.getPropertyValue("--link-hover")).toBe("#b0c3f2");
    expect(root.style.getPropertyValue("--selection")).toBe("#2f4a80");
    expect(root.style.getPropertyValue("--accent-control")).toBe("");
    expect(root.style.getPropertyValue("--checkbox-tick")).toBe("");
    expect(root.dataset.accent).toBeUndefined();

    useSettings.getState().hydrate({ appearance: { overrides: { accentColor: "#3366cc" } } });
    const dark = expectedLinks("#3366cc", "dark");
    const light = expectedLinks("#3366cc", "light");
    expect(root.style.getPropertyValue("--link")).toBe(
      DEFAULT_SETTINGS.appearance.mode === "dark" ? dark.link : light.link,
    );

    const otherMode = DEFAULT_SETTINGS.appearance.mode === "dark" ? "light" : "dark";
    await useSettings.getState().update({ appearance: { mode: otherMode } });
    const expected = otherMode === "dark" ? dark : light;
    expect(root.style.getPropertyValue("--link")).toBe(expected.link);
    expect(root.style.getPropertyValue("--link-hover")).toBe(expected.linkHover);
    expect(root.style.getPropertyValue("--selection")).toBe(
      selectionColor("#3366cc", otherMode, 4.5, root.style.getPropertyValue("--text")),
    );
  });

  it("derives accent text and hover shades for dark and bright accents", () => {
    const root = document.documentElement;
    for (const accent of ["#1e293b", "#ffe14d"]) {
      const expected = accentColors(accent)!;
      for (const mode of ["dark", "light"] as const) {
        useSettings
          .getState()
          .hydrate({ appearance: { mode, overrides: { accentColor: accent } } });
        expect(root.style.getPropertyValue("--accent")).toBe(expected.accent);
        expect(root.style.getPropertyValue("--accent-text")).toBe(expected.text);
        expect(root.style.getPropertyValue("--accent-hover")).toBe(expected.hover);
        expect(root.style.getPropertyValue("--selection")).toBe(
          selectionColor(accent, mode, 4.5, root.style.getPropertyValue("--text")),
        );
        expect(root.style.getPropertyValue("--link")).toBe(expectedLinks(accent, mode).link);
        expect(root.style.getPropertyValue("--accent-control")).toBe(
          expectedLinks(accent, mode).link,
        );
        expect(root.style.getPropertyValue("--checkbox-tick")).toBe(checkboxTick(expected.text));
        expect(root.dataset.accent).toBe("custom");
      }
    }
  });

  it("applies a copied built-in theme with the same root tokens and fonts as the built-in", () => {
    const root = document.documentElement;
    const text = readFileSync(resolve(process.cwd(), "src/themes/typewriter.toml"), "utf8").replace(
      'name = "Typewriter"',
      'name = "My Typewriter"',
    );
    const copy = parseCustomTheme("my-typewriter.toml", text)!;
    useThemes.setState({ custom: [copy], loaded: true });

    useSettings.getState().hydrate({ appearance: { theme: "typewriter", mode: "dark" } });
    const tokens = Object.fromEntries(
      THEME_TOKENS.map((name) => [name, root.style.getPropertyValue(name)]),
    );
    const fonts = [
      "--font-ui",
      "--font-heading",
      "--font-body",
      "--font-prose",
      "--font-mono",
      "--font-chrome",
    ].map((name) => [name, root.style.getPropertyValue(name)]);

    useSettings.getState().hydrate({ appearance: { theme: "custom:my-typewriter", mode: "dark" } });
    for (const name of THEME_TOKENS) {
      expect(root.style.getPropertyValue(name), name).toBe(tokens[name]);
    }
    for (const [name, value] of fonts) {
      expect(root.style.getPropertyValue(name!), name).toBe(value);
    }
    expect(root.dataset.accent).toBeUndefined();
  });

  it("applies a custom theme and falls back when it is missing", () => {
    const root = document.documentElement;
    const custom = parseCustomTheme(
      "test.toml",
      `name = "Test"
description = "Test theme"
rounding = 1.5
[dark]
accent = "#3366cc"
surface = "#1a1f25"
`,
    )!;
    useThemes.setState({ custom: [custom], loaded: true });
    useSettings.getState().hydrate({ appearance: { theme: "custom:test" } });
    expect(root.dataset.theme).toBe("custom:test");
    expect(root.dataset.themeKind).toBe("custom");
    expect(root.style.getPropertyValue("--accent")).toBe("#3366cc");
    expect(root.style.getPropertyValue("--radius-scale")).toBe("1.5");
    expect(root.style.getPropertyValue("--checkbox-tick")).toContain("data:image/svg+xml");
    expect(root.style.getPropertyValue("--accent-control")).toMatch(/^#[0-9a-f]{6}$/);

    useThemes.setState({ custom: [], loaded: true });
    useSettings.getState().hydrate({ appearance: { theme: "custom:test" } });
    expect(root.dataset.theme).toBe("encyclopedia");
    expect(root.dataset.themeKind).toBe("builtin");
    expect(root.style.getPropertyValue("--accent")).toBe("#6d8fe0");
    expect(root.style.getPropertyValue("--radius-scale")).toBe("1");
  });

  it("uses the theme rounding, applies a user override and restores the theme value on reset", async () => {
    const root = document.documentElement;
    useSettings.getState().hydrate({});
    expect(root.style.getPropertyValue("--radius-scale")).toBe("1");

    const custom = parseCustomTheme(
      "rounded.toml",
      `name = "Rounded"
description = "Rounded theme"
rounding = 1.5
[dark]
accent = "#3366cc"
surface = "#1a1f25"
`,
    )!;
    useThemes.setState({ custom: [custom], loaded: true });
    useSettings.getState().hydrate({ appearance: { theme: "custom:rounded" } });
    expect(root.style.getPropertyValue("--radius-scale")).toBe("1.5");

    await useSettings.getState().update({ appearance: { overrides: { rounding: 0 } } });
    expect(root.style.getPropertyValue("--radius-scale")).toBe("0");

    await useSettings.getState().update({ appearance: { overrides: { rounding: 2 } } });
    expect(root.style.getPropertyValue("--radius-scale")).toBe("2");

    await useSettings.getState().update({ appearance: { overrides: { rounding: "" } } });
    expect(root.style.getPropertyValue("--radius-scale")).toBe("1.5");
    expect(api.settings.update).toHaveBeenLastCalledWith({
      appearance: { overrides: { rounding: "" } },
    });
  });

  it("shifts the surface family with the surface override and restores it when cleared", async () => {
    const root = document.documentElement;
    useSettings.getState().hydrate({ appearance: { overrides: { surfaceColor: "#ff0000" } } });
    const active = resolveActiveTheme("encyclopedia", []);
    const expected = applySurfaceOverride(active.tokens.dark, "#ff0000");
    expect(root.style.getPropertyValue("--surface")).toBe(expected["--surface"]);
    expect(root.style.getPropertyValue("--surface")).not.toBe(active.tokens.dark["--surface"]);
    expect(root.style.getPropertyValue("--text")).toBe(active.tokens.dark["--text"]);

    await useSettings.getState().update({ appearance: { overrides: { surfaceColor: "" } } });
    expect(root.style.getPropertyValue("--surface")).toBe(active.tokens.dark["--surface"]);
  });

  it("keeps an old wiki article font choice until a new one is set", () => {
    useSettings.getState().hydrate({
      editor: { writingFont: "opendyslexic", writingFontInWiki: true },
    });
    expect(document.documentElement.style.getPropertyValue("--article-font")).toContain(
      "OpenDyslexic",
    );
  });
});
