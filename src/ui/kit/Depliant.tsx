import { useState, type ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";

/** Ce qu'on ne montre pas d'abord : une ligne qui s'ouvre sur place. */
export function Depliant({
  titre,
  detail,
  discret = false,
  force = false,
  children,
}: {
  titre: string;
  /** Ce qu'il y a dedans, en une ligne, avant d'ouvrir. */
  detail?: string;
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
        {detail ? (
          <span className="k-depliant-titre">
            {titre}
            <span className="k-depliant-detail">{detail}</span>
          </span>
        ) : (
          titre
        )}
        <span className="k-chevron" aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Panel className="k-depliant-corps">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}
