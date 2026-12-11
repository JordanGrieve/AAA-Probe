// The landing page's contrast slider (components/ContrastDemo.tsx): it works by keyboard, says its
// value, and its text is a picture, never page text, so the site has no faint text of its own.
import { expect, test, type Page } from "@playwright/test";
import { DEMO_START, demoInk, demoRatio, demoStepFor } from "../../src/lib/contrast-demo";
import { DEMO_TEXT, demoVerdict, formatRatio } from "../../src/lib/words";

const demo = (page: Page) => page.getByRole("region", { name: "Where does this stop being easy to read?" });
const slider = (page: Page) => demo(page).getByRole("slider", { name: /^Text colour/ });

async function expectAt(page: Page, step: number) {
  const ratio = demoRatio(step);
  await expect(slider(page)).toHaveValue(String(step));
  await expect(demo(page).getByTestId("demo-ratio")).toHaveText(formatRatio(ratio));
  await expect(demo(page).getByTestId("demo-verdict")).toHaveText(demoVerdict(ratio));
  // What a screen reader says as the slider moves: the colour, the ratio and what it reaches, not a number of steps.
  await expect(slider(page)).toHaveAttribute(
    "aria-valuetext",
    `${demoInk(step)}, ${formatRatio(ratio)}. ${demoVerdict(ratio)}`,
  );
  await expect(demo(page).locator("canvas")).toHaveAttribute("data-ink", demoInk(step));
}

test("moves with the arrow keys, and its readout with it", async ({ page }) => {
  await page.goto("/");
  await expectAt(page, DEMO_START);
  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  await expectAt(page, DEMO_START + 1);
  await page.keyboard.press("End");
  await expectAt(page, 200);
  await page.keyboard.press("Home");
  await expectAt(page, 0);
});

test("its buttons find the smallest change for each level, and say what it reached", async ({ page }) => {
  await page.goto("/");
  for (const [name, ratio, said] of [
    ["Smallest change for AA", 4.5, "4.50:1. Reaches AA, but not AAA."],
    ["Smallest change for AAA", 7, "7.07:1. Reaches the AAA contrast level."],
  ] as const) {
    await demo(page).getByRole("button", { name, exact: true }).click();
    const step = demoStepFor(ratio);
    await expectAt(page, step);
    await expect(demo(page).getByRole("status")).toHaveText(said);
  }
});

test("draws the text in the colour it says, as a picture, with no faint text in the page", async ({ page }) => {
  await page.goto("/");
  await expect(demo(page).getByRole("img", { name: `Sample of small print: ${DEMO_TEXT}` })).toBeVisible();
  // The only copy of the words in the page holds the picture's place and is never drawn.
  await expect(demo(page).getByText(DEMO_TEXT)).toHaveCSS("visibility", "hidden");
  await demo(page).getByRole("button", { name: "Smallest change for AAA" }).click();
  const solid = await demo(page)
    .locator("canvas")
    .evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
      const seen = new Set<string>();
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] === 255) seen.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
      }
      return [...seen];
    });
  const ink = demoInk(demoStepFor(7));
  expect(solid).toEqual([[1, 3, 5].map((i) => parseInt(ink.slice(i, i + 2), 16)).join(",")]);
});

test("isn't there without JavaScript, when it couldn't work", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.locator(".contrast-demo")).toBeHidden();
  await context.close();
});
