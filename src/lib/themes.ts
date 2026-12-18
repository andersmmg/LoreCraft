/**
 * Theme files, their derived colors, and the contrast checks that keep them readable.
 * Built-in themes are bundled TOML files. Custom themes are TOML files in the user's
 * themes folder.
 */

import { parse } from "smol-toml";

import {
  accentColors,
  hexToHsv,
  hsvToHex,
  linkColors,
  mixHex,
  normalizeHex,
  selectionColor,
} from "./colors";
import { contrast, difference, over, themeContrastFailures } from "./themeContrast";

import encyclopediaRaw from "../themes/encyclopedia.toml?raw";
import parchmentRaw from "../themes/parchment.toml?raw";
import typewriterRaw from "../themes/typewriter.toml?raw";
import midnightRaw from "../themes/midnight.toml?raw";
import lorekeeperRaw from "../themes/lorekeeper.toml?raw";
import verdantRaw from "../themes/verdant.toml?raw";
import contrastRaw from "../themes/contrast.toml?raw";

export type ThemeMode = "dark" | "light";

export const DEFAULT_THEME_ROUNDING = 1;

export type BuiltinThemeId =
  | "encyclopedia"
  | "parchment"
  | "typewriter"
  | "midnight"
  | "lorekeeper"
  | "verdant"
  | "contrast";

export const BUILTIN_THEME_IDS: BuiltinThemeId[] = [
  "encyclopedia",
  "parchment",
  "typewriter",
  "midnight",
  "lorekeeper",
  "verdant",
  "contrast",
];

export const THEME_TOKENS = [
  "--bg",
  "--bg-sunken",
  "--surface",
  "--surface-2",
  "--surface-3",
  "--border",
  "--border-strong",
  "--text",
  "--text-muted",
  "--text-faint",
  "--link",
  "--link-hover",
  "--link-red",
  "--accent",
  "--accent-hover",
  "--accent-text",
  "--danger",
  "--success",
  "--warning",
  "--ins-bg",
  "--ins-text",
  "--del-bg",
  "--del-text",
  "--selection",
  "--shadow",
  "--infobox-bg",
  "--color-scheme",
] as const;

export type ThemeToken = (typeof THEME_TOKENS)[number];
export type ThemeTokens = Record<ThemeToken, string>;

const TOKEN_KEYS = THEME_TOKENS.map((name) => name.slice(2));
const COLOR_KEYS = TOKEN_KEYS.filter((key) => key !== "shadow" && key !== "color-scheme");

export interface ThemeFonts {
  ui?: string;
  heading?: string;
  body?: string;
  prose?: string;
  mono?: string;
  chrome?: string;
}

export interface ResolvedTheme {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  valid: true;
  tokens: Record<ThemeMode, ThemeTokens>;
  fonts: ThemeFonts;
  rounding: number;
}

export interface InvalidTheme {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  valid: false;
  reason: string;
}

export type ThemeEntry = ResolvedTheme | InvalidTheme;

interface ThemeModeInput {
  accent?: string;
  surface?: string;
  tokens?: Record<string, string>;
}

const DEFAULT_ACCENT: Record<ThemeMode, string> = {
  dark: "#6d8fe0",
  light: "#3366cc",
};

const DEFAULT_SURFACE: Record<ThemeMode, string> = {
  dark: "#1a1f25",
  light: "#f8f9fa",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function invalid(
  id: string,
  name: string,
  description: string,
  reason: string,
  builtin = false,
): InvalidTheme {
  return { id, name, description, builtin, valid: false, reason };
}

function parseFonts(raw: unknown): ThemeFonts | null {
  if (raw === undefined) return {};
  if (!isRecord(raw)) return null;
  const fonts: ThemeFonts = {};
  for (const key of ["ui", "heading", "body", "prose", "mono", "chrome"] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || !value.trim()) return null;
    fonts[key] = value;
  }
  return fonts;
}

function parseRounding(raw: unknown): number | null {
  if (raw === undefined) return DEFAULT_THEME_ROUNDING;
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < 0 || raw > 2) return null;
  return raw;
}

