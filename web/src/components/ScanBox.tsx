"use client";

// The landing page's URL box. Until NEXT_PUBLIC_PROBE_API is set (lib/scan-api.ts) the box is
// shown switched off, with a note saying the hosted scan is coming and where to go instead.
// With it set, submitting starts a scan and goes to its progress page (/scan/?id=). A refused
// address, too many scans or the scanner being down is said next to the box: the message is
// the box's description (aria-describedby) and an alert, and focus goes back to the box when
// the address is what needs changing. Each scan carries a token from Cloudflare's bot check
// (useBotCheck.tsx), whose widget sits under the box and shows only when it needs a box ticked.
import Link from "next/link";
import { useRef } from "react";
import { EXAMPLE_PATH } from "@/lib/links";
import { useBotCheck } from "./useBotCheck";
import { ScanProblemText, isAddressProblem, useScanSubmit } from "./useScanSubmit";

/**
 * `id` prefixes the box's ids, so the page can have a second box (the landing page's closing
 * band) without two elements sharing an id. The first box keeps "scan": the header's "Scan a
 * page" link goes to #scan-url. `name` is the form's name, so two boxes aren't two forms with
 * the same name.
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
            autoComplete="url"
            spellCheck={false}
            placeholder="https://"
            disabled
            aria-describedby={`${id}-coming`}
          />
          <button type="submit" className="button button-primary button-large" disabled>
            Scan
          </button>
        </div>
        <p id={`${id}-coming`} className="scan-coming">
          The hosted scan is coming. Until then, <Link href={EXAMPLE_PATH}>see an example report</Link> to find out what
          you get.
        </p>
      </form>
    );
  }
  return <LiveScanBox api={api} id={id} name={name} />;
}

function LiveScanBox({ api, id, name }: { api: string; id: string; name: string }) {
  const [botSlot, botCheck] = useBotCheck();
  const { start, problem, busy, answers } = useScanSubmit(api, botCheck);
  const input = useRef<HTMLInputElement>(null);
  const addressProblem = isAddressProblem(problem);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = await start(input.current?.value ?? "");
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
          autoComplete="url"
          spellCheck={false}
          placeholder="https://"
          aria-invalid={addressProblem ? true : undefined}
          aria-describedby={problem === null ? `${id}-hint` : `${id}-problem ${id}-hint`}
        />
        <button type="submit" className="button button-primary button-large" aria-disabled={busy ? true : undefined}>
          {busy ? "Starting the scan…" : "Scan"}
        </button>
      </div>
      {/* Cloudflare's bot check: empty unless Cloudflare needs a box ticked (lib/turnstile.ts). */}
      <div ref={botSlot} className="bot-check" />
      <div role="alert" id={`${id}-problem`} className={problem === null ? undefined : "scan-problem"}>
        {problem !== null && (
          <p key={answers}>
            <ScanProblemText problem={problem} />
          </p>
        )}
      </div>
      <p id={`${id}-hint`} className="scan-hint">
        Free. No sign-up. About 30 seconds. Only the address you type is sent. The page must be public, and the report
        opens here when it&rsquo;s done.
      </p>
    </form>
  );
}
