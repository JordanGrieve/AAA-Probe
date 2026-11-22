// Where to crop the evidence screenshot for one finding, and where its outline goes.
// Everything is in the screenshot's CSS pixels (one image pixel per CSS pixel, per the schema).
// The component turns the result into percentages, so the crop scales with the page.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Crop {
  /** The part of the screenshot to show. */
  view: Rect;
  /** The element's box, clamped to the screenshot and to the view. */
  outline: Rect;
  /** True when part of the element's box lies outside the screenshot or below the view. */
  trimmed: boolean;
}

/** Space shown around the element, in CSS pixels. */
export const CROP_PADDING = 32;
/** A narrow element still gets enough around it to see where it is. */
export const CROP_MIN_WIDTH = 240;
/**
 * Wide elements (a line of text across the page) show their start only, so the crop isn't
 * scaled down until the text can't be read. The outline then runs off the crop's right edge.
 */
export const CROP_MAX_WIDTH = 720;
/** Tall elements show their top part only. */
export const CROP_MAX_HEIGHT = 400;
/** A small crop is shown enlarged up to this many times, so a small element can be seen. */
export const CROP_MAX_ZOOM = 3;
/** The width, in CSS pixels, a small crop is enlarged towards. */
export const CROP_SHOWN_WIDTH = 600;

/**
 * The crop for a box on an image, or null when the box is null or lies wholly outside the image.
 */
export function cropFor(box: Rect | null, image: Size): Crop | null {
  if (box === null || image.width <= 0 || image.height <= 0) {
    return null;
  }
  // Clamp the box to the image.
  const left = clamp(box.x, 0, image.width);
  const top = clamp(box.y, 0, image.height);
  const right = clamp(box.x + box.width, 0, image.width);
  const bottom = clamp(box.y + box.height, 0, image.height);
  if (right <= left || bottom <= top) {
    return null;
  }
  let trimmed = left !== box.x || top !== box.y || right !== box.x + box.width || bottom !== box.y + box.height;

  // Pad, then widen to the minimum width around the box's centre (or, for a box wider than the
  // most shown, start at its left edge, where text starts), then keep inside the image.
  const padded = right - left + 2 * CROP_PADDING;
  const wanted = Math.min(image.width, Math.max(Math.min(padded, CROP_MAX_WIDTH), CROP_MIN_WIDTH));
  let viewLeft = padded > CROP_MAX_WIDTH ? left - CROP_PADDING : (left + right) / 2 - wanted / 2;
  let viewRight = viewLeft + wanted;
  if (viewLeft < 0) {
    viewRight -= viewLeft;
    viewLeft = 0;
  }
  if (viewRight > image.width) {
    viewLeft -= viewRight - image.width;
    viewRight = image.width;
  }
  viewLeft = Math.max(0, viewLeft);

  const viewTop = Math.max(0, top - CROP_PADDING);
  let viewBottom = Math.min(image.height, bottom + CROP_PADDING);
  if (viewBottom - viewTop > CROP_MAX_HEIGHT) {
    viewBottom = viewTop + CROP_MAX_HEIGHT;
  }

  const outlineBottom = Math.min(bottom, viewBottom);
  const outlineRight = Math.min(right, viewRight);
  if (outlineBottom < bottom || outlineRight < right) {
    trimmed = true;
  }
  return {
    view: { x: viewLeft, y: viewTop, width: viewRight - viewLeft, height: viewBottom - viewTop },
    outline: { x: left, y: top, width: outlineRight - left, height: outlineBottom - top },
    trimmed,
  };
}

/** Percentages for CSS, relative to the crop frame. */
export interface CropLayout {
  /** The frame's aspect ratio, for `aspect-ratio`. */
  aspectRatio: string;
  /** The widest the frame is drawn, in CSS pixels: the view enlarged up to CROP_MAX_ZOOM times. */
  shownWidth: number;
  /** The whole screenshot, positioned so the view fills the frame. */
  image: { left: string; top: string; width: string; height: string };
  outline: { left: string; top: string; width: string; height: string };
}

export function cropLayout(crop: Crop, image: Size): CropLayout {
  const { view, outline } = crop;
  const zoom = Math.min(CROP_MAX_ZOOM, Math.max(1, CROP_SHOWN_WIDTH / view.width));
  return {
    aspectRatio: `${view.width} / ${view.height}`,
    shownWidth: Math.round(view.width * zoom),
    image: {
      left: percent(-view.x / view.width),
      top: percent(-view.y / view.height),
      width: percent(image.width / view.width),
      height: percent(image.height / view.height),
    },
    outline: {
      left: percent((outline.x - view.x) / view.width),
      top: percent((outline.y - view.y) / view.height),
      width: percent(outline.width / view.width),
      height: percent(outline.height / view.height),
    },
  };
}

function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(4)}%`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
