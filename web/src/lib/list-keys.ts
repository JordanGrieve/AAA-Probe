// Keys from the data for a React list of texts (a finding's messages), instead of the array
// index: a text is its own key, and a repeat of it adds how many times it came before.

export function keyedTexts(texts: readonly string[]): { key: string; text: string }[] {
  const seen = new Map<string, number>();
  return texts.map((text) => {
    const count = (seen.get(text) ?? 0) + 1;
    seen.set(text, count);
    return { key: count === 1 ? text : `${text} (${count})`, text };
  });
}
