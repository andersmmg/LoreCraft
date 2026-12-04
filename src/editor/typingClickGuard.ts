import { Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

import { useSettings } from "../state/settings";

let lastKeystrokeAt = Number.NEGATIVE_INFINITY;

export function isTypingClick(at: number, lastKeystroke: number, delayMs: number): boolean {
  return delayMs > 0 && at - lastKeystroke < delayMs;
}

export function ignoreClickAfterTyping(event: MouseEvent): boolean {
  if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey) return false;
  const delay = useSettings.getState().settings.editor.clickDelay;
  if (!isTypingClick(performance.now(), lastKeystrokeAt, delay)) return false;
  event.preventDefault();
  return true;
}

export const typingClickGuard = Extension.create({
  name: "typingClickGuard",
  addProseMirrorPlugins: () => [
    new Plugin({
      props: {
        handleDOMEvents: {
          keydown: () => {
            lastKeystrokeAt = performance.now();
            return false;
          },
          mousedown: (_view, event) => ignoreClickAfterTyping(event),
        },
      },
    }),
  ],
});
