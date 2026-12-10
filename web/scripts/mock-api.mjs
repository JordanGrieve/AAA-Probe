// A stand-in for the hosted scanner's API (FRONTEND-PLAN §5, "The API contract"), so the scan
// flow can be built and tested without the Java service, Postgres or a browser. It answers
// the way service/src/main/java/dev/probe/api/AuditController.java does: the same paths, status
// codes, field names, error bodies and CORS rules. Reports and screenshots are the engine's
// real fixtures from web/fixtures/. Node's own http module only, so it adds no dependency.
//
//   node scripts/mock-api.mjs [port]            (default 3199)
//   PROBE_MOCK_ORIGINS=http://localhost:3000    origins allowed by CORS, comma-separated
//
// What happens is chosen by the host name of the submitted address (README, "The mock API"):
//   anything else             queued, then each stage, then done with the fix-groups report
//   audit.test, axe.test,     the same, with that fixture's report
//   reveal.test, fix-groups.test,
//   reflow.test, structure.test, alt.test
//   stuck.test                stops at "loading-page" and stays there
//   fail-blocked-address.test, fail-load-failed.test, fail-site-blocked.test, fail-timeout.test,
//   fail-internal.test
//                             runs, then fails with that failure code
//   invalid-url.test          400 invalid-url (so does an address that isn't http or https)
//   blocked-address.test      400 blocked-address (so do localhost and private IPv4 addresses)
//   rate-limited.test         429 rate-limited (limit "address"), Retry-After: 30
//   site-limited.test         429 rate-limited (limit "site"), Retry-After: 7200
//   daily-limited.test        429 rate-limited (limit "daily"), Retry-After: 36000
//   bot-check.test            403 bot-check-failed, as if Cloudflare refused the token
// Each GET of an audit moves it one step on, so a test sees every stage however fast it polls.
// Submitting the same address again within an hour answers 200 with the earlier audit
// unless it failed, as the real service does. The service being down is the mock not running.
//
// A check of several pages ("pages" from 2 to 5; anything but a whole number from 1 to 5 is 400
// invalid-pages): the address is scanned as above, chosen by its host name, and each GET of the
// check moves its pages on a step. When the first page finishes, the others appear (up to
// pages - 1 of /products/, /about/, /blog/ and /contact/, with the axe, audit, reveal and reflow
// reports) and go through queued, loading and measuring together. By host name:
//   anything else             the other pages come from the sitemap
//   menu.test                 from the links in the menu
//   none.test                 none found: only the first page is checked
//   unread.test               the scanner couldn't look: only the first page is checked
//   one-fails.test            the second of the other pages times out
//   limited-check.test        the site's daily limit lets one other page in (stoppedBy "site")
// A first page that fails ends the check with no others. The same address and pages again
// within an hour answers 200 with the earlier check.
//
// The bot check (service: api/BotCheck.java): the mock also serves a stand-in for Cloudflare
// Turnstile's script at /turnstile/v0/api.js, which the scan build loads instead of Cloudflare's
// (scripts/build-scan.mjs). Its widget shows nothing and hands out tokens "mock-token-<n>". A
// scan that starts something needs one the mock issued and hasn't seen before (each works once,
// as Cloudflare's do); without, 403 bot-check-failed. PROBE_MOCK_BOT_CHECK=off turns this off,
// for a build without NEXT_PUBLIC_TURNSTILE_SITE_KEY.
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const port = Number(process.argv[2] ?? 3199);
const DEFAULT_ORIGINS = [
  "http://localhost:3000", // next dev
  "http://127.0.0.1:3000", // npm run serve
  "http://127.0.0.1:3101", // the e2e tests' build with the API (playwright.config.ts)
  "http://127.0.0.1:8001", // CI's WCAG Checker run on that build (.github/workflows/web.yml)
];
const allowedOrigins = new Set(
  (process.env.PROBE_MOCK_ORIGINS ?? DEFAULT_ORIGINS.join(","))
    .split(",")
    .map((o) => o.trim())
    .filter((o) => o !== ""),
);

