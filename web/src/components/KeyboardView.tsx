// The Keyboard tab: the order Tab took through the page (Probe's keyboard walk), numbered on
// the page's screenshot and listed, each stop with the keyboard and voice findings about it.
// The numbers on the picture are decoration (hidden from assistive technology): the list says
// the same, in order, in words.
import { markerPlace } from "@/lib/crop";
import { framesSentence, stopViews, walkSentence, type StopView } from "@/lib/keyboard";
import type { Report } from "@/lib/report";
import { plural } from "@/lib/words";
import { EvidenceItem, EvidenceList, EvidenceNote, FindingLinks } from "./EvidenceList";
import { ScreenshotMap } from "./ScreenshotMap";

interface Props {
  report: Report;
  imageUrl: string | null;
  /** The Failed and Needs a human tabs, filtered to the keyboard and voice checks. */
  failedHref: { keyboard: string; voice: string };
  humanHref: { keyboard: string; voice: string };
}

export function KeyboardView({ report, imageUrl, failedHref, humanHref }: Props) {
  const interaction = report.interaction;
  const evidence = report.evidence;
  const stops = stopViews(report);
  const frames = framesSentence(interaction);
  const anyOnPicture = stops.some((stop) => markerPlace(stop.box, evidence) !== null);
  const counts = (probe: "keyboard" | "voice") => ({
    failed: interaction?.failed.filter((f) => f.probe === probe).length ?? 0,
    human: interaction?.needsHuman.filter((f) => f.probe === probe).length ?? 0,
  });
  const keyboard = counts("keyboard");
  const voice = counts("voice");

  return (
    <>
      <h2 id="keyboard-heading" tabIndex={-1}>
        Keyboard: the order Tab takes
      </h2>
      <p className="keyboard-lead" data-testid="keyboard-walk">
        {walkSentence(interaction)}
      </p>
      {interaction !== null && (
        <>
          <p>
            Each stop is numbered in the order Tab reached it. WCAG Checker photographed each one with focus and
            without, to see what focus changed, and checked nothing covered it. Whether the order makes sense is for a
            person to judge (WCAG 2.4.3).{frames === null ? "" : ` ${frames}`}
          </p>
          <ul className="keyboard-counts" data-testid="keyboard-counts">
            <li>
              Keyboard:{" "}
              <a className="target-link" href={failedHref.keyboard}>
                {plural(keyboard.failed, "failure", "failures")}
              </a>
              ,{" "}
              <a className="target-link" href={humanHref.keyboard}>
                {plural(keyboard.human, "item", "items")} for a person
              </a>
            </li>
            <li>
              Voice control:{" "}
              <a className="target-link" href={failedHref.voice}>
                {plural(voice.failed, "failure", "failures")}
              </a>
              ,{" "}
              <a className="target-link" href={humanHref.voice}>
                {plural(voice.human, "item", "items")} for a person
              </a>
            </li>
          </ul>
          <p className="chart-note">
            These checks press keys and read the names Chromium gives assistive technology. They aren&rsquo;t a screen
            reader or voice control run: they measure what those rely on.
          </p>
        </>
      )}

      {evidence !== null && imageUrl !== null && anyOnPicture && (
        <figure className="tab-map">
          <ScreenshotMap
            image={evidence}
            imageUrl={imageUrl}
            alt="Screenshot of the page, with each tab stop outlined and numbered in the order Tab reached it. The list below gives the same order in words."
            markers={stops.map((stop) => ({
              key: stop.index,
              box: stop.box,
              failed: stop.findings.some((f) => f.state === "failed"),
              number: stop.index,
            }))}
          />
          <figcaption className="chart-note">
            Outlined in the accent colour; a stop with a failure has a dashed outline. Stops with no place on the
            screenshot (inside a frame or shadow root, or below the part captured) are only in the list.
          </figcaption>
        </figure>
      )}

      {stops.length > 0 && (
        <>
          <h3 id="tab-order-heading">Tab order</h3>
          <EvidenceList as="ol" labelledBy="tab-order-heading">
            {stops.map((stop) => (
              <Stop key={stop.index} stop={stop} />
            ))}
          </EvidenceList>
        </>
      )}
    </>
  );
}

function Stop({ stop }: { stop: StopView }) {
  return (
    <EvidenceItem
      number={stop.index}
      selector={stop.selector}
      name={
        <>
          <span className="visually-hidden">Stop {stop.index}: </span>
          {stop.label}
          {stop.role !== "" && stop.role !== "generic" && <EvidenceNote> · {stop.role}</EvidenceNote>}
          {stop.frame && <EvidenceNote> · a frame: the stops inside it aren&rsquo;t listed</EvidenceNote>}
        </>
      }
    >
      <FindingLinks
        entries={stop.findings}
        textOf={(entry) => (entry.item.kind === "rule" ? entry.item.finding.description : entry.rule)}
      />
    </EvidenceItem>
  );
}
