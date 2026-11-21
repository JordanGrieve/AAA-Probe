import { describe, expect, it } from "vitest";
import { CROP_MAX_HEIGHT, CROP_MIN_WIDTH, CROP_PADDING, cropFor, cropLayout } from "@/lib/crop";
import { fixtureJson } from "../fixtures";

const image = { width: 1280, height: 720 };

describe("cropFor", () => {
  it("pads around a box well inside the image", () => {
    const crop = cropFor({ x: 400, y: 300, width: 480, height: 24 }, image);
    expect(crop).toEqual({
      view: { x: 400 - CROP_PADDING, y: 300 - CROP_PADDING, width: 480 + 2 * CROP_PADDING, height: 24 + 2 * CROP_PADDING },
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

  it("has no crop for a null box or one wholly outside the image", () => {
    expect(cropFor(null, image)).toBeNull();
    expect(cropFor({ x: 0, y: 900, width: 10, height: 10 }, image)).toBeNull();
    expect(cropFor({ x: 1300, y: 0, width: 10, height: 10 }, image)).toBeNull();
  });
});

describe("cropLayout", () => {
  it("places the image and the outline in percentages of the crop", () => {
    const crop = { view: { x: 100, y: 50, width: 400, height: 200 }, outline: { x: 200, y: 100, width: 100, height: 50 }, trimmed: false };
    expect(cropLayout(crop, image)).toEqual({
      aspectRatio: "400 / 200",
      image: { left: "-25.0000%", top: "-25.0000%", width: "320.0000%", height: "360.0000%" },
      outline: { left: "25.0000%", top: "25.0000%", width: "25.0000%", height: "25.0000%" },
    });
  });
});
