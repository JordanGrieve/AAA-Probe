"use client";

// A sample of the page's own text in one colour on one background. Drawn on a canvas, so it is
// a picture of the colours rather than page text: the "now" sample is low contrast on purpose,
// and as real text it would be a contrast failure in the viewer itself. Its title, ratio and
// colours are always written out beside it, so the picture is never the only signal.
import { useEffect, useRef } from "react";
import { colourWords } from "@/lib/words";

export const SWATCH_WIDTH = 248;
export const SWATCH_HEIGHT = 72;
/** The solid square of ink at the left: tests read its centre pixel. */
export const SWATCH_CHIP = { x: 12, y: 20, size: 32 };
/** The small form, for the dashboard's fix cards: the chip only, with "Aa". */
export const SWATCH_SMALL = 40;
/** The tile form, for the landing page: a larger "Aa", with the label written under it. */
export const SWATCH_TILE = 88;

/** Text is drawn at the page's own size, within these bounds, so a sample fits its box. */
const MIN_FONT = 14;
const MAX_FONT = 30;

export interface SwatchProps {
  ink: string;
  ground: string;
  /** "Now" or "AAA fix". */
  title: string;
  /** The ratio measured in the page, as "6.10:1", or null. */
  ratio: string | null;
  /** The page's own text, drawn in the sample (cut to fit). */
  text: string;
  fontSizePx?: number;
  fontWeight?: number;
  /**
   * "small": a 40px tile with "Aa", for the fix cards; the label is then only for screen readers.
   * "tile": a larger "Aa" tile with the label under it, for the landing page.
   */
  size?: "normal" | "small" | "tile";
}

export function Swatch({
  ink,
  ground,
  title,
  ratio,
  text,
  fontSizePx = 18,
  fontWeight = 400,
  size = "normal",
}: SwatchProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const small = size === "small";
  const tile = size === "tile";
  const width = small ? SWATCH_SMALL : tile ? SWATCH_TILE : SWATCH_WIDTH;
  const height = small ? SWATCH_SMALL : tile ? SWATCH_TILE : SWATCH_HEIGHT;

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (element == null || context == null) return;
    const scale = window.devicePixelRatio || 1;
    element.width = Math.round(width * scale);
    element.height = Math.round(height * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = ground;
    context.fillRect(0, 0, width, height);
    context.fillStyle = ink;
    context.textBaseline = "middle";
    const family = getComputedStyle(element).fontFamily || "system-ui, sans-serif";
    if (small || tile) {
      context.font = `700 ${tile ? 34 : 17}px ${family}`;
      context.textAlign = "center";
      context.fillText("Aa", width / 2, height / 2 + 1);
      return;
    }
    context.fillRect(SWATCH_CHIP.x, SWATCH_CHIP.y, SWATCH_CHIP.size, SWATCH_CHIP.size);
    const px = Math.min(MAX_FONT, Math.max(MIN_FONT, fontSizePx));
    context.font = `${fontWeight} ${px}px ${family}`;
    const left = SWATCH_CHIP.x * 2 + SWATCH_CHIP.size;
    context.fillText(fitText(context, text, width - left - 10), left, height / 2 + 1);
  }, [ink, ground, text, fontSizePx, fontWeight, small, tile, width, height]);

  const description = `${title}${ratio === null ? "" : `, ${ratio}`}: text ${colourWords(ink)} on ${colourWords(ground)}`;
  return (
    <span className={small ? "swatch swatch-small" : tile ? "swatch swatch-tile" : "swatch"}>
      <canvas
        ref={canvas}
        className="swatch-canvas"
        width={width}
        height={height}
        role="img"
        aria-label={small ? description : `Sample of the page's text in ${ink} on ${ground}`}
        data-ink={ink}
        data-ground={ground}
      />
      {!small && (
        <span className="swatch-label">
          <span className="swatch-title">
            {title}
            {ratio !== null && (
              <>
                : <span className="swatch-ratio">{ratio}</span>
              </>
            )}
          </span>{" "}
          <span className="swatch-colours">
            Text {colourWords(ink)} on {colourWords(ground)}
          </span>
        </span>
      )}
    </span>
  );
}

/**
 * The text as it is now, an arrow, and the same text with its fix, as small "Aa" tiles: the fix
 * cards on the overview and the landing page, and What to fix first. Without `fixed` (no fix
 * could be shown) only the tile as it is now. The tiles are pictures, named for screen readers;
 * the arrow is decoration.
 */
export function SwatchPair({
  now,
  fixed,
}: {
  now: Omit<SwatchProps, "size">;
  fixed?: Omit<SwatchProps, "size"> | undefined;
}) {
  return (
    <>
      <span className="swatch-pair-tile" data-role="now-tile">
        <Swatch {...now} size="small" />
      </span>
      {fixed !== undefined && (
        <>
          <span className="swatch-pair-arrow" aria-hidden="true">
            →
          </span>
          <span className="swatch-pair-tile" data-role="fix-tile">
            <Swatch {...fixed} size="small" />
          </span>
        </>
      )}
    </>
  );
}

/** The text, cut with an ellipsis until it fits `max` pixels. */
function fitText(context: CanvasRenderingContext2D, text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim() || "Sample text";
  if (context.measureText(clean).width <= max) return clean;
  let cut = clean;
  while (cut.length > 1 && context.measureText(`${cut}…`).width > max) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}
