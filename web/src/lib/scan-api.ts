// Where the hosted scanner's API is (FRONTEND-PLAN §5), from NEXT_PUBLIC_PROBE_API at build
// time. Until it is set the landing page's scan box says the hosted scan is coming.

/** The API's base address without a trailing slash, or null when it isn't set or isn't an http(s) URL. */
export function scanApiBase(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "") return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  return url.href.replace(/\/+$/, "");
}
