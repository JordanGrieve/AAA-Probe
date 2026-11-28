import type { Report } from "./report";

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
/** A flat crop is made at least this share of its width tall... */
export const CROP_MIN_HEIGHT_SHARE = 0.25;
/** ...up to this many CSS pixels: a band of the page around a line of text, not a thin strip. */
export const CROP_MIN_HEIGHT = 200;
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

  // Pad, then widen to the minimum width around the box's centre, then keep inside the image.
  // A wide box is shown whole (up to the page's width) and drawn smaller, rather than cut off:
  // the finding's own text and colours are written out beside it, so the crop only has to show
  // where on the page the element is.
  const padded = right - left + 2 * CROP_PADDING;
  const wanted = Math.min(image.width, Math.max(padded, CROP_MIN_WIDTH));
  let viewLeft = (left + right) / 2 - wanted / 2;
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

  let viewTop = Math.max(0, top - CROP_PADDING);
  let viewBottom = Math.min(image.height, bottom + CROP_PADDING);
  // A flat crop (a line of text across the page) is a thin strip that shows little of where it
  // is: make it at least a share of its width tall, up to CROP_MIN_HEIGHT, around the box's
  // middle and inside the image, so a band of the page shows above and below it.
  const minHeight = Math.min(image.height, CROP_MIN_HEIGHT, (viewRight - viewLeft) * CROP_MIN_HEIGHT_SHARE);
  if (viewBottom - viewTop < minHeight) {
    viewTop = (top + bottom) / 2 - minHeight / 2;
    viewBottom = viewTop + minHeight;
    if (viewTop < 0) {
      viewBottom -= viewTop;
      viewTop = 0;
    }
    if (viewBottom > image.height) {
      viewTop -= viewBottom - image.height;
      viewBottom = image.height;
    }
  }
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

/** Where a box sits on a screenshot, in percentages of the screenshot's width and height. */
export interface MarkerPlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Where an element's box sits on the whole screenshot (not a crop), as percentages of its width
 * and height, so a mark drawn there stays on the element however wide the picture is drawn: the
 * Keyboard tab's tab stops, the Narrow screen tab's elements (components/ScreenshotMap.tsx). The
 * box is cut at the screenshot's edges. Null when there is no box or it lies outside.
 */
export function markerPlace(box: Rect | null, image: Size | null): MarkerPlace | null {
  if (box === null || image === null || image.width <= 0 || image.height <= 0) return null;
  if (box.x >= image.width || box.y >= image.height || box.x + box.width <= 0 || box.y + box.height <= 0) return null;
  const left = Math.max(0, box.x);
  const top = Math.max(0, box.y);
  const right = Math.min(image.width, box.x + box.width);
  const bottom = Math.min(image.height, box.y + box.height);
  return {
    left: (left / image.width) * 100,
    top: (top / image.height) * 100,
    width: ((right - left) / image.width) * 100,
    height: ((bottom - top) / image.height) * 100,
  };
}

function percent(fraction: number): string {
  return `${(fraction * 100).toFixed(4)}%`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The screenshot a finding's box is on: the reflow check's own, taken 320 pixels wide, for its
 * findings, and the report's main screenshot for every other.
 */
export function shotFor(
  finding: { probe: string },
  report: Pick<Report, "evidence" | "reflow">,
  imageUrl: string | null,
  reflowImageUrl: string | null,
): { evidence: Report["evidence"]; imageUrl: string | null } {
  return finding.probe === "reflow"
    ? { evidence: report.reflow?.evidence ?? null, imageUrl: reflowImageUrl }
    : { evidence: report.evidence, imageUrl };
}
