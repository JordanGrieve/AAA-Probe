import { describe, expect, it } from "vitest";
import {
  CROP_MAX_HEIGHT,
  CROP_MAX_ZOOM,
  CROP_MIN_HEIGHT,
  CROP_MIN_HEIGHT_SHARE,
  CROP_MIN_WIDTH,
  CROP_PADDING,
  cropFor,
  cropLayout,
  markerPlace,
  shotFor,
} from "@/lib/crop";
import { fixtureJson } from "../fixtures";

const image = { width: 1280, height: 720 };

describe("cropFor", () => {
  it("pads around a box well inside the image", () => {
    const crop = cropFor({ x: 400, y: 300, width: 480, height: 24 }, image);
    expect(crop).toEqual({
      // 544 wide, so at least a quarter of that tall (136), centred on the box.
      view: {
        x: 400 - CROP_PADDING,
        y: 312 - 68,
        width: 480 + 2 * CROP_PADDING,
        height: (480 + 2 * CROP_PADDING) * CROP_MIN_HEIGHT_SHARE,
      },
      outline: { x: 400, y: 300, width: 480, height: 24 },
      trimmed: false,
    });
  });

  it("widens a narrow box's crop to the minimum, keeping it inside the image", () => {
    // The axe fixture's unnamed button: 16 by 6 pixels near the left edge.
    const button = fixtureJson("axe").axe?.failed.find((f) => f.rule === "button-name")?.box ?? null;
    expect(button).toEqual({ x: 22, y: 91.875, width: 16, height: 6 });
    const crop = cropFor(button, image);
    expect(crop?.view.x).toBe(0);
    expect(crop?.view.width).toBe(CROP_MIN_WIDTH);
    expect(crop?.outline).toEqual(button);
  });

  it("clamps a box that sticks out of the image, and says so", () => {
    const crop = cropFor({ x: -10, y: 700, width: 100, height: 50 }, image);
    expect(crop).toMatchObject({ outline: { x: 0, y: 700, width: 90, height: 20 }, trimmed: true });
    const view = crop?.view ?? { x: NaN, y: NaN, width: NaN, height: NaN };
    expect(view.y + view.height).toBe(image.height);
  });

  it("shows only the top of a tall element", () => {
    const crop = cropFor({ x: 0, y: 100, width: 1280, height: 2000 }, { width: 1280, height: 2940 });
    expect(crop).toMatchObject({
      view: { y: 100 - CROP_PADDING, height: CROP_MAX_HEIGHT },
      outline: { y: 100, height: CROP_MAX_HEIGHT - CROP_PADDING },
      trimmed: true,
    });
  });

  it("shows the whole of a box as wide as the page, so nothing of it is cut off", () => {
    // The audit fixture's first paragraph: the full width of the page, 24px tall.
    const paragraph = fixtureJson("audit").failed[0]!.box!;
    expect(paragraph).toEqual({ x: 16, y: 16, width: 1248, height: 24 });
    const crop = cropFor(paragraph, image);
    // A band of the page around it, not a thin strip: as tall as the most a wide crop gets, from the top.
    expect(crop?.view).toEqual({ x: 0, y: 0, width: image.width, height: CROP_MIN_HEIGHT });
    expect(crop?.outline).toEqual(paragraph);
    expect(crop?.trimmed).toBe(false);
  });

  it("centres the crop on a wide box that doesn't fill the page", () => {
    const crop = cropFor({ x: 300, y: 200, width: 900, height: 30 }, image);
    expect(crop?.view).toEqual({
      x: 300 - CROP_PADDING,
      y: 215 - CROP_MIN_HEIGHT / 2,
      width: 900 + 2 * CROP_PADDING,
      height: CROP_MIN_HEIGHT,
    });
    expect(crop?.trimmed).toBe(false);
  });

  it("keeps a small element's crop close around it: a quarter of its width tall at least", () => {
    const crop = cropFor({ x: 600, y: 300, width: 16, height: 6 }, image)!;
    expect(crop.view.width).toBe(CROP_MIN_WIDTH);
    expect(crop.view.height).toBe(Math.max(6 + 2 * CROP_PADDING, CROP_MIN_WIDTH * CROP_MIN_HEIGHT_SHARE));
  });

  it("enlarges a small crop, up to the most zoom, and never shrinks a large one", () => {
    const small = cropFor({ x: 22, y: 91.875, width: 16, height: 6 }, image)!;
    expect(cropLayout(small, image).shownWidth).toBe(
      Math.round(CROP_MIN_WIDTH * Math.min(CROP_MAX_ZOOM, 600 / CROP_MIN_WIDTH)),
    );
    expect(cropLayout(small, image).shownWidth).toBeGreaterThan(small.view.width);
    const large = cropFor({ x: 0, y: 0, width: 1280, height: 24 }, image)!;
    expect(cropLayout(large, image).shownWidth).toBe(large.view.width);
  });

  it("has no crop for a null box or one wholly outside the image", () => {
    expect(cropFor(null, image)).toBeNull();
    expect(cropFor({ x: 0, y: 900, width: 10, height: 10 }, image)).toBeNull();
    expect(cropFor({ x: 1300, y: 0, width: 10, height: 10 }, image)).toBeNull();
  });
});

