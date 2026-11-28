/*
 * Reflow probe: what passes the window's right edge when the page is 320 CSS pixels wide.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API. Java sets the window 320 pixels wide first (WCAG 1.4.10: the width of a 1280 pixel
 * window zoomed to 400%), lets the page lay itself out again, then calls
 *
 *   measure()   How wide the page is now, whether it hides what passes the edge, and the
 *               elements that reach past the edge: the outermost one of each, so a box that is
 *               too wide is listed and what sits inside it is not.
 *
 * An element reaches past the edge in one of two ways: its own box does ("box"), or its box fits
 * and its text runs out of it ("text"), such as a long address that can't wrap. Not counted:
 * anything inside a box that scrolls or clips sideways itself (a carousel, a scrolling table
 * wrapper), anything fixed to the window (it doesn't widen the page), and, on a page that hides
 * what passes the edge, anything wholly past it (a closed off-canvas menu).
 *
 * Each element says whether it is, or holds, content WCAG allows to need two dimensions (a data
 * table, code, a map, a video, a drawing), which a person must judge.
 *
 * selectorFor and isUniqueId are copies of contrast.js's: there is no shared probe module yet.
 */
(() => {
  'use strict';

  /** The most elements one measure lists: past this, the page has shown what it does. */
  const MAX_ELEMENTS = 20;
  const HTML_SAMPLE_LENGTH = 300;
  /** Half a pixel and less is rounding, not overflow. */
  const TOLERANCE = 1;
  /** Content WCAG 1.4.10 allows to need scrolling in two directions. */
  const TWO_DIMENSIONAL = 'table, pre, canvas, video, iframe, svg, math, [role="grid"], [role="treegrid"], [role="application"]';

  function isUniqueId(id) {
    return document.querySelectorAll('#' + CSS.escape(id)).length === 1;
  }

  /** A selector that matches exactly this element: the nearest unique id, then a child path. */
  function selectorFor(element) {
    const parts = [];
    let node = element;
    while (node && node !== document.documentElement) {
      if (node.id && isUniqueId(node.id)) {
        parts.unshift('#' + CSS.escape(node.id));
        return parts.join(' > ');
      }
      let part = node.localName;
      const parent = node.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((c) => c.localName === node.localName);
        if (sameTag.length > 1) {
          part += ':nth-of-type(' + (sameTag.indexOf(node) + 1) + ')';
        }
      }
      parts.unshift(part);
      node = parent;
    }
    parts.unshift('html');
    return parts.join(' > ');
  }

  function htmlOf(element) {
    const html = element.outerHTML;
    return html.length > HTML_SAMPLE_LENGTH ? html.slice(0, HTML_SAMPLE_LENGTH) + '…' : html;
  }

  /**
   * Whether the window hides what passes its right edge instead of scrolling to it. The root
   * element's overflow applies to the window; when it is visible, the body's is used instead.
   */
  function windowHidesOverflow() {
    const root = getComputedStyle(document.documentElement).overflowX;
    const used = root !== 'visible' || !document.body ? root : getComputedStyle(document.body).overflowX;
    return used === 'hidden' || used === 'clip';
  }

  /** A box that keeps its own content sideways: it scrolls it or cuts it off. */
  function keepsItsOwnOverflow(element) {
    return getComputedStyle(element).overflowX !== 'visible';
  }

  function twoDimensional(element, edge) {
    const own = element.closest(TWO_DIMENSIONAL);
    if (own) {
      return own.localName;
    }
    for (const inner of element.querySelectorAll(TWO_DIMENSIONAL)) {
      if (inner.getBoundingClientRect().right + window.scrollX > edge + TOLERANCE) {
        return inner.localName;
      }
    }
    return null;
  }

  function measure() {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    const width = document.documentElement.clientWidth;
    const pageWidth = Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0);
    const cutOff = windowHidesOverflow();
    const found = [];
    // Subtrees left out: each listed element's, and those that scroll, clip or are fixed.
    const leftOut = [];
    const inLeftOut = (node) => leftOut.some((root) => root.contains(node));

    const add = (element, kind, right) => {
      const box = element.getBoundingClientRect();
      found.push({
        selector: selectorFor(element),
        html: htmlOf(element),
        kind,
        width: Math.round(box.width),
        right: Math.round(right),
        twoDimensional: twoDimensional(element, width),
      });
      leftOut.push(element);
    };

    if (document.body) {
      // Elements: the first one met on each branch whose box passes the edge.
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
        acceptNode(element) {
          const style = getComputedStyle(element);
          if (style.position === 'fixed' || style.display === 'none') {
            return NodeFilter.FILTER_REJECT;
          }
          const box = element.getBoundingClientRect();
          const left = box.left + window.scrollX;
          const right = box.right + window.scrollX;
          const passes = right > width + TOLERANCE && box.width > 0 && box.height > 0
              && !(cutOff && (left >= width || style.visibility === 'hidden'));
          if (passes && found.length < MAX_ELEMENTS) {
            add(element, 'box', right);
            return NodeFilter.FILTER_REJECT;
          }
          if (element !== document.body && keepsItsOwnOverflow(element)) {
            leftOut.push(element);
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      // The body itself is the walker's root, so it is checked by hand first.
      if (walker.root.getBoundingClientRect().right + window.scrollX > width + TOLERANCE) {
        add(document.body, 'box', document.body.getBoundingClientRect().right + window.scrollX);
      } else {
        while (walker.nextNode()) { /* acceptNode does the work */ }
      }

      // Text: an element whose box fits but whose words run out of it.
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (texts.nextNode() && found.length < MAX_ELEMENTS) {
        const text = texts.currentNode;
        const parent = text.parentElement;
        if (!parent || text.data.trim() === '' || inLeftOut(text)) {
          continue;
        }
        const style = getComputedStyle(parent);
        if (style.visibility === 'hidden' || parent.closest('script, style, noscript, template')) {
          continue;
        }
        range.selectNodeContents(text);
        const box = range.getBoundingClientRect();
        const right = box.right + window.scrollX;
        if (right > width + TOLERANCE && box.width > 0 && !(cutOff && box.left + window.scrollX >= width)
            && !hasFixedAncestor(parent)) {
          add(parent, 'text', right);
        }
      }
    }
    return { width, pageWidth, cutOff, limited: found.length >= MAX_ELEMENTS, elements: found };
  }

  function hasFixedAncestor(element) {
    for (let node = element; node && node !== document.documentElement; node = node.parentElement) {
      if (getComputedStyle(node).position === 'fixed') {
        return true;
      }
    }
    return false;
  }

  return { measure };
})
