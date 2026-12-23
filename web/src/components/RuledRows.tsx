// Short titled facts told apart by lines, each with a link when there is more to read: the
// privacy page's and the accessibility statement's lists.
import type { ReactNode } from "react";
import { SiteLink } from "./ui/SiteLink";

export interface RuledRow {
  title: string;
  detail: ReactNode;
  link?: { href: string; words: string };
}

export function RuledRows({ rows }: { rows: readonly RuledRow[] }) {
  return (
    <ul className="ruled">
      {rows.map(({ title, detail, link }) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{detail}</p>
          {link !== undefined && (
            <SiteLink href={link.href} className="target-link">
              {link.words}
            </SiteLink>
          )}
        </li>
      ))}
    </ul>
  );
}
