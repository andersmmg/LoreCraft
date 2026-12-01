import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";

import { Comments } from "../comments/extension";
import { documentExtensions } from "../schema";
import { readSelection } from "./SelectionMenu";

let editor: Editor | null = null;

function makeEditor(): Editor {
  editor = new Editor({
    extensions: [...documentExtensions(), Comments.configure({ canSave: () => true })],
    content: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Before" }] },
        { type: "pageList", attrs: { pageType: "character" } },
      ],
    },
  });
  return editor;
}

describe("the selection menu", () => {
  afterEach(() => {
    editor?.destroy();
    editor = null;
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

  it("offers its actions for selected words", () => {
    const ed = makeEditor();
    ed.commands.setTextSelection({ from: 1, to: 7 });
    expect(readSelection(ed)).toEqual({ from: 1, to: 7, canEdit: true });
  });
});
