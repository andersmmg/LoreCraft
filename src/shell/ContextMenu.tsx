/**
 * The small menu for tabs and links, and what Ctrl+click, middle-click and right-click do on
 * any link to a page. One set of listeners on the window serves every link, so a screen only
 * needs to set `data-wiki-target`, as it already does for hover cards.
 */

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { create } from "zustand";

import { noteMiddleClick, watchMiddleClickPastes } from "./middleClickPaste";
import { useNav, type Route } from "../state/nav";
import { useTitles } from "../state/project";
import { t } from "../lib/i18n";

export interface ContextMenuItem {
  label: string;
  shortcut?: string;
  run?: () => void;
  items?: ContextMenuItem[];
  swatch?: string | null;
}

function MenuLabel({ item }: { item: ContextMenuItem }) {
  if (item.swatch === undefined) return <span>{item.label}</span>;
  return (
    <span className="menu-item-label">
      <span
        className={`menu-swatch${item.swatch === null ? " is-empty" : ""}`}
        style={item.swatch === null ? undefined : { background: item.swatch }}
        aria-hidden="true"
      />
      {item.label}
    </span>
  );
}

interface Open {
  x: number;
  y: number;
  label: string;
  items: ContextMenuItem[];
  /** Where keyboard focus goes back to. */
  returnTo: HTMLElement | null;
}

interface Submenu {
  index: number;
  label: string;
  items: ContextMenuItem[];
  anchorLeft: number;
  anchorRight: number;
  anchorTop: number;
  left: number;
  top: number;
  focus: boolean;
}

const useMenu = create<{ open: Open | null }>(() => ({ open: null }));

export function openContextMenu(x: number, y: number, label: string, items: ContextMenuItem[]) {
  useMenu.setState({
    open: { x, y, label, items, returnTo: document.activeElement as HTMLElement | null },
  });
}

function closeMenu() {
  const { open } = useMenu.getState();
  useMenu.setState({ open: null });
  open?.returnTo?.focus?.({ preventScroll: true });
}

