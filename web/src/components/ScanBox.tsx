"use client";

// The landing page's URL box. Until NEXT_PUBLIC_PROBE_API is set (lib/scan-api.ts) the box is
// shown switched off, with a note saying the hosted scan is coming and where to go instead.
// With it set, submitting starts a scan and goes to its progress page (/scan/?id=), or, with "Also
// check up to 4 more pages" ticked, a check of several pages and its page (/check/?id=). A refused
// address, too many scans or the scanner being down is said next to the box: the message is
// the box's description (aria-describedby) and an alert, and focus goes back to the box when
// the address is what needs changing. Each scan carries a token from Cloudflare's bot check
// (useBotCheck.tsx), whose widget sits under the box and shows only when it needs a box ticked.
import { SiteLink } from "./ui/SiteLink";
import { useRef, useState } from "react";
import { EXAMPLE_PATH } from "@/lib/links";
import { MAX_CHECK_PAGES } from "@/lib/scan-api";
import { CHECK_PAGES_LABEL, SCAN_HINT } from "@/lib/words";
import { useBotCheck } from "./useBotCheck";
import { Button } from "./ui/Button";
import { ScanProblemAlert, isAddressProblem, useScanSubmit } from "./useScanSubmit";

/**
 * `id` prefixes the box's ids. The landing page's is "scan": the header's "Scan a page" link goes
 * to #scan-url. `name` is the form's name.
 */
export function ScanBox({
  api,
  id = "scan",
  name = "Scan a page",
}: {
  api: string | null;
  id?: string;
  name?: string;
}) {
  if (api === null) {
    return (
      <form className="scan-box scan-box-off" aria-label={name} onSubmit={(event) => event.preventDefault()}>
        <label htmlFor={`${id}-url`} className="scan-label">
          Address of the page to scan
        </label>
        <div className="scan-row">
          <input
            id={`${id}-url`}
            name="url"
            type="url"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="https://example.com/page"
            disabled
            aria-describedby={`${id}-coming`}
          />
          <Button type="submit" variant="primary" size="large" disabled>
            Scan
          </Button>
        </div>
        <p id={`${id}-coming`} className="scan-coming">
          The hosted scan is coming. Until then, <SiteLink href={EXAMPLE_PATH}>see an example report</SiteLink> to find
          out what you get.
        </p>
      </form>
    );
  }
  return <LiveScanBox api={api} id={id} name={name} />;
}

function LiveScanBox({ api, id, name }: { api: string; id: string; name: string }) {
  const [botSlot, botCheck, botAsks] = useBotCheck();
  const { start, problem, busy, answers } = useScanSubmit(api, botCheck);
  const input = useRef<HTMLInputElement>(null);
  // Unticked at first: one page, as the box always did. Ticked, the check scans the address and
  // up to four more pages of its site, and takes minutes rather than seconds.
  const [severalPages, setSeveralPages] = useState(false);
  const addressProblem = isAddressProblem(problem);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = await start(input.current?.value ?? "", severalPages ? MAX_CHECK_PAGES : 1);
    // The address needs changing: put the person back in the box (it reads out the message).
    if (isAddressProblem(next) && document.activeElement !== input.current) {
      input.current?.focus();
    }
  }

  return (
    // noValidate: the browser's own bubble for type="url" vanishes and can't be styled; the
    // scanner checks the address and the answer stays on the page.
    <form className="scan-box" aria-label={name} noValidate onSubmit={submit}>
      <label htmlFor={`${id}-url`} className="scan-label">
        Address of the page to scan
      </label>
      <div className={addressProblem ? "scan-row scan-row-invalid" : "scan-row"}>
        <input
          ref={input}
          id={`${id}-url`}
          name="url"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://example.com/page"
          aria-invalid={addressProblem ? true : undefined}
          aria-describedby={problem === null ? `${id}-hint` : `${id}-problem ${id}-hint`}
        />
        <Button type="submit" variant="primary" size="large" aria-disabled={busy ? true : undefined}>
          {/* While it starts, the word is hidden and a ring turns in its place (globals.css).
              Hidden by opacity, so the button keeps its width and its name, "Scan": longer
              words made the button wider than its place, and it dropped under the box. */}
          <span className="scan-button-word">Scan</span>
        </Button>
      </div>
      <p className="scan-pages">
        <input
          id={`${id}-pages`}
          name="pages"
          type="checkbox"
          checked={severalPages}
          onChange={(event) => setSeveralPages(event.target.checked)}
        />
        <label htmlFor={`${id}-pages`}>{CHECK_PAGES_LABEL}</label>
      </p>
      <ScanProblemAlert
        id={`${id}-problem`}
        problem={problem}
        answers={answers}
        busy={busy}
        botSlot={botSlot}
        botAsks={botAsks}
      />
      <p id={`${id}-hint`} className="scan-hint">
        {SCAN_HINT}
      </p>
      <noscript>
        <p className="scan-hint">Starting a scan needs JavaScript, which is off in this browser.</p>
      </noscript>
    </form>
  );
}
