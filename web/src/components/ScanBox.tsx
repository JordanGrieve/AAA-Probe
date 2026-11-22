"use client";

// The landing page's URL box. Until NEXT_PUBLIC_PROBE_API is set (lib/scan-api.ts) the box is
// shown switched off, with a note saying the hosted scan is coming and where to go instead.
// With it set, submitting starts a scan and goes to its progress page (/scan/?id=). A refused
// address, too many scans or the scanner being down is said next to the box: the message is
// the box's description (aria-describedby) and an alert, and focus goes back to the box when
// the address is what needs changing.
import Link from "next/link";
import { useRef } from "react";
import { EXAMPLE_PATH, GITHUB_ACTION_URL } from "@/lib/links";
import { ScanProblemText, isAddressProblem, useScanSubmit } from "./useScanSubmit";

export function ScanBox({ api }: { api: string | null }) {
  if (api === null) {
    return (
      <form className="scan-box scan-box-off" aria-label="Scan a page" onSubmit={(event) => event.preventDefault()}>
        <label htmlFor="scan-url" className="scan-label">
          Address of the page to scan
        </label>
        <div className="scan-row">
          <input
            id="scan-url"
            name="url"
            type="url"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="https://"
            disabled
            aria-describedby="scan-coming"
          />
          <button type="submit" className="button button-primary button-large" disabled>
            Scan
          </button>
        </div>
        <p id="scan-coming" className="scan-coming">
          The hosted scan is coming. Until then, <Link href={EXAMPLE_PATH}>see an example report</Link>, or scan your own
          pages in GitHub with <a href={GITHUB_ACTION_URL}>the Probe GitHub Action</a>.
        </p>
      </form>
    );
  }
  return <LiveScanBox api={api} />;
}

function LiveScanBox({ api }: { api: string }) {
  const { start, problem, busy, answers } = useScanSubmit(api);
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
    <form className="scan-box" aria-label="Scan a page" noValidate onSubmit={submit}>
      <label htmlFor="scan-url" className="scan-label">
        Address of the page to scan
      </label>
      <div className={addressProblem ? "scan-row scan-row-invalid" : "scan-row"}>
        <input
          ref={input}
          id="scan-url"
          name="url"
          type="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          placeholder="https://"
          aria-invalid={addressProblem ? true : undefined}
          aria-describedby={problem === null ? "scan-hint" : "scan-problem scan-hint"}
        />
        <button type="submit" className="button button-primary button-large" aria-disabled={busy ? true : undefined}>
          {busy ? "Starting the scan…" : "Scan"}
        </button>
      </div>
      <div role="alert" id="scan-problem" className={problem === null ? undefined : "scan-problem"}>
        {problem !== null && (
          <p key={answers}>
            <ScanProblemText problem={problem} />
          </p>
        )}
      </div>
      <p id="scan-hint" className="scan-hint">
        Free. No sign-up. About 30 seconds. Only the address you type is sent. The page must be public, and the report
        opens here when it&rsquo;s done.
      </p>
    </form>
  );
}
