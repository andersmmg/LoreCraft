/**
 * The right-click menu on a prose check's mark
 */

import type { EditorView } from "@tiptap/pm/view";

import { t } from "../lib/i18n";
import type { ProseMatch } from "./analyze";
import { byPriority, checkInfo } from "./checks";
import { ignoreMatches } from "./ignored";
import { setCheckEnabled } from "./store";

export interface ProseTarget {
  text: string;
  matches: ProseMatch[];
}

const WORD = "[\\p{L}\\p{N}]+(?:['’-][\\p{L}\\p{N}]+)*";
const REPEATED_RUN = new RegExp(`(${WORD})(?:\\s+\\1)+`, "giu");

let closeOpenMenu: (() => void) | null = null;

export function closeProseMenu() {
  closeOpenMenu?.();
}

function item(label: string, onChoose: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "menu-item";
  button.setAttribute("role", "menuitem");
  button.textContent = label;
  button.addEventListener("mousedown", (e) => e.preventDefault());
  button.addEventListener("click", onChoose);
  return button;
}

function separator(): HTMLElement {
  const line = document.createElement("div");
  line.className = "menu-sep";
  return line;
}

function repeatedRun(
  view: EditorView,
  match: ProseMatch,
): { from: number; to: number; text: string; word: string } | null {
  const { doc } = view.state;
  if (match.from >= match.to || match.to > doc.content.size) return null;
  const $from = doc.resolve(match.from);
  const block = $from.parent;
  const text = block.textBetween(0, block.content.size, "\n", "\uFFFC");
  const at = match.from - $from.start();
  for (const found of text.matchAll(REPEATED_RUN)) {
    const start = found.index ?? 0;
    if (at < start || at >= start + found[0].length) continue;
    return {
      from: $from.start() + start,
      to: $from.start() + start + found[0].length,
      text: found[0],
      word: found[1]!,
    };
  }
  return null;
}

export function openProseMenu(view: EditorView, target: ProseTarget, x: number, y: number) {
  closeProseMenu();

  const menu = document.createElement("div");
  menu.className = "menu-popup prose-menu";
  menu.setAttribute("role", "menu");
  menu.setAttribute("aria-label", t("Checks on “{text}”", { text: target.text }));
  menu.dataset.testid = "prose-menu";

  const close = (refocus = true) => {
    if (closeOpenMenu !== closeThis) return;
    closeOpenMenu = null;
    menu.remove();
    window.removeEventListener("mousedown", onOutside, true);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("resize", onBlur);
    window.removeEventListener("scroll", onBlur, true);
    if (refocus && !view.isDestroyed) view.focus();
  };
  const closeThis = () => close(false);

  const place = () => {
    const rect = menu.getBoundingClientRect();
    const margin = 8;
    menu.style.left = `${Math.max(margin, Math.min(x, window.innerWidth - rect.width - margin))}px`;
    menu.style.top = `${Math.max(margin, Math.min(y, window.innerHeight - rect.height - margin))}px`;
  };

  const words = document.createElement("div");
  words.className = "menu-label prose-menu-text";
  words.textContent = target.text;
  menu.append(words);

  const info = checkInfo();
  const checks = [...new Set(byPriority(target.matches).map((match) => match.check))];
  for (const check of checks) {
    const label = document.createElement("div");
    label.className = "menu-label prose-menu-check";
    label.textContent = info[check].label;
    const hint = document.createElement("div");
    hint.className = "prose-menu-hint";
    hint.textContent = info[check].hint;
    menu.append(label, hint);
  }

  const doubled = target.matches.find((match) => match.check === "doubled");
  if (doubled) {
    const word = doubled.text.split(/\s+/)[0]!;
    menu.append(
      item(t("Keep one “{word}”", { word }), () => {
        const run = repeatedRun(view, doubled);
        close();
        if (!run || view.isDestroyed) return;
        if (view.state.doc.textBetween(run.from, run.to, "\n", "\uFFFC") !== run.text) return;
        view.dispatch(view.state.tr.insertText(run.word, run.from, run.to).scrollIntoView());
      }),
    );
  }

  menu.append(separator());
  for (const check of checks) {
    menu.append(
      item(t("Turn off “{check}”", { check: info[check].label }), () => {
        close();
        setCheckEnabled(check, false);
      }),
    );
  }
  menu.append(
    separator(),
    item(t("Ignore in this session"), () => {
      close();
      ignoreMatches(target.matches);
    }),
  );

  const items = () => [...menu.querySelectorAll<HTMLButtonElement>("button")];

  const onOutside = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) close(false);
  };
  const onBlur = () => close(false);
  const onKey = (e: KeyboardEvent) => {
    const list = items();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (e.key === "Escape") {
      close();
    } else if (e.key === "ArrowDown") {
      next = list[(at + 1) % list.length];
    } else if (e.key === "ArrowUp") {
      next = list[(at - 1 + list.length) % list.length];
    } else if (e.key === "Home") {
      next = list[0];
    } else if (e.key === "End") {
      next = list[list.length - 1];
    } else if (e.key === "Tab") {
      close();
    } else if (e.key === "Enter" || e.key === " ") {
      return;
    } else {
      close();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    next?.focus();
  };

  closeOpenMenu = closeThis;
  document.body.append(menu);
  place();
  items()[0]?.focus();
  window.addEventListener("mousedown", onOutside, true);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("blur", onBlur);
  window.addEventListener("resize", onBlur);
  window.addEventListener("scroll", onBlur, true);
}
