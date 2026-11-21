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
export const CROP_PADDING = 48;
/** A narrow element still gets enough around it to see where it is. */
export const CROP_MIN_WIDTH = 360;
/** Tall elements show their top part only. */
export const CROP_MAX_HEIGHT = 480;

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

  // Pad, then widen to the minimum width around the box's centre, then keep inside the image.
  let viewLeft = left - CROP_PADDING;
  let viewRight = right + CROP_PADDING;
  const wanted = Math.min(image.width, Math.max(viewRight - viewLeft, CROP_MIN_WIDTH));
  const centre = (left + right) / 2;
  viewLeft = centre - wanted / 2;
  viewRight = centre + wanted / 2;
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
  if (outlineBottom < bottom) {
    trimmed = true;
  }
  return {
    view: { x: viewLeft, y: viewTop, width: viewRight - viewLeft, height: viewBottom - viewTop },
    outline: { x: left, y: top, width: right - left, height: outlineBottom - top },
    trimmed,
  };
}

/** Percentages for CSS, relative to the crop frame. */
export interface CropLayout {
  /** The frame's aspect ratio, for `aspect-ratio`. */
  aspectRatio: string;
  /** The whole screenshot, positioned so the view fills the frame. */
  image: { left: string; top: string; width: string; height: string };
  outline: { left: string; top: string; width: string; height: string };
}

export function cropLayout(crop: Crop, image: Size): CropLayout {
  const { view, outline } = crop;
  return {
    aspectRatio: `${view.width} / ${view.height}`,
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
