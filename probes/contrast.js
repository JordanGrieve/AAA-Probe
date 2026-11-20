/*
 * Contrast probe, part 1: ink.
 *
 * Runs inside the scanned page. For every element that directly contains visible text it
 * reports the colour the glyphs are actually painted with ("ink"), with every opacity that
 * affects them folded into its alpha. Part 2 will sample the ground behind the glyphs and
 * compute the ratio.
 *
 * Rules from the brief this file follows:
 *   - Colours resolve through a 1x1 canvas, so oklch(), color-mix(), light-dark() and any
 *     future syntax come out as sRGB pixels. Nothing is parsed out of stylesheets.
 *   - The element's own opacity and its ancestors' are folded into the ink.
 *   - Loading skeletons are excluded, and reported as excluded.
 *
 * Precision: the canvas stores 8-bit premultiplied pixels, so alpha resolves to 1/255 and
 * very translucent ink loses some colour precision. Out-of-gamut colours (wide oklch) are
 * mapped into sRGB by the browser.
 *
 * The file is a single function expression. The Java side calls it; it returns plain data.
 */
(() => {
  'use strict';

  /** Text inside these is never rendered as page text. */
  const EXCLUDED_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
  const TEXT_SAMPLE_LENGTH = 80;

  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  /** Paints the colour onto one pixel and reads it back. Returns null if the browser rejects it. */
  function resolveColour(cssColour) {
    if (!CSS.supports('color', cssColour)) {
      return null;
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = cssColour;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return { r, g, b, alpha: a / 255 };
  }

  /**
   * The parent in the rendered (flat) tree: a slotted element renders inside its slot,
   * and a shadow root's children render inside the host.
   */
  function flatParent(node) {
    if (node.assignedSlot) {
      return node.assignedSlot;
    }
    if (node.parentElement) {
      return node.parentElement;
    }
    const root = node.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  /** Product of the opacity of the element and every ancestor that generates a box. */
  function effectiveOpacity(element) {
    let opacity = 1;
    for (let node = element; node; node = flatParent(node)) {
      const style = getComputedStyle(node);
      if (style.display !== 'contents') {
        opacity *= Number(style.opacity);
      }
    }
    return opacity;
  }

  function isLoadingSkeleton(element) {
    if (element.closest('[aria-busy="true"]')) {
      return true;
    }
    for (let node = element; node; node = node.parentElement) {
      for (const name of node.classList) {
        if (name.toLowerCase().includes('skeleton')) {
          return true;
        }
      }
    }
    return false;
  }

  /** Painted area of the element's own text nodes, in CSS pixels. */
  function renderedTextArea(textNodes) {
    const range = document.createRange();
    let area = 0;
    for (const textNode of textNodes) {
      range.selectNodeContents(textNode);
      for (const rect of range.getClientRects()) {
        area += rect.width * rect.height;
      }
    }
    return area;
  }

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

  function textSample(textNodes) {
    const text = textNodes.map((t) => t.data).join(' ').replace(/\s+/g, ' ').trim();
    return text.length > TEXT_SAMPLE_LENGTH ? text.slice(0, TEXT_SAMPLE_LENGTH - 1) + '…' : text;
  }

  /** Groups visible-looking text nodes by the element that directly contains them. */
  function textNodesByElement(root) {
    const byElement = new Map();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let textNode = walker.nextNode(); textNode; textNode = walker.nextNode()) {
      const element = textNode.parentElement;
      if (!element || EXCLUDED_TAGS.has(element.tagName) || textNode.data.trim() === '') {
        continue;
      }
      if (!byElement.has(element)) {
        byElement.set(element, []);
      }
      byElement.get(element).push(textNode);
    }
    return byElement;
  }

  /** Returns a skip reason code, or null if the element should be measured. */
  function skipReason(element, textNodes, ink, opacity) {
    if (!element.checkVisibility({ visibilityProperty: true })) {
      return 'hidden';
    }
    if (renderedTextArea(textNodes) === 0) {
      return 'zero-size';
    }
    if (isLoadingSkeleton(element)) {
      return 'loading-skeleton';
    }
    if (ink === null) {
      return 'unresolvable-colour';
    }
    if (ink.alpha * opacity === 0) {
      return 'transparent';
    }
    return null;
  }

  const texts = [];
  const skipped = [];

  for (const [element, textNodes] of textNodesByElement(document.body ?? document.documentElement)) {
    const style = getComputedStyle(element);
    // -webkit-text-fill-color paints the glyphs when set; it defaults to currentcolor.
    const ink = resolveColour(style.getPropertyValue('-webkit-text-fill-color'));
    const opacity = effectiveOpacity(element);
    const selector = selectorFor(element);
    const text = textSample(textNodes);

    const reason = skipReason(element, textNodes, ink, opacity);
    if (reason !== null) {
      skipped.push({ selector, text, reason });
      continue;
    }
    texts.push({
      selector,
      text,
      fontSizePx: parseFloat(style.fontSize),
      fontWeight: Number(style.fontWeight),
      opacity,
      ink: { r: ink.r, g: ink.g, b: ink.b, alpha: ink.alpha * opacity },
    });
  }

  // Not measured yet. Reported so the "not tested" section can say so instead of staying silent.
  const limitations = [];
  const shadowHosts = Array.from(document.querySelectorAll('*')).filter((e) => e.shadowRoot).length;
  if (shadowHosts > 0) {
    limitations.push({ kind: 'shadow-root', count: shadowHosts });
  }
  const frames = document.querySelectorAll('iframe, frame').length;
  if (frames > 0) {
    limitations.push({ kind: 'frame', count: frames });
  }

  return { texts, skipped, limitations };
})
