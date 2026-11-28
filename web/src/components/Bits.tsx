// Small pieces shared by the findings list and the finding detail.
import { describeElement, type ElementFacts } from "@/lib/element";
import { colourWords } from "@/lib/words";
import { CopyButton } from "./CopyButton";

/** A finding's text in quotes, or "(no text)". */
export function quoted(text: string): string {
  return text.trim() === "" ? "(no text)" : `“${text.trim()}”`;
}

/** A colour in words, with a small sample beside it. The sample is decoration: the colour is written out. */
export function ColourValue({ colour }: { colour: string }) {
  return (
    <>
      <span className="chip" style={{ background: colour }} aria-hidden="true" /> {colourWords(colour)}
    </>
  );
}

/**
 * The element in plain words first, and its selector and HTML behind "Show code" for
 * developers (opened for printing with the rest of the report's disclosures).
 */
export function ElementCode({ facts, context }: { facts: ElementFacts; context: string }) {
  const html = facts.html ?? "";
  return (
    <div className="element">
      <p className="element-words">
        <span className="element-label">Element:</span> {describeElement(facts)}
      </p>
      <details className="show-code">
        <summary>Show code</summary>
        <p className="selector-line">
          Selector: <code className="selector">{facts.selector}</code>{" "}
          <CopyButton text={facts.selector} label="Copy selector" context={context} />
        </p>
        {html !== "" && (
          <>
            <p className="code-caption">
              The element&rsquo;s HTML,{" "}
              {facts.probe === undefined || facts.probe === "axe"
                ? "as axe-core gave it"
                : "as WCAG Checker read it from the page"}
              :
            </p>
            <pre className="code-block">{html}</pre>
          </>
        )}
      </details>
    </div>
  );
}
