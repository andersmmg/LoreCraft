/**
 * Colors a book's cover can take, and the hex helpers the color picker shares.
 */

export const COVER_COLORS = [
  "#b91c1c",
  "#ea580c",
  "#ca8a04",
  "#65a30d",
  "#16a34a",
  "#0d9488",
  "#0891b2",
  "#2563eb",
  "#4f46e5",
  "#7c3aed",
  "#c026d3",
  "#db2777",
  "#78350f",
  "#57534e",
  "#1e293b",
] as const;

/** Whether this is a six-digit hex color, with the leading # */
export function isHexColor(value: string): boolean {
  return /^#[0-9a-f]{6}$/i.test(value);
}

/**
 * Normalize to a six-digit hex color
 */
export function normalizeHex(value: string): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(value.trim());
  return match ? `#${match[1]!.toLowerCase()}` : null;
}

export interface HsvColor {
  /** Hue in degrees, 0 to 359 */
  h: number;
  /** Saturation, 0 to 1 */
  s: number;
  /** Brightness, 0 to 1 */
  v: number;
}

/** Hue, saturation and brightness for a hex color */
export function hexToHsv(hex: string): HsvColor {
  const value = normalizeHex(hex) ?? "#000000";
  const r = parseInt(value.slice(1, 3), 16) / 255;
  const g = parseInt(value.slice(3, 5), 16) / 255;
  const b = parseInt(value.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const span = max - min;
  let h = 0;
  if (span !== 0) {
    if (max === r) h = ((g - b) / span) % 6;
    else if (max === g) h = (b - r) / span + 2;
    else h = (r - g) / span + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max === 0 ? 0 : span / max, v: max };
}

/** The six-digit hex for an HSV color. Hue wraps, and saturation and brightness are clamped. */
export function hsvToHex(hsv: HsvColor): string {
  const h = ((hsv.h % 360) + 360) % 360;
  const s = Math.min(1, Math.max(0, hsv.s));
  const v = Math.min(1, Math.max(0, hsv.v));
  const chroma = v * s;
  const second = chroma * (1 - Math.abs(((h / 60) % 2) - 1));
  const offset = v - chroma;
  const sector = Math.floor(h / 60) % 6;
  const sectors: ReadonlyArray<readonly [number, number, number]> = [
    [chroma, second, 0],
    [second, chroma, 0],
    [0, chroma, second],
    [0, second, chroma],
    [second, 0, chroma],
    [chroma, 0, second],
  ];
  const [r, g, b] = sectors[sector]!;
  const part = (n: number) =>
    Math.round((n + offset) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`;
}

/** The hex a CSS color resolves to, for a theme token or any other CSS color. */
export function cssColorToHex(value: string): string {
  if (isHexColor(value)) return value;
  if (typeof document === "undefined") return "#3366cc";
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = value;
  document.body.appendChild(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const parts = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(color);
  if (!parts) return "#3366cc";
  return `#${parts
    .slice(1, 4)
    .map((part) => Number(part).toString(16).padStart(2, "0"))
    .join("")}`;
}

// Gets the theme accent to use as default color
export function accentColor(): string {
  return cssColorToHex("var(--accent)");
}

export function coverPalette(): string[] {
  return [accentColor(), ...COVER_COLORS];
}

export function coverColorValue(token: string | undefined): string | undefined {
  return token ? (normalizeHex(token) ?? undefined) : undefined;
}