const fixture = (file) => new URL(`../fixtures/${file}`, import.meta.url);
const FIXTURES = ["fix-groups", "audit", "axe", "reveal", "reflow", "structure", "alt"];
const reports = Object.fromEntries(
  FIXTURES.map((name) => [name, JSON.parse(readFileSync(fixture(`${name}.json`), "utf-8"))]),
);
const screenshots = Object.fromEntries(FIXTURES.map((name) => [name, readFileSync(fixture(`${name}.jpg`))]));
// The reflow check's screenshots, 320 pixels wide (each report's reflow.evidence).
const narrowShots = Object.fromEntries(FIXTURES.map((name) => [name, readFileSync(fixture(`${name}-320.jpg`))]));
const presets = JSON.parse(readFileSync(new URL("./mock-api-presets.json", import.meta.url), "utf-8"));

// The real service's failure messages (worker/AuditWorker.java, jobs/AuditJobs.java).
const FAILURE_MESSAGES = {
  "blocked-address": (host) => `${host} points to a private address, which WCAG Checker doesn't scan.`,
  "load-failed": () => "Couldn't load the page: net::ERR_NAME_NOT_RESOLVED",
  "site-blocked": (host) =>
    `${host} showed Cloudflare's bot check instead of its page, so there was nothing of the site's to scan.`,
  timeout: () => "The page didn't finish loading and measuring within 120 seconds, so the scan was stopped.",
  internal: () => "Something went wrong in the scanner. Try again in a few minutes.",
};

const QUEUED = { status: "queued", stage: null };
// A worker has claimed the audit but not yet started the browser: the real service's stage is null.
const CLAIMED = { status: "running", stage: null };
const STARTING = { status: "running", stage: "starting-browser" };
const LOADING = { status: "running", stage: "loading-page" };
const MEASURING = { status: "running", stage: "measuring" };
const done = (fixtureName) => ({ status: "done", stage: null, fixture: fixtureName });
const failed = (code) => ({ status: "failed", stage: null, failure: code });

/** The steps an audit of this address goes through, one per GET. */
function stepsFor(host) {
  const failure = /^fail-(blocked-address|load-failed|site-blocked|timeout|internal)\.test$/.exec(host);
  if (failure !== null) {
    const code = failure[1];
    // The worker checks the address again before starting a browser.
    if (code === "blocked-address") return [QUEUED, CLAIMED, failed(code)];
    if (code === "internal") return [QUEUED, CLAIMED, STARTING, failed(code)];
    if (code === "load-failed") return [QUEUED, CLAIMED, STARTING, LOADING, failed(code)];
    return [QUEUED, CLAIMED, STARTING, LOADING, MEASURING, failed(code)];
  }
  if (host === "stuck.test") return [QUEUED, CLAIMED, STARTING, LOADING];
  const named = /^([a-z-]+)\.test$/.exec(host);
  const fixtureName = named !== null && FIXTURES.includes(named[1]) ? named[1] : "fix-groups";
  return [QUEUED, CLAIMED, STARTING, LOADING, MEASURING, done(fixtureName)];
}

const audits = new Map();
const CACHE_WINDOW_MS = 60 * 60 * 1000;
const BOT_CHECK = process.env.PROBE_MOCK_BOT_CHECK !== "off";
const BOT_CHECK_FAILED =
  "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.";
const spentTokens = new Set();

// The stand-in for Turnstile's script: the same three calls Probe uses (lib/turnstile.ts). Like
// Cloudflare's, its widget hands out a token soon after it renders and a new one after reset.
const FAKE_TURNSTILE = `(() => {
  let issued = 0;
  const widgets = new Map();
  const issue = (id) => setTimeout(() => {
    const options = widgets.get(id);
    // Unique across pages, not only within one: tests run in parallel against one mock.
    if (options) options.callback("mock-token-" + Date.now() + String(++issued) + String(Math.random()).slice(2, 10));
  }, 20);
  window.turnstile = {
    render(container, options) {
      const id = "w" + (widgets.size + 1) + "-" + Math.random().toString(36).slice(2);
      widgets.set(id, options);
      issue(id);
      return id;
    },
    reset(id) { issue(id); },
    remove(id) { widgets.delete(id); },
  };
})();
`;

