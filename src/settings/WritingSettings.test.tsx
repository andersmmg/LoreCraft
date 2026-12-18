import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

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

  it("keeps only While you write after Next-word suggestions moved to AI", () => {
    const legends = [...host.querySelectorAll("legend")].map((legend) => legend.textContent);
    expect(legends).toEqual(["While you write"]);
    expect(host.textContent).toContain("Hemingway mode");
    expect(host.textContent).not.toContain("Next-word suggestions");
    expect(host.textContent).not.toContain("Suggest the next words while I write");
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
