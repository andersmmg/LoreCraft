import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: () => new Promise(() => {}) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: () => Promise.resolve(() => {}) }));

import { useNav } from "../state/nav";
import { WikiSidebar } from "./Sidebar";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const button = (name: string) => {
  const found = [...document.querySelectorAll<HTMLButtonElement>(".nav-link")].find(
    (el) => el.textContent?.trim() === name,
  );
  if (!found) throw new Error(`No sidebar button named ${name}`);
  return found;
};

describe("Wiki sidebar links", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    useNav.getState().resetLayout();
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<WikiSidebar />));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("follows a left click in the same tab", () => {
    act(() => button("All pages").click());
    expect(useNav.getState().route).toEqual({ view: "allPages" });
    expect(useNav.getState().panes[0]!.tabs).toHaveLength(1);
  });

  it("opens a link in a new tab on middle click and keeps the old tab", () => {
    act(() => useNav.getState().go({ view: "home" }));
    const link = button("Recent changes");
    act(() => {
      const down = new MouseEvent("mousedown", { button: 1, bubbles: true, cancelable: true });
      link.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
      const aux = new MouseEvent("auxclick", { button: 1, bubbles: true, cancelable: true });
      link.dispatchEvent(aux);
      expect(aux.defaultPrevented).toBe(true);
    });
    expect(useNav.getState().route).toEqual({ view: "recent" });
    const routes = useNav.getState().panes[0]!.tabs.map((tab) => tab.route);
    expect(routes).toContainEqual({ view: "home" });
    expect(routes).toContainEqual({ view: "recent" });
  });

  it("leaves other mouse buttons alone", () => {
    act(() => useNav.getState().go({ view: "home" }));
    act(() => {
      const event = new MouseEvent("auxclick", { button: 2, bubbles: true, cancelable: true });
      button("Recent changes").dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
    expect(useNav.getState().route).toEqual({ view: "home" });
    expect(useNav.getState().panes[0]!.tabs).toHaveLength(1);
  });
});
