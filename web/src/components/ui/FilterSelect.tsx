// A filter: a row of buttons, the first ("" in the address) no filter. The value comes back as
// one of the options given, or null, never as a guess.
import { levelLimitLabel } from "@/lib/words";
import { Button } from "./Button";

/**
 * "Clear the filters", always in the filter row, so nothing moves when a filter is chosen. With
 * nothing to clear it is switched off with aria-disabled, not disabled, so it keeps focus once
 * used and is still found and read as "unavailable".
 */
export function ClearFilters({ active, onClear }: { active: boolean; onClear: () => void }) {
  return (
    <div className="field filter-clear">
      <Button
        className="filter-clear-button"
        aria-disabled={active ? undefined : true}
        onClick={() => {
          if (active) onClear();
        }}
      >
        Clear the filters
      </Button>
    </div>
  );
}

export interface FilterOption<T extends string> {
  value: T;
  label: string;
}

/** A filter as a row of buttons, the one chosen pressed in, always in sight. The first is no filter. */
export function FilterChoice<T extends string>({
  label,
  anyLabel,
  options,
  value,
  onChange,
}: {
  /** The group's name, for screen readers: the buttons' own words say it on screen. */
  label: string;
  anyLabel: string;
  options: readonly FilterOption<T>[];
  value: T | null;
  onChange: (next: T | null) => void;
}) {
  const choice = (option: T | null, words: string) => (
    <Button
      key={option ?? "any"}
      className="choice"
      aria-pressed={value === option}
      onClick={() => {
        if (value !== option) onChange(option);
      }}
    >
      {words}
    </Button>
  );
  return (
    <div role="group" aria-label={label} className="choices">
      {choice(null, anyLabel)}
      {options.map((option) => choice(option.value, option.label))}
    </div>
  );
}

const LEVEL_OPTIONS: readonly FilterOption<"A" | "AA">[] = [
  { value: "AA", label: levelLimitLabel("AA") },
  { value: "A", label: levelLimitLabel("A") },
];

/** "WCAG level": every level, up to AA, or A only. The findings and the coverage list both filter by it. */
export function LevelFilter({
  value,
  onChange,
}: {
  value: "A" | "AA" | null;
  onChange: (next: "A" | "AA" | null) => void;
}) {
  return (
    <FilterChoice
      label="WCAG level"
      anyLabel={levelLimitLabel(null)}
      options={LEVEL_OPTIONS}
      value={value}
      onChange={onChange}
    />
  );
}
