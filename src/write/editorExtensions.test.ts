import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { Selection, TextSelection } from "@tiptap/pm/state";

import { hemingwayMode } from "./editorExtensions";
import { documentExtensions } from "../editor/schema";

let editor: Editor | null = null;
let element: HTMLElement | null = null;

function makeEditor(text: string, on = true): Editor {
  element = document.createElement("div");
  document.body.append(element);
  editor = new Editor({
    element,
    extensions: [...documentExtensions(), hemingwayMode(() => on)],
    content: `<p>${text}</p>`,
  });
  return editor;
}

function keyHandled(editor: Editor, key: string, keys: KeyboardEventInit = {}): boolean {
  const event = new KeyboardEvent("keydown", { key, ...keys });
  return editor.view.someProp("handleKeyDown", (handle) => handle(editor.view, event)) === true;
}

afterEach(() => {
  editor?.destroy();
  editor = null;
  element?.remove();
  element = null;
});

describe("Hemingway mode", () => {
  it("pulls the caret back to the end of the text", () => {
    const editor = makeEditor("Only forward.");
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3)));
    expect(editor.state.selection.eq(Selection.atEnd(editor.state.doc))).toBe(true);
  });

  it("leaves the caret where it is when the mode is off", () => {
    const editor = makeEditor("Only forward.", false);
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 3)));
    expect(editor.state.selection.from).toBe(3);
  });

  it("refuses the keys that would go back, move the caret or select", () => {
    const editor = makeEditor("Only forward.");
    for (const key of ["Backspace", "Delete", "ArrowLeft", "ArrowUp", "Home", "PageDown"]) {
      expect(keyHandled(editor, key), key).toBe(true);
    }
    expect(keyHandled(editor, "a", { ctrlKey: true })).toBe(true);
    expect(keyHandled(editor, "z", { ctrlKey: true })).toBe(true);
  });
});
