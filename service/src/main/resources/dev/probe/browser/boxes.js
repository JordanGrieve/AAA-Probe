// Where each finding's element sits on the page, for drawing it on the evidence screenshot.
//
// Takes a list of selectors and returns, in the same order, a box in document coordinates
// (CSS pixels from the top-left of the page, as if it were scrolled to the top), or null.
// getBoundingClientRect is relative to the viewport, so the current scroll offsets are added.
//
// Null when the element can't be drawn on the top page's screenshot:
// - the selector reaches into a frame or a shadow root (axe joins those parts with ' >>> '):
//   the element is drawn inside another document, at coordinates this one doesn't know;
// - the selector is not valid CSS or matches nothing (the page changed after it was measured);
// - the element has no width or no height.
(selectors) => {
  const scrollX = window.scrollX;
  const scrollY = window.scrollY;
  return selectors.map((selector) => {
    if (selector.includes(' >>> ')) {
      return null;
    }
    let element;
    try {
      element = document.querySelector(selector);
    } catch {
      return null;
    }
    if (!element) {
      return null;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return null;
    }
    return { x: rect.left + scrollX, y: rect.top + scrollY, width: rect.width, height: rect.height };
  });
}
