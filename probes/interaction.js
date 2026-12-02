/*
 * Interaction probe: using the page with a keyboard, and by voice.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API. Java installs it in Probe's own world in the page (ProbeWorld.java), where the
 * page's scripts can't reach it, then drives a keyboard walk: it presses Tab
 * itself (a real key press, through Playwright) and after each press calls
 *
 *   start()          Puts the browser's "where Tab goes next" point at the top of the page.
 *   current()        The element focus is on now, described: where it is, what it is called,
 *                    and whether anything the page drew covers it.
 *   reveal(margin)   Scrolls just enough for the element and its outline to be in the window.
 *   blur() / refocus()  Takes focus off that element and gives it back, so Java can photograph
 *                    the element with and without focus and compare the two.
 *   finish(stopIds)  Once the walk is over: what Tab never reached although it looks clickable,
 *                    positive tabindex values, and whether a skip link's target is there.
 *   fieldLabels()    Voice control: form fields whose visible label is not part of their
 *                    accessible name, so saying the label does not reach them (WCAG 2.5.3).
 *
 * Accessible names and roles come from Chromium's own accessibility tree (element.computedName
 * and computedRole, switched on by PageLoader's --enable-blink-features=ComputedAccessibilityInfo),
 * the same names screen readers and voice control get. Without the switch they are empty.
 *
 * selectorFor and isUniqueId are copies of contrast.js's: there is no shared probe module yet.
 */
