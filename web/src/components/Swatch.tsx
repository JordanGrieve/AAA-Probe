"use client";

// A sample of text in one colour on one background. Drawn on a canvas, so it is a picture of
// the colours rather than page text: the "now" sample is low contrast on purpose, and as
// real text it would be a contrast failure in the viewer itself. Its colours and ratio are
// always written out in the label beside it, so the picture is never the only signal.
import { useEffect, useRef } from "react";

export const SWATCH_WIDTH = 168;
export const SWATCH_HEIGHT = 48;
/** The solid square of ink at the left: tests read its centre pixel. */
export const SWATCH_CHIP = { x: 10, y: 12, size: 24 };

export function Swatch({ ink, ground, label }: { ink: string; ground: string; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (element == null || context == null) return;
    const scale = window.devicePixelRatio || 1;
    element.width = Math.round(SWATCH_WIDTH * scale);
    element.height = Math.round(SWATCH_HEIGHT * scale);
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = ground;
    context.fillRect(0, 0, SWATCH_WIDTH, SWATCH_HEIGHT);
    context.fillStyle = ink;
    context.fillRect(SWATCH_CHIP.x, SWATCH_CHIP.y, SWATCH_CHIP.size, SWATCH_CHIP.size);
    context.font = "18px system-ui, sans-serif";
    context.textBaseline = "middle";
    context.fillText("Sample text", 44, SWATCH_HEIGHT / 2);
  }, [ink, ground]);

  return (
    <span className="swatch">
      <canvas
        ref={canvas}
        className="swatch-canvas"
        width={SWATCH_WIDTH}
        height={SWATCH_HEIGHT}
        role="img"
        aria-label={`Sample text in ${ink} on ${ground}`}
        data-ink={ink}
        data-ground={ground}
      />
      <span className="swatch-label">{label}</span>
    </span>
  );
}
