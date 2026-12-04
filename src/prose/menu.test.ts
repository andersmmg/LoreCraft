import { getSchema } from "@tiptap/core";
import { EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { documentExtensions } from "../editor/schema";
import type { ProseMatch } from "./analyze";
import { useIgnored } from "./ignored";
import { closeProseMenu, openProseMenu } from "./menu";
import { useProse } from "./store";

const view = { isDestroyed: true, focus: () => {} } as unknown as EditorView;
const schema = getSchema(documentExtensions());

function paragraphView(value: string) {
  let state = EditorState.create({
    schema,
    doc: schema.nodeFromJSON({
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
    }),
  });
  const editor = {
    get isDestroyed() {
      return false;
    },
    get state() {
      return state;
    },
    dispatch: (tr: Transaction) => {
      state = state.apply(tr);
    },
    focus: () => {},
  } as unknown as EditorView;
  return { editor, text: () => state.doc.textContent };
}

function mark(check: ProseMatch["check"], text: string, from: number): ProseMatch {
  return { check, from, to: from + text.length, text };
}

function labels(): (string | null)[] {
  return [...document.querySelectorAll(".prose-menu-check")].map((element) => element.textContent);
}

function menuItem(name: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>(".prose-menu .menu-item")].find(
    (button) => button.textContent === name,
  );
}

beforeEach(() => {
  useIgnored.setState({ keys: [] });
});

afterEach(() => closeProseMenu());

describe("the menu on a prose mark", () => {
  it("names each mark once, the phrase covering the word first", () => {
    openProseMenu(
      view,
      {
        text: "was stabbed",
        matches: [mark("repeated", "stabbed", 5), mark("passive", "was stabbed", 1)],
      },
      10,
      10,
    );
    expect(labels()).toEqual(["Passive-looking phrases", "Repeated close together"]);
    expect(document.querySelector(".prose-menu-hint")?.textContent).toBe(
      "Name the one doing the action, if that reads better.",
    );
  });

  it("ignores the marks there for the session", () => {
    openProseMenu(view, { text: "slowly", matches: [mark("adverb", "slowly", 1)] }, 10, 10);
    menuItem("Ignore in this session")?.click();
    expect(useIgnored.getState().keys).toHaveLength(1);
    expect(document.querySelector(".prose-menu")).toBeNull();
  });

  it("fixes doubled words by leaving one of the run", () => {
    const { editor, text } = paragraphView("He said the the the door.");
    openProseMenu(editor, { text: "the the", matches: [mark("doubled", "the the", 9)] }, 10, 10);
    menuItem("Keep one “the”")?.click();
    expect(text()).toBe("He said the door.");
    expect(document.querySelector(".prose-menu")).toBeNull();
  });

  it("turns a check there off, as its box in the panel does", () => {
    useProse.setState({ enabled: { ...useProse.getState().enabled, passive: true } });
    openProseMenu(
      view,
      { text: "was stabbed", matches: [mark("passive", "was stabbed", 1)] },
      10,
      10,
    );
    menuItem("Turn off “Passive-looking phrases”")?.click();
    expect(useProse.getState().enabled.passive).toBe(false);
    expect(document.querySelector(".prose-menu")).toBeNull();
  });
});
