"use client";

// The Keyboard tab: the order Tab took through the page (Probe's keyboard walk), numbered on
// the page's screenshot and listed, each stop with the keyboard and voice findings about it.
// The numbers on the picture are decoration (hidden from assistive technology): the list says
// the same, in order, in words.
import { useState } from "react";
import { markerPlace } from "@/lib/crop";
import { framesSentence, stopViews, walkSentence, type StopView } from "@/lib/keyboard";
import type { Report } from "@/lib/report";
import { CountLinks, EvidenceItem, EvidenceList, EvidenceNote, FindingLinks } from "./EvidenceList";
import { ScreenshotMap } from "./ScreenshotMap";
import { FilterChoice } from "./ui/FilterSelect";
import type { ViewTarget } from "./ViewLink";

interface Props {
  report: Report;
  imageUrl: string | null;
  /** The Failed and Needs a human tabs, filtered to the keyboard and voice checks. */
  failedTo: { keyboard: ViewTarget; voice: ViewTarget };
  humanTo: { keyboard: ViewTarget; voice: ViewTarget };
  /** Says something in the report's one live region (ReportView). */
  onAnnounce: (message: string) => void;
}

export function KeyboardView({ report, imageUrl, failedTo, humanTo, onAnnounce }: Props) {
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
  const problems = stops.filter((stop) => stop.findings.length > 0).length;
  const [only, setOnly] = useState<"problems" | null>(null);

  return (
    <>
      <h2 id="keyboard-heading" className="view-heading" tabIndex={-1}>
        Keyboard: the order Tab takes
      </h2>
      <p className="band-lead" data-testid="keyboard-walk">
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
              <CountLinks check="keyboard" {...keyboard} failedTo={failedTo.keyboard} humanTo={humanTo.keyboard} />
            </li>
            <li>
              Voice control:{" "}
              <CountLinks check="voice control" {...voice} failedTo={failedTo.voice} humanTo={humanTo.voice} />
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
              state: stopState(stop),
              number: stop.index,
            }))}
          />
          <figcaption className="chart-note">
            A red number with a dashed outline is a failure. An orange number with a dotted outline is for a person to
            check. An indigo number with a plain outline is neither. Stops with no place on the screenshot (inside a
            frame or shadow root, or below the part captured) are only in the list.
          </figcaption>
        </figure>
      )}

      {stops.length > 0 && (
        <>
          <h3 id="tab-order-heading" className="section-heading">
            Tab order
          </h3>
          {problems > 0 && problems < stops.length && (
            <div className="filters screen-only">
              <FilterChoice
                label="Which stops to show"
                anyLabel={`All ${stops.length} stops`}
                options={[{ value: "problems", label: `${problems} with something found` }]}
                value={only}
                onChange={(next) => {
                  setOnly(next);
                  onAnnounce(
                    next === null
                      ? `Showing all ${stops.length} stops.`
                      : `Showing ${problems} of ${stops.length} stops.`,
                  );
                }}
              />
            </div>
          )}
          {/* Hidden on screen only, so a printout has every stop. */}
          <EvidenceList as="ol" labelledBy="tab-order-heading">
            {stops.map((stop) => (
              <Stop key={stop.index} stop={stop} hidden={only !== null && stop.findings.length === 0} />
            ))}
          </EvidenceList>
        </>
      )}
    </>
  );
}

/** What was found at a stop: a failure, something for a person to check, or nothing. */
function stopState(stop: StopView): "failed" | "check" | undefined {
  if (stop.findings.some((f) => f.state === "failed")) return "failed";
  return stop.findings.length > 0 ? "check" : undefined;
}

function Stop({ stop, hidden }: { stop: StopView; hidden: boolean }) {
  return (
    <EvidenceItem
      hidden={hidden}
      state={stopState(stop)}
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
        about={`stop ${stop.index}`}
        textOf={(entry) => (entry.item.kind === "rule" ? entry.item.finding.description : entry.rule)}
      />
    </EvidenceItem>
  );
}
