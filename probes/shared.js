/*
 * Helpers every probe shares, so no probe keeps a copy of its own that can drift.
 *
 * Runs inside the scanned page, in Probe's own world, like the probes: ProbeScripts.installer
 * runs this file in the same script that installs a probe, and passes what it returns to the
 * probe's function as its one argument. The file is a single function expression that returns
 * the helpers:
 *
 *   selectorFor(element)  A selector that matches exactly this element: the nearest unique id,
 *                         then a child path. Inside a shadow root, as axe writes it: the host's
 *                         selector, " >>> ", then the path inside the shadow root.
 *   htmlOf(element)       The element's outerHTML, cut to its first 300 characters.
 *   isShown(element)      Drawn on the page, and not hidden from assistive technology.
 *
 * Their self-test is probes/selftest/shared.html (SharedHelpersTest).
 */
(() => {
  'use strict';

  /** Longest HTML kept per element: the selector identifies it, this only helps a person read it. */
  const HTML_SAMPLE_LENGTH = 300;

  function isUniqueId(id) {
    return document.querySelectorAll('#' + CSS.escape(id)).length === 1;
  }

  function selectorFor(element) {
    const root = element.getRootNode();
    if (root instanceof ShadowRoot) {
      // As axe writes it: the host, then the element inside its shadow root. Not drawable on the screenshot.
      return selectorFor(root.host) + ' >>> ' + pathInside(element, root);
    }
    return pathInside(element, document);
  }

  /** The path to the element from the root element of its document or shadow root. */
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

  function isShown(element) {
    if (element.closest('[aria-hidden="true"], [hidden], [inert]')) {
      return false;
    }
    const style = getComputedStyle(element);
    return style.visibility !== 'hidden' && element.getClientRects().length > 0;
  }

  return { selectorFor, htmlOf, isShown };
})
