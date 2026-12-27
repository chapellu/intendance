import { useState, type ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";

/** Ce qu'on ne montre pas d'abord : une ligne qui s'ouvre sur place. */
export function Depliant({
  titre,
  discret = false,
  force = false,
  children,
}: {
  titre: string;
  /** Une ligne de texte plutôt qu'un bouton : le bas d'un écran. */
  discret?: boolean;
  /** Ouvert quoi qu'il arrive : une recherche montre ce qu'elle trouve. */
  force?: boolean;
  children: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  return (
    <Collapsible.Root className="k-depliant" open={ouvert || force} onOpenChange={setOuvert}>
      <Collapsible.Trigger className={`btn btn-block ${discret ? "btn-ghost k-depliant-discret" : "btn-secondary"}`}>
        {titre}
        <span className="k-chevron" aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Panel className="k-depliant-corps">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
