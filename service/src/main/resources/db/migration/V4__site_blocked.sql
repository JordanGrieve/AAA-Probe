-- A new failure code: the site showed its bot check instead of its page (FailureCode.SITE_BLOCKED).
ALTER TABLE audits DROP CONSTRAINT audits_failure_code_check;
ALTER TABLE audits ADD CONSTRAINT audits_failure_code_check
    CHECK (failure_code IN ('blocked-address', 'load-failed', 'site-blocked', 'timeout', 'internal'));
