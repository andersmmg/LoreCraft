import { Extension } from "@tiptap/core";
import type { Node as ProseNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

import { useSettings } from "../../state/settings";
import { automaticSuggestions, autocompleteDelay } from "../../lib/settings";
import { autocompleteApi, type TokenEvent } from "./api";
import { midSentence } from "./suggest";
import { pauseBeforeAsk } from "./timing";

const CONTEXT_CHARS = 400;
const PREFILL_MS = 250;
const LATENCY_WEIGHT = 0.4;

interface Suggestion {
  from: number;
  text: string;
}

type Meta = { show: Suggestion } | { clear: true };

const key = new PluginKey<Suggestion | null>("autocomplete");

const views = new WeakMap<EditorView, SuggestView>();

function ghost(suggestion: Suggestion): Decoration {
  const span = document.createElement("span");
  span.className = "autocomplete-ghost";
  span.textContent = suggestion.text;
  span.setAttribute("aria-hidden", "true");
  return Decoration.widget(suggestion.from, span, {
    side: 1,
    ignoreSelection: true,
    key: `suggestion:${suggestion.text}`,
  });
}

function proseBefore(view: EditorView, focused = true): string | null {
  const { state } = view;
  if (!view.editable || view.composing) return null;
  if (focused && !view.hasFocus()) return null;
  if (!state.selection.empty) return null;
  const { $from } = state.selection;
  const block = $from.parent;
  // No code or headings.
  if (!block.isTextblock || block.type.spec.code || block.type.name === "heading") return null;
  const start = Math.max(0, $from.pos - CONTEXT_CHARS);
  const text = state.doc.textBetween(start, $from.pos, "\n", "\n");
  return midSentence(text) ? text : null;
}

class SuggestView {
  private timer: number | undefined;
  private prefillTimer: number | undefined;
  private serial = 0;
  private call: { id: string; serial: number } | null = null;
  /** Typing during a call needs an answer after it. */
  private pending = false;
  private latency = 0;
  private stopped = false;
  private streaming: { id: string; doc: ProseNode; from: number } | null = null;
  private readonly session = Math.random().toString(36).slice(2, 8);
  private stops: (() => void)[] = [];

  constructor(private view: EditorView) {
    views.set(view, this);
    this.stops.push(
      useSettings.subscribe((state, previous) => {
        const editor = state.settings.editor;
        const before = previous.settings.editor;
        if (editor.autocomplete !== before.autocomplete) {
          this.cancel();
          clearSuggestion(this.view);
        }
      }),
    );
    void autocompleteApi
      .onToken((event) => this.show(event))
      .then((stop) => {
        if (this.stopped) stop();
        else this.stops.push(stop);
      })
      .catch(() => {});
  }

  update(view: EditorView, previous: EditorState) {
    this.view = view;
    if (!this.wanted()) {
      this.cancel();
      return;
    }
    const typed = view.state.doc !== previous.doc;
    const moved = !view.state.selection.eq(previous.selection);
    if (!typed && !moved) return;
    this.cancel();
    if (!typed) return;
    const text = proseBefore(view);
    if (text === null) return;
    this.schedule();
    this.prefillLater(text);
  }

  destroy() {
    this.stopped = true;
    views.delete(this.view);
    this.cancel();
    this.stops.forEach((stop) => stop());
  }

  dismiss() {
    this.cancel();
  }

  askNow(): boolean {
    const { view } = this;
    if (view.isDestroyed || !this.wanted()) return false;
    const text = proseBefore(view, false);
    if (text === null) return false;
    if (!key.getState(view.state) && (this.timer !== undefined || this.call)) return false;
    this.cancel();
    clearSuggestion(view);
    view.focus();
    void this.ask(++this.serial, text);
    return true;
  }

  private wanted(): boolean {
    return useSettings.getState().settings.editor.autocomplete;
  }

  private cancel() {
    window.clearTimeout(this.timer);
    window.clearTimeout(this.prefillTimer);
    this.timer = undefined;
    this.prefillTimer = undefined;
    this.serial += 1;
    this.streaming = null;
  }

  private schedule() {
    window.clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.wanted()) return;
    const delay = autocompleteDelay(useSettings.getState().settings.editor.autocompleteDelay);
    if (!automaticSuggestions(delay)) return;
    const serial = ++this.serial;
    this.timer = window.setTimeout(
      () => {
        this.timer = undefined;
        // Typing during a call is answered afterwards.
        if (this.call) this.pending = true;
        else this.start(serial);
      },
      pauseBeforeAsk(delay, this.latency),
    );
  }

  private start(serial: number) {
    const { view } = this;
    if (serial !== this.serial || view.isDestroyed || !this.wanted()) return;
    const text = proseBefore(view);
    if (text === null) return;
    void this.ask(serial, text);
  }

  private prefillLater(text: string) {
    if (!useSettings.getState().settings.editor.autocompletePrefill) return;
    window.clearTimeout(this.prefillTimer);
    this.prefillTimer = window.setTimeout(() => {
      if (!this.wanted()) return;
      void autocompleteApi.prefill(text).catch(() => {});
    }, PREFILL_MS);
  }

  private async ask(serial: number, text: string) {
    const { view } = this;
    if (serial !== this.serial || view.isDestroyed || !this.wanted()) return;
    const doc = view.state.doc;
    const from = view.state.selection.head;
    const id = `${this.session}:${serial}`;
    this.streaming = { id, doc, from };
    this.call = { id, serial };
    const started = performance.now();
    try {
      const { suggestion } = await autocompleteApi.suggest(text, id);
      const took = performance.now() - started;
      this.latency =
        this.latency === 0 ? took : this.latency + (took - this.latency) * LATENCY_WEIGHT;
      if (serial !== this.serial || view.isDestroyed || !this.wanted()) return;
      if (view.state.doc !== doc || !view.state.selection.empty) return;
      if (suggestion) this.draw(from, suggestion);
      else if (key.getState(view.state)?.from === from) clearSuggestion(view);
    } catch {
      // No model yet
    } finally {
      if (this.call?.id === id) {
        this.call = null;
        if (this.streaming?.id === id) this.streaming = null;
        if (this.pending) {
          this.pending = false;
          if (this.wanted()) this.schedule();
        }
      }
    }
  }

  private show(event: TokenEvent) {
    const streaming = this.streaming;
    if (!streaming || streaming.id !== event.id) return;
    const { view } = this;
    if (view.isDestroyed || !this.wanted()) return;
    const { state } = view;
    if (state.doc !== streaming.doc || !state.selection.empty) return;
    if (state.selection.head !== streaming.from) return;
    this.draw(streaming.from, event.text);
  }

  private draw(from: number, text: string) {
    const { view } = this;
    const shown = key.getState(view.state);
    if (shown?.from === from && shown.text === text) return;
    view.dispatch(
      view.state.tr
        .setMeta(key, { show: { from, text } } satisfies Meta)
        .setMeta("addToHistory", false),
    );
  }
}

