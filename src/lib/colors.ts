/**
 * Colors a book's cover can take.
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

// Gets the theme accent to use as default color
export function accentColor(): string {
  const probe = document.createElement("span");
  probe.style.display = "none";
  probe.style.color = "var(--accent)";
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

export function coverPalette(): string[] {
  return [accentColor(), ...COVER_COLORS];
}

export function coverColorValue(token: string | undefined): string | undefined {
  return token && /^#[0-9a-f]{6}$/i.test(token) ? token : undefined;
}