function parseMode(raw: unknown): { input: ThemeModeInput } | { error: string } {
  if (!isRecord(raw)) return { error: "Invalid colors" };
  const input: ThemeModeInput = {};
  for (const key of ["accent", "surface"] as const) {
    const value = raw[key];
    if (value === undefined) continue;
    const color = typeof value === "string" ? normalizeHex(value) : null;
    if (!color) return { error: `Invalid color: ${key}` };
    input[key] = color;
  }
  if (raw.tokens !== undefined) {
    if (!isRecord(raw.tokens)) return { error: "Invalid colors" };
    const tokens: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw.tokens)) {
      if (!TOKEN_KEYS.includes(key)) return { error: `Unknown token: ${key}` };
      if (typeof value !== "string") return { error: `Invalid color: ${key}` };
      const token = `--${key}`;
      if (key === "shadow") {
        if (!value.trim()) return { error: "Invalid color: shadow" };
        tokens[token] = value;
      } else if (key === "color-scheme") {
        if (value !== "dark" && value !== "light") return { error: "Invalid color: color-scheme" };
        tokens[token] = value;
      } else {
        const color = normalizeHex(value);
        if (!color) return { error: `Invalid color: ${key}` };
        tokens[token] = color;
      }
    }
    input.tokens = tokens;
  }
  const hasMain = Boolean(input.accent || input.surface);
  const allExplicit = TOKEN_KEYS.every((key) => input.tokens?.[`--${key}`] !== undefined);
  if (!hasMain && !allExplicit) return { error: "Missing colors" };
  return { input };
}

function shiftValue(hex: string, delta: number): string {
  const hsv = hexToHsv(hex);
  return hsvToHex({ ...hsv, v: hsv.v + delta });
}

function deriveSurface(accent: string, mode: ThemeMode): string {
  const hsv = hexToHsv(accent);
  return hsvToHex({ h: hsv.h, s: Math.min(hsv.s, 0.12), v: mode === "dark" ? 0.14 : 0.96 });
}

function deriveSurfaceFamily(surface: string, mode: ThemeMode) {
  const dark = mode === "dark";
  return {
    "--bg": shiftValue(surface, dark ? -0.04 : 0.04),
    "--bg-sunken": shiftValue(surface, dark ? -0.08 : -0.02),
    "--surface-2": shiftValue(surface, dark ? 0.04 : -0.05),
    "--surface-3": shiftValue(surface, dark ? 0.08 : -0.1),
    "--border": shiftValue(surface, dark ? 0.14 : -0.16),
    "--border-strong": shiftValue(surface, dark ? 0.28 : -0.32),
    "--infobox-bg": surface,
  } as const;
}

function ensureContrast(color: string, backgrounds: readonly string[], minimum: number): string {
  if (backgrounds.every((background) => contrast(color, background) >= minimum)) return color;
  for (let step = 1; step <= 200; step++) {
    for (const toward of ["#ffffff", "#000000"]) {
      const candidate = mixHex(color, toward, step / 200);
      if (backgrounds.every((background) => contrast(candidate, background) >= minimum)) {
        return candidate;
      }
    }
  }
  return color;
}

function warningPasses(warning: string, bg: string, text: string, minimum: number): boolean {
  if (contrast(bg, warning) < minimum) return false;
  for (const share of [0.2, 0.34, 0.45]) {
    if (contrast(text, over(warning, share, bg)) < minimum) return false;
  }
  return true;
}

function ensureWarning(base: string, bg: string, text: string, minimum: number): string {
  if (warningPasses(base, bg, text, minimum)) return base;
  for (let step = 1; step <= 200; step++) {
    for (const toward of ["#ffffff", "#000000"]) {
      const candidate = mixHex(base, toward, step / 200);
      if (warningPasses(candidate, bg, text, minimum)) return candidate;
    }
  }
  return base;
}

function ensureLinkRed(
  base: string,
  link: string,
  backgrounds: readonly string[],
  minimum: number,
): string {
  const candidate = ensureContrast(base, backgrounds, minimum);
  if (difference(candidate, link) >= 20) return candidate;
  const hsv = hexToHsv(candidate);
  for (let step = 1; step <= 180; step++) {
    for (const sign of [1, -1]) {
      const shifted = hsvToHex({ ...hsv, h: hsv.h + sign * step });
      const readable = ensureContrast(shifted, backgrounds, minimum);
      if (difference(readable, link) >= 20) return readable;
    }
  }
  for (let step = 1; step <= 200; step++) {
    for (const sign of [1, -1]) {
      const shifted = hsvToHex({ ...hsv, v: hsv.v + (sign * step) / 200 });
      const readable = ensureContrast(shifted, backgrounds, minimum);
      if (difference(readable, link) >= 20) return readable;
    }
  }
  return candidate;
}

