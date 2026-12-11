// Steps in order, each with its number drawn large, a few words to act on and a sentence: how to
// move away from an overlay, what to do about a scan that failed.
export function NumberedList({ items }: { items: readonly { title: string; detail: string }[] }) {
  return (
    <ol className="ruled numbered">
      {items.map(({ title, detail }) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{detail}</p>
        </li>
      ))}
    </ol>
  );
}