function addAudit(id, url, steps, step = 0) {
  const audit = { id, url, steps, step, createdAt: new Date().toISOString(), finishedAt: null };
  audits.set(id, audit);
  return audit;
}

// The presets: finished audits that exist from the start.
for (const [name, id] of Object.entries(presets.done)) {
  addAudit(id, `https://${name}.test/`, [done(name)]);
}
for (const [code, id] of Object.entries(presets.failed)) {
  addAudit(id, `https://fail-${code}.test/`, [failed(code)]);
}
// Stays running, for the permalink of an audit that isn't finished.
addAudit(presets.running, "https://stuck.test/", [LOADING]);

const checks = new Map();
/** Where a check's other pages are, after its address, and the report each one shows. */
const OTHER_PAGES = [
  ["products/", "axe"],
  ["about/", "audit"],
  ["blog/", "reveal"],
  ["contact/", "reflow"],
];

/**
 * What a check of this address finds once its first page is scanned: where the other pages came
 * from, the limit that kept some out, and each other page's address and steps.
 */
function checkPlan(url, host, pages) {
  const origin = new URL(url).origin;
  const others = OTHER_PAGES.slice(0, pages - 1).map(([path, fixtureName], index) => ({
    url: `${origin}/${path}`,
    steps:
      host === "one-fails.test" && index === 1
        ? [QUEUED, LOADING, MEASURING, failed("timeout")]
        : [QUEUED, LOADING, MEASURING, done(fixtureName)],
  }));
  if (host === "none.test") return { foundIn: "none", stoppedBy: null, others: [] };
  if (host === "unread.test") return { foundIn: "unread", stoppedBy: null, others: [] };
  if (host === "limited-check.test") return { foundIn: "sitemap", stoppedBy: "site", others: others.slice(0, 1) };
  return { foundIn: host === "menu.test" ? "menu" : "sitemap", stoppedBy: null, others };
}

/** `plan` is what the first page's scan will find, or null once it has (or for a preset). */
function addCheck(id, url, pages, ids, plan, found = { foundIn: null, stoppedBy: null }) {
  const check = { id, url, pages, ids, plan, ...found, createdAt: new Date().toISOString() };
  checks.set(id, check);
  return check;
}

const finishedStatus = (audit) => ["done", "failed"].includes(current(audit).status);

/** The GET body of a check, as the contract has it. */
function checkView(check) {
  const pages = check.ids.map((id) => audits.get(id));
  return {
    id: check.id,
    url: check.url,
    pages: check.pages,
    status: check.plan === null && pages.every(finishedStatus) ? "done" : "running",
    createdAt: check.createdAt,
    foundIn: check.foundIn,
    stoppedBy: check.stoppedBy,
    audits: pages.map((audit) => {
      const body = view(audit);
      return { id: body.id, url: body.url, status: body.status, stage: body.stage, failure: body.failure };
    }),
  };
}

/** One step on: each unfinished page moves on, and the first page's finishing adds the others. */
function advanceCheck(check) {
  for (const id of check.ids) {
    const audit = audits.get(id);
    if (!finishedStatus(audit)) audit.step += 1;
  }
  const first = audits.get(check.ids[0]);
  if (check.plan !== null && finishedStatus(first)) {
    if (current(first).status === "done") {
      check.foundIn = check.plan.foundIn;
      check.stoppedBy = check.plan.stoppedBy;
      for (const other of check.plan.others) check.ids.push(addAudit(randomUUID(), other.url, other.steps).id);
    }
    check.plan = null;
  }
}

// The preset checks: each page is a finished audit with a fixture's report, a failure, or one
// that stays queued or measuring.
for (const preset of Object.values(presets.checks)) {
  const ids = preset.audits.map((page) => {
    const steps =
      page.fixture !== undefined
        ? [done(page.fixture)]
        : page.failure !== undefined
          ? [failed(page.failure)]
          : [page.stays === "measuring" ? MEASURING : QUEUED];
    return addAudit(page.id, page.url, steps).id;
  });
  addCheck(preset.id, preset.audits[0].url, preset.pages, ids, null, {
    foundIn: preset.foundIn,
    stoppedBy: preset.stoppedBy,
  });
}

