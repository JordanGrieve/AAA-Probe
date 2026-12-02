// Where the keyboard goes on from after a link to a place on a page (2.4.3, focus order). The
// browser's own fragment navigation moves the "sequential focus navigation starting point" to the
// place, so the next Tab lands there or on the first thing after it, not back beside the link.
import { expect, type Locator } from "@playwright/test";

/**
 * Presses Tab and expects focus on `place` itself or on the first control that Tab can reach
 * after its start (inside it, or after it, in the page's order).
 */
export async function expectTabGoesOnFrom(place: Locator) {
  await place.page().keyboard.press("Tab");
  const where = await place.evaluate((start) => {
    const reachable = (node: Node): node is HTMLElement =>
      node instanceof HTMLElement &&
      node.tabIndex >= 0 &&
      !node.matches(":disabled") &&
      node.closest("[inert]") === null &&
      node.checkVisibility({ visibilityProperty: true });
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
    walker.currentNode = start;
    let next: HTMLElement | null = null;
    for (let node = walker.nextNode(); node !== null && next === null; node = walker.nextNode()) {
      if (reachable(node)) next = node;
    }
    const describe = (element: Element | null) => (element === null ? "nothing" : element.outerHTML.slice(0, 120));
    const focused = document.activeElement;
    return { focused: describe(focused), expected: describe(focused === start ? start : next) };
  });
  expect(where.focused, "where the next Tab went").toBe(where.expected);
}