function OpenMenu({ menu }: { menu: Open }) {
  const ref = useRef<HTMLDivElement>(null);
  const submenuRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });
  const [submenu, setSubmenu] = useState<Submenu | null>(null);

  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    // Keep the whole menu on screen.
    setPosition({
      left: Math.max(8, Math.min(menu.x, window.innerWidth - box.width - 8)),
      top: Math.max(8, Math.min(menu.y, window.innerHeight - box.height - 8)),
    });
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [menu]);

  useLayoutEffect(() => {
    const el = submenuRef.current;
    if (!submenu || !el) return;
    const box = el.getBoundingClientRect();
    let left = submenu.anchorRight - 2;
    if (left + box.width > window.innerWidth - 8) left = submenu.anchorLeft - box.width + 2;
    left = Math.max(8, left);
    const top = Math.max(8, Math.min(submenu.anchorTop, window.innerHeight - box.height - 8));
    if (left !== submenu.left || top !== submenu.top) {
      setSubmenu({ ...submenu, left, top });
      return;
    }
    if (submenu.focus) el.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [submenu]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!ref.current?.contains(target) && !submenuRef.current?.contains(target)) closeMenu();
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("blur", closeMenu);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("blur", closeMenu);
    };
  }, []);

  const rows = () => [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  const focusRow = (index: number) => rows()[index]?.focus();

  const showSubmenu = (index: number, row: HTMLElement, focus: boolean) => {
    const items = menu.items[index]?.items;
    if (!items?.length) return;
    const box = row.getBoundingClientRect();
    setSubmenu({
      index,
      label: menu.items[index]!.label,
      items,
      anchorLeft: box.left,
      anchorRight: box.right,
      anchorTop: box.top,
      left: box.right - 2,
      top: box.top,
      focus,
    });
  };

  const move = (list: HTMLElement[], step: number) => {
    const at = list.indexOf(document.activeElement as HTMLElement);
    list[(at + step + list.length) % list.length]?.focus();
  };

  return (
    <>
      <div
        ref={ref}
        className="menu-popup context-menu"
        role="menu"
        aria-label={menu.label}
        style={{ position: "fixed", left: position.left, top: position.top, right: "auto" }}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            if (submenu) {
              setSubmenu(null);
              focusRow(submenu.index);
            } else closeMenu();
          } else if (e.key === "ArrowRight") {
            const list = rows();
            const at = list.indexOf(document.activeElement as HTMLElement);
            const row = list[at];
            if (!row || !menu.items[at]?.items?.length) return;
            e.preventDefault();
            showSubmenu(at, row, true);
          } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            const list = rows();
            const at = list.indexOf(document.activeElement as HTMLElement);
            const next = (at + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
            const row = list[next];
            row?.focus();
            if (row && menu.items[next]?.items?.length) showSubmenu(next, row, false);
            else setSubmenu(null);
          }
        }}
      >
        {menu.items.map((item, index) => {
          const hasSubmenu = !!item.items?.length;
          return (
            <button
              // A history list can name one page twice.
              key={`${index}:${item.label}`}
              type="button"
              className={`menu-item${submenu?.index === index ? " is-open" : ""}`}
              role="menuitem"
              aria-haspopup={hasSubmenu ? "menu" : undefined}
              aria-expanded={hasSubmenu ? submenu?.index === index : undefined}
              onMouseEnter={(e) => {
                if (hasSubmenu) showSubmenu(index, e.currentTarget, false);
                else setSubmenu(null);
              }}
              onClick={(e) => {
                if (hasSubmenu) {
                  showSubmenu(index, e.currentTarget, true);
                  return;
                }
                closeMenu();
                item.run?.();
              }}
            >
              <MenuLabel item={item} />
              <span className="menu-side">
                {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
                {hasSubmenu && (
                  <span className="menu-submenu-arrow" aria-hidden="true">
                    ›
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      {submenu && (
        <div
          ref={submenuRef}
          className="menu-popup context-submenu"
          role="menu"
          aria-label={submenu.label}
          style={{ position: "fixed", left: submenu.left, top: submenu.top, right: "auto" }}
          onKeyDown={(e) => {
            if (e.key === "Escape" || e.key === "ArrowLeft") {
              e.preventDefault();
              e.stopPropagation();
              const index = submenu.index;
              setSubmenu(null);
              focusRow(index);
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const list = [
                ...(submenuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []),
              ];
              move(list, e.key === "ArrowDown" ? 1 : -1);
            }
          }}
        >
          {submenu.items.map((item, index) => (
            <button
              key={`${index}:${item.label}`}
              type="button"
              className="menu-item"
              role="menuitem"
              onClick={() => {
                closeMenu();
                item.run?.();
              }}
            >
              <MenuLabel item={item} />
              {item.shortcut && <span className="menu-shortcut">{item.shortcut}</span>}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function ContextMenuHost() {
  const open = useMenu((s) => s.open);
  return open ? <OpenMenu key={`${open.x},${open.y}`} menu={open} /> : null;
}

// ---- Links -----------------------------------------------------------------------------------

function routeForTarget(target: string): Route {
  const entry = useTitles.getState().resolve(target);
  return entry ? { view: "page", id: entry.id } : { view: "missing", title: target };
}

/** The same choices for a link to any screen, from its own context menu event. */
export function showRouteMenu(
  e: { clientX: number; clientY: number; currentTarget: Element },
  route: Route,
  label: string,
) {
  // The menu key reports no position, so it opens under the link.
  const box = e.currentTarget.getBoundingClientRect();
  const fromKeyboard = e.clientX === 0 && e.clientY === 0;
  const nav = useNav.getState;
  const items = [
    { label: t("Open"), run: () => nav().go(route) },
    { label: t("Open in new tab"), run: () => nav().openTab(route) },
    { label: t("Open beside"), run: () => nav().openBeside(route, { keepFocus: true }) },
  ];
  if (route.view === "page") {
    items.push({
      label: t("Family tree"),
      run: () => nav().go({ view: "familyTree", pageId: route.id }),
    });
  }
  openContextMenu(
    fromKeyboard ? box.left : e.clientX,
    fromKeyboard ? box.bottom : e.clientY,
    label,
    items,
  );
}

function linkAt(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>("[data-wiki-target]") : null;
}

function targetOf(link: HTMLElement | null): string | null {
  return link?.getAttribute("data-wiki-target") || null;
}

/** Puts middle-click and right-click on every page link. Call once at startup. */
export function startLinkActions() {
  watchMiddleClickPastes();
  // A middle-click would otherwise start the browser's scrolling mode first.
  window.addEventListener(
    "mousedown",
    (e) => {
      if (linkAt(e.target)) noteMiddleClick(e);
    },
    true,
  );
  window.addEventListener("auxclick", (e) => {
    const target = e.button === 1 ? targetOf(linkAt(e.target)) : null;
    if (!target) return;
    e.preventDefault();
    useNav.getState().openTab(routeForTarget(target));
  });
  // Ahead of whatever a screen does with an ordinary click on its links. Documents see to their
  // own links, because a click there also places the cursor.
  window.addEventListener(
    "click",
    (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.button !== 0) return;
      const link = linkAt(e.target);
      const target = targetOf(link);
      if (!target || link?.closest(".ProseMirror")) return;
      e.preventDefault();
      e.stopPropagation();
      useNav.getState().openTab(routeForTarget(target));
    },
    true,
  );
  window.addEventListener("contextmenu", (e) => {
    // The spelling menu or a screen's own menu came first. With text selected, the ordinary
    // menu for cut and copy is what is wanted.
    if (e.defaultPrevented) return;
    const link = linkAt(e.target);
    const target = targetOf(link);
    if (!link || !target || !window.getSelection()?.isCollapsed) return;
    e.preventDefault();
    showRouteMenu(
      { clientX: e.clientX, clientY: e.clientY, currentTarget: link },
      routeForTarget(target),
      t("Open {target}", { target }),
    );
  });
}