function resolveMode(
  input: ThemeModeInput,
  mode: ThemeMode,
  seeds?: Partial<ThemeTokens>,
): ThemeTokens {
  const explicit = input.tokens ?? {};
  const seed = seeds ?? ({} as Partial<ThemeTokens>);
  const isExplicit = (name: ThemeToken) => explicit[name] !== undefined;
  const pick = (name: ThemeToken, fallback: string) => explicit[name] ?? seed[name] ?? fallback;

  const accent = input.accent ?? seed["--accent"] ?? DEFAULT_ACCENT[mode];
  const surface = input.surface ?? seed["--surface"] ?? deriveSurface(accent, mode);
  const family = deriveSurfaceFamily(surface, mode);
  const tokens = {} as ThemeTokens;

  tokens["--accent"] = accent;
  tokens["--surface"] = surface;
  for (const name of [
    "--bg",
    "--bg-sunken",
    "--surface-2",
    "--surface-3",
    "--border",
    "--border-strong",
    "--infobox-bg",
  ] as const) {
    tokens[name] = pick(name, family[name]);
  }
  for (const name of ["--bg", "--bg-sunken", "--surface-2"] as const) {
    if (!isExplicit(name) && contrast(accent, tokens[name]) < 3) {
      tokens[name] = ensureContrast(tokens[name], [accent], 3);
    }
  }

  const accentBase = accentColors(accent)!;
  tokens["--accent-hover"] = pick("--accent-hover", accentBase.hover);
  tokens["--accent-text"] = pick("--accent-text", accentBase.text);
  if (!isExplicit("--accent-text")) {
    tokens["--accent-text"] = ensureContrast(
      tokens["--accent-text"],
      [tokens["--accent"], tokens["--accent-hover"]],
      4.5,
    );
  }

  const surfaceBackgrounds = [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--infobox-bg",
  ].map((name) => tokens[name as ThemeToken]);
  const baseText = mode === "dark" ? "#f5f5f5" : "#1a1a1a";
  let text = pick("--text", baseText);
  if (!isExplicit("--text")) text = ensureContrast(text, surfaceBackgrounds, 4.5);
  tokens["--text"] = text;

  const selectionFallback = selectionColor(accent, mode, 4.5, text) ?? tokens["--surface-2"];
  let selection = pick("--selection", selectionFallback);
  if (!isExplicit("--selection")) {
    selection = selectionColor(accent, mode, 4.5, text) ?? selection;
  }
  tokens["--selection"] = selection;
  if (!isExplicit("--text")) {
    tokens["--text"] = ensureContrast(tokens["--text"], [selection], 4.5);
  }
  if (!isExplicit("--selection")) {
    tokens["--selection"] =
      selectionColor(accent, mode, 4.5, tokens["--text"]) ?? tokens["--selection"];
  }

  const mutedBackgrounds = [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--infobox-bg",
  ].map((name) => tokens[name as ThemeToken]);
  const faintBackgrounds = ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"].map(
    (name) => tokens[name as ThemeToken],
  );
  let textMuted = pick("--text-muted", mixHex(tokens["--text"], tokens["--surface"], 0.35));
  if (!isExplicit("--text-muted")) textMuted = ensureContrast(textMuted, mutedBackgrounds, 4.5);
  tokens["--text-muted"] = textMuted;
  let textFaint = pick("--text-faint", mixHex(tokens["--text"], tokens["--surface"], 0.5));
  if (!isExplicit("--text-faint")) textFaint = ensureContrast(textFaint, faintBackgrounds, 4.5);
  tokens["--text-faint"] = textFaint;

  const linkBackgrounds = ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"].map(
    (name) => tokens[name as ThemeToken],
  );
  const links = linkColors(accent, mode, 4.5, linkBackgrounds)!;
  let link = pick("--link", links.link);
  if (!isExplicit("--link")) link = ensureContrast(link, linkBackgrounds, 4.5);
  let linkHover = pick("--link-hover", links.linkHover);
  if (!isExplicit("--link-hover")) linkHover = ensureContrast(linkHover, linkBackgrounds, 4.5);
  tokens["--link"] = link;
  tokens["--link-hover"] = linkHover;

  const semanticBackgrounds = ["--bg", "--surface", "--surface-2"].map(
    (name) => tokens[name as ThemeToken],
  );
  let danger = pick("--danger", mode === "dark" ? "#f97066" : "#bf3c2c");
  if (!isExplicit("--danger")) danger = ensureContrast(danger, semanticBackgrounds, 4.5);
  let success = pick("--success", mode === "dark" ? "#4cc38a" : "#127761");
  if (!isExplicit("--success")) success = ensureContrast(success, semanticBackgrounds, 4.5);
  let warning = pick("--warning", mode === "dark" ? "#e5b567" : "#9a5b00");
  if (!isExplicit("--warning")) {
    warning = ensureWarning(warning, tokens["--bg"], tokens["--text"], 4.5);
  }
  tokens["--danger"] = danger;
  tokens["--success"] = success;
  tokens["--warning"] = warning;

  const insBg = pick(
    "--ins-bg",
    mixHex(tokens["--surface"], success, mode === "dark" ? 0.25 : 0.18),
  );
  let insText = pick("--ins-text", success);
  if (!isExplicit("--ins-text")) insText = ensureContrast(insText, [insBg], 4.5);
  tokens["--ins-bg"] = insBg;
  tokens["--ins-text"] = insText;

  let delBg = pick("--del-bg", mixHex(tokens["--surface"], danger, mode === "dark" ? 0.25 : 0.18));
  if (!isExplicit("--danger")) {
    for (let step = 0; step < 5; step++) {
      const adjusted = ensureContrast(danger, [delBg], 4.5);
      if (adjusted === danger) break;
      danger = adjusted;
      tokens["--danger"] = danger;
      if (!isExplicit("--del-bg")) {
        delBg = mixHex(tokens["--surface"], danger, mode === "dark" ? 0.25 : 0.18);
      }
    }
  }
  let delText = pick("--del-text", danger);
  if (!isExplicit("--del-text")) delText = ensureContrast(delText, [delBg], 4.5);
  tokens["--del-bg"] = delBg;
  tokens["--del-text"] = delText;

  const linkRedBackgrounds = ["--bg", "--bg-sunken", "--surface", "--infobox-bg"].map(
    (name) => tokens[name as ThemeToken],
  );
  let linkRed = pick("--link-red", danger);
  if (!isExplicit("--link-red")) {
    linkRed = ensureLinkRed(linkRed, tokens["--link"], linkRedBackgrounds, 4.5);
  }
  tokens["--link-red"] = linkRed;

  tokens["--shadow"] = pick(
    "--shadow",
    mode === "dark" ? "0 8px 28px rgb(0 0 0 / 55%)" : "0 8px 28px rgb(0 0 0 / 16%)",
  );
  tokens["--color-scheme"] = pick("--color-scheme", mode);
  return tokens;
}

