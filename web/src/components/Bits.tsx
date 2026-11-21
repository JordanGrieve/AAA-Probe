// Small pieces shared by the findings list and the finding detail.
import { describeColour } from "@/lib/words";
import { CopyButton } from "./CopyButton";

/** A finding's text in quotes, or "(no text)". */
export function quoted(text: string): string {
  return text.trim() === "" ? "(no text)" : `“${text.trim()}”`;
}

/** A colour, with a small sample beside it. The sample is decoration: the value is written out. */
export function ColourValue({ colour }: { colour: string }) {
  return (
    <>
      <span className="chip" style={{ background: colour }} aria-hidden="true" /> {describeColour(colour)}
    </>
  );
}

export function Selector({ selector, context }: { selector: string; context: string }) {
  return (
    <p className="selector-line">
      Selector: <code className="selector">{selector}</code>{" "}
      <CopyButton text={selector} label="Copy selector" context={context} />
    </p>
  );
}
