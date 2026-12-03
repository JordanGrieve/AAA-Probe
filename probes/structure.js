/*
 * Structure probe: the page's headings and landmarks, as assistive technology gets them.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API:
 *
 *   read()   The headings shown, in document order, each with its level and text; the landmark
 *            regions (banner, navigation, main, complementary, contentinfo, search, and named
 *            forms and regions), each with its role and name; and the blocks of text that sit
 *            outside every landmark, the outermost one of each.
 *
 * Roles, names and levels come from Chromium's own accessibility tree (element.computedRole,
 * computedName, switched on by PageLoader's --enable-blink-features=ComputedAccessibilityInfo),
 * so a header inside an article is not taken for the page's banner, and a heading's text is the
 * name a screen reader reads (a picture's alt text included).
 *
 * selectorFor, htmlOf and isShown are probes/shared.js's, passed in as `shared`.
 */
(shared) => {
  'use strict';

  const { selectorFor, htmlOf, isShown } = shared;
  const TEXT_SAMPLE_LENGTH = 120;
  /** The most blocks outside landmarks one read lists. */
  const MAX_OUTSIDE = 10;
  const LANDMARK_ROLES = new Set([
    'banner',
    'navigation',
    'main',
    'complementary',
    'contentinfo',
    'search',
    'form',
    'region',
  ]);
  /** Forms and regions are landmarks only when they have a name. */
  const NAMED_ONLY = new Set(['form', 'region']);

  function sample(text) {
    const flat = text.replace(/\s+/g, ' ').trim();
    return flat.length > TEXT_SAMPLE_LENGTH ? flat.slice(0, TEXT_SAMPLE_LENGTH) + '…' : flat;
  }

  function headingLevel(element) {
    const aria = parseInt(element.getAttribute('aria-level') || '', 10);
    if (aria >= 1) {
      return aria;
    }
    const tag = /^h([1-6])$/.exec(element.localName);
    return tag ? Number(tag[1]) : 2;
  }

  function read() {
    const headings = [];
    for (const element of document.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"]')) {
      if (element.computedRole !== 'heading' || !isShown(element)) {
        continue;
      }
      headings.push({
        selector: selectorFor(element),
        html: htmlOf(element),
        level: headingLevel(element),
        text: sample(element.computedName || ''),
      });
    }

    const landmarkElements = [];
    const landmarks = [];
    for (const element of document.querySelectorAll(
      'header, footer, nav, main, aside, form, section, search, [role]',
    )) {
      const role = element.computedRole;
      const name = (element.computedName || '').trim();
      if (!LANDMARK_ROLES.has(role) || (NAMED_ONLY.has(role) && name === '') || !isShown(element)) {
        continue;
      }
      landmarkElements.push(element);
      landmarks.push({ selector: selectorFor(element), html: htmlOf(element), role, name: sample(name) });
    }

    // Text outside every landmark: only on a page that has landmarks, where people moving by
    // landmark would pass over it. Each text's outermost ancestor that holds no landmark is listed.
    const outside = [];
    let limited = false;
    if (landmarkElements.length > 0 && document.body) {
      const inLandmark = (node) => landmarkElements.some((landmark) => landmark.contains(node));
      const holdsLandmark = (element) => landmarkElements.some((landmark) => element.contains(landmark));
      const listed = new Set();
      const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const text = texts.currentNode;
        const parent = text.parentElement;
        if (
          !parent ||
          text.data.trim() === '' ||
          inLandmark(text) ||
          !isShown(parent) ||
          parent.closest('script, style, noscript, template')
        ) {
          continue;
        }
        // A link to a place on the same page before the landmarks is a skip link, not content.
        const link = parent.closest('a[href^="#"]');
        if (link && !holdsLandmark(link)) {
          continue;
        }
        let block = parent;
        while (block.parentElement && block.parentElement !== document.body && !holdsLandmark(block.parentElement)) {
          block = block.parentElement;
        }
        if (listed.has(block) || [...listed].some((done) => done.contains(block))) {
          continue;
        }
        if (outside.length >= MAX_OUTSIDE) {
          limited = true;
          break;
        }
        listed.add(block);
        outside.push({
          selector: selectorFor(block),
          html: htmlOf(block),
          text: sample(block.innerText || block.textContent || ''),
        });
      }
    }
    return { headings, landmarks, outside, outsideLimited: limited };
  }

  return { read };
};
