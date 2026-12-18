import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { hsvToHex } from "../lib/colors";
import { ColorPicker, ColorPopover, type ColorChoice } from "./ColorPicker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CHOICES: ColorChoice[] = [
  { value: "#ff0000", color: "#ff0000", label: "Red" },
  { value: "#00ff00", color: "#00ff00", label: "Green" },
];

function Harness() {
  const [color, setColor] = useState("#ff0000");
  return <ColorPicker value={color} choices={CHOICES} onChange={setColor} />;
}

describe("ColorPicker", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<Harness />));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const customButton = () =>
    host.querySelector<HTMLButtonElement>('button[aria-label="Custom color"]')!;
  const hexInput = () => host.querySelector<HTMLInputElement>("input")!;
  const popup = () => document.querySelector<HTMLElement>(".color-picker-popup");

  it("opens a popup with a color field and a hue slider", () => {
    expect(popup()).toBeNull();
    act(() => customButton().click());
    expect(popup()).not.toBeNull();
    expect(document.querySelector('[aria-label="Saturation and brightness"]')).not.toBeNull();
    expect(document.querySelector('[aria-label="Hue"]')).not.toBeNull();
    expect(customButton().getAttribute("aria-expanded")).toBe("true");
    expect(customButton().getAttribute("aria-controls")).toBe(popup()!.id);
  });

  it("closes the popup on an outside press or Escape", () => {
    act(() => customButton().click());
    act(() => {
      document.body.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
    expect(popup()).toBeNull();

    act(() => customButton().click());
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(popup()).toBeNull();
    expect(document.activeElement).toBe(customButton());
  });

  it("changes the color with the hue slider's arrow keys", () => {
    act(() => customButton().click());
    const hue = document.querySelector<HTMLElement>('[aria-label="Hue"]')!;
    act(() => {
      hue.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(hexInput().value).toBe(hsvToHex({ h: 1, s: 1, v: 1 }));
  });

  it("takes a typed hex color", () => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
    act(() => {
      setValue.call(hexInput(), "#3366cc");
      hexInput().dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(customButton().style.background).toBe("rgb(51, 102, 204)");
  });

  it("shows its fallback color when there is no value or choice", () => {
    act(() =>
      root.render(
        <ColorPicker value="" choices={[]} onChange={() => undefined} fallback="#1a1f25" />,
      ),
    );
    expect(customButton().style.background).toBe("rgb(26, 31, 37)");
  });

  it("keeps the color chosen in the popup when it closes", () => {
    act(() => customButton().click());
    const field = document.querySelector<HTMLElement>('[aria-label="Saturation and brightness"]')!;
    act(() => {
      field.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    const chosen = hexInput().value;
    expect(chosen).not.toBe("#ff0000");
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(popup()).toBeNull();
    expect(hexInput().value).toBe(chosen);
  });
});

function PopoverHarness(props: { onChange?: (hex: string) => void }) {
  const [open, setOpen] = useState(true);
  return open ? (
    <ColorPopover
      at={{ x: 20, y: 20 }}
      color="#3366cc"
      onChange={props.onChange ?? (() => undefined)}
      onClose={() => setOpen(false)}
    />
  ) : null;
}

describe("ColorPopover", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const popup = () => document.querySelector<HTMLElement>(".color-popover");

  it("opens on the color it is given", () => {
    act(() => root.render(<PopoverHarness />));
    expect(popup()).not.toBeNull();
    expect(document.querySelector<HTMLInputElement>(".color-picker-hex")!.value).toBe("#3366cc");
    const field = document.querySelector('[aria-label="Saturation and brightness"]')!;
    expect(field.getAttribute("aria-valuetext")).toBe("75%, 80%");
  });

  it("reports a picked color and closes on Escape", () => {
    const picked: string[] = [];
    act(() => root.render(<PopoverHarness onChange={(hex) => picked.push(hex)} />));
    const hue = document.querySelector<HTMLElement>('[aria-label="Hue"]')!;
    act(() =>
      hue.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
    expect(picked).toHaveLength(1);
    expect(picked[0]).toMatch(/^#[0-9a-f]{6}$/);

    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(popup()).toBeNull();
  });
});
