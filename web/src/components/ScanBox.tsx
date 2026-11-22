"use client";

// The landing page's URL box. Until NEXT_PUBLIC_PROBE_API is set (lib/scan-api.ts) the box is
// shown switched off, with a note saying the hosted scan is coming and where to go instead.
// Submitting a scan, its progress and its errors are milestone H2.
import Link from "next/link";
import { EXAMPLE_PATH, GITHUB_ACTION_URL } from "@/lib/links";

export function ScanBox({ api }: { api: string | null }) {
  const available = api !== null;
  return (
    <form
      className="scan-box"
      aria-label="Scan a page"
      // H2 sends the address to the API here; until then nothing is sent anywhere.
      onSubmit={(event) => event.preventDefault()}
    >
      <label htmlFor="scan-url">Address of the page to scan</label>
      <div className="scan-row">
        <input
          id="scan-url"
          name="url"
          type="url"
          inputMode="url"
          autoComplete="url"
          spellCheck={false}
          disabled={!available}
          aria-describedby={available ? undefined : "scan-coming"}
        />
        <button type="submit" className="button button-primary" disabled={!available}>
          Scan
        </button>
      </div>
      {!available && (
        <p id="scan-coming" className="scan-coming">
          The hosted scan is coming. Until then, <Link href={EXAMPLE_PATH}>see an example report</Link>, or scan your own
          pages in GitHub with <a href={GITHUB_ACTION_URL}>the Probe GitHub Action</a>.
        </p>
      )}
    </form>
  );
}
