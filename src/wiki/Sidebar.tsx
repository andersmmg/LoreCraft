/** The wiki's sidebar: navigation, activity, page tools, and project settings. */

import { useMemo, type ReactNode } from "react";

import { randomPage } from "./actions";
import { openNewPageDialog } from "./NewPageDialog";
import { openPageTypes } from "./PageTypesDialog";
import { openEraSettings } from "../extras/timeline/EraSettings";
import { closeProject } from "../shell/fileActions";
import { sidebarLinkProps } from "../shell/navLink";
import { usePageTypes } from "./pageTypes";
import { isBuiltInType, typeLabel, typePlural } from "./templates";
import { useOpenIdeaCount } from "../inbox/api";
import { ICONS } from "../editor/figure/icons";
import { useLocale } from "../state/language";
import { useNav, type Route } from "../state/nav";
import { useProject, useTitles } from "../state/project";
import { t } from "../lib/i18n";
import { refDragProps } from "../canvas/refDrag";
import type { LoreRef } from "../canvas/model";

function NavLink(props: {
  route: Route;
  children: ReactNode;
  active?: boolean;
  count?: number;
  dragRef?: LoreRef;
}) {
  const current = useNav((s) => s.route);
  const active = props.active ?? JSON.stringify(current) === JSON.stringify(props.route);
  return (
    <button
      type="button"
      className={`nav-link${active ? " is-active" : ""}`}
      aria-current={active ? "page" : undefined}
      {...sidebarLinkProps(props.route)}
      {...refDragProps(
        props.dragRef ??
          (props.route.view === "page" ? { kind: "page", id: props.route.id } : null),
      )}
    >
      {props.children}
      {props.count !== undefined && (
        <span className="wiki-nav-count"> {props.count.toLocaleString()}</span>
      )}
    </button>
  );
}

function NavAction({
  onClick,
  children,
  popup = false,
}: {
  onClick: () => void;
  children: ReactNode;
  popup?: boolean;
}) {
  return (
    <button type="button" className="nav-link" onClick={onClick}>
      {children}
      {popup && (
        <span
          className="nav-popup-icon"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: ICONS.popup }}
        />
      )}
    </button>
  );
}

export function WikiSidebar() {
  useLocale();
  const name = useProject((s) => s.status.name);
  const entries = useTitles((s) => s.entries);
  const openIdeas = useOpenIdeaCount();
  const homeId = entries.find((e) => e.pageType === "home")?.id;
  const types = usePageTypes((s) => s.types);
  const counts = useMemo(() => {
    const byType = new Map<string, number>();
    for (const entry of entries) byType.set(entry.pageType, (byType.get(entry.pageType) ?? 0) + 1);
    return byType;
  }, [entries]);
  // A deleted type, or one from an import, still has its pages.
  const otherTypes = [...counts.keys()]
    .filter((type) => type !== "home" && !types.some((t) => t.type === type))
    .sort();

  return (
    <>
      <div className="nav-title-row">
        <div className="nav-title">{name}</div>
      </div>
      <nav className="nav-section" aria-label={t("Browse")}>
        <div className="nav-heading">{t("Browse")}</div>
        <NavLink
          route={{ view: "home" }}
          dragRef={homeId ? { kind: "page", id: homeId } : undefined}
        >
          {t("Main page")}
        </NavLink>
        <NavLink route={{ view: "allPages" }}>{t("All pages")}</NavLink>
        <NavLink route={{ view: "categories" }}>{t("Categories")}</NavLink>
        <NavAction onClick={() => void randomPage()}>{t("Random page")}</NavAction>
        <NavAction onClick={() => void openNewPageDialog()} popup>
          {t("New page")}
        </NavAction>
      </nav>
      <nav className="nav-section" aria-label={t("Activity")}>
        <div className="nav-heading">{t("Activity")}</div>
        <NavLink route={{ view: "inbox" }} count={openIdeas}>
          {t("Inbox")}
        </NavLink>
        <NavLink route={{ view: "recent" }}>{t("Recent changes")}</NavLink>
        <NavLink route={{ view: "notes" }}>{t("Comments & to-dos")}</NavLink>
      </nav>
      <nav className="nav-section" aria-label={t("Page tools")}>
        <div className="nav-heading">{t("Page tools")}</div>
        <NavLink route={{ view: "wanted" }}>{t("Wanted pages")}</NavLink>
        <NavLink route={{ view: "orphans" }}>{t("Orphaned pages")}</NavLink>
        <NavLink route={{ view: "stubs" }}>{t("Short pages")}</NavLink>
        <NavLink route={{ view: "replace" }}>{t("Find & replace")}</NavLink>
        <NavLink route={{ view: "trash" }}>{t("Trash")}</NavLink>
      </nav>
      <nav className="nav-section" aria-label={t("Project")}>
        <div className="nav-heading">{t("Project")}</div>
        <NavLink route={{ view: "manageProject" }}>{t("Project settings")}</NavLink>
        <NavAction onClick={() => void openEraSettings()} popup>
          {t("Era settings")}
        </NavAction>
        <NavLink route={{ view: "media" }}>{t("Media library")}</NavLink>
        <details className="nav-collapsible">
          <summary className="nav-link nav-collapsible-toggle">
            {t("Page types")}
            <span
              className="nav-collapsible-icon nav-collapsible-icon-down"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: ICONS.caretDown }}
            />
            <span
              className="nav-collapsible-icon nav-collapsible-icon-up"
              aria-hidden="true"
              dangerouslySetInnerHTML={{ __html: ICONS.caretUp }}
            />
          </summary>
          <NavAction onClick={() => void openPageTypes()} popup>
            {t("Manage page types")}
          </NavAction>
          {types.map((template) => (
            <NavLink
              key={template.type}
              route={{ view: "allPages", pageType: template.type }}
              count={counts.get(template.type) ?? 0}
            >
              {isBuiltInType(template.type) ? typePlural(template.type) : template.plural}
            </NavLink>
          ))}
          {otherTypes.map((type) => (
            <NavLink
              key={type}
              route={{ view: "allPages", pageType: type }}
              count={counts.get(type)}
            >
              {typeLabel(type)}
            </NavLink>
          ))}
        </details>
      </nav>
      <nav className="nav-section" aria-label={t("App")}>
        <div className="nav-heading">{t("App")}</div>
        <NavLink route={{ view: "settings" }}>{t("App settings")}</NavLink>
        <NavAction onClick={() => void closeProject()}>{t("Close project")}</NavAction>
      </nav>
    </>
  );
}
