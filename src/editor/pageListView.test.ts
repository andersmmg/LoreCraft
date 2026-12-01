import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";

import { pageListViews } from "./pageListView";
import { documentExtensions } from "./schema";

const state = vi.hoisted(() => ({ pages: [] as { title: string; summary: string }[] }));

vi.mock("../lib/rpc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/rpc")>();
  return { ...actual, rpc: () => Promise.resolve(state.pages) };
});

let editor: Editor | null = null;
let element: HTMLElement | null = null;

function makeEditor(attrs: Record<string, unknown>, editable: boolean): HTMLElement {
  element = document.createElement("div");
  document.body.append(element);
  editor = new Editor({
    element,
    editable,
    extensions: [...documentExtensions(), pageListViews],
    content: { type: "doc", content: [{ type: "pageList", attrs }] },
  });
  return element;
}

function dragStart(target: Element): Event {
  const event = new Event("dragstart", { bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
  element?.remove();
  element = null;
  state.pages = [];
});

describe("a page list on screen", () => {
  it("shows each page summary under its title when asked", async () => {
    state.pages = [{ title: "Aria", summary: "A ranger of the north." }];
    const host = makeEditor({ pageType: "character", showSummary: true }, false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector(".page-list-summary")?.textContent).toBe("A ranger of the north.");
    expect(host.querySelector(".page-list-items li")?.textContent).toBe(
      "Aria — A ranger of the north.",
    );
    expect(host.querySelector(".page-list-items")?.classList.contains("is-single")).toBe(true);
  });

  it("leaves summaries out by default", async () => {
    state.pages = [{ title: "Aria", summary: "A ranger of the north." }];
    const host = makeEditor({ pageType: "character" }, false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(host.querySelector(".page-list-summary")).toBeNull();
    expect(host.querySelector(".page-list-items")?.classList.contains("is-single")).toBe(false);
  });

  it("does not drag in Read mode, but still does while editing", async () => {
    state.pages = [{ title: "Aria", summary: "" }];
    const host = makeEditor({ pageType: "character" }, false);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const list = host.querySelector(".page-list") as HTMLElement;
    expect(dragStart(list).defaultPrevented).toBe(true);

    editor?.setEditable(true, false);
    expect(dragStart(list).defaultPrevented).toBe(false);
  });
});
