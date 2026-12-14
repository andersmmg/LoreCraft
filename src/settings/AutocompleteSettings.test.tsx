import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_SETTINGS } from "../lib/settings";
import { useSettings } from "../state/settings";
import { AutocompleteSettings } from "./AutocompleteSettings";

const api = vi.hoisted(() => ({
  status: vi.fn(),
  download: vi.fn(),
  cancelDownload: vi.fn(),
  removeModel: vi.fn(),
}));

vi.mock("../editor/autocomplete/api", () => ({ autocompleteApi: api }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const missing = {
  present: false,
  downloading: false,
  downloaded: 0,
  downloadTotal: 229_000_000,
  failed: null,
};

describe("AutocompleteSettings", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    api.status.mockReset();
    api.download.mockReset();
    api.cancelDownload.mockReset();
    api.removeModel.mockReset();
    useSettings.setState({
      settings: {
        ...DEFAULT_SETTINGS,
        editor: { ...DEFAULT_SETTINGS.editor, autocomplete: true },
      },
    });
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
  });

  const button = (text: string) =>
    [...host.querySelectorAll("button")].find((b) => b.textContent?.includes(text));
  const show = () => act(async () => root.render(<AutocompleteSettings />));

  it("asks for the download's progress while it runs, and Stop ends it", async () => {
    api.status.mockResolvedValue(missing);
    let finish!: (value: unknown) => void;
    api.download.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await show();

    act(() => button("Download the model")!.click());
    expect(button("Stop the download")).toBeDefined();

    api.status.mockResolvedValue({ ...missing, downloading: true, downloaded: 12_000_000 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(host.textContent).toContain("12 MB");
    expect(host.textContent).toContain("229 MB");

    api.cancelDownload.mockResolvedValue(missing);
    await act(async () => button("Stop the download")!.click());
    expect(api.cancelDownload).toHaveBeenCalled();

    api.status.mockResolvedValue(missing);
    await act(async () => {
      finish(missing);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(button("Download the model")).toBeDefined();
    const asked = api.status.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(api.status.mock.calls.length).toBe(asked);
  });

  it("removes the model once it is there", async () => {
    api.status.mockResolvedValue({ ...missing, present: true, downloaded: 229_000_000 });
    api.removeModel.mockResolvedValue(missing);
    await show();

    await act(async () => button("Remove the model")!.click());
    expect(api.removeModel).toHaveBeenCalled();
    expect(button("Download the model")).toBeDefined();
  });

  it("keeps an out-of-range delay at the slider's end, where only the shortcut asks", async () => {
    api.status.mockResolvedValue({ ...missing, present: true });
    useSettings.setState({
      settings: {
        ...DEFAULT_SETTINGS,
        editor: {
          ...DEFAULT_SETTINGS.editor,
          autocomplete: true,
          autocompleteDelay: 5000,
        },
      },
    });
    await show();

    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(slider.max).toBe("1500");
    expect(slider.value).toBe("1500");
    expect(host.textContent).toContain("Never by itself");
    expect(host.textContent).toContain("Ctrl+.");
  });

  it("names the pause while suggestions are automatic", async () => {
    api.status.mockResolvedValue({ ...missing, present: true });
    await show();

    expect(host.textContent).toContain("1000 ms");
    expect(host.textContent).toContain("Ctrl+.");
  });
});
