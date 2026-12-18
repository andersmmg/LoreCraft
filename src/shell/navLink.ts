/** Sidebar links: a left click navigates, middle click opens in new tab */

import type { MouseEvent } from "react";

import { noteMiddleClick } from "./middleClickPaste";
import { useNav, type Route } from "../state/nav";

export function sidebarLinkProps(route: Route, onClick?: () => void) {
  return {
    onMouseDown: noteMiddleClick,
    onClick: onClick ?? (() => useNav.getState().go(route)),
    onAuxClick: (e: MouseEvent<HTMLButtonElement>) => {
      if (e.button !== 1) return;
      e.preventDefault();
      useNav.getState().openTab(route);
    },
  };
}
