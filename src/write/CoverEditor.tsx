import { useEffect, useRef, useState } from "react";

import { addAsset, assetUrlNow } from "../lib/assets";
import { t } from "../lib/i18n";
import { errorMessage } from "../lib/rpc";
import type { CoverCrop } from "../lib/types";
import {
  DEFAULT_COVER_CROP,
  MAX_COVER_ZOOM,
  coverCropDrag,
  coverCropStyle,
  coverCropValue,
} from "../media/coverCrop";
import { showDialog } from "../shell/dialogs";
import { RangeInput } from "../shell/RangeInput";
import { useLocale } from "../state/language";

export interface CoverChoice {
  assetId: string | null;
  crop: CoverCrop | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function CoverPreview({
  assetId,
  crop,
  testId = "cover-image",
  onClick,
}: {
  assetId: string | null | undefined;
  crop: CoverCrop | null | undefined;
  testId?: string;
  onClick?: () => void;
}) {
  useLocale();
  const content = assetId ? (
    <>
      <img
        src={assetUrlNow(assetId)}
        alt={t("The book's cover")}
        draggable={false}
        style={coverCropStyle(crop)}
        data-testid={testId}
      />
      <span className="cover-preview-overlay">{t("Click to change")}</span>
    </>
  ) : (
    <span className="cover-preview-empty">
      <span>{t("No cover")}</span>
      <span>{t("Click to set")}</span>
    </span>
  );
  const className = `cover-preview${assetId ? "" : " is-empty"}${onClick ? " is-clickable" : ""}`;
  if (!onClick) return <div className={className}>{content}</div>;
  return (
    <button
      type="button"
      className={className}
      aria-label={assetId ? t("Change the cover picture") : t("Set a cover picture")}
      onClick={onClick}
    >
      {content}
    </button>
  );
}

function CoverEditor({
  initial,
  close,
}: {
  initial: CoverChoice;
  close: (value: CoverChoice | null) => void;
}) {
  useLocale();
  const [assetId, setAssetId] = useState(initial.assetId);
  const [crop, setCrop] = useState(initial.crop);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; crop: CoverCrop } | null>(null);
  const framing = coverCropValue(crop);
  const latest = useRef({ assetId, framing });
  latest.current = { assetId, framing };

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (e: WheelEvent) => {
      const current = latest.current;
      if (!current.assetId) return;
      e.preventDefault();
      const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
      const zoom = clamp(current.framing.zoom - (e.deltaY * unit) / 500, 1, MAX_COVER_ZOOM);
      if (zoom !== current.framing.zoom) setCrop({ ...current.framing, zoom });
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, []);

  const choose = (file: File) => {
    setBusy(true);
    setProblem(null);
    addAsset(file)
      .then(
        (id) => {
          setAssetId(id);
          setCrop(DEFAULT_COVER_CROP);
        },
        (error: unknown) => setProblem(errorMessage(error)),
      )
      .finally(() => setBusy(false));
  };

  return (
    <form
      className="cover-editor"
      onSubmit={(e) => {
        e.preventDefault();
        close({ assetId, crop: assetId ? coverCropValue(crop) : null });
      }}
    >
      <h2 id="dialog-title" className="dialog-title">
        {t("Cover picture")}
      </h2>
      <div className="cover-picture">
        <div
          ref={frameRef}
          className={`cover-picture-frame${assetId ? "" : " is-empty"}`}
          onPointerDown={(e) => {
            if (!assetId) return;
            drag.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, crop: framing };
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // Dragging still works
            }
            e.preventDefault();
          }}
          onPointerMove={(e) => {
            const start = drag.current;
            const frame = frameRef.current;
            const picture = frame?.querySelector("img");
            if (!start || start.pointer !== e.pointerId || !frame || !assetId) return;
            if (!picture?.naturalWidth || !picture.naturalHeight) return;
            setCrop(
              coverCropDrag(
                start.crop,
                { width: frame.clientWidth, height: frame.clientHeight },
                { width: picture.naturalWidth, height: picture.naturalHeight },
                e.clientX - start.x,
                e.clientY - start.y,
              ),
            );
          }}
          onPointerUp={(e) => {
            if (drag.current?.pointer !== e.pointerId) return;
            drag.current = null;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // It may never have been captured
            }
          }}
          onPointerCancel={() => {
            drag.current = null;
          }}
        >
          {assetId ? (
            <img
              src={assetUrlNow(assetId)}
              alt=""
              draggable={false}
              style={coverCropStyle(framing)}
              data-testid="cover-picture"
            />
          ) : (
            <span>{t("No picture")}</span>
          )}
        </div>
        <div className="cover-picture-tools">
          <div className="publishing-buttons">
            <button
              type="button"
              className="btn btn-sm"
              autoFocus
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              {assetId ? t("Replace picture…") : t("Choose picture…")}
            </button>
            {assetId && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setProblem(null);
                  setAssetId(null);
                  setCrop(null);
                }}
              >
                {t("Remove picture")}
              </button>
            )}
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            hidden
            data-testid="cover-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) choose(file);
            }}
          />
          {assetId && (
            <label className="field cover-picture-zoom">
              <span className="field-label">{t("Zoom")}</span>
              <RangeInput
                min={1}
                max={MAX_COVER_ZOOM}
                step={0.01}
                value={framing.zoom}
                defaultValue={DEFAULT_COVER_CROP.zoom}
                aria-label={t("Zoom")}
                onChange={(zoom) => setCrop({ ...framing, zoom })}
              />
            </label>
          )}
          {assetId && <p className="field-hint">{t("Drag to pan, scroll to zoom to adjust.")}</p>}
          {problem && <p className="field-error">{problem}</p>}
        </div>
      </div>
      <div className="dialog-actions">
        <button type="button" className="btn" onClick={() => close(null)}>
          {t("Cancel")}
        </button>
        <button type="submit" className="btn btn-primary">
          {t("Done")}
        </button>
      </div>
    </form>
  );
}

export function editCover(initial?: Partial<CoverChoice>): Promise<CoverChoice | null> {
  return showDialog<CoverChoice | null>(
    (close) => (
      <CoverEditor
        initial={{ assetId: initial?.assetId ?? null, crop: initial?.crop ?? null }}
        close={close}
      />
    ),
    null,
    { wide: false },
  );
}
