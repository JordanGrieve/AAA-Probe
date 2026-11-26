// Whose bot check the page is, or null when it is the site's own page (BotCheckPage.java). Each
// test looks for what only that service's check page has, not for words a site could use: a
// site's own page titled "Just a moment..." is still the site's page.
() => {
  const title = document.title.trim();
  const has = (selector) => document.querySelector(selector) !== null;
  const loads = (part) =>
    [...document.querySelectorAll("iframe[src], script[src]")].some((element) => element.src.includes(part));

  // Cloudflare's challenge ("Just a moment..."): its script sets _cf_chl_opt before it runs.
  if (typeof window._cf_chl_opt === "object" && window._cf_chl_opt !== null) return "Cloudflare";
  if (title === "Vercel Security Checkpoint") return "Vercel";
  // DataDome's block page is a frame from its captcha service.
  if (loads("captcha-delivery.com")) return "DataDome";
  // HUMAN (PerimeterX) puts its press-and-hold check in #px-captcha.
  if (has("#px-captcha")) return "HUMAN";
  // Imperva (Incapsula) answers with a frame of its own resource.
  if (loads("/_Incapsula_Resource")) return "Imperva";
  // AWS WAF's challenge and CAPTCHA pages set gokuProps for their script.
  if (typeof window.gokuProps === "object" && window.gokuProps !== null) return "AWS WAF";
  // Akamai's "Access Denied" page gives a reference at errors.edgesuite.net.
  if (/^access denied$/i.test(title) && (document.body?.innerHTML ?? "").includes("errors.edgesuite.net")) {
    return "Akamai";
  }
  return null;
};