function invertTokens(tokens: ThemeTokens): Partial<ThemeTokens> {
  const out: Partial<ThemeTokens> = {};
  for (const name of THEME_TOKENS) {
    if (name === "--shadow" || name === "--color-scheme") continue;
    const hsv = hexToHsv(tokens[name]);
    out[name] = hsvToHex({ ...hsv, v: 1 - hsv.v });
  }
  return out;
}

function reasonForFailures(failures: string[]): string {
  const first = failures[0] ?? "";
  if (first.includes("focus ring")) return "The accent is hard to see";
  if (first.includes("search match")) return "Search highlight contrast is too low";
  if (first.includes("missing pages")) return "Links are too close to missing-page links";
  if (first.includes(" on ")) return "Text contrast is too low";
  return "Colors do not meet the contrast rules";
}

export function parseThemeFile(id: string, text: string, builtin: boolean): ThemeEntry | null {
  let raw: unknown;
  try {
    raw = parse(text);
  } catch {
    return null;
  }
  if (!isRecord(raw)) return null;
  const name = typeof raw.name === "string" ? raw.name.trim() : "";
  const description = typeof raw.description === "string" ? raw.description.trim() : "";
  if (!name || !description) return null;
  const fonts = parseFonts(raw.fonts);
  if (!fonts) return invalid(id, name, description, "Invalid fonts", builtin);
  const rounding = parseRounding(raw.rounding);
  if (rounding === null) return invalid(id, name, description, "Invalid rounding", builtin);

  const modes: Partial<Record<ThemeMode, ThemeModeInput>> = {};
  for (const mode of ["dark", "light"] as const) {
    if (raw[mode] === undefined) continue;
    const parsed = parseMode(raw[mode]);
    if ("error" in parsed) return invalid(id, name, description, parsed.error, builtin);
    modes[mode] = parsed.input;
  }
  if (!modes.dark && !modes.light) {
    return invalid(id, name, description, "No colors", builtin);
  }

  let dark: ThemeTokens;
  let light: ThemeTokens;
  if (modes.dark && modes.light) {
    dark = resolveMode(modes.dark, "dark");
    light = resolveMode(modes.light, "light");
  } else if (modes.dark) {
    dark = resolveMode(modes.dark, "dark");
    light = resolveMode({}, "light", invertTokens(dark));
  } else {
    light = resolveMode(modes.light!, "light");
    dark = resolveMode({}, "dark", invertTokens(light));
  }

  const failures = [...themeContrastFailures(dark, 4.5), ...themeContrastFailures(light, 4.5)];
  if (failures.length > 0) {
    return invalid(id, name, description, reasonForFailures(failures), builtin);
  }
  return { id, name, description, builtin, valid: true, tokens: { dark, light }, fonts, rounding };
}

