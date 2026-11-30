// The lift-in's two decisions (components/LiftIn.tsx): whether a part coming into view lifts or
// is simply shown, and whether a link jumps to a place on the same page.
import { describe, expect, it } from "vitest";
import { jumpsWithinPage, liftsIn } from "../../src/components/LiftIn";

describe("liftsIn", () => {
  it("lifts a part coming up into the lower half of the window", () => {
    expect(liftsIn(700, 800)).toBe(true);
    expect(liftsIn(401, 800)).toBe(true);
  });

  it("shows a part coming down from the top at once, already in its place", () => {
    // Scrolling or tabbing back up the page: a rise would carry it under the sticky header.
    expect(liftsIn(-120, 800)).toBe(false);
    expect(liftsIn(80, 800)).toBe(false);
    expect(liftsIn(400, 800)).toBe(false);
  });
});

describe("jumpsWithinPage", () => {
  const page = "https://www.wcagchecker.dev/";

  it("is a link to a place further on the same page", () => {
    expect(jumpsWithinPage("https://www.wcagchecker.dev/#faq-heading", page)).toBe(true);
    expect(jumpsWithinPage("https://www.wcagchecker.dev/#how-it-works", `${page}#scan-url`)).toBe(true);
  });

  it("is not a link to another page, or to the page itself with no place in it", () => {
    expect(jumpsWithinPage("https://www.wcagchecker.dev/example/#overview", page)).toBe(false);
    expect(jumpsWithinPage("https://example.com/#faq-heading", page)).toBe(false);
    expect(jumpsWithinPage("https://www.wcagchecker.dev/", page)).toBe(false);
    expect(jumpsWithinPage("https://www.wcagchecker.dev/?tab=coverage#faq-heading", page)).toBe(false);
  });
});
