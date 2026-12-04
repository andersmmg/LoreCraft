import { describe, expect, it } from "vitest";

import {
  DEFAULT_COVER_CROP,
  MAX_COVER_ZOOM,
  coverCropDrag,
  coverCropRect,
  coverCropStyle,
  coverCropValue,
} from "./coverCrop";

describe("cover crops", () => {
  it("uses a centered, unzoomed picture when nothing is stored", () => {
    expect(coverCropValue(undefined)).toEqual(DEFAULT_COVER_CROP);
    expect(coverCropValue(null)).toEqual(DEFAULT_COVER_CROP);
    expect(coverCropValue({} as never)).toEqual(DEFAULT_COVER_CROP);
  });

  it("keeps a crop that makes sense", () => {
    expect(coverCropValue({ zoom: 2, x: 25, y: 75 })).toEqual({ zoom: 2, x: 25, y: 75 });
  });

  it("clamps a zoom or position outside the cover", () => {
    expect(coverCropValue({ zoom: 0, x: -10, y: 120 })).toEqual({ zoom: 1, x: 0, y: 100 });
    expect(coverCropValue({ zoom: MAX_COVER_ZOOM + 3, x: 50, y: 50 })).toEqual({
      zoom: MAX_COVER_ZOOM,
      x: 50,
      y: 50,
    });
  });

  it("finds that part in the picture's own pixels", () => {
    expect(coverCropRect(1000, 1500)).toEqual({ x: 0, y: 0, width: 1000, height: 1500 });
    const band = coverCropRect(3000, 1000, null);
    expect(band.width).toBeCloseTo(1000 * (2 / 3), 5);
    expect(band.height).toBeCloseTo(1000, 5);
    expect(band.x).toBeCloseTo((3000 - band.width) / 2, 5);
    expect(band.y).toBeCloseTo(0, 5);
    const zoomed = coverCropRect(3000, 1000, { zoom: 2, x: 50, y: 50 });
    expect(zoomed.width).toBeCloseTo(band.width / 2, 5);
    expect(zoomed.x).toBeCloseTo(band.x + band.width / 4, 5);
    expect(coverCropRect(3000, 1000, { zoom: 1, x: 0, y: 0 }).x).toBeCloseTo(0, 5);
  });

  it("moves the picture as far as the pointer, whatever its shape and zoom", () => {
    const frame = { width: 200, height: 300 };
    expect(
      coverCropDrag({ zoom: 1, x: 50, y: 50 }, frame, { width: 300, height: 300 }, 10, 15),
    ).toEqual({ zoom: 1, x: 40, y: 50 });
    expect(
      coverCropDrag({ zoom: 2, x: 50, y: 50 }, frame, { width: 300, height: 300 }, 10, 15),
    ).toEqual({ zoom: 2, x: 47.5, y: 45 });
    const exact = { width: 1000, height: 1500 };
    expect(coverCropDrag({ zoom: 1, x: 50, y: 50 }, frame, exact, 10, 15)).toEqual({
      zoom: 1,
      x: 50,
      y: 50,
    });
    expect(coverCropDrag({ zoom: 2, x: 50, y: 50 }, frame, exact, 10, 15)).toEqual({
      zoom: 2,
      x: 45,
      y: 45,
    });
  });

  it("moves the framed part of the picture by the drag", () => {
    const frame = { width: 200, height: 300 };
    const picture = { width: 300, height: 300 };
    const crop = { zoom: 2, x: 50, y: 50 };
    const before = coverCropRect(picture.width, picture.height, crop);
    const after = coverCropRect(
      picture.width,
      picture.height,
      coverCropDrag(crop, frame, picture, 12, 9),
    );
    expect(after.x - before.x).toBeCloseTo(-6, 5);
    expect(after.y - before.y).toBeCloseTo(-4.5, 5);
  });

  it("keeps a dragged picture inside its framing", () => {
    const frame = { width: 200, height: 300 };
    const picture = { width: 400, height: 400 };
    expect(coverCropDrag({ zoom: 2, x: 50, y: 50 }, frame, picture, 5000, 5000)).toEqual({
      zoom: 2,
      x: 0,
      y: 0,
    });
    expect(coverCropDrag({ zoom: 2, x: 50, y: 50 }, frame, picture, -5000, -5000)).toEqual({
      zoom: 2,
      x: 100,
      y: 100,
    });
    expect(
      coverCropDrag({ zoom: 2, x: 50, y: 50 }, frame, { width: 0, height: 0 }, 10, 10),
    ).toEqual({ zoom: 2, x: 50, y: 50 });
  });

  it("shows the chosen part and zooms around it", () => {
    expect(coverCropStyle({ zoom: 2, x: 25, y: 75 })).toEqual({
      objectPosition: "25% 75%",
      transform: "scale(2)",
      transformOrigin: "25% 75%",
    });
  });
});
