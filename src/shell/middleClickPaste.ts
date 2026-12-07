/** Fixes middle clicks to closed tabs also pasting on OS's that support that. Done by adding
 * guards to middle click actions and properly deciding what should be done. */

const PASTE_AFTER_PRESS_MS = 500;
const PASTE_AFTER_KEY_MS = 1500;
const MIDDLE_CLICKABLE = ".doc-tab, a, [data-wiki-target]";

let pressedAt = Number.NEGATIVE_INFINITY;
let keyedAt = Number.NEGATIVE_INFINITY;
let allowed = true;
let installed = false;

export function isMiddleClickable(element: Element | null): boolean {
  return !!element?.closest(MIDDLE_CLICKABLE);
}

function underPointer(): boolean {
  return [...document.querySelectorAll(":hover")].some(isMiddleClickable);
}

export function setMiddleClickPaste(value: boolean): void {
  allowed = value;
}

export function shouldDropPaste(
  over: boolean,
  pressed: number,
  at: number,
  keyed: number = Number.NEGATIVE_INFINITY,
): boolean {
  if (at - keyed < PASTE_AFTER_KEY_MS) return false;
  if (!allowed) return true;
  return over || at - pressed < PASTE_AFTER_PRESS_MS;
}

export function noteMiddleClick(event: { button: number; preventDefault: () => void }): void {
  if (event.button !== 1) return;
  event.preventDefault();
  pressedAt = performance.now();
}

export function notePasteKey(event: { key: string; ctrlKey: boolean; metaKey: boolean }): void {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") {
    keyedAt = performance.now();
  }
}

export function watchMiddleClickPastes(): void {
  if (installed) return;
  installed = true;
  window.addEventListener("keydown", (event) => notePasteKey(event), true);
  window.addEventListener(
    "paste",
    (event) => {
      if (!shouldDropPaste(underPointer(), pressedAt, performance.now(), keyedAt)) return;
      pressedAt = Number.NEGATIVE_INFINITY;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
}
