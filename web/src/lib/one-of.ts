// Narrowing a value to one of a fixed list's own (a tab, a filter, a failure code from the API)
// with a type guard, rather than checking with includes() and then asserting the type with `as`.

/** True, and `value` typed as one of them, when `value` is one of `allowed`. */
export function isOneOf<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}
