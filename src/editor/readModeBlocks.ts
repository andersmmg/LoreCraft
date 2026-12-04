import { Extension, type Editor } from "@tiptap/core";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";

export function dropBlockSelection(editor: Editor): void {
  if (editor.isDestroyed || editor.isEditable) return;
  const { doc, selection } = editor.state;
  if (!(selection instanceof NodeSelection)) return;
  let caret = 0;
  doc.descendants((node, pos) => {
    if (caret > 0) return false;
    if (!node.isTextblock) return true;
    caret = pos + 1;
    return false;
  });
  editor.commands.setTextSelection(TextSelection.create(doc, caret));
}

export const readModeBlocks = Extension.create({
  name: "readModeBlocks",
  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      new Plugin({
        // Refused outright to avoid recursion freeze issue
        filterTransaction(transaction) {
          if (editor.isEditable) return true;
          if (transaction.docChanged || !transaction.selectionSet) return true;
          return !(transaction.selection instanceof NodeSelection);
        },
      }),
    ];
  },
});
