import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";

import { t } from "../lib/i18n";
import { WRITING_FONTS } from "../lib/settings";
import { ICONS } from "../editor/figure/icons";
import { useLocale } from "../state/language";

interface FontChoice {
  id: string;
  name: string;
  stack: string | null;
  group: "theme" | "bundled" | "system";
}

function fontName(font: { id: string; name: string }): string {
  if (font.id === "opendyslexic") return t("OpenDyslexic (dyslexia-friendly)");
  if (font.id === "atkinson") return t("Atkinson Hyperlegible (letters easy to tell apart)");
  return font.name;
}

function choices(): FontChoice[] {
  return [
    { id: "", name: t("The theme's own font"), stack: null, group: "theme" },
    ...WRITING_FONTS.map((font) => ({
      id: font.id,
      name: fontName(font),
      stack: font.stack,
      group: font.source,
    })),
  ];
}

export function FontSelect(props: {
  value: string;
  label: string;
  onChange: (id: string) => void;
}) {
  useLocale();
  const list = choices();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const current = list.find((font) => font.id === props.value) ?? list[0];
  const groups = [
    { id: "bundled", label: t("Comes with LoreCraft") },
    { id: "system", label: t("On this computer") },
  ] as const;

  useLayoutEffect(() => {
    const button = buttonRef.current;
    const popup = popupRef.current;
    if (!open || !button || !popup) return undefined;
    return autoUpdate(button, popup, () => {
      void computePosition(button, popup, {
        placement: "bottom-start",
        strategy: "fixed",
        middleware: [
          offset(4),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableHeight }) {
              popup.style.maxHeight = `${Math.max(120, availableHeight)}px`;
            },
          }),
        ],
      }).then(({ x, y }) => {
        popup.style.left = `${x}px`;
        popup.style.top = `${y}px`;
      });
    });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!popupRef.current?.contains(target) && !buttonRef.current?.contains(target))
        setOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    popupRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  const show = () => {
    setActive(
      Math.max(
        0,
        list.findIndex((font) => font.id === props.value),
      ),
    );
    setOpen(true);
  };

  const choose = (index: number) => {
    props.onChange(list[index]!.id);
    setOpen(false);
    buttonRef.current?.focus();
  };

  const move = (step: number) => setActive((i) => (i + step + list.length) % list.length);
  const optionId = (index: number) => `${listId}-${index}`;

  const option = (font: FontChoice, index: number) => (
    <button
      key={font.id || "theme"}
      id={optionId(index)}
      type="button"
      role="option"
      tabIndex={-1}
      aria-selected={index === active}
      className={`menu-item font-select-option${index === active ? " is-active" : ""}`}
      style={font.stack ? { fontFamily: font.stack } : undefined}
      onMouseEnter={() => setActive(index)}
      onClick={() => choose(index)}
    >
      <span className="truncate">{font.name}</span>
      {font.id === props.value && (
        <span className="font-select-check" aria-hidden="true">
          ✓
        </span>
      )}
    </button>
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="select font-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open ? optionId(active) : undefined}
        aria-label={props.label}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (open) move(e.key === "ArrowDown" ? 1 : -1);
            else show();
          } else if (e.key === "Home" && open) {
            e.preventDefault();
            setActive(0);
          } else if (e.key === "End" && open) {
            e.preventDefault();
            setActive(list.length - 1);
          } else if ((e.key === "Enter" || e.key === " ") && open) {
            e.preventDefault();
            choose(active);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "Tab") {
            setOpen(false);
          }
        }}
      >
        <span
          className="truncate"
          style={current!.stack ? { fontFamily: current!.stack } : undefined}
        >
          {current!.name}
        </span>
        <span
          aria-hidden="true"
          className="select-caret"
          dangerouslySetInnerHTML={{ __html: ICONS.caretDown }}
        />
      </button>
      {open &&
        createPortal(
          <div ref={popupRef} className="font-select-popup">
            <div id={listId} role="listbox" aria-label={props.label}>
              {list
                .map((font, index) => ({ font, index }))
                .filter(({ font }) => font.group === "theme")
                .map(({ font, index }) => option(font, index))}
              {groups.map((group) => (
                <Fragment key={group.id}>
                  <div role="presentation" className="font-select-group">
                    {group.label}
                  </div>
                  {list
                    .map((font, index) => ({ font, index }))
                    .filter(({ font }) => font.group === group.id)
                    .map(({ font, index }) => option(font, index))}
                </Fragment>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
