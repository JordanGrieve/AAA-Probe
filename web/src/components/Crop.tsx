// A finding's place on the evidence screenshot: the screenshot cropped around the element,
// with the element outlined. One image serves every finding; CSS does the cropping, in
// percentages, so it scales with the page (320px wide or 400% zoom).
import { cropFor, cropLayout, type Rect } from "@/lib/crop";
import type { Evidence } from "@/lib/report";

interface Props {
  box: Rect | null;
  evidence: Evidence | null;
  imageUrl: string | null;
  /** What the element is, for the image's text alternative. */
  subject: string;
}

export function Crop({ box, evidence, imageUrl, subject }: Props) {
  if (evidence === null) {
    return <p className="crop-note">No screenshot: this scan was run without one (probe --screenshot).</p>;
  }
  if (imageUrl === null) {
    return <p className="crop-note">No crop: the screenshot ({evidence.file}) wasn&rsquo;t opened with the report.</p>;
  }
  if (box === null) {
    return (
      <p className="crop-note">
        No crop: this element has no place on the screenshot (it may be inside a frame or shadow root, have no size, or
        lie below the part captured).
      </p>
    );
  }
  const image = { width: evidence.width, height: evidence.height };
  const crop = cropFor(box, image);
  if (crop === null) {
    return <p className="crop-note">No crop: the element&rsquo;s box lies outside the screenshot.</p>;
  }
  const layout = cropLayout(crop, image);
  return (
    <figure className="crop">
      <div className="crop-frame" style={{ aspectRatio: layout.aspectRatio, maxWidth: `${layout.shownWidth}px` }}>
        {/* A plain img: the screenshot is a local file or object URL, with no optimiser to go through. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="crop-image"
          src={imageUrl}
          alt={`Screenshot of the page around ${subject}, with the element outlined.`}
          style={layout.image}
        />
        <div className="crop-outline" style={layout.outline} data-testid="crop-outline" />
      </div>
      <figcaption>
        Screenshot taken after measuring, with the element outlined
        {layout.shownWidth > crop.view.width ? ", shown enlarged" : ""}.
        {crop.trimmed ? " Part of the element lies outside this crop." : ""}
      </figcaption>
    </figure>
  );
}
