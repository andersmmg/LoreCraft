import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";

import { documentExtensions } from "./schema";
import { figureExtensions } from "./figure";
import { dropBlockSelection, readModeBlocks } from "./readModeBlocks";

Object.assign(window, {
  __TAURI_INTERNALS__: { convertFileSrc: (path: string) => path },
});

let editor: Editor | null = null;

const pageListDoc = {
  type: "doc",
  content: [
    { type: "pageList", attrs: { pageType: "character" } },
    { type: "paragraph", content: [{ type: "text", text: "After" }] },
  ],
};

const figureDoc = {
  type: "doc",
  content: [
    {
      type: "figure",
      attrs: { kind: "picture", align: "left", width: 35, description: "" },
      content: [
        { type: "image", attrs: { assetId: "asset-1", alt: "" } },
        { type: "figcaption", content: [{ type: "text", text: "The harbor at dawn" }] },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "After" }] },
  ],
};

function makeEditor(content: object, editable: boolean, figures = false): Editor {
  editor = new Editor({
    extensions: [
      ...documentExtensions(),
      ...(figures ? figureExtensions({ kind: "node", id: "test", title: "Test" }) : []),
      readModeBlocks,
    ],
    content,
    editable,
  });
  return editor;
}

function firstWords(ed: Editor, length = 2): { from: number; to: number } {
  let from = 0;
  ed.state.doc.descendants((node, pos) => {
    if (from > 0) return false;
    if (!node.isTextblock || node.content.size < length) return true;
    from = pos + 1;
    return false;
  });
  return { from, to: from + length };
}

function positionOf(ed: Editor, name: string): number {
  let pos = -1;
  ed.state.doc.descendants((node, at) => {
    if (node.type.name === name) pos = at;
  });
  return pos;
}

describe("selecting a block", () => {
  afterEach(() => {
    editor?.destroy();
    editor = null;
  });

  it("leaves a page list alone in Read mode", () => {
    const ed = makeEditor(pageListDoc, false);
    const words = firstWords(ed);
    ed.commands.setTextSelection(words);
    ed.commands.setNodeSelection(positionOf(ed, "pageList"));
    expect(ed.state.selection).not.toBeInstanceOf(NodeSelection);
    expect(ed.state.selection.from).toBe(words.from);
  });

  it("leaves a picture that opens the page alone in Read mode", () => {
    const ed = makeEditor(figureDoc, false, true);
    const words = firstWords(ed);
    ed.commands.setTextSelection(words);
    ed.commands.setNodeSelection(positionOf(ed, "image"));
    expect(ed.state.selection).not.toBeInstanceOf(NodeSelection);
    expect(ed.state.selection.from).toBe(words.from);
  });

  it("selects the block while the page is being edited", () => {
    const ed = makeEditor(pageListDoc, true);
    ed.commands.setNodeSelection(positionOf(ed, "pageList"));
    expect(ed.state.selection).toBeInstanceOf(NodeSelection);
  });

  it("moves the selection off the picture a page opens on", () => {
    const ed = makeEditor(figureDoc, false, true);
    expect(ed.state.selection).toBeInstanceOf(NodeSelection);
    dropBlockSelection(ed);
    expect(ed.state.selection).toBeInstanceOf(TextSelection);
    expect(ed.state.selection.$from.parent.isTextblock).toBe(true);
  });
});
