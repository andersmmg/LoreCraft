import type { Node as ProseNode } from "@tiptap/pm/model";

/** Stands in for anything inside a block that is not text to check. Never part of a word. */
export const MASK = "￼";

/** Marks whose text is not prose: code, and links that already name a page on purpose. */
const SKIPPED_MARKS = new Set(["code", "wikiLink"]);

/** Grammar reads sentences, so link words count; only code is left out */
const GRAMMAR_SKIPPED_MARKS = new Set(["code"]);

function assemble(block: ProseNode, skipped: ReadonlySet<string>): string {
  let text = "";
  block.forEach((child) => {
    if (child.isText && !child.marks.some((mark) => skipped.has(mark.type.name))) {
      text += child.text ?? "";
    } else {
      text += MASK.repeat(child.nodeSize);
    }
  });
  return text;
}

/**
 * A text block as a string where each character sits at its document position, relative
 * to the start of the block's content. This string is also the cache key for the block's
 * result, so identical paragraphs share one check.
 */
export function blockText(block: ProseNode): string {
  return assemble(block, SKIPPED_MARKS);
}

/** The same alignment, with link words kept so each sentence is read whole. */
export function grammarText(block: ProseNode): string {
  return assemble(block, GRAMMAR_SKIPPED_MARKS);
}
