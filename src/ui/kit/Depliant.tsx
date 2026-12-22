import type { ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";

/** Ce qu'on ne montre pas d'abord : une ligne qui s'ouvre sur place. */
export function Depliant({ titre, children }: { titre: string; children: ReactNode }) {
  return (
    <Collapsible.Root className="k-depliant">
      <Collapsible.Trigger className="btn btn-secondary btn-block">
        {titre}
        <span className="k-chevron" aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Panel className="k-depliant-corps">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
