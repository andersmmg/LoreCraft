import type { CoverCrop } from "../lib/types";
import { coverCropRect } from "./coverCrop";

const LARGEST_COVER_WIDTH = 1600;

export interface CroppedCover {
  blob: Blob;
  width: number;
  height: number;
}

interface Canvas {
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  toBlob: (type: string, quality?: number) => Promise<Blob | null>;
}

function createCanvas(width: number, height: number): Canvas | null {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    return { ctx, toBlob: (type, quality) => canvas.convertToBlob({ type, quality }) };
  }
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  return {
    ctx,
    toBlob: (type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality)),
  };
}

export async function cropCoverImage(
  blob: Blob,
  crop?: CoverCrop | null,
): Promise<CroppedCover | null> {
  if (typeof createImageBitmap === "undefined") return null;
  let source: ImageBitmap;
  try {
    source = await createImageBitmap(blob);
  } catch {
    return null;
  }
  try {
    const rect = coverCropRect(source.width, source.height, crop);
    const width = Math.max(1, Math.min(LARGEST_COVER_WIDTH, Math.round(rect.width)));
    const height = Math.max(1, Math.round((width * 3) / 2));
    const canvas = createCanvas(width, height);
    if (!canvas) return null;
    canvas.ctx.drawImage(source, rect.x, rect.y, rect.width, rect.height, 0, 0, width, height);
    const jpeg = blob.type === "image/jpeg";
    const made = await canvas.toBlob(jpeg ? "image/jpeg" : "image/png", jpeg ? 0.9 : undefined);
    return made ? { blob: made, width, height } : null;
  } catch {
    return null;
  } finally {
    source.close();
  }
}
