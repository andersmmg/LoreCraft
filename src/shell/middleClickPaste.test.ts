import { describe, expect, it, vi } from "vitest";

import {
  isMiddleClickable,
  noteMiddleClick,
  notePasteKey,
  setMiddleClickPaste,
  shouldDropPaste,
  watchMiddleClickPastes,
} from "./middleClickPaste";

const press = (button: number) => {
  const event = { button, preventDefault: vi.fn() };
  noteMiddleClick(event);
  return event;
};

const paste = () => {
  const event = new Event("paste", { cancelable: true });
  window.dispatchEvent(event);
  return event;
};

const element = (tag: string, className = "", target?: string) => {
  const made = document.createElement(tag);
  made.className = className;
  if (target) made.setAttribute("data-wiki-target", target);
  made.textContent = "Elara";
  document.body.append(made);
  return made;
};

describe("noteMiddleClick", () => {
  it("closes the scroll-mode default of a middle click, and leaves other buttons alone", () => {
    expect(press(1).preventDefault).toHaveBeenCalled();
    expect(press(0).preventDefault).not.toHaveBeenCalled();
  });

  it("drops the paste that follows it, and only that one", () => {
    watchMiddleClickPastes();
    press(1);
    expect(paste().defaultPrevented).toBe(true);
    expect(paste().defaultPrevented).toBe(false);
    // The middle-click click pastes nothing, however the browser filled its clipboard.
    press(1);
    const withText = new Event("paste", { cancelable: true });
    Object.defineProperty(withText, "clipboardData", {
      value: { types: ["text/plain"], getData: () => "Elara" },
    });
    window.dispatchEvent(withText);
    expect(withText.defaultPrevented).toBe(true);
  });

  it("stops every paste the keyboard did not make when the setting is off", () => {
    watchMiddleClickPastes();
    setMiddleClickPaste(false);
    expect(paste().defaultPrevented).toBe(true);
    const copied = new Event("paste", { cancelable: true });
    Object.defineProperty(copied, "clipboardData", {
      value: { types: ["text/plain"], getData: () => "Elara" },
    });
    window.dispatchEvent(copied);
    expect(copied.defaultPrevented).toBe(true);
    notePasteKey({ key: "v", ctrlKey: true, metaKey: false });
    const typed = new Event("paste", { cancelable: true });
    window.dispatchEvent(typed);
    expect(typed.defaultPrevented).toBe(false);
    setMiddleClickPaste(true);
    expect(paste().defaultPrevented).toBe(false);
  });

  it("keeps a paste far after a click", () => {
    expect(shouldDropPaste(true, 0, 10_000)).toBe(true);
    expect(shouldDropPaste(false, 0, 400)).toBe(true);
    expect(shouldDropPaste(false, 0, 10_000)).toBe(false);
  });

  it("lets a paste stay when it came from the keyboard", () => {
    const key = { key: "v", ctrlKey: true, metaKey: false };
    notePasteKey(key);
    const at = performance.now() + 100;
    expect(shouldDropPaste(true, at - 50, at, at - 100)).toBe(false);
    expect(shouldDropPaste(true, at - 50, at, at - 10_000)).toBe(true);
  });
});

describe("isMiddleClickable", () => {
  it("covers the tab strip and the links a middle click opens", () => {
    const tab = element("div", "doc-tab");
    const title = document.createElement("span");
    title.className = "doc-tab-title";
    tab.append(title);
    expect(isMiddleClickable(tab)).toBe(true);
    expect(isMiddleClickable(title)).toBe(true);
    expect(isMiddleClickable(element("a"))).toBe(true);
    expect(isMiddleClickable(element("button", "link-button", "Elara"))).toBe(true);
    expect(isMiddleClickable(element("button", "menu-item"))).toBe(false);
    expect(isMiddleClickable(null)).toBe(false);
  });
});