function current(audit) {
  return audit.steps[Math.min(audit.step, audit.steps.length - 1)];
}

/** The GET body, every field present, as AuditController.AuditView. */
function view(audit) {
  const now = current(audit);
  const finished = now.status === "done" || now.status === "failed";
  if (finished && audit.finishedAt === null) audit.finishedAt = new Date().toISOString();
  const host = new URL(audit.url).hostname;
  return {
    id: audit.id,
    url: audit.url,
    status: now.status,
    stage: now.stage,
    createdAt: audit.createdAt,
    finishedAt: finished ? audit.finishedAt : null,
    failure: now.status === "failed" ? { code: now.failure, message: FAILURE_MESSAGES[now.failure](host) } : null,
    report: now.status === "done" ? reports[now.fixture] : null,
    screenshot: now.status === "done" ? `/v1/audits/${audit.id}/screenshot` : null,
    reflowScreenshot: now.status === "done" ? `/v1/audits/${audit.id}/screenshot-320` : null,
  };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PRIVATE_IPV4 = /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/;

function send(response, status, body, headers = {}) {
  response.writeHead(status, { "Content-Type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function error(response, status, code, message, headers = {}) {
  send(response, status, { error: code, message }, headers);
}

const notFound = (response) => error(response, 404, "not-found", "There's no audit with that id.");

/** The UrlGuard checks the mock can make without DNS, plus the scenario host names. */
function checkUrl(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return { refused: ["invalid-url", "Enter the address of a web page, starting with https://."] };
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return { refused: ["invalid-url", "Enter the address of a web page, starting with https://."] };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { refused: ["invalid-url", "Only http:// and https:// addresses can be scanned."] };
  }
  if (url.port !== "") return { refused: ["invalid-url", "Only the standard ports (80 and 443) can be scanned."] };
  const host = url.hostname;
  if (host === "invalid-url.test") return { refused: ["invalid-url", `Couldn't find a site called ${host}.`] };
  if (host === "blocked-address.test" || host === "localhost" || PRIVATE_IPV4.test(host)) {
    return { refused: ["blocked-address", `${host} points to a private address, which WCAG Checker doesn't scan.`] };
  }
  url.hash = "";
  return { url: url.href, host };
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf-8");
}

async function submit(request, response) {
  const unreadable = () =>
    error(response, 400, "invalid-url", 'Send the address as JSON, like {"url": "https://example.com/"}.');
  if (!(request.headers["content-type"] ?? "").startsWith("application/json")) return unreadable();
  let body;
  try {
    body = JSON.parse(await readBody(request));
  } catch {
    return unreadable();
  }
  const checked = checkUrl(body?.url);
  if (checked.refused !== undefined) return error(response, 400, ...checked.refused);
  const pages = body?.pages ?? 1;
  if (!Number.isInteger(pages) || pages < 1 || pages > 5) {
    return error(response, 400, "invalid-pages", "Ask for a whole number of pages from 1 to 5.");
  }
  // The cache: the same address within the window gets the earlier audit (or, for several pages,
  // the earlier check of as many), unless it failed. It comes before the limits and the bot
  // check, as in the service: it starts nothing.
  const fresh = (createdAt) => Date.now() - Date.parse(createdAt) < CACHE_WINDOW_MS;
  if (pages > 1) {
    for (const check of checks.values()) {
      const first = audits.get(check.ids[0]);
      if (check.url === checked.url && check.pages === pages && fresh(check.createdAt)) {
        if (current(first).status !== "failed") {
          return send(response, 200, { id: first.id, status: current(first).status, check: check.id });
        }
      }
    }
  } else {
    for (const audit of audits.values()) {
      if (audit.url === checked.url && fresh(audit.createdAt) && current(audit).status !== "failed") {
        return send(response, 200, { id: audit.id, status: current(audit).status, check: null });
      }
    }
  }
  const limited = {
    "rate-limited.test": ["address", 30, "Too many scans from your address. Try again in 30 seconds."],
    "site-limited.test": [
      "site",
      7200,
      "WCAG Checker has scanned this site as many times as it allows in a day. Try again in 2 hours.",
    ],
    "daily-limited.test": [
      "daily",
      36000,
      "WCAG Checker has run as many scans as it can today. Try again in 10 hours.",
    ],
  }[checked.host];
  if (limited !== undefined) {
    const [limit, seconds, message] = limited;
    return send(response, 429, { error: "rate-limited", message, limit }, { "Retry-After": String(seconds) });
  }
  if (BOT_CHECK) {
    const token = body?.turnstileToken;
    const good = typeof token === "string" && /^mock-token-\d+$/.test(token) && !spentTokens.has(token);
    if (typeof token === "string") spentTokens.add(token);
    if (!good || checked.host === "bot-check.test") return error(response, 403, "bot-check-failed", BOT_CHECK_FAILED);
  }
  const audit = addAudit(randomUUID(), checked.url, stepsFor(checked.host));
  if (pages === 1) return send(response, 202, { id: audit.id, status: "queued", check: null });
  const check = addCheck(randomUUID(), checked.url, pages, [audit.id], checkPlan(checked.url, checked.host, pages));
  send(response, 202, { id: audit.id, status: "queued", check: check.id });
}

/** CORS as CorsConfig sets it up: the allowed origins only; anything else gets 403. */
function cors(request, response) {
  const origin = request.headers.origin;
  if (origin === undefined) return true; // Not a browser request from another origin: curl, say.
  response.setHeader("Vary", "Origin");
  if (!allowedOrigins.has(origin)) {
    response.writeHead(403, { "Content-Type": "text/plain" });
    response.end("Invalid CORS request");
    return false;
  }
  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Expose-Headers", "Retry-After");
  if (request.method === "OPTIONS") {
    response.writeHead(200, {
      "Access-Control-Allow-Methods": "GET,POST",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Max-Age": "3600",
    });
    response.end();
    return false;
  }
  return true;
}

createServer(async (request, response) => {
  if (!cors(request, response)) return;
  const path = (request.url ?? "/").split("?")[0];
  const parts = path.split("/").filter((p) => p !== "");
  if (path === "/turnstile/v0/api.js" && request.method === "GET") {
    response.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" });
    return response.end(FAKE_TURNSTILE);
  }
  // /v1/audits
  if (parts.length === 2 && parts[0] === "v1" && parts[1] === "audits" && request.method === "POST") {
    return submit(request, response);
  }
  if (
    parts.length >= 3 &&
    parts.length <= 4 &&
    parts[0] === "v1" &&
    parts[1] === "audits" &&
    request.method === "GET"
  ) {
    const audit = UUID.test(parts[2]) ? audits.get(parts[2].toLowerCase()) : undefined;
    if (audit === undefined) return notFound(response);
    // /v1/audits/{id}
    if (parts.length === 3) {
      const body = view(audit);
      audit.step += 1;
      return send(response, 200, body);
    }
    // /v1/audits/{id}/screenshot and /v1/audits/{id}/screenshot-320
    const now = current(audit);
    const shots = { screenshot: screenshots, "screenshot-320": narrowShots }[parts[3]];
    if (shots === undefined || now.status !== "done") return notFound(response);
    response.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400, immutable" });
    return response.end(shots[now.fixture]);
  }
  // /v1/checks/{id}
  if (parts.length === 3 && parts[0] === "v1" && parts[1] === "checks" && request.method === "GET") {
    const check = UUID.test(parts[2]) ? checks.get(parts[2].toLowerCase()) : undefined;
    if (check === undefined) return error(response, 404, "not-found", "There's no check with that id.");
    const body = checkView(check);
    advanceCheck(check);
    return send(response, 200, body);
  }
  error(response, 404, "not-found", "No such address in the API.");
}).listen(port, "127.0.0.1", () => {
  console.log(`Mock WCAG Checker API at http://127.0.0.1:${port}/ (origins: ${[...allowedOrigins].join(", ")})`);
});
