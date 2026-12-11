"use client";

// The landing page's contrast slider: a line of small print whose colour the slider sets, with the
// ratio it has and which level it reaches. It shows what the scanner does: measure a colour, then
// find the nearest one that reaches the level. The line is drawn on a canvas, as every colour
// sample is (Swatch.tsx): most of the time it is too faint on purpose, and as real text it would
// be a contrast failure of the site's own.
//
// The line's place is held by the same words, not drawn (visibility: hidden), so the canvas takes
// its size from them at any width and text size, and nothing moves as the page's JavaScript starts.
// Without JavaScript there is nothing to slide, so the section isn't shown (globals.css).
import { useEffect, useRef, useState } from "react";
import { DEMO_GROUND, DEMO_START, DEMO_STEPS, demoInk, demoRatio, demoStepFor } from "@/lib/contrast-demo";
import { CONTRAST_AA, CONTRAST_AAA, DEMO_TEXT, demoVerdict, formatRatio } from "@/lib/words";
import { Button } from "./ui/Button";

/** The two ratios marked under the slider, for text of this size. */
const MARKS = [
  { level: "AA", ratio: CONTRAST_AA },
  { level: "AAA", ratio: CONTRAST_AAA },
] as const;

export function ContrastDemo() {
  const [step, setStep] = useState(DEMO_START);
  // Said after a button moves the slider; moving the slider itself says its own value.
  const [said, setSaid] = useState({ words: "", times: 0 });
  const ink = demoInk(step);
  const ratio = demoRatio(step);
  const reading = `${ink}, ${formatRatio(ratio)}. ${demoVerdict(ratio)}`;

  function reach(target: number) {
    const next = demoStepFor(target);
    setStep(next);
    const words = `${formatRatio(demoRatio(next))}. ${demoVerdict(demoRatio(next))}`;
    // Counted, so the same answer twice is a new paragraph, and said again.
    setSaid((last) => ({ words, times: last.times + 1 }));
  }

  return (
    <section className="band band-deep contrast-demo" aria-labelledby="demo-heading">
      <div className="container">
        <h2 id="demo-heading" className="demo-heading">
          Where does this stop being easy to read?
        </h2>
        <div className="demo-stage">
          <FaintText ink={ink} />
          <div className="demo-readout">
            <p className="demo-ratio" data-testid="demo-ratio">
              {formatRatio(ratio)}
            </p>
            <p className="demo-verdict" data-testid="demo-verdict">
              {demoVerdict(ratio)}
            </p>
          </div>
        </div>
        {/* The colours are outside the label: in it, a screen reader would say the new name as well
            as the new value at every step. */}
        <p className="demo-label">
          <label htmlFor="demo-ink">Text colour</label>{" "}
          <span className="demo-colours">
            ({ink} on {DEMO_GROUND})
          </span>
        </p>
        <input
          id="demo-ink"
          className="demo-slider"
          type="range"
          min={0}
          max={DEMO_STEPS}
          value={step}
          aria-valuetext={reading}
          onChange={(event) => {
            setStep(Number(event.currentTarget.value));
            setSaid({ words: "", times: 0 });
          }}
        />
        {/* Where each level starts, along the slider: a picture of what the buttons below say. */}
        <div className="demo-marks" aria-hidden="true">
          {MARKS.map(({ level, ratio: target }) => (
            <span
              key={level}
              className={`demo-mark demo-mark-${level.toLowerCase()}`}
              style={{ "--demo-at": demoStepFor(target) / DEMO_STEPS } as React.CSSProperties}
            >
              <span className="demo-mark-words">
                <strong>{target}:1</strong> {level}
              </span>
            </span>
          ))}
        </div>
        <div className="button-row demo-buttons">
          <Button size="large" onClick={() => reach(CONTRAST_AA)}>
            Smallest change for AA
          </Button>
          <Button size="large" variant="on-deep" onClick={() => reach(CONTRAST_AAA)}>
            Smallest change for AAA
          </Button>
        </div>
        <div role="status" className="visually-hidden">
          <p key={said.times}>{said.words}</p>
        </div>
        <p className="demo-note">
          A scan does this for the text on your page: it measures each colour, then finds the nearest one that reaches
          the level. These ratios are for text under 24px.
        </p>
      </div>
    </section>
  );
}

/** The line, in `ink` on the band's colour: a canvas laid over the same words, which hold its place. */
function FaintText({ ink }: { ink: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const words = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const sizer = words.current;
    const context = element?.getContext("2d");
    if (element == null || sizer === null || context == null) return;
    const draw = () => {
      const { width, height } = sizer.getBoundingClientRect();
      const style = getComputedStyle(sizer);
      const scale = window.devicePixelRatio || 1;
      element.width = Math.round(width * scale);
      element.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      context.fillStyle = ink;
      context.textBaseline = "middle";
      const leading = parseFloat(style.lineHeight);
      linesOf(context, DEMO_TEXT, width).forEach((line, index) => {
        context.fillText(line, 0, leading * (index + 0.5));
      });
    };
    const resized = new ResizeObserver(draw);
    resized.observe(sizer);
    draw();
    return () => resized.disconnect();
  }, [ink]);

  return (
    <div className="demo-text">
      <p ref={words} className="demo-words" aria-hidden="true">
        {DEMO_TEXT}
      </p>
      <canvas
        ref={canvas}
        className="demo-canvas"
        role="img"
        aria-label={`Sample of small print: ${DEMO_TEXT}`}
        data-ink={ink}
      />
    </div>
  );
}

/** The text broken into lines no wider than `width`, as the browser breaks it: between words. */
function linesOf(context: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (line !== "" && context.measureText(longer).width > width) {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }
  return [...lines, line];
}
