import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";

import { Comments, startComment } from "../comments/extension";
import { documentExtensions } from "../schema";
import { readSelection } from "./SelectionMenu";

let editor: Editor | null = null;
let host: HTMLDivElement | null = null;

function makeEditor(): Editor {
  host = document.createElement("div");
  document.body.append(host);
  editor = new Editor({
    element: host,
    extensions: [...documentExtensions(), Comments.configure({ canSave: () => true })],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        {
          type: "figure",
          attrs: { kind: "picture", align: "left", width: 35, description: "" },
          content: [
            { type: "image", attrs: { assetId: "asset-1", alt: "" } },
            { type: "figcaption", content: [{ type: "text", text: "The harbor at dawn" }] },
          ],
        },
        { type: "pageList", attrs: { pageType: "character" } },
      ],
    },
  });
  return editor;
}

describe("the selection menu", () => {
  afterEach(() => {
    document.getSelection()?.removeAllRanges();
    editor?.destroy();
    host?.remove();
    editor = null;
    host = null;
  });

  it("has nothing to offer for a selected page list", () => {
    const ed = makeEditor();
    let pos = -1;
    ed.state.doc.descendants((node, at) => {
      if (node.type.name === "pageList") pos = at;
    });
    ed.commands.setNodeSelection(pos);
    expect(ed.state.selection.empty).toBe(false);
    expect(readSelection(ed)).toBeNull();
  });

  it("has nothing to offer for a selected figure, even though it has a label", () => {
    const ed = makeEditor();
    let pos = -1;
    ed.state.doc.descendants((node, at) => {
      if (node.type.name === "figure") pos = at;
    });
    ed.commands.setNodeSelection(pos);
    expect(ed.state.selection.empty).toBe(false);
    expect(readSelection(ed)).toBeNull();
    expect(startComment(ed)).toBe(false);
  });

  it("has nothing to offer for a Read-mode range the page no longer shows", () => {
    const ed = makeEditor();
    ed.setEditable(false);
    ed.commands.setTextSelection({ from: 1, to: 7 });
    expect(ed.state.selection.empty).toBe(false);
    expect(readSelection(ed)).toBeNull();
    expect(startComment(ed)).toBe(false);
  });

  it("offers its actions for a Read-mode selection the page shows", () => {
    const ed = makeEditor();
    ed.setEditable(false);
    ed.commands.setTextSelection({ from: 1, to: 7 });
    const text = ed.view.dom.querySelector("p")!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 6);
    const selected = document.getSelection()!;
    selected.removeAllRanges();
    selected.addRange(range);
    expect(readSelection(ed)).not.toBeNull();
    expect(startComment(ed)).toBe(true);
  });

  it("offers its actions for selected words", () => {
    const ed = makeEditor();
    ed.commands.setTextSelection({ from: 1, to: 7 });
    expect(readSelection(ed)).toEqual({ from: 1, to: 7, canEdit: true });
  });
});