export function suggestNow(view: EditorView): boolean {
  return views.get(view)?.askNow() ?? false;
}

function clearSuggestion(view: EditorView) {
  if (key.getState(view.state) === null) return;
  view.dispatch(view.state.tr.setMeta(key, { clear: true } satisfies Meta));
}

function accept(view: EditorView): boolean {
  const suggestion = key.getState(view.state);
  if (!view.editable || !suggestion || !view.state.selection.empty) return false;
  if (view.state.selection.head !== suggestion.from) return false;
  // No scrolling: the caret is where the writer is looking.
  view.dispatch(
    view.state.tr
      .insertText(suggestion.text, suggestion.from)
      .setMeta(key, { clear: true } satisfies Meta),
  );
  view.focus();
  return true;
}

function decorations(doc: ProseNode, suggestion: Suggestion | null): DecorationSet {
  return suggestion ? DecorationSet.create(doc, [ghost(suggestion)]) : DecorationSet.empty;
}

export const autocomplete = Extension.create({
  name: "autocomplete",
  priority: 1000,
  addProseMirrorPlugins() {
    return [
      new Plugin<Suggestion | null>({
        key,
        state: {
          init: () => null,
          apply: (tr, value) => {
            const meta = tr.getMeta(key) as Meta | undefined;
            if (meta) return "clear" in meta ? null : meta.show;
            if (tr.docChanged || tr.selectionSet) return null;
            return value;
          },
        },
        view: (view) => new SuggestView(view),
        props: {
          decorations: (state) => decorations(state.doc, key.getState(state) ?? null),
          handleKeyDown: (view, event) => {
            if (event.isComposing) return false;
            if (event.key === "Escape") views.get(view)?.dismiss();
            if (!key.getState(view.state)) return false;
            if (event.key === "Escape") {
              clearSuggestion(view);
              return true;
            }
            if (
              event.key === "Tab" &&
              !event.shiftKey &&
              !event.altKey &&
              !event.ctrlKey &&
              !event.metaKey
            ) {
              return accept(view);
            }
            return false;
          },
          handleDOMEvents: {
            blur: (view) => {
              clearSuggestion(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});
