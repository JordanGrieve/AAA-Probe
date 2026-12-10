import { describe, expect, it } from "vitest";
import {
  addressToScan,
  auditViewPage,
  failureCode,
  getAudit,
  getCheck,
  parseAudit,
  parseCheck,
  progressStep,
  retryAfterSeconds,
  scanApiBase,
  screenshotAddress,
  submitScan,
  type Audit,
  type Check,
  type Fetch,
} from "@/lib/scan-api";
import { fixtureJson } from "../fixtures";

const API = "https://api.example.com";
const ID = "00000000-0000-4000-8000-000000000001";
const CHECK_ID = "00000000-0000-4000-8000-0000000000c1";

/** A fetch that answers once with this status, body and headers, and records what was asked. */
function answering(status: number, body: unknown, headers: Record<string, string> = {}) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fetchFn: Fetch = async (url, init) => {
    calls.push({ url, init });
    const text = typeof body === "string" ? body : JSON.stringify(body);
    return new Response(text, { status, headers: { "Content-Type": "application/json", ...headers } });
  };
  return { fetchFn, calls };
}

const failing: Fetch = async () => {
  throw new TypeError("Failed to fetch");
};

/** An audit as the service sends it (AuditController.AuditView), with these fields changed. */
function auditBody(changes: Partial<Record<keyof Audit, unknown>> = {}) {
  return {
    id: ID,
    url: "https://example.com/",
    status: "queued",
    stage: null,
    createdAt: "2026-11-22T10:00:00Z",
    finishedAt: null,
    failure: null,
    report: null,
    screenshot: null,
    reflowScreenshot: null,
    ...changes,
  };
}

