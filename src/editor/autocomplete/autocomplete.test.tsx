import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Editor } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RichEditor } from "../RichEditor";
import { suggestNow } from "./plugin";
import { AUTOCOMPLETE_DELAY, DEFAULT_SETTINGS } from "../../lib/settings";
import { useSettings } from "../../state/settings";
import type { PmNode } from "../../lib/types";

const { suggest, prefill, onToken } = vi.hoisted(() => ({
  suggest: vi.fn(),
  prefill: vi.fn(),
  onToken: vi.fn(),
}));
vi.mock("./api", () => ({ autocompleteApi: { suggest, prefill, onToken } }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const doc: PmNode = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "The dark" }] }],
};

async function show(delay = DEFAULT_SETTINGS.editor.autocompleteDelay, readAhead = false) {
  useSettings.setState({
    settings: {
      ...DEFAULT_SETTINGS,
      editor: {
        ...DEFAULT_SETTINGS.editor,
        autocomplete: true,
        autocompleteDelay: delay,
        autocompletePrefill: readAhead,
      },
    },
  });
  let ready: Editor | null = null;
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() =>
    root.render(
      <RichEditor
        docKey="node:auto"
        content={doc}
        editable
        source={{ kind: "node", id: "auto", title: "Auto" }}
        onReady={(editor) => {
          ready = editor;
        }}
      />,
    ),
  );
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  return {
    host,
    get editor() {
      return ready!;
    },
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

/** jsdom has no layout */
function caretToEnd(editor: Editor) {
  const end = editor.state.doc.content.size - 1;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, end)));
  editor.view.dom.focus();
}

function type(editor: Editor, text: string) {
  const at = editor.state.selection.head;
  editor.view.dispatch(editor.state.tr.insertText(text, at));
}

describe("next-word suggestions", () => {
  beforeEach(() => {
    onToken.mockResolvedValue(() => {});
    prefill.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
    suggest.mockReset();
    prefill.mockReset();
    onToken.mockReset();
  });

  it("offers a suggestion after a pause, and Tab takes it", async () => {
    suggest.mockResolvedValue({ suggestion: " night" });
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();

    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });

    expect(editor.getText()).toBe("The dark for");
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");
    expect(suggest).toHaveBeenCalledWith("The dark for", expect.any(String));

    act(() => {
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
    });
    expect(editor.getText()).toBe("The dark for night");
    expect(view.host.querySelector(".autocomplete-ghost")).toBeNull();
    view.unmount();
  });

  it("shows the first piece before the rest is ready", async () => {
    let finish!: (value: { suggestion: string | null }) => void;
    suggest.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    const [text, id] = suggest.mock.calls[0] as [string, string];
    expect(text).toBe("The dark for");

    const handler = onToken.mock.calls.at(-1)![0] as (event: { id: string; text: string }) => void;
    act(() => handler({ id, text: " night" }));
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");

    await act(async () => {
      finish({ suggestion: " night" });
    });
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");
    expect(editor.getText()).toBe("The dark for");
    view.unmount();
  });

  it("does not bring back a suggestion dropped mid-stream", async () => {
    let finish!: (value: { suggestion: string | null }) => void;
    suggest.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    const id = (suggest.mock.calls[0] as [string, string] | undefined)?.[1] ?? "";
    const handler = onToken.mock.calls.at(-1)![0] as (event: { id: string; text: string }) => void;
    act(() => handler({ id, text: " night" }));
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");

    act(() => {
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(view.host.querySelector(".autocomplete-ghost")).toBeNull();

    act(() => handler({ id, text: " nightfall" }));
    expect(view.host.querySelector(".autocomplete-ghost")).toBeNull();
    await act(async () => {
      finish({ suggestion: " nightfall" });
    });
    expect(view.host.querySelector(".autocomplete-ghost")).toBeNull();
    view.unmount();
  });

  it("reads ahead while typing when that is on", async () => {
    suggest.mockResolvedValue({ suggestion: " night" });
    const view = await show(1000, true);
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(249);
    });
    expect(prefill).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(prefill).toHaveBeenCalledWith("The dark for");
    expect(suggest).not.toHaveBeenCalled();
    view.unmount();
  });

  it("waits the delay the writer chose", async () => {
    suggest.mockResolvedValue({ suggestion: " night" });
    const view = await show(300);
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(suggest).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(suggest).toHaveBeenCalledWith("The dark for", expect.any(String));
    view.unmount();
  });

  it("finishes a word the caret is inside without a space in front of it", async () => {
    suggest.mockResolvedValue({ suggestion: "ff" });
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " cli");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(suggest).toHaveBeenCalledWith("The dark cli", expect.any(String));
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe("ff");

    act(() => {
      editor.view.dom.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
      );
    });
    expect(editor.getText()).toBe("The dark cliff");
    view.unmount();
  });

  it("keeps automatic suggestions off at the end of the slider, and asks when told", async () => {
    suggest.mockResolvedValue({ suggestion: " night" });
    const view = await show(AUTOCOMPLETE_DELAY.max);
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(AUTOCOMPLETE_DELAY.max);
    });
    expect(suggest).not.toHaveBeenCalled();

    act(() => {
      expect(suggestNow(editor.view)).toBe(true);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(suggest).toHaveBeenCalledWith("The dark for", expect.any(String));
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");
    view.unmount();
  });

  it("leaves a suggestion on its way alone when it is asked for again", async () => {
    suggest.mockReturnValue(new Promise(() => {}));
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(suggest).toHaveBeenCalledTimes(1);

    act(() => {
      expect(suggestNow(editor.view)).toBe(false);
    });
    expect(suggest).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("drops a suggestion already written, and writes a new one", async () => {
    suggest.mockResolvedValue({ suggestion: " night" });
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, " for");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" night");

    suggest.mockResolvedValue({ suggestion: " morning" });
    let again!: boolean;
    act(() => {
      again = suggestNow(editor.view);
    });
    expect(again).toBe(true);
    expect(view.host.querySelector(".autocomplete-ghost")).toBeNull();
    await act(async () => {
      await Promise.resolve();
    });
    expect(suggest).toHaveBeenCalledTimes(2);
    expect(view.host.querySelector(".autocomplete-ghost")?.textContent).toBe(" morning");
    expect(editor.getText()).toBe("The dark for");
    view.unmount();
  });

  it("asks for nothing once a sentence has ended", async () => {
    const view = await show();
    const editor = view.editor;
    vi.useFakeTimers();
    act(() => {
      caretToEnd(editor);
      type(editor, ".");
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(suggest).not.toHaveBeenCalled();
    view.unmount();
  });
});
