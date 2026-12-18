import { create } from "zustand";

import * as api from "../lib/api";
import { checkboxTick, linkColors, selectionColor } from "../lib/colors";
import { THEME_TOKENS, applySurfaceOverride, resolveActiveTheme } from "../lib/themes";
import { setMiddleClickPaste } from "../shell/middleClickPaste";
import {
  DEFAULT_SETTINGS,
  grammarRuleChoices,
  resolveThemeOverrides,
  withDefaults,
  writingStyle,
  type Settings,
} from "../lib/settings";
import { useThemes } from "./themes";

export const MIN_SCALE = 0.7;
export const MAX_SCALE = 2;
const SCALE_STEP = 0.1;

function clampScale(value: number): number {
  return Math.round(Math.min(MAX_SCALE, Math.max(MIN_SCALE, value)) * 100) / 100;
}

function apply(settings: Settings) {
  const root = document.documentElement;
  const { theme, mode, uiScale, contentScale } = settings.appearance;
  const active = resolveActiveTheme(theme, useThemes.getState().custom);
  const overrides = resolveThemeOverrides(settings.appearance, settings.editor);
  const base = active.tokens[mode];
  const rounding = overrides.rounding ?? active.rounding;
  const surfaceTokens = overrides.surface ? applySurfaceOverride(base, overrides.surface) : base;
  const minimum = active.id === "contrast" ? 7 : 4.5;
  const surfaces = ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"].map(
    (name) => surfaceTokens[name as keyof typeof surfaceTokens],
  );
  const links = overrides.accent
    ? linkColors(overrides.accent.accent, mode, minimum, surfaces)
    : null;
  const tokens = { ...surfaceTokens };
  if (overrides.accent) {
    tokens["--accent"] = overrides.accent.accent;
    tokens["--accent-hover"] = overrides.accent.hover;
    tokens["--accent-text"] = overrides.accent.text;
    tokens["--link"] = links!.link;
    tokens["--link-hover"] = links!.linkHover;
    tokens["--selection"] =
      selectionColor(overrides.accent.accent, mode, minimum, tokens["--text"]) ??
      tokens["--selection"];
  }

  for (const name of THEME_TOKENS) root.style.setProperty(name, tokens[name]);
  root.dataset.theme = active.id;
  root.dataset.themeKind = active.builtin ? "builtin" : "custom";
  root.dataset.mode = mode;
  root.style.setProperty("--ui-scale", String(uiScale));
  root.style.setProperty("--content-scale", String(contentScale));
  root.style.setProperty("--radius-scale", String(rounding));

  const setOrClear = (name: string, value: string | null) => {
    if (value === null) root.style.removeProperty(name);
    else root.style.setProperty(name, value);
  };

  setOrClear("--font-ui", overrides.uiFont ?? active.fonts.ui ?? null);
  setOrClear("--font-heading", overrides.headingFont ?? active.fonts.heading ?? null);
  setOrClear("--font-body", active.fonts.body ?? null);
  setOrClear("--font-prose", active.fonts.prose ?? null);
  setOrClear("--font-mono", active.fonts.mono ?? null);
  setOrClear("--font-chrome", active.fonts.chrome ?? null);

  const writing = writingStyle(settings.editor);
  setOrClear("--writing-font", writing.font);
  root.style.setProperty("--writing-line-height", writing.lineHeight);
  root.style.setProperty("--writing-page-width", writing.pageWidth);
  root.dataset.paragraphs = writing.paragraphs;

  setOrClear("--article-font", overrides.wikiFont);
  setOrClear(
    "--accent-control",
    overrides.accent ? links!.link : active.builtin ? null : tokens["--link"],
  );
  setOrClear(
    "--checkbox-tick",
    overrides.accent
      ? checkboxTick(overrides.accent.text)
      : active.builtin
        ? null
        : checkboxTick(tokens["--accent-text"]),
  );
  if (overrides.accent) root.dataset.accent = "custom";
  else delete root.dataset.accent;

  setMiddleClickPaste(settings.editor.middleClickPaste);
}

interface SettingsStore {
  settings: Settings;
  /** Applies stored settings at startup. */
  hydrate: (stored: unknown) => void;
  /** Applies the current settings again, after a theme reload. */
  reapply: () => void;
  /** Merges a partial update. Arrays replace. Saved to disk immediately. */
  update: (patch: DeepPartial<Settings>) => Promise<void>;
  bumpContentScale: (direction: 1 | -1 | 0) => void;
  bumpUiScale: (direction: 1 | -1 | 0) => void;
}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends (infer U)[] ? U[] : T[K] extends object ? DeepPartial<T[K]> : T[K];
};

function mergeLocal<T>(base: T, patch: DeepPartial<T>): T {
  const out = { ...base } as Record<string, unknown>;
  for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
    const current = out[key];
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      current &&
      typeof current === "object" &&
      !Array.isArray(current)
    ) {
      out[key] = mergeLocal(current, value as DeepPartial<typeof current>);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

export const useSettings = create<SettingsStore>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrate: (stored) => {
    const settings = withDefaults(stored, DEFAULT_SETTINGS);
    settings.editor = {
      ...settings.editor,
      grammarRules: grammarRuleChoices(settings.editor.grammarRules),
    };
    apply(settings);
    set({ settings });
    void api.app.setTheme(settings.appearance.mode === "dark").catch(() => {});
  },
  reapply: () => apply(get().settings),
  update: async (patch) => {
    const settings = mergeLocal(get().settings, patch);
    apply(settings);
    set({ settings });
    if (patch.appearance?.mode) {
      void api.app.setTheme(patch.appearance.mode === "dark").catch(() => {});
    }
    await api.settings.update(patch);
  },
  bumpContentScale: (direction) => {
    const current = get().settings.appearance.contentScale;
    const contentScale = direction === 0 ? 1 : clampScale(current + direction * SCALE_STEP);
    void get().update({ appearance: { contentScale } });
  },
  bumpUiScale: (direction) => {
    const current = get().settings.appearance.uiScale;
    const uiScale = direction === 0 ? 1 : clampScale(current + direction * SCALE_STEP);
    void get().update({ appearance: { uiScale } });
  },
}));
