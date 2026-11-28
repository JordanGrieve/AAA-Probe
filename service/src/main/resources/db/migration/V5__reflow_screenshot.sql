-- The reflow check's screenshot (JPEG), the page laid out 320 CSS pixels wide, once done.
-- Null for audits from before the check, and for those that failed.
ALTER TABLE audits ADD COLUMN reflow_screenshot bytea;