describe("cropLayout", () => {
  it("places the image and the outline in percentages of the crop", () => {
    const crop = {
      view: { x: 100, y: 50, width: 400, height: 200 },
      outline: { x: 200, y: 100, width: 100, height: 50 },
      trimmed: false,
    };
    expect(cropLayout(crop, image)).toEqual({
      aspectRatio: "400 / 200",
      // 400 wide is enlarged towards CROP_SHOWN_WIDTH (600): one and a half times.
      shownWidth: 600,
      image: { left: "-25.0000%", top: "-25.0000%", width: "320.0000%", height: "360.0000%" },
      outline: { left: "25.0000%", top: "25.0000%", width: "25.0000%", height: "25.0000%" },
    });
  });
});

describe("shotFor", () => {
  const report = fixtureJson("reflow");
  const reflow = report.reflow;
  if (reflow === null) throw new Error("the reflow fixture has a reflow section");

  it("crops a reflow finding from the reflow check's own screenshot, 320 pixels wide", () => {
    const finding = reflow.failed[0];
    if (finding === undefined) throw new Error("the reflow fixture has a failure");
    expect(shotFor(finding, report, "main.jpg", "narrow.jpg")).toEqual({
      evidence: reflow.evidence,
      imageUrl: "narrow.jpg",
    });
  });

  it("crops every other finding from the main screenshot", () => {
    const audit = fixtureJson("audit");
    const finding = audit.failed[0];
    if (finding === undefined) throw new Error("the audit fixture has a contrast failure");
    expect(shotFor(finding, audit, "main.jpg", "narrow.jpg")).toEqual({
      evidence: audit.evidence,
      imageUrl: "main.jpg",
    });
  });
});

describe("markerPlace", () => {
  const evidence = { file: "x.jpg", width: 1000, height: 2000, clipped: false };

  it("places a box in percentages of the screenshot", () => {
    expect(markerPlace({ x: 100, y: 500, width: 200, height: 40 }, evidence)).toEqual({
      left: 10,
      top: 25,
      width: 20,
      height: 2,
    });
  });

  it("cuts a box at the screenshot's edge, and has no place for one outside it or without a box", () => {
    expect(markerPlace({ x: 900, y: 1990, width: 200, height: 40 }, evidence)).toEqual({
      left: 90,
      top: 99.5,
      width: 10,
      height: 0.5,
    });
    expect(markerPlace({ x: 10, y: 2500, width: 20, height: 20 }, evidence)).toBeNull();
    expect(markerPlace(null, evidence)).toBeNull();
    expect(markerPlace({ x: 1, y: 1, width: 1, height: 1 }, null)).toBeNull();
  });
});
