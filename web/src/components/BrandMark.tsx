// Probe's mark: a lens with a measuring tip, white on the indigo. A picture beside the name,
// so it is hidden from screen readers (the link or text next to it says "Probe"). The same
// drawing is the favicon, src/app/icon.svg. Its colours are tokens, set in globals.css: the
// ground is --color-accent, and the lens is drawn in currentColor, --color-accent-ink.
export function BrandMark({ className = "brand-mark" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect className="brand-mark-ground" width="32" height="32" rx="8" />
      <circle cx="14" cy="14" r="6.5" fill="none" stroke="currentColor" strokeWidth="3" />
      <path d="M19 19l6 6" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
      <circle cx="14" cy="14" r="2" fill="currentColor" />
    </svg>
  );
}