describe("scanApiBase", () => {
  it("is null when the variable isn't set or is blank", () => {
    expect(scanApiBase(undefined)).toBeNull();
    expect(scanApiBase("")).toBeNull();
    expect(scanApiBase("   ")).toBeNull();
  });

  it("is the address without a trailing slash", () => {
    expect(scanApiBase("https://api.example.com/")).toBe("https://api.example.com");
    expect(scanApiBase(" https://api.example.com/probe// ")).toBe("https://api.example.com/probe");
    expect(scanApiBase("http://127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
  });

  it("is null for anything that isn't an http or https address", () => {
    expect(scanApiBase("api.example.com")).toBeNull();
    expect(scanApiBase("javascript:alert(1)")).toBeNull();
    expect(scanApiBase("ftp://example.com/")).toBeNull();
  });
});

describe("addressToScan", () => {
  it("trims, and adds https:// when no scheme was typed", () => {
    expect(addressToScan("  example.com/page ")).toBe("https://example.com/page");
    expect(addressToScan("http://example.com/")).toBe("http://example.com/");
    expect(addressToScan("HTTPS://example.com/")).toBe("HTTPS://example.com/");
  });

  it("keeps any other scheme, for the service to refuse in its own words", () => {
    expect(addressToScan("ftp://example.com/")).toBe("ftp://example.com/");
  });

  it("is null when nothing was typed", () => {
    expect(addressToScan("")).toBeNull();
    expect(addressToScan("   ")).toBeNull();
  });
});

describe("submitScan", () => {
  it("POSTs the address as JSON to /v1/audits", async () => {
    const { fetchFn, calls } = answering(202, { id: ID, status: "queued" });
    await submitScan(API, "https://example.com/", fetchFn);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${API}/v1/audits`);
    expect(calls[0]?.init?.method).toBe("POST");
    expect(calls[0]?.init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ url: "https://example.com/" }));
  });

  it("sends the bot check's token with the address when there is one", async () => {
    const { fetchFn, calls } = answering(202, { id: ID, status: "queued" });
    await submitScan(API, "https://example.com/", fetchFn, "token-1");
    expect(calls[0]?.init?.body).toBe(JSON.stringify({ url: "https://example.com/", turnstileToken: "token-1" }));
  });

  it("is started with the id on 202 (queued) and on 200 (the same address, scanned recently)", async () => {
    expect(await submitScan(API, "https://example.com/", answering(202, { id: ID, status: "queued" }).fetchFn)).toEqual(
      {
        kind: "started",
        id: ID,
        check: null,
      },
    );
    expect(await submitScan(API, "https://example.com/", answering(200, { id: ID, status: "done" }).fetchFn)).toEqual({
      kind: "started",
      id: ID,
      check: null,
    });
  });

  it("sends no pages for one page, and asks for a check of several when given more", async () => {
    const one = answering(202, { id: ID, status: "queued", check: null });
    await submitScan(API, "https://example.com/", one.fetchFn, null, 1);
    expect(one.calls[0]?.init?.body).toBe(JSON.stringify({ url: "https://example.com/" }));
    const five = answering(202, { id: ID, status: "queued", check: CHECK_ID });
    const result = await submitScan(API, "https://example.com/", five.fetchFn, "token-1", 5);
    expect(five.calls[0]?.init?.body).toBe(
      JSON.stringify({ url: "https://example.com/", turnstileToken: "token-1", pages: 5 }),
    );
    expect(result).toEqual({ kind: "started", id: ID, check: CHECK_ID });
  });

  it("starts the first page's scan alone when the answer names no check (a service from before checks)", async () => {
    for (const check of [undefined, null, "", 7]) {
      const answer = answering(202, { id: ID, status: "queued", check });
      expect(await submitScan(API, "https://example.com/", answer.fetchFn, null, 5)).toEqual({
        kind: "started",
        id: ID,
        check: null,
      });
    }
  });

  it("is unexpected when a 202 carries no id", async () => {
    expect(await submitScan(API, "https://example.com/", answering(202, { status: "queued" }).fetchFn)).toEqual({
      kind: "unexpected",
      status: 202,
    });
  });

  it("is refused on 400, with the code and the service's own message", async () => {
    const invalid = answering(400, { error: "invalid-url", message: "Couldn't find a site called nope.test." });
    expect(await submitScan(API, "https://nope.test/", invalid.fetchFn)).toEqual({
      kind: "refused",
      code: "invalid-url",
      message: "Couldn't find a site called nope.test.",
    });
    const blocked = answering(400, { error: "blocked-address", message: "10.0.0.1 points to a private address." });
    expect(await submitScan(API, "http://10.0.0.1/", blocked.fetchFn)).toEqual({
      kind: "refused",
      code: "blocked-address",
      message: "10.0.0.1 points to a private address.",
    });
  });

  it("is invalid-pages, not a problem with the address, when the number of pages is refused", async () => {
    const refused = answering(400, { error: "invalid-pages", message: "Ask for 1 to 5 pages." });
    expect(await submitScan(API, "https://example.com/", refused.fetchFn, null, 5)).toEqual({
      kind: "invalid-pages",
      message: "Ask for 1 to 5 pages.",
    });
    expect(
      await submitScan(API, "https://example.com/", answering(400, { error: "invalid-pages" }).fetchFn, null, 5),
    ).toEqual({ kind: "invalid-pages", message: null });
  });

  it("is refused as invalid-url with no message when a 400's body can't be read", async () => {
    expect(await submitScan(API, "x", answering(400, "<html>Bad Request</html>").fetchFn)).toEqual({
      kind: "refused",
      code: "invalid-url",
      message: null,
    });
  });

  it("is rate-limited on 429, with which limit and Retry-After in seconds", async () => {
    const limited = answering(
      429,
      { error: "rate-limited", message: "Too many scans.", limit: "address" },
      { "Retry-After": "30" },
    );
    expect(await submitScan(API, "https://example.com/", limited.fetchFn)).toEqual({
      kind: "rate-limited",
      limit: "address",
      retryAfterSeconds: 30,
    });
    for (const limit of ["site", "daily", "busy"] as const) {
      const other = answering(429, { error: "rate-limited", message: "x", limit }, { "Retry-After": "7200" });
      expect(await submitScan(API, "https://example.com/", other.fetchFn)).toEqual({
        kind: "rate-limited",
        limit,
        retryAfterSeconds: 7200,
      });
    }
    // A service from before "limit", or a limit this viewer doesn't know: the address's.
    const noHeader = answering(429, { error: "rate-limited", message: "Too many scans." });
    expect(await submitScan(API, "https://example.com/", noHeader.fetchFn)).toEqual({
      kind: "rate-limited",
      limit: "address",
      retryAfterSeconds: null,
    });
    const unknown = answering(429, { error: "rate-limited", message: "x", limit: "weekly" });
    expect(await submitScan(API, "https://example.com/", unknown.fetchFn)).toMatchObject({ limit: "address" });
  });

  it("is a bot check refusal on 403 bot-check-failed, with the service's message", async () => {
    const refused = answering(403, {
      error: "bot-check-failed",
      message: "WCAG Checker couldn't confirm that a person started this scan.",
    });
    expect(await submitScan(API, "https://example.com/", refused.fetchFn)).toEqual({
      kind: "bot-check",
      message: "WCAG Checker couldn't confirm that a person started this scan.",
    });
    expect(
      await submitScan(API, "https://example.com/", answering(403, { error: "bot-check-failed" }).fetchFn),
    ).toEqual({
      kind: "bot-check",
      message: null,
    });
    // Any other 403 (CORS refusing a preflight answers 403 too) isn't the bot check.
    expect(await submitScan(API, "https://example.com/", answering(403, "Invalid CORS request").fetchFn)).toEqual({
      kind: "unexpected",
      status: 403,
    });
  });

  it("is unreachable when the request fails (the service is down, or CORS refused it)", async () => {
    expect(await submitScan(API, "https://example.com/", failing)).toEqual({ kind: "unreachable" });
  });

  it("is unexpected on any other status", async () => {
    expect(await submitScan(API, "https://example.com/", answering(500, { error: "x" }).fetchFn)).toEqual({
      kind: "unexpected",
      status: 500,
    });
  });
});

describe("getAudit", () => {
  it("GETs /v1/audits/{id}, with the id escaped", async () => {
    const { fetchFn, calls } = answering(404, { error: "not-found", message: "There's no audit with that id." });
    await getAudit(API, "a/b?c", fetchFn);
    expect(calls[0]?.url).toBe(`${API}/v1/audits/a%2Fb%3Fc`);
  });

  it("is the audit on 200", async () => {
    const result = await getAudit(
      API,
      ID,
      answering(200, auditBody({ status: "running", stage: "loading-page" })).fetchFn,
    );
    expect(result).toEqual({ kind: "audit", audit: { ...auditBody(), status: "running", stage: "loading-page" } });
  });

  it("is not-found on 404, unreachable when the request fails, unexpected otherwise", async () => {
    expect(await getAudit(API, ID, answering(404, { error: "not-found", message: "x" }).fetchFn)).toEqual({
      kind: "not-found",
    });
    expect(await getAudit(API, ID, failing)).toEqual({ kind: "unreachable" });
    expect(await getAudit(API, ID, answering(503, "").fetchFn)).toEqual({ kind: "unexpected", status: 503 });
    expect(await getAudit(API, ID, answering(200, { id: ID }).fetchFn)).toEqual({ kind: "unexpected", status: 200 });
  });
});

describe("parseAudit", () => {
  it("reads every field of the contract", () => {
    const failed = auditBody({
      status: "failed",
      finishedAt: "2026-11-22T10:01:00Z",
      failure: { code: "timeout", message: "Stopped after 120s." },
    });
    expect(parseAudit(failed)).toEqual(failed);
  });

  it("refuses a body without an id, url, createdAt or a known status", () => {
    expect(parseAudit(null)).toBeNull();
    expect(parseAudit(auditBody({ id: 7 }))).toBeNull();
    expect(parseAudit(auditBody({ url: undefined }))).toBeNull();
    expect(parseAudit(auditBody({ createdAt: null }))).toBeNull();
    expect(parseAudit(auditBody({ status: "paused" }))).toBeNull();
  });

  it("shows a stage it doesn't know as the last one, and a failure without a body as internal", () => {
    expect(parseAudit(auditBody({ status: "running", stage: "warming-up" }))?.stage).toBe("measuring");
    expect(parseAudit(auditBody({ status: "failed", failure: null }))?.failure).toEqual({
      code: "internal",
      message: "",
    });
  });
});

/** A check as the service sends it (FRONTEND-PLAN §5, GET /v1/checks/{id}), with these fields changed. */
function checkBody(changes: Partial<Record<keyof Check, unknown>> = {}) {
  return {
    id: CHECK_ID,
    url: "https://example.com/",
    pages: 5,
    status: "running",
    createdAt: "2026-12-09T10:00:00Z",
    foundIn: null,
    stoppedBy: null,
    audits: [{ id: ID, url: "https://example.com/", status: "running", stage: "measuring", failure: null }],
    ...changes,
  };
}

describe("getCheck", () => {
  it("GETs /v1/checks/{id}, with the id escaped", async () => {
    const { fetchFn, calls } = answering(404, { error: "not-found", message: "No such check." });
    await getCheck(API, "a/b?c", fetchFn);
    expect(calls[0]?.url).toBe(`${API}/v1/checks/a%2Fb%3Fc`);
    expect(calls[0]?.init?.headers).toEqual({ Accept: "application/json" });
  });

  it("is the check on 200", async () => {
    expect(await getCheck(API, CHECK_ID, answering(200, checkBody()).fetchFn)).toEqual({
      kind: "check",
      check: checkBody(),
    });
  });

  it("is not-found on 404, unreachable when the request fails, unexpected otherwise", async () => {
    expect(await getCheck(API, CHECK_ID, answering(404, { error: "not-found" }).fetchFn)).toEqual({
      kind: "not-found",
    });
    expect(await getCheck(API, CHECK_ID, failing)).toEqual({ kind: "unreachable" });
    expect(await getCheck(API, CHECK_ID, answering(500, "").fetchFn)).toEqual({ kind: "unexpected", status: 500 });
    expect(await getCheck(API, CHECK_ID, answering(200, "<html>").fetchFn)).toEqual({
      kind: "unexpected",
      status: 200,
    });
  });
});

describe("parseCheck", () => {
  it("reads every field of the contract", () => {
    const done = checkBody({
      status: "done",
      foundIn: "sitemap",
      stoppedBy: "site",
      audits: [
        { id: ID, url: "https://example.com/", status: "done", stage: null, failure: null },
        {
          id: "00000000-0000-4000-8000-000000000002",
          url: "https://example.com/about/",
          status: "failed",
          stage: null,
          failure: { code: "timeout", message: "Stopped after 120s." },
        },
      ],
    });
    expect(parseCheck(done)).toEqual(done);
  });

  it("refuses a body that isn't the contract's shape", () => {
    expect(parseCheck(null)).toBeNull();
    expect(parseCheck("check")).toBeNull();
    expect(parseCheck(checkBody({ id: 7 }))).toBeNull();
    expect(parseCheck(checkBody({ url: undefined }))).toBeNull();
    expect(parseCheck(checkBody({ createdAt: null }))).toBeNull();
    expect(parseCheck(checkBody({ status: "failed" }))).toBeNull();
    expect(parseCheck(checkBody({ pages: "5" }))).toBeNull();
    expect(parseCheck(checkBody({ pages: 2.5 }))).toBeNull();
    expect(parseCheck(checkBody({ pages: 0 }))).toBeNull();
    expect(parseCheck(checkBody({ audits: null }))).toBeNull();
    expect(parseCheck(checkBody({ audits: {} }))).toBeNull();
  });

  it("refuses the whole check when one of its pages can't be read, so no page goes missing unsaid", () => {
    const good = { id: ID, url: "https://example.com/", status: "done", stage: null, failure: null };
    expect(parseCheck(checkBody({ audits: [good, { ...good, status: "paused" }] }))).toBeNull();
    expect(parseCheck(checkBody({ audits: [good, { ...good, id: null }] }))).toBeNull();
    expect(parseCheck(checkBody({ audits: [good, "page"] }))).toBeNull();
  });

  it("reads each page as an audit is read: an unknown stage as the last, a failure without a body as internal", () => {
    const check = parseCheck(
      checkBody({
        audits: [
          { id: ID, url: "https://example.com/", status: "running", stage: "warming-up", failure: null },
          { id: "x", url: "https://example.com/a/", status: "failed", stage: null },
        ],
      }),
    );
    expect(check?.audits.map((a) => a.stage)).toEqual(["measuring", null]);
    expect(check?.audits[1]?.failure).toEqual({ code: "internal", message: "" });
  });

  it("reads a source it doesn't know as other, not unread, and still says a limit it doesn't know kept pages out", () => {
    expect(parseCheck(checkBody({ foundIn: "unread" }))?.foundIn).toBe("unread");
    expect(parseCheck(checkBody({ foundIn: "robots" }))?.foundIn).toBe("other");
    expect(parseCheck(checkBody({ foundIn: 7 }))?.foundIn).toBe("other");
    expect(parseCheck(checkBody({ foundIn: undefined }))?.foundIn).toBeNull();
    expect(parseCheck(checkBody({ foundIn: null }))?.foundIn).toBeNull();
    expect(parseCheck(checkBody({ foundIn: "menu" }))?.foundIn).toBe("menu");
    expect(parseCheck(checkBody({ foundIn: "none" }))?.foundIn).toBe("none");
    expect(parseCheck(checkBody({ stoppedBy: "hourly" }))?.stoppedBy).toBe("other");
    expect(parseCheck(checkBody({ stoppedBy: "daily" }))?.stoppedBy).toBe("daily");
    expect(parseCheck(checkBody({ stoppedBy: undefined }))?.stoppedBy).toBeNull();
  });
});

describe("failureCode", () => {
  it("is the code, or internal for one this viewer doesn't know", () => {
    const audit = (code: string) => ({ ...auditBody({ status: "failed" }), failure: { code, message: "" } }) as Audit;
    expect(failureCode(audit("blocked-address"))).toBe("blocked-address");
    expect(failureCode(audit("load-failed"))).toBe("load-failed");
    expect(failureCode(audit("site-blocked"))).toBe("site-blocked");
    expect(failureCode(audit("timeout"))).toBe("timeout");
    expect(failureCode(audit("internal"))).toBe("internal");
    expect(failureCode(audit("out-of-memory"))).toBe("internal");
  });
});

describe("progressStep", () => {
  const step = (status: string, stage: string | null) =>
    progressStep(parseAudit(auditBody({ status, stage })) as Audit);

  it("is 0 queued, 1 starting the browser (or claimed with no stage yet), 2 loading, 3 measuring, 4 finished", () => {
    expect(step("queued", null)).toBe(0);
    expect(step("running", null)).toBe(1);
    expect(step("running", "starting-browser")).toBe(1);
    expect(step("running", "loading-page")).toBe(2);
    expect(step("running", "measuring")).toBe(3);
    expect(step("done", null)).toBe(4);
    expect(step("failed", null)).toBe(4);
  });
});

describe("screenshotAddress", () => {
  const withShot = (screenshot: string | null) => parseAudit(auditBody({ status: "done", screenshot })) as Audit;

  it("puts the API's own path after the API's address", () => {
    expect(screenshotAddress(API, withShot(`/v1/audits/${ID}/screenshot`))).toBe(`${API}/v1/audits/${ID}/screenshot`);
  });

  it("follows nothing but a path on the API", () => {
    expect(screenshotAddress(API, withShot(null))).toBeNull();
    expect(screenshotAddress(API, withShot("https://elsewhere.example/x.jpg"))).toBeNull();
    expect(screenshotAddress(API, withShot("//elsewhere.example/x.jpg"))).toBeNull();
    expect(screenshotAddress(API, withShot("javascript:alert(1)"))).toBeNull();
  });
});

describe("auditViewPage", () => {
  it("is the report checked as a file's would be, with the screenshot from the API", () => {
    const report = fixtureJson("fix-groups");
    const audit = parseAudit(
      auditBody({
        status: "done",
        report,
        screenshot: `/v1/audits/${ID}/screenshot`,
        reflowScreenshot: `/v1/audits/${ID}/screenshot-320`,
      }),
    ) as Audit;
    expect(auditViewPage(API, audit)).toEqual({
      key: `scan/${ID}`,
      report,
      imageUrl: `${API}/v1/audits/${ID}/screenshot`,
      reflowImageUrl: `${API}/v1/audits/${ID}/screenshot-320`,
      screenshotProblem: null,
      problem: null,
    });
  });

  it("says why when the report can't be shown", () => {
    const report = { ...fixtureJson("fix-groups"), schemaVersion: 99 };
    const page = auditViewPage(API, parseAudit(auditBody({ status: "done", report })) as Audit);
    expect(page.report).toBeNull();
    expect(page.problem).toMatch(/^This report was made by a newer version of WCAG Checker \(report format 99\)/);
  });

  it("says so when the scanner kept no screenshot", () => {
    const page = auditViewPage(API, parseAudit(auditBody({ status: "done", report: fixtureJson("axe") })) as Audit);
    expect(page.imageUrl).toBeNull();
    expect(page.screenshotProblem).toBe("The scanner kept no screenshot of this page, so there are no crops.");
  });
});

describe("retryAfterSeconds", () => {
  const now = Date.parse("2026-11-22T10:00:00Z");

  it("reads seconds or an HTTP date", () => {
    expect(retryAfterSeconds("30", now)).toBe(30);
    expect(retryAfterSeconds(" 0 ", now)).toBe(0);
    expect(retryAfterSeconds("Sun, 22 Nov 2026 10:02:00 GMT", now)).toBe(120);
    expect(retryAfterSeconds("Sun, 22 Nov 2026 09:00:00 GMT", now)).toBe(0);
  });

  it("is null when missing or unreadable", () => {
    expect(retryAfterSeconds(null, now)).toBeNull();
    expect(retryAfterSeconds("soon", now)).toBeNull();
  });
});
