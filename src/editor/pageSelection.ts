import type { Editor } from "@tiptap/core";

export function selectionOnPage(editor: Editor): boolean {
  if (editor.isEditable) return true;
  const dom = editor.view.dom;
  const selected = dom.ownerDocument.getSelection();
  if (!selected || selected.rangeCount === 0 || selected.isCollapsed) return false;
  return dom.contains(selected.anchorNode) && dom.contains(selected.focusNode);
}
