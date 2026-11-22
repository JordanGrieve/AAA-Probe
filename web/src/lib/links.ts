// Addresses the site links to, kept in one place.

/** The GitHub Action's instructions, in the repository's README. */
export const GITHUB_ACTION_URL = "https://github.com/JordanGrieve/AAA-Probe#github-action";

/** The pages of this site. trailingSlash is on (next.config.ts), so each ends in a slash. */
export const VIEWER_PATH = "/view/";
export const EXAMPLE_PATH = "/example/";

/**
 * A hosted scan's progress page, and the permalink of its report. Query strings, not paths
 * (/r/<id>), because the site is a static export with no server to answer unknown paths.
 */
export const SCAN_PATH = "/scan/";
export const PERMALINK_PATH = "/r/";

export function scanHref(id: string): string {
  return `${SCAN_PATH}?id=${encodeURIComponent(id)}`;
}

export function permalinkHref(id: string): string {
  return `${PERMALINK_PATH}?id=${encodeURIComponent(id)}`;
}

/** The GitHub Action at the version the README's example uses: the landing page shows it to copy. */
export const ACTION_USES = "JordanGrieve/AAA-Probe@v0.2.0";

/** The step the landing page shows to copy, as it goes in a workflow's steps. */
export const ACTION_SNIPPET = `- uses: ${ACTION_USES}
  with:
    urls: |
      http://localhost:3000/`;
