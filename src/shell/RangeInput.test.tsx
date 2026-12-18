import { act, type MouseEvent as ReactMouseEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RangeInput } from "./RangeInput";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("RangeInput", () => {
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

  const show = (
    value: number,
    defaultValue: number,
    onChange = vi.fn(),
    onContextMenu?: (event: ReactMouseEvent<HTMLInputElement>) => void,
  ) => {
    act(() =>
      root.render(
        <RangeInput
          min={0}
          max={10}
          step={1}
          value={value}
          defaultValue={defaultValue}
          aria-label="Test slider"
          onChange={onChange}
          onContextMenu={onContextMenu}
        />,
      ),
    );
    return host.querySelector<HTMLInputElement>('input[type="range"]')!;
  };

  it("resets to the default on right-click and keeps the slider unfocused", () => {
    const onChange = vi.fn();
    const slider = show(7, 3, onChange);
    expect(document.activeElement).not.toBe(slider);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => slider.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(true);
    expect(onChange).toHaveBeenCalledWith(3);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("calls the caller's context menu handler and skips a second change at the default", () => {
    const onChange = vi.fn();
    const onContextMenu = vi.fn();
    const slider = show(3, 3, onChange, onContextMenu);

    const event = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
    act(() => slider.dispatchEvent(event));

    expect(event.defaultPrevented).toBe(true);
    expect(onContextMenu).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("passes value changes from the slider and keyboard through", async () => {
    const onChange = vi.fn();
    const slider = show(5, 3, onChange);
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;

    await act(async () => {
      setValue.call(slider, "8");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(8);

    await act(async () => {
      slider.focus();
      setValue.call(slider, "7");
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith(7);
  });
});