function builtinTheme(id: BuiltinThemeId, text: string): ResolvedTheme {
  const entry = parseThemeFile(id, text, true);
  if (!entry || !entry.valid) {
    const reason = entry && !entry.valid ? entry.reason : "missing name or description";
    throw new Error(`Built-in theme ${id} is invalid: ${reason}`);
  }
  return entry;
}

export const builtinThemes: ResolvedTheme[] = [
  builtinTheme("encyclopedia", encyclopediaRaw),
  builtinTheme("parchment", parchmentRaw),
  builtinTheme("typewriter", typewriterRaw),
  builtinTheme("midnight", midnightRaw),
  builtinTheme("lorekeeper", lorekeeperRaw),
  builtinTheme("verdant", verdantRaw),
  builtinTheme("contrast", contrastRaw),
];

export function parseCustomTheme(file: string, text: string): ThemeEntry | null {
  const stem = file.replace(/\.toml$/i, "");
  return parseThemeFile(`custom:${stem}`, text, false);
}

export function findTheme(id: string, custom: readonly ThemeEntry[]): ThemeEntry | null {
  return (
    builtinThemes.find((theme) => theme.id === id) ??
    custom.find((theme) => theme.id === id) ??
    null
  );
}

export function resolveActiveTheme(id: string, custom: readonly ThemeEntry[]): ResolvedTheme {
  const found = findTheme(id, custom);
  if (found && found.valid) return found;
  return builtinThemes.find((theme) => theme.id === "encyclopedia")!;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

interface OklchColor {
  l: number;
  c: number;
  h: number;
}

function toLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function toSrgb(value: number): number {
  return value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055;
}

/** Perceptual lightness, chroma and hue for a hex color. */
function hexToOklch(hex: string): OklchColor {
  const value = normalizeHex(hex) ?? "#000000";
  const r = toLinear(parseInt(value.slice(1, 3), 16) / 255);
  const g = toLinear(parseInt(value.slice(3, 5), 16) / 255);
  const b = toLinear(parseInt(value.slice(5, 7), 16) / 255);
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
}

function oklchToLinearRgb(l: number, c: number, h: number): [number, number, number] {
  const angle = (h * Math.PI) / 180;
  const a = c * Math.cos(angle);
  const b = c * Math.sin(angle);
  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;
  const L = l_ ** 3;
  const M = m_ ** 3;
  const S = s_ ** 3;
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ];
}

function inGamut(rgb: readonly number[]): boolean {
  return rgb.every((value) => value >= -0.00001 && value <= 1.00001);
}

function oklchToHex(l: number, c: number, h: number): string {
  const lightness = clamp01(l);
  let chroma = Math.max(0, c);
  let rgb = oklchToLinearRgb(lightness, chroma, h);
  if (!inGamut(rgb)) {
    let low = 0;
    let high = chroma;
    for (let i = 0; i < 24; i++) {
      const mid = (low + high) / 2;
      if (inGamut(oklchToLinearRgb(lightness, mid, h))) low = mid;
      else high = mid;
    }
    chroma = low;
    rgb = oklchToLinearRgb(lightness, chroma, h);
  }
  return `#${rgb
    .map((value) =>
      Math.round(clamp01(toSrgb(clamp01(value))) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

export function applySurfaceOverride(
  tokens: ThemeTokens,
  value: string,
  minimum = 4.5,
): ThemeTokens {
  const override = normalizeHex(value);
  if (!override) return tokens;
  const picked = hexToOklch(override);
  const names = [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--border",
    "--border-strong",
    "--infobox-bg",
  ] as const;
  const base = {} as Record<(typeof names)[number], OklchColor>;
  for (const name of names) base[name] = hexToOklch(tokens[name]);
  const dark = base["--bg"].l < 0.5;
  const step = dark ? -0.005 : 0.005;
  const make = (delta: number) => {
    const out = { ...tokens };
    for (const name of names) {
      out[name] = oklchToHex(base[name].l + delta, picked.c, picked.h);
    }
    return out;
  };
  for (let i = 0; i <= 200; i++) {
    const candidate = make(i * step);
    if (themeContrastFailures(candidate, minimum).length === 0) return candidate;
  }
  return tokens;
}

export { COLOR_KEYS, DEFAULT_SURFACE, TOKEN_KEYS };
