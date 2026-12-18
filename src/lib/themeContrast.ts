/** Contrast and color-difference rules shared by theme validation and tests. */

export function channels(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Not a hex color: ${hex}`);
  const digits = match[1]!.length === 3 ? [...match[1]!].map((d) => d + d).join("") : match[1];
  return [0, 2, 4].map((i) => parseInt(digits!.slice(i, i + 2), 16)) as [number, number, number];
}

/** WCAG relative luminance. */
export function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** What `color-mix(in srgb, color share, transparent)` looks like over a background. */
export function over(color: string, share: number, background: string): string {
  const [a, b] = [channels(color), channels(background)];
  return (
    "#" +
    a
      .map((c, i) =>
        Math.round(c * share + b[i]! * (1 - share))
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}

/** How far apart two colors look, as CIE76 delta E. About 2 is just noticeable. */
export function difference(a: string, b: string): number {
  const lab = (hex: string) => {
    const [r, g, b] = channels(hex).map((c) => {
      const v = c / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const [x, y, z] = [
      f((r! * 0.4124 + g! * 0.3576 + b! * 0.1805) / 0.95047),
      f(r! * 0.2126 + g! * 0.7152 + b! * 0.0722),
      f((r! * 0.0193 + g! * 0.1192 + b! * 0.9505) / 1.08883),
    ];
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
}

export const TEXT_ON: Record<string, string[]> = {
  "--text": [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--infobox-bg",
    "--selection",
  ],
  "--text-muted": [
    "--bg",
    "--bg-sunken",
    "--surface",
    "--surface-2",
    "--surface-3",
    "--infobox-bg",
  ],
  "--text-faint": ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"],
  "--link": ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"],
  "--link-hover": ["--bg", "--bg-sunken", "--surface", "--surface-2", "--infobox-bg"],
  "--link-red": ["--bg", "--bg-sunken", "--surface", "--infobox-bg"],
  "--danger": ["--bg", "--surface", "--surface-2", "--del-bg"],
  "--success": ["--bg", "--surface", "--surface-2"],
  "--warning": ["--bg", "--surface", "--surface-2"],
  "--ins-text": ["--ins-bg"],
  "--del-text": ["--del-bg"],
  "--accent-text": ["--accent", "--accent-hover"],
};

export function themeContrastFailures(tokens: Record<string, string>, minimum: number): string[] {
  const out: string[] = [];
  const value = (name: string): string | null => tokens[name] ?? null;
  for (const [text, surfaces] of Object.entries(TEXT_ON)) {
    const textColor = value(text);
    if (!textColor) {
      out.push(`missing ${text}`);
      continue;
    }
    for (const surface of surfaces) {
      const surfaceColor = value(surface);
      if (!surfaceColor) {
        out.push(`missing ${surface}`);
        continue;
      }
      const ratio = contrast(textColor, surfaceColor);
      if (ratio < minimum) out.push(`${text} on ${surface}: ${ratio.toFixed(2)}`);
    }
  }
  const accent = value("--accent");
  if (accent) {
    for (const surface of ["--bg", "--bg-sunken", "--surface", "--surface-2"]) {
      const surfaceColor = value(surface);
      if (!surfaceColor) continue;
      const ratio = contrast(accent, surfaceColor);
      if (ratio < 3) out.push(`focus ring on ${surface}: ${ratio.toFixed(2)}`);
    }
  }
  const bg = value("--bg");
  const warning = value("--warning");
  const text = value("--text");
  if (bg && warning && text) {
    const ratio = contrast(bg, warning);
    if (ratio < 4.5) out.push(`search match on --bg: ${ratio.toFixed(2)}`);
    for (const share of [0.2, 0.34, 0.45]) {
      const ratio = contrast(text, over(warning, share, bg));
      if (ratio < 4.5) out.push(`search match text at ${share}: ${ratio.toFixed(2)}`);
    }
  }
  const link = value("--link");
  const linkRed = value("--link-red");
  if (link && linkRed) {
    const apart = difference(link, linkRed);
    if (apart < 20) out.push(`links to missing pages are too close: ${apart.toFixed(1)}`);
  }
  return out;
}

/** Extra border rules for the high contrast theme. */
export function highContrastBorderFailures(tokens: Record<string, string>): string[] {
  const out: string[] = [];
  for (const surface of ["--bg", "--surface", "--surface-2"]) {
    const surfaceColor = tokens[surface];
    if (!surfaceColor) continue;
    const border = tokens["--border"];
    const strong = tokens["--border-strong"];
    const accent = tokens["--accent"];
    if (border && contrast(border, surfaceColor) < 3) out.push(`border on ${surface}`);
    if (strong && contrast(strong, surfaceColor) < 7) out.push(`strong border on ${surface}`);
    if (accent && contrast(accent, surfaceColor) < 3) out.push(`accent on ${surface}`);
  }
  return out;
}
