// A filter: a label tied to a native select, whose first option ("" in the address) is no
// filter. The value comes back as one of the options given, or null, never as a guess.
import { levelLimitLabel } from "@/lib/words";
import { Button } from "./Button";

/**
 * "Clear the filters", always in the filter row, so nothing moves when a filter is chosen (someone
 * may be arrowing through a select). With nothing to clear it is switched off with aria-disabled,
 * not disabled, so it keeps focus once used and is still found and read as "unavailable".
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

export function FilterSelect<T extends string>({
  id,
  label,
  anyLabel,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  /** The first option's words: what showing everything is called ("Any check", "All rules"). */
  anyLabel: string;
  options: readonly FilterOption<T>[];
  value: T | null;
  onChange: (next: T | null) => void;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value ?? ""}
        onChange={(event) => {
          const chosen = event.currentTarget.value;
          onChange(options.find((option) => option.value === chosen)?.value ?? null);
        }}
      >
        <option value="">{anyLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

const LEVEL_OPTIONS: readonly FilterOption<"A" | "AA">[] = [
  { value: "AA", label: levelLimitLabel("AA") },
  { value: "A", label: levelLimitLabel("A") },
];

/** "WCAG level": every level, up to AA, or A only. The findings and the coverage table both filter by it. */
export function LevelFilter({
  id,
  value,
  onChange,
}: {
  id: string;
  value: "A" | "AA" | null;
  onChange: (next: "A" | "AA" | null) => void;
}) {
  return (
    <FilterSelect
      id={id}
      label="WCAG level"
      anyLabel={levelLimitLabel(null)}
      options={LEVEL_OPTIONS}
      value={value}
      onChange={onChange}
    />
  );
}
