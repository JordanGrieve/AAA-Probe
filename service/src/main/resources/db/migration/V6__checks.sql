-- A check: one submission that scans more than one page of a site (HANDOFF §2, "Crawling": one
-- audit per URL under a shared group id). Its first page is the address given; when that page's
-- scan ends, its worker picks the others from the site's sitemap or menu (pages.PagePicker) and
-- queues them as audits of the same check. A submission of one page has no check.
CREATE TABLE checks (
    id          uuid        PRIMARY KEY,
    -- The address given, in its normal form (UrlGuard.normalise): the check's first page.
    url         text        NOT NULL,
    -- How many pages were asked for, the first included.
    pages       integer     NOT NULL CHECK (pages BETWEEN 2 AND 5),
    -- Where the other pages came from, once the first page's worker has looked; null until then,
    -- and for good if the first page failed. 'none': neither had a page to add. 'unread': the
    -- site was never read (no time left after the first page, or the read failed).
    found_in    text        CHECK (found_in IN ('sitemap', 'menu', 'none', 'unread')),
    -- Which limit stopped pages being added, when one did: the site's for the day, or everyone's
    -- for the day or the month, or the month's worker time ('daily', as the API's 429 calls them).
    stopped_by  text        CHECK (stopped_by IN ('site', 'daily')),
    created_at  timestamptz NOT NULL DEFAULT now()
);

-- The cache: the newest check of an address.
CREATE INDEX checks_by_url ON checks (url, created_at DESC);

-- Deleting a check deletes its audits; retention deletes audits first, then checks left empty.
ALTER TABLE audits ADD COLUMN check_id uuid REFERENCES checks (id) ON DELETE CASCADE;
-- The page's place in its check: 0 for the address given, then 1, 2... in the order queued.
ALTER TABLE audits ADD COLUMN check_position integer;
ALTER TABLE audits ADD CONSTRAINT audits_check_position
    CHECK ((check_id IS NULL) = (check_position IS NULL));

CREATE UNIQUE INDEX audits_by_check ON audits (check_id, check_position) WHERE check_id IS NOT NULL;
