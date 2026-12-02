import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { ContextMenuHost, openContextMenu } from "./ContextMenu";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const rows = (container: ParentNode = document) => [
  ...container.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'),
];

describe("context menu submenus", () => {
  let root: Root;
  let host: HTMLDivElement;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => root.render(<ContextMenuHost />));
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const colorMenu = () => {
    act(() =>
      openContextMenu(10, 10, "Canvas", [
        { label: "Edit", run: () => {} },
        {
          label: "Color",
          items: [
            { label: "Red", run: () => {} },
            { label: "Remove color", run: () => {} },
          ],
        },
      ]),
    );
    return rows().find((row) => row.textContent?.startsWith("Color"))!;
  };

  it("opens a submenu on hover and runs the choice", () => {
    let chosen = "";
    act(() =>
      openContextMenu(10, 10, "Canvas", [
        { label: "Edit", run: () => {} },
        {
          label: "Color",
          items: [
            { label: "Red", run: () => (chosen = "red") },
            { label: "Remove color", run: () => (chosen = "none") },
          ],
        },
      ]),
    );
    const color = rows().find((row) => row.textContent?.startsWith("Color"))!;
    act(() => color.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));

    const menus = document.querySelectorAll<HTMLElement>('[role="menu"]');
    expect(menus).toHaveLength(2);
    expect(menus[1]!.getAttribute("aria-label")).toBe("Color");

    const remove = rows(menus[1]).find((row) => row.textContent === "Remove color")!;
    act(() => remove.click());
    expect(chosen).toBe("none");
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(0);
  });

  it("opens from the keyboard and returns to the row on Escape", () => {
    const color = colorMenu();
    act(() => color.focus());
    act(() =>
      color.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true })),
    );
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(2);
    expect(document.activeElement?.textContent).toBe("Red");

    act(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
      ),
    );
    expect(document.querySelectorAll('[role="menu"]')).toHaveLength(1);
    expect(document.activeElement?.textContent).toContain("Color");
  });

  it("shows a swatch for each choice that names a color", () => {
    act(() =>
      openContextMenu(10, 10, "Canvas", [
        { label: "Red", swatch: "#ff0000", run: () => {} },
        { label: "Remove color", swatch: null, run: () => {} },
      ]),
    );
    const swatches = document.querySelectorAll<HTMLElement>(".menu-swatch");
    expect(swatches).toHaveLength(2);
    expect(swatches[1]!.classList.contains("is-empty")).toBe(true);
  });
});
