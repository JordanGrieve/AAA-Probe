/*
 * Contrast probe.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API. Java installs it in Probe's own world in the page (ProbeWorld.java), where the
 * page's scripts can't reach it, then calls:
 *
 *   measureInk()        For every element that directly contains visible text: the colour its
 *                       glyphs are painted with ("ink"), every opacity folded into its alpha.
 *   glyphBoxes(indices) Where those elements' glyphs are right now, and whether they are fully
 *                       inside the viewport and not covered by something else.
 *   hideInk() / showInk()  Make every glyph transparent (and back), so a screenshot shows only
 *                       the ground behind the text. Java samples the ground from those pixels.
 *   overrideInk(list) / restoreInk()  Apply proposed fix colours, so they can be measured
 *                       again in the real page before they are shown, then undo them.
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

  /** The element and its flat-tree ancestors that generate a box, innermost first. */
  function boxChain(element) {
    const chain = [];
    for (let node = element; node; node = flatParent(node)) {
      const style = getComputedStyle(node);
      if (style.display !== 'contents') {
        chain.push({ node, style });
      }
    }
    return chain;
  }

  function effectiveOpacity(chain) {
    return chain.reduce((opacity, { style }) => opacity * Number(style.opacity), 1);
  }

  function paintsBackground(style) {
    const colour = resolveColour(style.backgroundColor);
    return (colour !== null && colour.alpha > 0) || style.backgroundImage !== 'none';
  }

  /**
   * Folding opacity into the ink is exact only when the ground behind the text lies outside
   * every translucent ancestor. If a box inside the outermost translucent ancestor paints a
   * background, that background is faded too and the folded result is an approximation.
   */
  function groundInsideOpacityGroup(chain) {
    let outermostTranslucent = -1;
    chain.forEach(({ style }, i) => {
      if (Number(style.opacity) < 1) {
        outermostTranslucent = i;
      }
    });
    return chain.slice(0, outermostTranslucent + 1).some(({ style }) => paintsBackground(style));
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

  /** The usual screen-reader-only pattern: a clipping box of 1px or less around the text. */
  function isVisuallyHidden(chain) {
    return chain.some(({ node, style }) => {
      if (style.overflow === 'visible' && style.clipPath === 'none' && style.clip === 'auto') {
        return false;
      }
      const box = node.getBoundingClientRect();
      return box.width <= 1 || box.height <= 1;
    });
  }

  /** WCAG 1.4.3 and 1.4.6 exempt text in inactive user interface components. */
  function isInactiveControl(element) {
    return element.closest(':disabled, [aria-disabled="true"]') !== null;
  }

  function textRects(textNodes) {
    const range = document.createRange();
    const rects = [];
    for (const textNode of textNodes) {
      range.selectNodeContents(textNode);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0 && rect.height > 0) {
          rects.push({ x: rect.x, y: rect.y, width: rect.width, height: rect.height });
        }
      }
    }
    return rects;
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
  function skipReason(element, style, chain, textNodes, ink, opacity) {
    if (!element.checkVisibility({ visibilityProperty: true })) {
      return 'hidden';
    }
    if (textRects(textNodes).length === 0) {
      return 'zero-size';
    }
    if (isVisuallyHidden(chain)) {
      return 'visually-hidden';
    }
    if (isLoadingSkeleton(element)) {
      return 'loading-skeleton';
    }
    if (style.backgroundClip === 'text' || style.webkitBackgroundClip === 'text') {
      return 'background-clipped-text';
    }
    if (ink === null) {
      return 'unresolvable-colour';
    }
    if (ink.alpha * opacity === 0) {
      return 'transparent';
    }
    return null;
  }

  /** Elements measured by the last measureInk call, by the index reported to Java. */
  let measured = [];

  function measureInk() {
    measured = [];
    const texts = [];
    const skipped = [];

    for (const [element, textNodes] of textNodesByElement(document.body ?? document.documentElement)) {
      const style = getComputedStyle(element);
      // -webkit-text-fill-color paints the glyphs when set; it defaults to currentcolor.
      const ink = resolveColour(style.getPropertyValue('-webkit-text-fill-color'));
      const chain = boxChain(element);
      const opacity = effectiveOpacity(chain);
      const selector = selectorFor(element);
      const text = textSample(textNodes);

      const reason = skipReason(element, style, chain, textNodes, ink, opacity);
      if (reason !== null) {
        skipped.push({ selector, text, reason });
        continue;
      }
      const cautions = [];
      if (opacity < 1 && groundInsideOpacityGroup(chain)) {
        cautions.push('opacity-group-ground');
      }
      measured.push({ element, textNodes });
      texts.push({
        index: measured.length - 1,
        selector,
        text,
        fontSizePx: parseFloat(style.fontSize),
        fontWeight: Number(style.fontWeight),
        opacity,
        // The property a fix must set. The fill colour equals `color` when it is currentcolor.
        inkProperty: style.getPropertyValue('-webkit-text-fill-color') === style.color
          ? 'color'
          : '-webkit-text-fill-color',
        ink: { r: ink.r, g: ink.g, b: ink.b, alpha: ink.alpha * opacity },
        exemption: isInactiveControl(element) ? 'inactive-control' : null,
        cautions,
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
  }

  /** True when the topmost element at the point is the text's own element, inside it, or around it. */
  function isUncovered(element, rect) {
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit !== null && (hit === element || element.contains(hit) || hit.contains(element));
  }

  function glyphBoxes(indices) {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    return indices.map((index) => {
      const { element, textNodes } = measured[index];
      const rects = textRects(textNodes);
      const inViewport = rects.length > 0 && rects.every((r) =>
        r.x >= 0 && r.y >= 0 && r.x + r.width <= viewport.width && r.y + r.height <= viewport.height
        && isUncovered(element, r));
      return { index, rects, inViewport };
    });
  }

  /*
   * Scroll containers the probe moved, with where they were, so restoreScroll puts the page
   * back as it was found.
   */
  const movedContainers = new Map();

  function userScrollable(overflow) {
    return overflow === 'auto' || overflow === 'scroll';
  }

  /*
   * Brings a text into the middle of the viewport, as a visitor could: by scrolling the window
   * and any container they can scroll themselves (overflow auto or scroll). Containers with
   * overflow hidden or clip are never scrolled: a visitor can't scroll them, so text outside
   * them is out of sight and stays unmeasured. (scrollIntoView would scroll those too, and
   * leave the page in a layout no visitor sees.)
   */
  function scrollToText(index) {
    const element = measured[index].element;
    const root = document.scrollingElement || document.documentElement;
    for (let node = element.parentElement; node && node !== root && node !== document.body; node = node.parentElement) {
      const style = getComputedStyle(node);
      const canY = userScrollable(style.overflowY) && node.scrollHeight > node.clientHeight;
      const canX = userScrollable(style.overflowX) && node.scrollWidth > node.clientWidth;
      if (!canY && !canX) {
        continue;
      }
      if (!movedContainers.has(node)) {
        movedContainers.set(node, { top: node.scrollTop, left: node.scrollLeft });
      }
      const box = node.getBoundingClientRect();
      const target = element.getBoundingClientRect();
      node.scrollTo({
        top: node.scrollTop + (canY ? target.top + target.height / 2 - (box.top + box.height / 2) : 0),
        left: node.scrollLeft + (canX ? target.left + target.width / 2 - (box.left + box.width / 2) : 0),
        behavior: 'instant',
      });
    }
    const target = element.getBoundingClientRect();
    window.scrollTo({
      top: window.scrollY + target.top + target.height / 2 - window.innerHeight / 2,
      left: window.scrollX + target.left + target.width / 2 - window.innerWidth / 2,
      behavior: 'instant',
    });
  }

  /* Puts every container the probe scrolled back where it was, and the window at the top. */
  function restoreScroll() {
    for (const [node, position] of movedContainers) {
      node.scrollTo({ top: position.top, left: position.left, behavior: 'instant' });
    }
    movedContainers.clear();
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  /*
   * Inline styles set through the CSSOM (element.style), with a record of what was there so it
   * can be put back exactly. This is allowed under a strict Content Security Policy, unlike
   * writing a style attribute. Returns the record; pass it to restoreInline.
   */
  function setInline(changes) {
    const saved = [];
    for (const { element, property, value } of changes) {
      saved.push({
        element,
        property,
        value: element.style.getPropertyValue(property),
        priority: element.style.getPropertyPriority(property),
      });
      element.style.setProperty(property, value, 'important');
    }
    return saved;
  }

  function restoreInline(saved) {
    for (const { element, property, value, priority } of saved.reverse()) {
      if (value === '') {
        element.style.removeProperty(property);
      } else {
        element.style.setProperty(property, value, priority);
      }
    }
  }

  /*
   * Glyphs only: backgrounds, borders and anything using currentcolor keep their colour,
   * because the fill colour is overridden rather than `color`. A constructed stylesheet
   * is used because a strict Content Security Policy can block injected <style> elements.
   */
  const HIDDEN = {
    '-webkit-text-fill-color': 'transparent',
    'text-shadow': 'none',
    '-webkit-text-stroke-width': '0',
    'text-decoration-color': 'transparent',
    'caret-color': 'transparent',
  };
  const hiddenDeclarations = Object.entries(HIDDEN)
    .map(([property, value]) => property + ': ' + value + ' !important;')
    .join(' ');
  const inkHider = new CSSStyleSheet();
  inkHider.replaceSync(['*', '*::before', '*::after', '*::marker', '*::placeholder', '*::first-letter', '*::first-line']
    .map((selector) => selector + ' { ' + hiddenDeclarations + ' }').join('\n'));

  let hiddenInline = [];

  function hideInk() {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, inkHider];
    // An inline !important declaration beats every stylesheet, so those are overridden inline too.
    const changes = [];
    for (const element of document.querySelectorAll('[style]')) {
      for (const [property, value] of Object.entries(HIDDEN)) {
        if (element.style.getPropertyPriority(property) === 'important') {
          changes.push({ element, property, value });
        }
      }
    }
    hiddenInline = setInline(changes);
  }

  function showInk() {
    restoreInline(hiddenInline);
    hiddenInline = [];
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== inkHider);
  }

  /* Fix verification: apply proposed colours, measure again, then put back what was there. */
  let overridden = [];

  function overrideInk(overrides) {
    restoreInk();
    const changes = [];
    for (const { selector, property, value } of overrides) {
      const element = document.querySelector(selector);
      if (element !== null) {
        changes.push({ element, property, value });
      }
    }
    overridden = setInline(changes);
  }

  function restoreInk() {
    restoreInline(overridden);
    overridden = [];
  }

  return { measureInk, glyphBoxes, scrollToText, restoreScroll, hideInk, showInk, overrideInk, restoreInk };
})
