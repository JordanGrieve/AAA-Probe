/*
 * Pages probe: the addresses of a site's other pages, for a check that scans more than one. It
 * judges nothing; PagePicker chooses among what it finds.
 *
 * Runs inside the scanned page. The file is a single function expression that returns this
 * probe's API:
 *
 *   read()   { page, sitemap, sitemapAddress, menu }: the page's own address now (after any
 *            redirects); the page addresses listed in the site's sitemap (sitemapAddress is where
 *            they were read, or null when no sitemap was found); and the links in the page's own
 *            menus (its navigation landmarks and its banner), each as an absolute address, in the
 *            order they appear.
 *
 * The sitemap is the one robots.txt names, or /sitemap.xml when it names none. A sitemap index
 * is followed one level down, to its first MAX_CHILD_SITEMAPS sitemaps: an index of indexes is
 * not followed further. Only sitemaps on the page's own origin are read: a fetch from here is the
 * page's own, so its answer from another site would need that site's permission (CORS) anyway.
 *
 * Every fetch is the page's: in the hosted scanner each one, and each redirect it follows, goes
 * through the scanner's request checks and its egress proxy like any request the page makes
 * (browser.RequestFilter), and counts against the page's request limit. Cookies are not sent.
 * A file over MAX_BYTES is dropped (its rest never read), an XML file that doesn't parse is
 * skipped, each fetch gives up after FETCH_TIMEOUT_MS, and the whole read after READ_TIMEOUT_MS,
 * so a slow site can't use up the page's own deadline (probe.timeout).
 * The browser's own XML parser reads the sitemap: it never loads external entities.
 *
 * isShown is not used: a menu hidden behind a button at this width is still the site's menu.
 */
(shared) => {
  'use strict';

  // The probes all take the shared helpers; this one needs none of them.
  void shared;

  /** The most of a robots.txt or sitemap read: a sitemap may be up to 50 MB, but its start is enough. */
  const MAX_BYTES = 1024 * 1024;
  /** How long one fetch may take before it is given up. */
  const FETCH_TIMEOUT_MS = 10000;
  /** How long one read may spend fetching, all its fetches together. */
  const READ_TIMEOUT_MS = 20000;
  /** The least time worth starting a fetch with: a timer may fire a moment early, leaving a sliver of it. */
  const MIN_FETCH_MS = 100;
  /** How many of a sitemap index's sitemaps are read: WordPress's lists posts, pages and more. */
  const MAX_CHILD_SITEMAPS = 5;
  /** The most addresses one read returns, from the sitemap and from the menus each. */
  const MAX_ADDRESSES = 2000;
  const SITEMAP_NS = 'http://www.sitemaps.org/schemas/sitemap/0.9';

  /** When the current read's time is up, as performance.now() counts. */
  let readEnds = 0;

  /** The answer's text, or null if it failed, wasn't 200, was over MAX_BYTES, or the read's time is up. */
  async function fetchText(address) {
    const allowed = Math.min(FETCH_TIMEOUT_MS, readEnds - performance.now());
    if (allowed < MIN_FETCH_MS) {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), allowed);
    try {
      const response = await fetch(address, { credentials: 'omit', signal: controller.signal });
      if (response.status !== 200 || !response.body) {
        return null;
      }
      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
      return new TextDecoder().decode(await new Blob(chunks).arrayBuffer());
    } catch {
      // A refused, failed or timed-out fetch: there is simply no such file to read.
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The address resolved against the page, or null if it isn't one, or is on another origin. */
  function sameOrigin(address) {
    try {
      const url = new URL(address, location.href);
      return url.origin === location.origin ? url.href : null;
    } catch {
      return null;
    }
  }

  /** The sitemaps robots.txt names, on this origin, in its order. */
  async function sitemapsInRobots() {
    const robots = await fetchText(new URL('/robots.txt', location.href).href);
    if (robots === null) {
      return [];
    }
    const named = [];
    for (const line of robots.split(/\r?\n/)) {
      const field = /^\s*sitemap\s*:\s*(\S+)/i.exec(line);
      const address = field && sameOrigin(field[1]);
      if (address && !named.includes(address)) {
        named.push(address);
      }
    }
    return named;
  }

  /** The text of each <loc> directly in each <child> of the root, if the root is <rootName>. */
  function locs(xml, rootName, child) {
    const root = xml.documentElement;
    if (root.localName !== rootName || (root.namespaceURI && root.namespaceURI !== SITEMAP_NS)) {
      return null;
    }
    const found = [];
    for (const entry of root.children) {
      if (entry.localName !== child) {
        continue;
      }
      const loc = [...entry.children].find((element) => element.localName === 'loc');
      const text = loc && loc.textContent.trim();
      if (text) {
        found.push(text);
      }
    }
    return found;
  }

  async function parsed(address) {
    const text = await fetchText(address);
    if (text === null) {
      return null;
    }
    const xml = new DOMParser().parseFromString(text, 'application/xml');
    return xml.getElementsByTagName('parsererror').length > 0 ? null : xml;
  }

  /** The page addresses a sitemap (or sitemap index, one level down) lists, or null if it isn't one. */
  async function readSitemap(address) {
    const xml = await parsed(address);
    if (xml === null) {
      return null;
    }
    const pages = locs(xml, 'urlset', 'url');
    if (pages !== null) {
      return pages;
    }
    const children = locs(xml, 'sitemapindex', 'sitemap');
    if (children === null) {
      return null;
    }
    const all = [];
    for (const child of children.map(sameOrigin).filter(Boolean).slice(0, MAX_CHILD_SITEMAPS)) {
      const childXml = await parsed(child);
      // Only a list of pages: an index inside an index is not followed.
      const childPages = childXml && locs(childXml, 'urlset', 'url');
      if (childPages) {
        all.push(...childPages);
      }
    }
    return all;
  }

  /** The links in the page's navigation landmarks and banner, as Chromium's accessibility tree names them. */
  function menuLinks() {
    // A Set keeps the order links were added in, and stops a menu of thousands of links costing
    // a comparison with every one before it; reading stops at the cap.
    const links = new Set();
    for (const region of document.querySelectorAll('nav, header, [role="navigation"], [role="banner"]')) {
      if (region.computedRole !== 'navigation' && region.computedRole !== 'banner') {
        continue;
      }
      for (const link of region.querySelectorAll('a[href]')) {
        // A link drawn in SVG has an object for its href, which no report of addresses can hold.
        if (typeof link.href !== 'string') {
          continue;
        }
        links.add(link.href);
        if (links.size === MAX_ADDRESSES) {
          return [...links];
        }
      }
    }
    return [...links];
  }

  async function read() {
    readEnds = performance.now() + READ_TIMEOUT_MS;
    // Where the page is now, after any redirects: the others are on its site, not the one typed.
    const page = location.href;
    const menu = menuLinks();
    const named = await sitemapsInRobots();
    const candidates = named.length > 0 ? named : [new URL('/sitemap.xml', location.href).href];
    for (const address of candidates) {
      const pages = await readSitemap(address);
      if (pages !== null && pages.length > 0) {
        return { page, sitemap: pages.slice(0, MAX_ADDRESSES), sitemapAddress: address, menu };
      }
    }
    return { page, sitemap: [], sitemapAddress: null, menu };
  }

  return { read };
};
