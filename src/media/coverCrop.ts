import type { CSSProperties } from "react";

import type { CoverCrop } from "../lib/types";

export const DEFAULT_COVER_CROP: CoverCrop = { zoom: 1, x: 50, y: 50 };
export const MAX_COVER_ZOOM = 4;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function coverCropValue(crop?: CoverCrop | null): CoverCrop {
  return {
    zoom: clamp(Number(crop?.zoom) || 1, 1, MAX_COVER_ZOOM),
    x: clamp(Number.isFinite(crop?.x) ? Number(crop?.x) : 50, 0, 100),
    y: clamp(Number.isFinite(crop?.y) ? Number(crop?.y) : 50, 0, 100),
  };
}

export function coverCropRect(
  width: number,
  height: number,
  crop?: CoverCrop | null,
): { x: number; y: number; width: number; height: number } {
  const value = coverCropValue(crop);
  const boxWidth = 2 / 3;
  const scale = Math.max(boxWidth / width, 1 / height);
  const shownWidth = width * scale;
  const shownHeight = height * scale;
  const left = (value.x / 100) * (boxWidth - shownWidth);
  const top = (value.y / 100) * (1 - shownHeight);
  const originX = (value.x / 100) * shownWidth;
  const originY = (value.y / 100) * shownHeight;
  const startX = (originX + (0 - left - originX) / value.zoom) / scale;
  const endX = (originX + (boxWidth - left - originX) / value.zoom) / scale;
  const startY = (originY + (0 - top - originY) / value.zoom) / scale;
  const endY = (originY + (1 - top - originY) / value.zoom) / scale;
  const x = clamp(startX, 0, width);
  const y = clamp(startY, 0, height);
  return {
    x,
    y,
    width: Math.min(width - x, endX - startX),
    height: Math.min(height - y, endY - startY),
  };
}

export function coverCropDrag(
  crop: CoverCrop | null | undefined,
  frame: { width: number; height: number },
  picture: { width: number; height: number },
  dx: number,
  dy: number,
): CoverCrop {
  const value = coverCropValue(crop);
  if (picture.width <= 0 || picture.height <= 0 || frame.width <= 0 || frame.height <= 0)
    return value;
  const cover = Math.max(frame.width / picture.width, frame.height / picture.height);
  const spareX = picture.width * cover * value.zoom - frame.width;
  const spareY = picture.height * cover * value.zoom - frame.height;
  return {
    zoom: value.zoom,
    x: spareX > 0 ? clamp(value.x - (dx * 100) / spareX, 0, 100) : value.x,
    y: spareY > 0 ? clamp(value.y - (dy * 100) / spareY, 0, 100) : value.y,
  };
}

export function coverCropStyle(crop?: CoverCrop | null): CSSProperties {
  const value = coverCropValue(crop);
  return {
    objectPosition: `${value.x}% ${value.y}%`,
    transform: `scale(${value.zoom})`,
    transformOrigin: `${value.x}% ${value.y}%`,
  };
}