(() => {
  'use strict';

  /** How far apart the points tested for covering content are, at most, across one element. */
  const COVER_GRID = 4;
  const HTML_SAMPLE_LENGTH = 300;
  /** At most this many clickable-looking elements are reported, the first in page order. */
  const MAX_POINTER_ONLY = 25;
  /** Labels longer than this many words may not be meant as the label people say. */
  const LONG_LABEL_WORDS = 8;
  /** Words a visible label may carry that its name can leave out: they say the field is optional, not what it is. */
  const STATUS_WORDS = new Set(['required', 'optional']);

  const ids = new WeakMap();
  let nextId = 1;
  let startMarker = null;
  let blurred = null;

  function idOf(element) {
    if (!ids.has(element)) {
      ids.set(element, nextId++);
    }
    return ids.get(element);
  }

  const byId = new Map();

  function remember(element) {
    const id = idOf(element);
    byId.set(id, element);
    return id;
  }

  function isUniqueId(id) {
    return document.querySelectorAll('#' + CSS.escape(id)).length === 1;
  }

  /** A selector that matches exactly this element: the nearest unique id, then a child path. */
  function selectorFor(element) {
    const root = element.getRootNode();
    if (root instanceof ShadowRoot) {
      // As axe writes it: the host, then the element inside its shadow root. Not drawable on the screenshot.
      return selectorFor(root.host) + ' >>> ' + pathInside(element, root);
    }
    return pathInside(element, document);
  }

  function pathInside(element, root) {
    const parts = [];
    let node = element;
    while (node && node !== document.documentElement && node !== root) {
      if (node.id && root === document && isUniqueId(node.id)) {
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
    if (root === document) {
      parts.unshift('html');
    }
    return parts.join(' > ');
  }

  function htmlOf(element) {
    const html = element.outerHTML;
    return html.length > HTML_SAMPLE_LENGTH ? html.slice(0, HTML_SAMPLE_LENGTH) + '…' : html;
  }

  /** The element focus is really on: through shadow roots to the innermost active element. */
  function deepActive() {
    let active = document.activeElement;
    while (active && active.shadowRoot && active.shadowRoot.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    return active;
  }

  /** contains(), across shadow roots: is `inner` the element, or drawn inside it? */
  function containsComposed(outer, inner) {
    for (let node = inner; node; ) {
      if (node === outer) {
        return true;
      }
      const parent = node.parentNode;
      node = parent instanceof ShadowRoot ? parent.host : parent;
    }
    return false;
  }

  function isModal(element) {
    for (let node = element; node; ) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        if (node.matches(':modal') || (node.getAttribute('aria-modal') === 'true' &&
            ['dialog', 'alertdialog'].includes(node.getAttribute('role')))) {
          return true;
        }
      }
      const parent = node.parentNode;
      node = parent instanceof ShadowRoot ? parent.host : parent;
    }
    return false;
  }

  /** Fixed or sticky, or inside something that is: where it sits on the page depends on the scroll. */
  function isPinned(element) {
    for (let node = element; node && node.nodeType === Node.ELEMENT_NODE; ) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') {
        return true;
      }
      const parent = node.parentNode;
      node = parent instanceof ShadowRoot ? parent.host : parent;
    }
    return false;
  }

  /** The nearest fixed or sticky ancestor of what covers an element (a header, a banner), else the element itself. */
  function coverName(hit) {
    for (let node = hit; node && node.nodeType === Node.ELEMENT_NODE; node = node.parentElement) {
      const position = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky') {
        return selectorFor(node);
      }
    }
    return selectorFor(hit);
  }

  /**
   * Which of a grid of points across the part of the element inside the window show
   * something else: the element, its content or something it sits inside answers there,
   * otherwise it is covered.
   */
  function coverOf(element, visible) {
    let sampled = 0;
    let covered = 0;
    let coveredBy = null;
    const columns = Math.max(1, Math.min(COVER_GRID, Math.floor(visible.width / 4)));
    const rows = Math.max(1, Math.min(COVER_GRID, Math.floor(visible.height / 4)));
    for (let i = 0; i < columns; i++) {
      for (let j = 0; j < rows; j++) {
        const x = visible.x + ((i + 0.5) * visible.width) / columns;
        const y = visible.y + ((j + 0.5) * visible.height) / rows;
        const hit = hitAt(x, y);
        if (hit === null) {
          continue;
        }
        sampled++;
        if (!(containsComposed(element, hit) || containsComposed(hit, element))) {
          covered++;
          coveredBy ??= coverName(hit);
        }
      }
    }
    return { sampled, covered, coveredBy };
  }

  /** The element drawn on top at a point, looking into shadow roots. */
  function hitAt(x, y) {
    let hit = document.elementFromPoint(x, y);
    while (hit && hit.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) {
        break;
      }
      hit = inner;
    }
    return hit;
  }

  function nameOf(element) {
    return typeof element.computedName === 'string' ? element.computedName.replace(/\s+/g, ' ').trim() : '';
  }

  function roleOf(element) {
    return typeof element.computedRole === 'string' ? element.computedRole : '';
  }

  function positiveTabindex(element) {
    const value = Number.parseInt(element.getAttribute('tabindex') ?? '', 10);
    return Number.isFinite(value) && value > 0 ? value : 0;
  }

  /** Does the element take up space and get painted at all? */
  function isRendered(element) {
    if (element.getClientRects().length === 0) {
      return false;
    }
    // checkVisibility also knows content a closed <details> or content-visibility hides, which
    // keeps its boxes but isn't drawn or given a name.
    if (typeof element.checkVisibility === 'function' && !element.checkVisibility({ visibilityProperty: true })) {
      return false;
    }
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && style.visibility !== 'collapse';
  }

  /** The part of a box inside the window, or null when none of it is. */
  function insideWindow(rect, viewport) {
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(viewport.width, rect.right);
    const bottom = Math.min(viewport.height, rect.bottom);
    return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
  }

  /**
   * Scrolls just enough for the focused element and `margin` pixels round it to be inside the
   * window, where it fits: the browser brings a focused element into view but not its outline,
   * which can then be cut off at the window's edge and wrongly look too small. Returns the
   * element's part inside the window afterwards, and the window's size.
   */
  function reveal(margin) {
    const element = deepActive();
    const viewport = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };
    if (!element || element === document.body) {
      return { visible: null, viewport, parts: [] };
    }
    let rect = element.getBoundingClientRect();
    const nudge = (start, end, size) => {
      // Too big to fit: left where the browser put it. Scrolling its start edge to the window's
      // edge would put that edge under a sticky header, hiding its indicator. The edges the
      // window cuts off are not asked for (partsOf says which).
      if (end - start + 2 * margin > size) return 0;
      if (start - margin < 0) return start - margin;
      if (end + margin > size) return end + margin - size;
      return 0;
    };
    const dx = nudge(rect.left, rect.right, viewport.width);
    const dy = nudge(rect.top, rect.bottom, viewport.height);
    if (dx !== 0 || dy !== 0) {
      window.scrollBy(dx, dy);
      rect = element.getBoundingClientRect();
    }
    return { visible: insideWindow(rect, viewport), viewport, parts: partsOf(element, viewport) };
  }

  /**
   * The boxes 2.4.13 measures an indicator against, inside the window. An element is one box,
   * except a link or other inline element that wraps: then each line's piece is its own box (its
   * outline goes round each piece), not the one rectangle round them all. Each says which of its
   * edges the window cuts off: no indicator can be seen along those, so none is asked for.
   */
  function partsOf(element, viewport) {
    const parts = [];
    for (const rect of element.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) {
        continue;
      }
      const inside = insideWindow(rect, viewport);
      if (inside === null) {
        continue;
      }
      parts.push({
        ...inside,
        cutTop: rect.top < 0,
        cutRight: rect.right > viewport.width,
        cutBottom: rect.bottom > viewport.height,
        cutLeft: rect.left < 0,
      });
    }
    return parts;
  }

  function start() {
    // A marker at the very top of the page, focused and then removed after the first Tab:
    // Chromium then moves on to the first element in tab order, wherever focus was before. Its
    // tabindex is 1, the first of the positive values, so Tab still visits every element with a
    // positive tabindex first, as it does from the top of a freshly loaded page.
    blurred = null;
    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    startMarker = document.createElement('span');
    startMarker.tabIndex = 1;
    startMarker.setAttribute('data-probe-start', '');
    document.body.prepend(startMarker);
    startMarker.focus({ preventScroll: true });
  }

  function current() {
    if (startMarker) {
      startMarker.remove();
      startMarker = null;
    }
    // Every field, every time: Java reads this into a record whose numbers can't be left out.
    const nothing = {
      id: 0, selector: '', html: '', name: '', role: '', tabindex: 0, modal: false,
      box: null, pageTop: 0, pinned: false, viewport: null, visible: null, cover: null, browserRing: false,
    };
    const element = deepActive();
    if (!element || element === document.body || element === document.documentElement) {
      return { ...nothing, kind: 'none' };
    }
    const id = remember(element);
    const description = {
      ...nothing,
      id,
      selector: selectorFor(element),
      html: htmlOf(element),
      name: nameOf(element),
      role: roleOf(element),
      tabindex: positiveTabindex(element),
      modal: isModal(element),
    };
    if (element.localName === 'iframe' || element.localName === 'frame') {
      return { ...description, kind: 'frame' };
    }
    const rect = element.getBoundingClientRect();
    const viewport = { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight };
    const visible = insideWindow(rect, viewport);
    return {
      kind: 'element',
      ...description,
      box: { x: rect.left, y: rect.top, width: rect.width, height: rect.height },
      pageTop: rect.top + window.scrollY,
      pinned: isPinned(element),
      // outline-style auto is the ring the browser draws itself, as it chooses.
      browserRing: getComputedStyle(element).outlineStyle === 'auto',
      viewport,
      visible,
      cover: visible === null ? { sampled: 0, covered: 0, coveredBy: null } : coverOf(element, visible),
    };
  }

  function blur() {
    blurred = deepActive();
    if (blurred && blurred !== document.body) {
      blurred.blur();
    }
  }

  function refocus() {
    if (blurred && blurred.isConnected) {
      blurred.focus({ preventScroll: true });
    }
    blurred = null;
  }

  /** Looks clickable: its own pointer cursor, not one it inherits from a clickable parent. */
  function looksClickable(element, style) {
    if (style.cursor !== 'pointer') {
      return false;
    }
    const parent = element.parentElement;
    return !parent || getComputedStyle(parent).cursor !== 'pointer';
  }

  function hasFocusableInside(element) {
    for (const child of element.querySelectorAll('*')) {
      if (child.tabIndex >= 0 && !child.matches(':disabled')) {
        return true;
      }
    }
    return false;
  }

  function finish(stopIds) {
    const reached = stopIds.map((id) => byId.get(id)).filter((element) => element !== undefined);

    const pointerOnly = [];
    for (const element of document.body.querySelectorAll('*')) {
      if (pointerOnly.length >= MAX_POINTER_ONLY) {
        break;
      }
      if (element.tabIndex >= 0 || element.matches('label, label *, summary, :disabled, [aria-hidden="true"] *, [aria-hidden="true"]')) {
        continue;
      }
      const style = getComputedStyle(element);
      if (!looksClickable(element, style) || !isRendered(element)) {
        continue;
      }
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) {
        continue;
      }
      if (reached.some((r) => containsComposed(r, element) || containsComposed(element, r)) || hasFocusableInside(element)) {
        continue;
      }
      pointerOnly.push({ selector: selectorFor(element), html: htmlOf(element), name: nameOf(element), role: roleOf(element) });
    }

    const tabindexes = [];
    for (const element of document.querySelectorAll('[tabindex]')) {
      const value = positiveTabindex(element);
      if (value > 0 && isRendered(element)) {
        tabindexes.push({ selector: selectorFor(element), html: htmlOf(element), name: nameOf(element), tabindex: value });
      }
    }

    // A skip link is an in-page link among the first stops; only the first is checked.
    let skipLink = null;
    for (const element of reached.slice(0, 3)) {
      const href = element.localName === 'a' ? element.getAttribute('href') ?? '' : '';
      if (href.startsWith('#') && href.length > 1) {
        let fragment = href.slice(1);
        try {
          fragment = decodeURIComponent(fragment);
        } catch {
          // Keep it as written.
        }
        const target = document.getElementById(fragment) ?? document.getElementsByName(fragment)[0] ?? null;
        skipLink = {
          selector: selectorFor(element),
          html: htmlOf(element),
          name: nameOf(element),
          href,
          targetFound: target !== null,
          targetShown: target !== null && isRendered(target),
        };
        break;
      }
    }

    if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }
    window.scrollTo(0, 0);
    return { pointerOnly, tabindexes, skipLink };
  }

  /** Lower case, letters and digits only, one space between words. */
  function words(text) {
    return text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  /** The text of a label that is drawn on screen: not the control's own text, nothing hidden. */
  function visibleText(label, control) {
    const parts = [];
    const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || containsComposed(control, parent) || !isRendered(parent) || isClippedAway(parent, label)) {
        continue;
      }
      parts.push(node.data);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  /** Inside a box of 1px or less that clips its content: the "visually hidden" pattern. */
  function isClippedAway(element, upTo) {
    for (let node = element; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.overflow !== 'visible' || style.clipPath !== 'none' || style.clip !== 'auto') {
        const box = node.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1) {
          return true;
        }
      }
      if (node === upTo) {
        break;
      }
    }
    return false;
  }

  function containsWords(haystack, needle) {
    return (' ' + haystack + ' ').includes(' ' + needle + ' ');
  }

  function fieldLabels() {
    const results = [];
    for (const field of document.querySelectorAll('input:not([type="hidden"]), select, textarea')) {
      if (!field.labels || field.labels.length === 0 || !isRendered(field) || field.closest('[aria-hidden="true"]')) {
        continue;
      }
      const label = Array.from(field.labels).map((l) => visibleText(l, field)).filter((t) => t !== '').join(' ');
      const said = words(label);
      if (!/[\p{L}\p{N}]/u.test(said)) {
        continue;
      }
      const name = nameOf(field);
      const named = words(name);
      const withoutStatus = said.split(' ').filter((w) => !STATUS_WORDS.has(w)).join(' ');
      if (containsWords(named, said) || (withoutStatus !== '' && containsWords(named, withoutStatus))) {
        continue;
      }
      results.push({
        selector: selectorFor(field),
        html: htmlOf(field),
        label,
        name,
        role: roleOf(field),
        longLabel: said.split(' ').length > LONG_LABEL_WORDS,
      });
    }
    return results;
  }

  return { start, current, reveal, blur, refocus, finish, fieldLabels };
})
