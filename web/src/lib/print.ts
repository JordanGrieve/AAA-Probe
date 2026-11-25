// The printed report's running header and footer: the page's URL at the top of every sheet,
// the scan date and the sheet number at the bottom. Written as CSS @page margin boxes, which
// Chromium prints (and Save as PDF keeps); other browsers fall back to the print-only lines at
// the top of the report.
import { formatScanDate } from "./words";

/**
 * Text as a CSS string, safe inside a <style> element: every character other than plain
 * letters, digits, spaces and a few URL characters becomes a CSS hex escape, so the text can't
 * end the string, the rule or the <style> element ("</style>" is written as \3c /style\3e ).
 */
export function cssString(text: string): string {
  let out = "";
  for (const char of text) {
    if (/^[A-Za-z0-9 .,:/_-]$/.test(char)) {
      out += char;
    } else {
      const code = char.codePointAt(0) ?? 0xfffd;
      // The trailing space ends the escape; CSS removes it.
      out += `\\${code.toString(16)} `;
    }
  }
  return `"${out}"`;
}

/** Longest URL shown in the header before it is cut, so it fits on one line of an A4 sheet. */
export const MAX_HEADER_URL = 90;

export function printMarginCss(pageUrl: string, scannedAt: string): string {
  const url = pageUrl.length > MAX_HEADER_URL ? `${pageUrl.slice(0, MAX_HEADER_URL - 1)}…` : pageUrl;
  return [
    "@media print {",
    "  @page {",
    `    @top-left { content: ${cssString(url)}; }`,
    `    @bottom-left { content: ${cssString(`WCAG Checker report, scanned ${formatScanDate(scannedAt)}`)}; }`,
    `    @bottom-right { content: "Sheet " counter(page) " of " counter(pages); }`,
    "  }",
    "}",
  ].join("\n");
}
