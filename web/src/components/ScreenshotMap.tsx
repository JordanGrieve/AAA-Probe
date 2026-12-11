// A whole screenshot with elements outlined on it: the Keyboard tab's tab stops (numbered) and
// the Narrow screen tab's elements past the window's edge. The outlines sit in percentages of the
// picture (lib/crop.ts, markerPlace), so they stay on their elements however wide it is drawn.
// They are decoration, hidden from assistive technology: the list beside the picture says the
// same in words, and the image's alt says so.
import type { ReactNode } from "react";
import { markerPlace, type Rect, type Size } from "@/lib/crop";

export interface ScreenshotMarker {
  key: string | number;
  box: Rect | null;
  /** A dashed outline: the element has a failure. */
  failed: boolean;
  /** Colours its number: red for a failure, orange for something to check, otherwise the accent. */
  state?: "failed" | "check" | undefined;
  /** Drawn at the outline's corner, for a numbered list. */
  number?: number;
}

/**
 * - "fit": drawn at the column's width (up to 44rem).
 * - "actual": drawn at the screenshot's own size, one image pixel per CSS pixel, so 320 pixels
 *   look like 320; put it in a scrolling region when it may be taller than the window.
 */
export type ScreenshotMapSize = "fit" | "actual";

export function ScreenshotMap({
  image,
  imageUrl,
  alt,
  markers,
  size = "fit",
  children,
}: {
  image: Size;
  imageUrl: string;
  alt: string;
  markers: readonly ScreenshotMarker[];
  size?: ScreenshotMapSize;
  /** More marks over the picture, before the outlines (the window's edge). */
  children?: ReactNode;
}) {
  return (
    <div
      className={size === "actual" ? "screenshot-map screenshot-map-actual" : "screenshot-map"}
      style={{
        aspectRatio: `${image.width} / ${image.height}`,
        ...(size === "actual" ? { width: `${image.width}px` } : {}),
      }}
    >
      {/* A plain img: the screenshot is a local file or object URL, with no optimiser to go through. */}
      <img className="screenshot-map-image" src={imageUrl} alt={alt} />
      <div aria-hidden="true">
        {children}
        {markers.map((marker) => {
          const place = markerPlace(marker.box, image);
          return place === null ? null : (
            <span
              key={marker.key}
              className={markerClass(marker)}
              style={{
                left: `${place.left}%`,
                top: `${place.top}%`,
                width: `${place.width}%`,
                height: `${place.height}%`,
              }}
            >
              {marker.number !== undefined && (
                <span className="screenshot-marker-number" data-state={marker.state}>
                  {marker.number}
                </span>
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** A marker's outline: dashed for a failure, dotted for something to check, so not by colour alone. */
function markerClass({ failed, state }: { failed: boolean; state?: "failed" | "check" | undefined }): string {
  if (failed) return "screenshot-marker screenshot-marker-failed";
  return state === "check" ? "screenshot-marker screenshot-marker-check" : "screenshot-marker";
}
