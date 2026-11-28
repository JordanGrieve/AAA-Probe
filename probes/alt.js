/*
 * Alt text probe: every picture shown on the page, with its alt text and the text around it.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API:
 *
 *   read()   Each <img> and <input type="image"> that is drawn and not hidden from assistive
 *            technology, in document order: its alt attribute (null when there is none), its
 *            size on screen, its link's or button's text (without the picture), its figure's
 *            caption, and the text right beside it. Java (audit.AltAudit) decides what to raise.
 *
 * selectorFor and isUniqueId are copies of contrast.js's: there is no shared probe module yet.
 */
(() => {
  'use strict';

  const HTML_SAMPLE_LENGTH = 300;
  const TEXT_SAMPLE_LENGTH = 300;
  /** The most pictures one read describes. */
  const MAX_IMAGES = 300;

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

  function flat(text) {
    const one = (text || '').replace(/\s+/g, ' ').trim();
    return one.length > TEXT_SAMPLE_LENGTH ? one.slice(0, TEXT_SAMPLE_LENGTH) : one;
  }

  function isShown(element) {
    if (element.closest('[aria-hidden="true"], [hidden], [inert]')) {
      return false;
    }
    return getComputedStyle(element).visibility !== 'hidden' && element.getClientRects().length > 0;
  }

  /** The first text met beside the picture, after it and then before it, within its parent. */
  function besideText(element) {
    for (const step of ['nextSibling', 'previousSibling']) {
      for (let node = element[step]; node; node = node[step]) {
        const text = flat(node.nodeType === Node.TEXT_NODE ? node.data : node.nodeType === Node.ELEMENT_NODE ? node.innerText : '');
        if (text !== '') {
          return text;
        }
      }
    }
    return '';
  }

  function read() {
    const images = [];
    for (const element of document.querySelectorAll('img, input[type="image"]')) {
      if (images.length >= MAX_IMAGES) {
        break;
      }
      if (!isShown(element)) {
        continue;
      }
      const box = element.getBoundingClientRect();
      const control = element.closest('a[href], button');
      const figure = element.closest('figure');
      const caption = figure ? figure.querySelector('figcaption') : null;
      images.push({
        selector: selectorFor(element),
        html: htmlOf(element),
        alt: element.getAttribute('alt'),
        width: Math.round(box.width),
        height: Math.round(box.height),
        linkText: control ? flat(control.innerText) : '',
        caption: caption ? flat(caption.innerText) : '',
        besideText: control ? '' : besideText(element),
      });
    }
    return { images };
  }

  return { read };
})
