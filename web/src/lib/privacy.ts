// The facts the privacy page (app/privacy/page.tsx) states. tests/unit/privacy.test.ts checks the
// numbers against the scanner's own settings, so the page can't drift from what it does.

/** Who runs WCAG Checker and is responsible for the information the page describes (UK GDPR). */
export const RUN_BY = "Jordan Grieve";

/** Where to write about privacy: published on the page, as Jordan chose on 30 November 2026. */
export const PRIVACY_CONTACT = "jordangrieve.dev@gmail.com";

/** Days a scan's report and screenshots are kept (the service's probe.retention). */
export const REPORT_KEPT_DAYS = 30;

/** Days the rate limits' counts by address are kept (twice RateLimits.LONGEST_WINDOW). */
export const LIMIT_COUNTS_KEPT_DAYS = 2;

/** Days Google Cloud keeps the scanner's logs (Cloud Logging's default, which nothing in deploy/ changes). */
export const LOGS_KEPT_DAYS = 30;

/** When the page was last changed, as the page writes it. */
export const PRIVACY_UPDATED_TEXT = "10 December 2026";
