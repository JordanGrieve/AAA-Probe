// The scanner's limit on scans, as the landing page states it. tests/unit/scan-limits.test.ts checks
// it against the scanner's own settings.

/** Scans one address can start in an hour (probe.api.rate-limit.max, probe.api.rate-limit.window). */
export const SCANS_AN_HOUR = 3;
