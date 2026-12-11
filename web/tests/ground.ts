// The colour of text on the page and of what is behind it, for the browser tests that check the
// site's own text keeps its contrast whatever band of colour it is on.
import type { Page } from "@playwright/test";

export interface TextColour {
  text: string;
  colour: string;
  /** The nearest background behind it. */
  ground: string;
  /** 24px or more, or bold and 18.66px or more, which WCAG counts as large. */
  large: boolean;
  /** Whether it has words of its own, rather than only in what it holds. */
  own: boolean;
}

/** The colours of everything `selector` matches that shows on the page. */
export function textColours(page: Page, selector: string): Promise<TextColour[]> {
  return page.evaluate((s) => {
    const behind = (el: Element): string => {
      for (let node: Element | null = el; node !== null; node = node.parentElement) {
        const background = getComputedStyle(node).backgroundColor;
        if (background !== "rgba(0, 0, 0, 0)") return background;
      }
      return "rgb(255, 255, 255)";
    };
    return [...document.querySelectorAll(s)]
      .filter(
        (el) => el.checkVisibility({ visibilityProperty: true }) && el.closest(".visually-hidden, .skip-link") === null,
      )
      .map((el) => ({
        text: (el.textContent ?? "").trim().slice(0, 40),
        colour: getComputedStyle(el).color,
        ground: behind(el),
        large:
          parseFloat(getComputedStyle(el).fontSize) >=
          (Number(getComputedStyle(el).fontWeight) >= 700 ? (14 * 4) / 3 : 24),
        own: [...el.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? "").trim() !== ""),
      }));
  }, selector);
}
