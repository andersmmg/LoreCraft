import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { autoUpdate, computePosition, flip, offset, shift, size } from "@floating-ui/dom";

import { cssColorToHex, hexToHsv, hsvToHex, normalizeHex, type HsvColor } from "../lib/colors";
import { t } from "../lib/i18n";

export interface ColorChoice {
  value: string;
  color: string;
  label: string;
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

export function ColorPicker(props: {
  value: string;
  choices: readonly ColorChoice[];
  onChange: (value: string) => void;
  label?: string;
  testId?: string;
  fallback?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const hexRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const custom = normalizeHex(props.value);
  const active = props.choices.find((choice) => choice.value === props.value);
  const [draft, setDraft] = useState(custom ?? "");
  const [problem, setProblem] = useState(false);
  const [open, setOpen] = useState(false);

  const chosen =
    custom ??
    cssColorToHex(active?.color ?? props.choices[0]?.color ?? props.fallback ?? "var(--accent)");

  useEffect(() => {
    if (document.activeElement !== hexRef.current) setDraft(custom ?? "");
  }, [custom]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (popupRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useLayoutEffect(() => {
    const trigger = triggerRef.current;
    const popup = popupRef.current;
    if (!open || !trigger || !popup) return undefined;
    return autoUpdate(trigger, popup, () => {
      void computePosition(trigger, popup, {
        placement: "bottom-start",
        strategy: "fixed",
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableHeight }) {
              popup.style.maxHeight = `${availableHeight}px`;
            },
          }),
        ],
      }).then(({ x, y }) => {
        popup.style.left = `${x}px`;
        popup.style.top = `${y}px`;
      });
    });
  }, [open]);

  const commit = (raw: string) => {
    const hex = normalizeHex(raw);
    if (!hex) {
      setProblem(raw.trim() !== "");
      return;
    }
    setProblem(false);
    setDraft(hex);
    if (hex !== props.value) props.onChange(hex);
  };

  const choose = (hex: string) => {
    setDraft(hex);
    setProblem(false);
    props.onChange(hex);
  };

  const popupHost = rootRef.current?.closest(".dialog-backdrop") ?? document.body;

  return (
    <div className="color-picker" data-testid={props.testId} ref={rootRef}>
      <div className="color-picker-presets" role="group" aria-label={props.label ?? t("Color")}>
        {props.choices.map((choice) => {
          const selected = choice.value === props.value;
          return (
            <button
              key={choice.value}
              type="button"
              className={`color-swatch${selected ? " is-active" : ""}`}
              style={{ background: choice.color }}
              aria-label={choice.label}
              aria-pressed={selected}
              title={choice.label}
              onClick={() => {
                setDraft(normalizeHex(choice.value) ?? "");
                setProblem(false);
                setOpen(false);
                props.onChange(choice.value);
              }}
            >
              {selected && (
                <span className="color-swatch-check" aria-hidden="true">
                  ✓
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="color-picker-custom">
        <button
          ref={triggerRef}
          type="button"
          className={`color-picker-trigger${custom && !active ? " is-active" : ""}`}
          style={{ background: chosen }}
          aria-label={t("Custom color")}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          title={t("Custom color")}
          onClick={() => setOpen(!open)}
        />
        <input
          ref={hexRef}
          className={`input color-picker-hex${problem ? " is-invalid" : ""}`}
          value={draft}
          placeholder="#3366cc"
          spellCheck={false}
          autoComplete="off"
          aria-label={t("Hex color, such as #3366cc")}
          aria-invalid={problem}
          onChange={(e) => {
            setDraft(e.target.value);
            setProblem(false);
            const hex = normalizeHex(e.target.value);
            if (hex) props.onChange(hex);
          }}
          onBlur={() => {
            if (draft.trim()) commit(draft);
            else setProblem(false);
          }}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            commit(draft);
          }}
        />
      </div>
      {open &&
        createPortal(
          <div
            ref={popupRef}
            id={panelId}
            className="color-picker-popup"
            role="dialog"
            aria-label={t("Custom color")}
            data-dialog-popup=""
          >
            <ColorPanel color={chosen} onChange={choose} />
          </div>,
          popupHost,
        )}
      {problem && <div className="field-error">{t("Use # and six hex digits.")}</div>}
    </div>
  );
}

// Full color panel
function ColorPanel(props: { color: string; onChange: (hex: string) => void }) {
  const [hsv, setHsv] = useState(() => hexToHsv(props.color));
  const fieldRef = useRef<HTMLDivElement>(null);
  const emitted = useRef(props.color);

  useEffect(() => fieldRef.current?.focus(), []);

  useEffect(() => {
    if (props.color === emitted.current) return;
    emitted.current = props.color;
    setHsv((current) => {
      const next = hexToHsv(props.color);
      return next.s === 0 || next.v === 0 ? { ...next, h: current.h } : next;
    });
  }, [props.color]);

  const apply = (next: HsvColor) => {
    setHsv(next);
    const hex = hsvToHex(next);
    emitted.current = hex;
    props.onChange(hex);
  };

  const pickField = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    apply({
      ...hsv,
      s: clamp01((e.clientX - rect.left) / rect.width),
      v: 1 - clamp01((e.clientY - rect.top) / rect.height),
    });
  };

  const pickHue = (e: ReactPointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    apply({ ...hsv, h: clamp01((e.clientX - rect.left) / rect.width) * 360 });
  };

  const fieldKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 0.1 : 0.01;
    let { s, v } = hsv;
    if (e.key === "ArrowLeft") s -= step;
    else if (e.key === "ArrowRight") s += step;
    else if (e.key === "ArrowUp") v += step;
    else if (e.key === "ArrowDown") v -= step;
    else return;
    e.preventDefault();
    apply({ ...hsv, s: clamp01(s), v: clamp01(v) });
  };

  const hueKeys = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 1;
    let h = hsv.h;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") h -= step;
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") h += step;
    else if (e.key === "Home") h = 0;
    else if (e.key === "End") h = 360;
    else return;
    e.preventDefault();
    apply({ ...hsv, h: Math.min(360, Math.max(0, h)) });
  };

  const fieldStyle: CSSProperties = {
    backgroundColor: `hsl(${hsv.h} 100% 50%)`,
    backgroundImage:
      "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
  };

  return (
    <div className="color-picker-panel">
      <div
        ref={fieldRef}
        className="color-field"
        style={fieldStyle}
        role="slider"
        tabIndex={0}
        aria-label={t("Saturation and brightness")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(hsv.s * 100)}
        aria-valuetext={`${Math.round(hsv.s * 100)}%, ${Math.round(hsv.v * 100)}%`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pickField(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) pickField(e);
        }}
        onKeyDown={fieldKeys}
      >
        <span
          className="color-field-thumb"
          style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
          aria-hidden="true"
        />
      </div>
      <div
        className="color-hue"
        role="slider"
        tabIndex={0}
        aria-label={t("Hue")}
        aria-valuemin={0}
        aria-valuemax={360}
        aria-valuenow={Math.round(hsv.h)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          pickHue(e);
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) pickHue(e);
        }}
        onKeyDown={hueKeys}
      >
        <span
          className="color-hue-thumb"
          style={{ left: `${(hsv.h / 360) * 100}%` }}
          aria-hidden="true"
        />
      </div>
    </div>
  );
}

