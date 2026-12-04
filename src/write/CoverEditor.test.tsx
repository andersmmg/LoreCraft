import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { DialogHost } from "../shell/dialogs";
import { CoverPreview, editCover, type CoverChoice } from "./CoverEditor";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

beforeAll(() => {
  (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {
    convertFileSrc: (path: string) => path,
  };
});

describe("CoverPreview", () => {
  it("frames the picture the way the shelf does", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<CoverPreview assetId="a1" crop={{ zoom: 1.6, x: 30, y: 65 }} />));
    const image = host.querySelector<HTMLImageElement>("img")!;
    expect(image.style.objectPosition).toBe("30% 65%");
    expect(image.style.transform).toBe("scale(1.6)");
    act(() => root.unmount());
    host.remove();
  });

  it("offers to set a missing cover and opens the editor when clicked", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let clicked = 0;
    act(() =>
      root.render(<CoverPreview assetId={null} crop={null} onClick={() => (clicked += 1)} />),
    );
    expect(host.textContent).toContain("No cover");
    expect(host.textContent).toContain("Click to set");
    act(() => host.querySelector("button")!.click());
    expect(clicked).toBe(1);
    act(() => root.unmount());
    host.remove();
  });

  it("invites a change over a set cover, and opens the editor when clicked", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    let clicked = 0;
    act(() =>
      root.render(
        <CoverPreview
          assetId="a1"
          crop={{ zoom: 1, x: 50, y: 50 }}
          onClick={() => (clicked += 1)}
        />,
      ),
    );
    expect(host.querySelector(".cover-preview-overlay")!.textContent).toBe("Click to change");
    act(() => host.querySelector("button")!.click());
    expect(clicked).toBe(1);
    act(() => root.unmount());
    host.remove();
  });
});

describe("editCover", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<DialogHost />));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const form = () => document.querySelector<HTMLFormElement>(".cover-editor")!;
  const frame = () => form().querySelector<HTMLElement>(".cover-picture-frame")!;
  const button = (label: string) =>
    [...form().querySelectorAll("button")].find((b) => b.textContent === label)!;

  function open(initial: Partial<CoverChoice> = {}): Promise<CoverChoice | null> {
    let result: Promise<CoverChoice | null> | undefined;
    act(() => {
      result = editCover(initial);
    });
    return result!;
  }

  function wheel(deltaY: number) {
    const event = new WheelEvent("wheel", { deltaY, bubbles: true, cancelable: true });
    act(() => frame().dispatchEvent(event));
    return event;
  }

  function done() {
    act(() => form().requestSubmit());
  }

  it("zooms as the wheel turns and gives back the framing", async () => {
    const result = open({ assetId: "a1", crop: { zoom: 1, x: 50, y: 50 } });
    expect(frame().querySelector("img")!.style.transform).toBe("scale(1)");

    expect(wheel(-200).defaultPrevented).toBe(true);
    expect(frame().querySelector("img")!.style.transform).toBe("scale(1.4)");

    done();
    await expect(result).resolves.toEqual({
      assetId: "a1",
      crop: { zoom: 1.4, x: 50, y: 50 },
    });
  });

  it("leaves the page scrolling alone when there is no picture", async () => {
    const result = open();
    expect(wheel(-200).defaultPrevented).toBe(false);
    act(() => button("Cancel").click());
    await expect(result).resolves.toBeNull();
  });

  it("removes the picture", async () => {
    const result = open({ assetId: "a1", crop: { zoom: 2, x: 20, y: 80 } });
    act(() => button("Remove picture").click());
    expect(frame().textContent).toContain("No picture");
    done();
    await expect(result).resolves.toEqual({ assetId: null, crop: null });
  });

  it("discards changes when cancelled", async () => {
    const result = open({ assetId: "a1", crop: { zoom: 1, x: 50, y: 50 } });
    act(() => wheel(-200));
    act(() => button("Cancel").click());
    await expect(result).resolves.toBeNull();
  });
});
