// The Keyboard tab: the order Tab took through the page (Probe's keyboard walk), numbered on
// the page's screenshot and listed, each stop with the keyboard and voice findings about it.
// The numbers on the picture are decoration (hidden from assistive technology): the list says
// the same, in order, in words.
import { markerPlace } from "@/lib/crop";
import { framesSentence, stopViews, walkSentence, type StopView } from "@/lib/keyboard";
import type { Report } from "@/lib/report";
import { plural } from "@/lib/words";

interface Props {
  report: Report;
  imageUrl: string | null;
  /** The Failed and Needs a human tabs, filtered to the keyboard and voice checks. */
  failedHref: { keyboard: string; voice: string };
  humanHref: { keyboard: string; voice: string };
}

export function KeyboardView({ report, imageUrl, failedHref, humanHref }: Props) {
  const interaction = report.interaction;
  const stops = stopViews(report);
  const frames = framesSentence(interaction);
  const placed = stops.map((stop) => ({ stop, place: markerPlace(stop.box, report.evidence) }));
  const onPicture = placed.filter((p) => p.place !== null);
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
              Keyboard: <a href={failedHref.keyboard}>{plural(keyboard.failed, "failure", "failures")}</a>,{" "}
              <a href={humanHref.keyboard}>{plural(keyboard.human, "item", "items")} for a person</a>
            </li>
            <li>
              Voice control: <a href={failedHref.voice}>{plural(voice.failed, "failure", "failures")}</a>,{" "}
              <a href={humanHref.voice}>{plural(voice.human, "item", "items")} for a person</a>
            </li>
          </ul>
          <p className="chart-note">
            These checks press keys and read the names Chromium gives assistive technology. They aren&rsquo;t a screen
            reader or voice control run: they measure what those rely on.
          </p>
        </>
      )}

      {stops.length > 0 && report.evidence !== null && imageUrl !== null && onPicture.length > 0 && (
        <figure className="tab-map">
          <div
            className="tab-map-frame"
            style={{ aspectRatio: `${report.evidence.width} / ${report.evidence.height}` }}
          >
            {/* A plain img: the screenshot is a local file or object URL, with no optimiser to go through. */}
            <img
              className="tab-map-image"
              src={imageUrl}
              alt="Screenshot of the page, with each tab stop outlined and numbered in the order Tab reached it. The list below gives the same order in words."
            />
            <div aria-hidden="true">
              {onPicture.map(({ stop, place }) => (
                <span
                  key={stop.index}
                  className={
                    stop.findings.some((f) => f.state === "failed") ? "tab-marker tab-marker-failed" : "tab-marker"
                  }
                  style={{
                    left: `${place!.left}%`,
                    top: `${place!.top}%`,
                    width: `${place!.width}%`,
                    height: `${place!.height}%`,
                  }}
                >
                  <span className="tab-marker-number">{stop.index}</span>
                </span>
              ))}
            </div>
          </div>
          <figcaption className="chart-note">
            Outlined in the accent colour; a stop with a failure has a dashed outline. Stops with no place on the
            screenshot (inside a frame or shadow root, or below the part captured) are only in the list.
          </figcaption>
        </figure>
      )}

      {stops.length > 0 && (
        <>
          <h3 id="tab-order-heading">Tab order</h3>
          <ol className="tab-order card" aria-labelledby="tab-order-heading">
            {stops.map((stop) => (
              <Stop key={stop.index} stop={stop} />
            ))}
          </ol>
        </>
      )}
    </>
  );
}

function Stop({ stop }: { stop: StopView }) {
  return (
    <li className="tab-stop" data-index={stop.index}>
      <span className="tab-stop-number" aria-hidden="true">
        {stop.index}
      </span>
      <div className="tab-stop-body">
        <p className="tab-stop-name">
          <span className="visually-hidden">Stop {stop.index}: </span>
          {stop.label}
          {stop.role !== "" && stop.role !== "generic" && <span className="tab-stop-role"> · {stop.role}</span>}
          {stop.frame && <span className="tab-stop-role"> · a frame: the stops inside it aren&rsquo;t listed</span>}
        </p>
        <p className="tab-stop-selector">
          <code className="selector">{stop.selector}</code>
        </p>
        {stop.findings.length > 0 && (
          <ul className="tab-stop-findings">
            {stop.findings.map((entry) => (
              <li key={entry.key}>
                <a href={`#${entry.anchor}`}>
                  {entry.item.kind === "rule" ? entry.item.finding.description : entry.rule}
                </a>{" "}
                <span className={`state-tag state-${entry.state}`}>
                  {entry.state === "failed" ? "Failed" : "Needs a human"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}