// The picker panel alone
export function ColorPopover(props: {
  at: { x: number; y: number };
  color: string;
  onChange: (hex: string) => void;
  onClose: () => void;
}) {
  const { onClose } = props;
  const ref = useRef<HTMLDivElement>(null);
  const hexRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(props.color);
  const [problem, setProblem] = useState(false);

  useEffect(() => {
    if (document.activeElement !== hexRef.current) setDraft(props.color);
  }, [props.color]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onClose();
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const point = {
      getBoundingClientRect: () => ({
        x: props.at.x,
        y: props.at.y,
        left: props.at.x,
        top: props.at.y,
        right: props.at.x,
        bottom: props.at.y,
        width: 0,
        height: 0,
      }),
    };
    const place = () => {
      void computePosition(point, el, {
        placement: "bottom-start",
        strategy: "fixed",
        middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })],
      }).then(({ x, y }) => {
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
      });
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [props.at]);

  const commit = (raw: string) => {
    const hex = normalizeHex(raw);
    if (!hex) {
      setProblem(raw.trim() !== "");
      return;
    }
    setProblem(false);
    setDraft(hex);
    props.onChange(hex);
  };

  return createPortal(
    <div
      ref={ref}
      className="color-picker-popup color-popover"
      role="dialog"
      aria-label={t("Custom color")}
      data-dialog-popup=""
    >
      <ColorPanel color={props.color} onChange={props.onChange} />
      <input
        ref={hexRef}
        className={`input color-picker-hex${problem ? " is-invalid" : ""}`}
        value={draft}
        placeholder="#3366cc"
        spellCheck={false}
        autoComplete="off"
        aria-label={t("Hex color, such as #3366cc")}
        aria-invalid={problem}
        onChange={(e) => {
          setDraft(e.target.value);
          setProblem(false);
          const hex = normalizeHex(e.target.value);
          if (hex) props.onChange(hex);
        }}
        onBlur={() => {
          if (draft.trim()) commit(draft);
          else setProblem(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          commit(draft);
        }}
      />
      {problem && <div className="field-error">{t("Use # and six hex digits.")}</div>}
    </div>,
    document.body,
  );
}
