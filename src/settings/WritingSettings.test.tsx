import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const autocomplete = vi.hoisted(() => ({
  status: vi.fn(async () => ({
    present: true,
    downloading: false,
    downloaded: 229_000_000,
    downloadTotal: 229_000_000,
    failed: null,
  })),
  download: vi.fn(),
  cancelDownload: vi.fn(),
  removeModel: vi.fn(),
}));

vi.mock("../editor/autocomplete/api", () => ({ autocompleteApi: autocomplete }));

import { DEFAULT_SETTINGS } from "../lib/settings";
import { useSettings } from "../state/settings";
import { WritingSettings } from "./index";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("WritingSettings", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(async () => {
    useSettings.setState({ settings: DEFAULT_SETTINGS });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root.render(<WritingSettings />);
      await Promise.resolve();
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  it("keeps only While you write and Next-word suggestions", () => {
    const legends = [...host.querySelectorAll("legend")].map((legend) => legend.textContent);
    expect(legends).toEqual(["While you write", "Next-word suggestions"]);
    expect(host.textContent).toContain("Hemingway mode");
    expect(host.textContent).toContain("Suggest the next words while I write");
    for (const moved of [
      "The manuscript page",
      "Writing font",
      "Line spacing",
      "Writing page width",
      "Paragraphs",
      "Preview",
      "Go back to the standard page",
    ]) {
      expect(host.textContent).not.toContain(moved);
    }
  });
});
