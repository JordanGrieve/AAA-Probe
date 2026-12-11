// A breath between two pieces of text drawn apart (a number over its name, a title beside its
// note), for screen readers: the space between them is layout, which isn't read out, so NVDA ran
// them together ("7FailedBelow the level required", 10 December 2026).
export function Pause() {
  return <span className="visually-hidden">, </span>;
}
