import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/react";
import { describe, expect, it, vi } from "vitest";

import { RichEditor, editorName, isUnreadableEditor } from "./RichEditor";
import { useSettings } from "../state/settings";
import type { PmNode } from "../lib/types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// jsdom has no layout, so nothing is ever resized.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const fromNewerVersion: PmNode = {
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: "Mira opened the gate." }] },
    {
      type: "spellCircle",
      attrs: { power: 3 },
      content: [{ type: "paragraph", content: [{ type: "text", text: "It hummed." }] }],
    },
  ],
};

async function show(content: PmNode, editable = true) {
  const onChange = vi.fn();
  let ready: Editor | null = null;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RichEditor
        docKey="node:test"
        content={content}
        editable={editable}
        source={{ kind: "node", id: "test", title: "Test" }}
        onChange={onChange}
        onReady={(editor) => {
          ready = editor;
        }}
      />,
    ),
  );
  // TipTap says it is ready a moment after it mounts.
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  return {
    host,
    onChange,
    get editor() {
      return ready!;
    },
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

describe("RichEditor with text this version cannot read", () => {
  it("shows the text read-only with a notice, and never saves it", async () => {
    const view = await show(fromNewerVersion);
    expect(view.host.querySelector('[data-testid="unreadable-note"]')?.textContent).toMatch(
      /can't show\. Update LoreCraft to edit it\. Nothing here will be changed\./,
    );
    expect(view.host.textContent).toContain("Mira opened the gate.");
    expect(view.host.textContent).toContain("It hummed.");
    expect(view.editor.isEditable).toBe(false);
    expect(isUnreadableEditor(view.editor)).toBe(true);

    // Even a change made by a command, as a plugin or the AI might, is never stored.
    act(() => {
      view.editor.commands.insertContent("typed");
    });
    expect(view.onChange).not.toHaveBeenCalled();
    view.unmount();
  });

  it("edits and saves an ordinary document as before", async () => {
    const view = await show({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
    });
    expect(view.host.querySelector('[data-testid="unreadable-note"]')).toBeNull();
    expect(view.editor.isEditable).toBe(true);
    act(() => {
      view.editor.commands.insertContent("!");
    });
    expect(view.onChange).toHaveBeenCalled();
    view.unmount();
  });
});

describe("the selection menu", () => {
  it("waits for a selection made by the person, not one made as the page opens", async () => {
    const view = await show({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Mira opened the gate." }] }],
    });
    const menu = () => document.querySelector(".ai-menu");
    act(() => {
      view.editor.commands.setTextSelection({ from: 1, to: 5 });
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(menu()).toBeNull();

    act(() => {
      view.editor.view.dom.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      view.editor.commands.setTextSelection({ from: 1, to: 5 });
      window.dispatchEvent(new Event("pointerup"));
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(menu()?.textContent).toContain("Comment");
    view.unmount();
  });

  it("hides when a click clears the selection on a Read page", async () => {
    const view = await show(
      {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Mira opened the gate." }] },
        ],
      },
      false,
    );
    const menu = () => document.querySelector(".ai-menu");
    act(() => {
      view.editor.commands.setTextSelection({ from: 1, to: 6 });
      const text = view.editor.view.dom.querySelector("p")!.firstChild!;
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, 5);
      const selected = document.getSelection()!;
      selected.removeAllRanges();
      selected.addRange(range);
      view.editor.view.dom.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      window.dispatchEvent(new Event("pointerup"));
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(menu()?.textContent).toContain("Comment");

    act(() => {
      document.getSelection()!.removeAllRanges();
      view.editor.view.dom.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      window.dispatchEvent(new Event("pointerup"));
    });
    await act(() => new Promise((resolve) => setTimeout(resolve, 200)));
    expect(menu()).toBeNull();
    view.unmount();
  });
});

describe("the typing click guard", () => {
  it("swallows a plain click right after a keystroke, and lets it through later", async () => {
    const elementFromPoint = document.elementFromPoint;
    document.elementFromPoint = () => null;
    const original = useSettings.getState().settings;
    useSettings.setState({
      settings: { ...original, editor: { ...original.editor, clickDelay: 200 } },
    });
    const view = await show({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
    });
    try {
      const dom = view.editor.view.dom;
      const down = (init: MouseEventInit = {}) =>
        new MouseEvent("mousedown", { button: 0, bubbles: true, cancelable: true, ...init });
      act(() => {
        dom.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
      });
      const soon = down();
      act(() => {
        dom.dispatchEvent(soon);
      });
      expect(soon.defaultPrevented).toBe(true);

      await act(() => new Promise((resolve) => setTimeout(resolve, 250)));
      const later = down();
      act(() => {
        dom.dispatchEvent(later);
      });
      expect(later.defaultPrevented).toBe(false);

      const modified = down({ ctrlKey: true });
      act(() => {
        dom.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
        dom.dispatchEvent(modified);
      });
      expect(modified.defaultPrevented).toBe(false);
    } finally {
      useSettings.setState({ settings: original });
      document.elementFromPoint = elementFromPoint;
      view.unmount();
    }
  });
});

describe("editorName", () => {
  it("names an editor by what it holds", () => {
    expect(editorName({ kind: "page", id: "1", title: "Harbor" }, "article")).toBe(
      "Article text: Harbor",
    );
    expect(editorName({ kind: "node", id: "2", title: "Dawn" }, "manuscript")).toBe(
      "Scene text: Dawn",
    );
    expect(editorName({ kind: "notes", id: "3", title: "Dawn" }, "article")).toBe("Notes: Dawn");
  });
});
