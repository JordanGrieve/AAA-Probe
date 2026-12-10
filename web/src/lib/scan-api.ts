// The hosted scanner's API (FRONTEND-PLAN §5, "The API contract"), as the Java service answers
// it (service/src/main/java/dev/probe/api/AuditController.java and ApiErrors.java). Its address
// comes from NEXT_PUBLIC_PROBE_API at build time; until that is set the scan box says the hosted
// scan is coming. Every answer is turned into a plain result here, so the components never read
// status codes or guess at JSON.
import { isOneOf } from "./one-of";
import { checkReport } from "./report";
import type { ViewPage } from "./view-page";

/** The API's base address without a trailing slash, or null when it isn't set or isn't an http(s) URL. */
export function scanApiBase(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return url.href.replace(/\/+$/, "");
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

const STAGES = ["starting-browser", "loading-page", "measuring"] as const;
export type Stage = (typeof STAGES)[number];
export const FAILURE_CODES = ["blocked-address", "load-failed", "site-blocked", "timeout", "internal"] as const;
export type FailureCode = (typeof FAILURE_CODES)[number];
export type AuditStatus = "queued" | "running" | "done" | "failed";

/** GET /v1/audits/{id}: every field is always present; the ones that don't apply yet are null. */
export interface Audit {
  id: string;
  url: string;
  status: AuditStatus;
  stage: Stage | null;
  createdAt: string;
  finishedAt: string | null;
  /** The code is kept as sent: a newer service may add codes, which are shown as "internal". */
  failure: { code: string; message: string } | null;
  /** The report as JSON, not yet checked: lib/report.ts's checkReport does that. */
  report: unknown;
  /** The screenshot's path on the API, such as "/v1/audits/<id>/screenshot". */
  screenshot: string | null;
  /**
   * The reflow check's screenshot's path, such as "/v1/audits/<id>/screenshot-320". Null for a
   * scan from before the check, and from a service that doesn't send the field.
   */
  reflowScreenshot: string | null;
}

/**
 * Which limit refused a scan (the 429's "limit"): the visitor's address, the site, everyone's
 * scans for the day, or a full queue. A service from before the field is "address".
 */
export const RATE_LIMITS = ["address", "site", "daily", "busy"] as const;
export type RateLimit = (typeof RATE_LIMITS)[number];

/**
 * GET /v1/checks/{id}: several pages of one site, the address given first. The other pages are
 * found and queued when the first page's scan finishes, so `audits` grows from one entry.
 */
export interface Check {
  id: string;
  url: string;
  /** How many pages were asked for, the address given included (2 to 5). */
  pages: number;
  /** "done" when every page queued has finished and no more will be added. */
  status: "running" | "done";
  createdAt: string;
  /**
   * Where the other pages came from: null until the first page's scan has looked (for good if it
   * failed). "none": it looked and found none; "unread": it couldn't look (the first page took too
   * long, or reading its sitemap or menu failed), so only that page was checked. "other" is a
   * source this viewer doesn't know yet, from a newer service: said neutrally, as it may have found
   * pages or not.
   */
  foundIn: CheckSource | "other" | null;
  /**
   * The limit that kept pages out, if one did: the site's, or everyone's for the day ("daily" also
   * covers the month's scanning time running out). "other" is a limit this viewer doesn't know
   * yet, from a newer service, so that pages left out are still said.
   */
  stoppedBy: "site" | "daily" | "other" | null;
  audits: CheckAudit[];
}

const CHECK_SOURCES = ["sitemap", "menu", "none", "unread"] as const;
export type CheckSource = (typeof CHECK_SOURCES)[number];

/** One page of a check: the audit's progress without its report, which is at GET /v1/audits/{id}. */
export type CheckAudit = Pick<Audit, "id" | "url" | "status" | "stage" | "failure">;

export type CheckResult =
  | { kind: "check"; check: Check }
  | { kind: "not-found" }
  | { kind: "unreachable" }
  | { kind: "unexpected"; status: number };

/** The most pages one check may ask for, the address given included (the API refuses more with invalid-pages). */
export const MAX_CHECK_PAGES = 5;

export type SubmitResult =
  /** `check` is the check's id when several pages were asked for and the service started one. */
  | { kind: "started"; id: string; check: string | null }
  | { kind: "refused"; code: "invalid-url" | "blocked-address"; message: string | null }
  /** The service refused the number of pages asked for (400 invalid-pages). */
  | { kind: "invalid-pages"; message: string | null }
  | { kind: "rate-limited"; limit: RateLimit; retryAfterSeconds: number | null }
  | { kind: "bot-check"; message: string | null }
  | { kind: "unreachable" }
  | { kind: "unexpected"; status: number };

export type AuditResult =
  | { kind: "audit"; audit: Audit }
  | { kind: "not-found" }
  | { kind: "unreachable" }
  | { kind: "unexpected"; status: number };

/**
 * What a person typed, as the address to send: trimmed, with https:// added when no scheme was
 * typed ("example.com"). Null when nothing was typed. The service checks the rest.
 */
export function addressToScan(typed: string): string | null {
  const trimmed = typed.trim();
  if (trimmed === "") return null;
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

/**
 * POST /v1/audits, with the bot check's token when there is one (lib/turnstile.ts). `pages` above
 * 1 asks for a check of that many pages of the site; 1 sends no "pages" at all, so a single scan
 * is the same request it always was. Never throws: a network failure (or a CORS refusal, which
 * looks the same) is "unreachable".
 */
export async function submitScan(
  api: string,
  url: string,
  fetchFn: Fetch = fetch,
  turnstileToken: string | null = null,
  pages = 1,
): Promise<SubmitResult> {
  const body: Record<string, unknown> = { url };
  if (turnstileToken !== null) body.turnstileToken = turnstileToken;
  if (pages > 1) body.pages = pages;
  let response: Response;
  try {
    response = await fetchFn(`${api}/v1/audits`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { kind: "unreachable" };
  }
  const answer = await jsonOrNull(response);
  // 202 queued a new audit; 200 is the same address scanned (or checked) in the last hour.
  if (response.status === 202 || response.status === 200) {
    const id = field(answer, "id");
    const check = field(answer, "check");
    return typeof id === "string" && id !== ""
      ? { kind: "started", id, check: typeof check === "string" && check !== "" ? check : null }
      : { kind: "unexpected", status: response.status };
  }
  if (response.status === 400) {
    const message = field(answer, "message");
    // The number of pages, not the address: the box sends 1 or MAX_CHECK_PAGES, so only a service
    // whose limit has changed refuses it. Its own problem, so the address isn't marked wrong.
    if (field(answer, "error") === "invalid-pages") {
      return { kind: "invalid-pages", message: typeof message === "string" && message.trim() !== "" ? message : null };
    }
    return {
      kind: "refused",
      code: field(answer, "error") === "blocked-address" ? "blocked-address" : "invalid-url",
      message: typeof message === "string" && message.trim() !== "" ? message : null,
    };
  }
  if (response.status === 429) {
    const limit = field(answer, "limit");
    return {
      kind: "rate-limited",
      limit: isOneOf(limit, RATE_LIMITS) ? limit : "address",
      retryAfterSeconds: retryAfterSeconds(response.headers.get("Retry-After"), Date.now()),
    };
  }
  if (response.status === 403 && field(answer, "error") === "bot-check-failed") {
    const message = field(answer, "message");
    return { kind: "bot-check", message: typeof message === "string" && message.trim() !== "" ? message : null };
  }
  return { kind: "unexpected", status: response.status };
}

/** GET /v1/audits/{id}. Never throws. */
export async function getAudit(
  api: string,
  id: string,
  fetchFn: Fetch = fetch,
  signal?: AbortSignal,
): Promise<AuditResult> {
  const answer = await getJson(`${api}/v1/audits/${encodeURIComponent(id)}`, fetchFn, signal);
  if (answer.kind !== "body") return answer;
  const audit = parseAudit(answer.body);
  return audit === null ? { kind: "unexpected", status: 200 } : { kind: "audit", audit };
}

/** GET /v1/checks/{id}. Never throws. */
export async function getCheck(
  api: string,
  id: string,
  fetchFn: Fetch = fetch,
  signal?: AbortSignal,
): Promise<CheckResult> {
  const answer = await getJson(`${api}/v1/checks/${encodeURIComponent(id)}`, fetchFn, signal);
  if (answer.kind !== "body") return answer;
  const check = parseCheck(answer.body);
  return check === null ? { kind: "unexpected", status: 200 } : { kind: "check", check };
}

/** A GET of JSON: the body of a 200, or what else came back. */
async function getJson(
  address: string,
  fetchFn: Fetch,
  signal: AbortSignal | undefined,
): Promise<{ kind: "body"; body: unknown } | Exclude<AuditResult, { kind: "audit" }>> {
  let response: Response;
  try {
    response = await fetchFn(address, { signal, headers: { Accept: "application/json" } });
  } catch {
    return { kind: "unreachable" };
  }
  if (response.status === 404) return { kind: "not-found" };
  if (response.status !== 200) return { kind: "unexpected", status: response.status };
  return { kind: "body", body: await jsonOrNull(response) };
}

/** The GET body, checked field by field; null when it isn't the contract's shape. */
export function parseAudit(value: unknown): Audit | null {
  const progress = parseProgress(value);
  const createdAt = field(value, "createdAt");
  const finishedAt = field(value, "finishedAt");
  const screenshot = field(value, "screenshot");
  const reflowScreenshot = field(value, "reflowScreenshot");
  if (progress === null || typeof createdAt !== "string") return null;
  return {
    ...progress,
    createdAt,
    finishedAt: typeof finishedAt === "string" ? finishedAt : null,
    report: field(value, "report") ?? null,
    screenshot: typeof screenshot === "string" ? screenshot : null,
    reflowScreenshot: typeof reflowScreenshot === "string" ? reflowScreenshot : null,
  };
}

/** An audit's id, address, status, stage and failure: what an audit and a check's page share. */
function parseProgress(value: unknown): CheckAudit | null {
  const id = field(value, "id");
  const url = field(value, "url");
  const status = field(value, "status");
  const stage = field(value, "stage");
  const failure = field(value, "failure");
  if (typeof id !== "string" || typeof url !== "string") return null;
  if (status !== "queued" && status !== "running" && status !== "done" && status !== "failed") return null;
  // A stage this viewer doesn't know is shown as the last one it does rather than refused.
  const knownStage = stage === null || stage === undefined ? null : isOneOf(stage, STAGES) ? stage : "measuring";
  let parsedFailure: Audit["failure"] = null;
  if (failure !== null && failure !== undefined) {
    const code = field(failure, "code");
    const message = field(failure, "message");
    parsedFailure = {
      code: typeof code === "string" ? code : "internal",
      message: typeof message === "string" ? message : "",
    };
  }
  if (status === "failed" && parsedFailure === null) parsedFailure = { code: "internal", message: "" };
  return { id, url, status, stage: knownStage, failure: parsedFailure };
}

/**
 * The check's GET body, checked field by field; null when it isn't the contract's shape. A page
 * that can't be read makes the whole body unreadable rather than being dropped, so no page goes
 * missing without a word.
 */
export function parseCheck(value: unknown): Check | null {
  const id = field(value, "id");
  const url = field(value, "url");
  const pages = field(value, "pages");
  const status = field(value, "status");
  const createdAt = field(value, "createdAt");
  const foundIn = field(value, "foundIn");
  const stoppedBy = field(value, "stoppedBy");
  const audits = field(value, "audits");
  if (typeof id !== "string" || typeof url !== "string" || typeof createdAt !== "string") return null;
  if (typeof pages !== "number" || !Number.isInteger(pages) || pages < 1) return null;
  if (status !== "running" && status !== "done") return null;
  if (!Array.isArray(audits)) return null;
  const parsed = audits.map(parseProgress);
  if (parsed.some((audit) => audit === null)) return null;
  return {
    id,
    url,
    pages,
    status,
    createdAt,
    // A source or a limit this viewer doesn't know is still said, as plainly as it can be: a source
    // as "other" (not "unread", which would be false when it found pages), a limit as one that
    // kept some out.
    foundIn: foundIn === null || foundIn === undefined ? null : isOneOf(foundIn, CHECK_SOURCES) ? foundIn : "other",
    stoppedBy:
      stoppedBy === null || stoppedBy === undefined
        ? null
        : stoppedBy === "site" || stoppedBy === "daily"
          ? stoppedBy
          : "other",
    audits: parsed.filter((audit): audit is CheckAudit => audit !== null),
  };
}

/** The failure code, or "internal" for one this viewer doesn't know. */
export function failureCode(audit: Pick<Audit, "failure">): FailureCode {
  const code = audit.failure?.code;
  return isOneOf(code, FAILURE_CODES) ? code : "internal";
}

/**
 * The screenshot's full address. The API gives a path on itself ("/v1/audits/<id>/screenshot");
 * anything else (another host, a scheme) is not followed.
 */
export function screenshotAddress(api: string, audit: Audit): string | null {
  return addressOnApi(api, audit.screenshot);
}

/** The reflow check's screenshot's full address, by the same rule. */
function reflowScreenshotAddress(api: string, audit: Audit): string | null {
  return addressOnApi(api, audit.reflowScreenshot);
}

function addressOnApi(api: string, path: string | null): string | null {
  if (path === null || !path.startsWith("/") || path.startsWith("//")) return null;
  return `${api}${path}`;
}

/**
 * A finished audit as a page for ReportView: the same checks as a report opened from a file
 * (lib/report.ts), with the screenshot fetched from the API instead of read from disk.
 */
export function auditViewPage(api: string, audit: Audit): ViewPage {
  const parsed = checkReport(audit.report, "the scanner's report");
  const imageUrl = screenshotAddress(api, audit);
  return {
    key: `scan/${audit.id}`,
    report: parsed.ok ? parsed.report : null,
    imageUrl,
    reflowImageUrl: reflowScreenshotAddress(api, audit),
    screenshotProblem:
      parsed.ok && imageUrl === null ? "The scanner kept no screenshot of this page, so there are no crops." : null,
    problem: parsed.ok ? null : parsed.message,
  };
}

/**
 * The step of the progress list an audit is at: 0 Queued, 1 Starting browser, 2 Loading page,
 * 3 Measuring, 4 finished. A claimed audit has no stage yet; its browser is about to start.
 */
export function progressStep(audit: Audit): number {
  if (audit.status === "done" || audit.status === "failed") return 4;
  if (audit.status === "queued") return 0;
  if (audit.stage === null) return 1;
  return STAGES.indexOf(audit.stage) + 1;
}

/** Retry-After as whole seconds: either a number of seconds or an HTTP date. Null if missing or unreadable. */
export function retryAfterSeconds(header: string | null, now: number): number | null {
  if (header === null) return null;
  const trimmed = header.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return null;
  return Math.max(0, Math.ceil((date - now) / 1000));
}

async function jsonOrNull(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function field(value: unknown, name: string): unknown {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>)[name] : undefined;
}
