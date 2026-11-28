// Something that can't be shown or done, said plainly on a grey ground with a thick edge (never
// colour alone), with what to do instead when there is something: "Try again", "Check again".
import type { ReactNode } from "react";

export function Unavailable({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <>
      <p className="unavailable">{children}</p>
      {action !== undefined && <p>{action}</p>}
    </>
  );
}
