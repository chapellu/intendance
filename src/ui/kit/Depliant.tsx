import { useState, type ReactNode } from "react";
import { Collapsible } from "@base-ui/react/collapsible";

/** Ce qu'on ne montre pas d'abord : une ligne qui s'ouvre sur place. */
export function Depliant({
  titre,
  detail,
  discret = false,
  force = false,
  geste,
  children,
}: {
  titre: string;
  /** Ce qu'il y a dedans, en une ligne, avant d'ouvrir. */
  detail?: string;
  /** Une ligne de texte plutôt qu'un bouton : le bas d'un écran. */
  discret?: boolean;
  /** Ouvert quoi qu'il arrive : une recherche montre ce qu'elle trouve. */
  force?: boolean;
  /** Ce qu'on fait de cette ligne-là, dans son cadre : la ligne devient une carte. */
  geste?: ReactNode;
  /** Absent : rien à ouvrir, donc ni flèche ni toucher. La ligne se lit. */
  children?: ReactNode;
}) {
  const [ouvert, setOuvert] = useState(false);
  const texte = detail ? (
    <span className="k-depliant-titre">
      {titre}
      <span className="k-depliant-detail">{detail}</span>
    </span>
  ) : (
    titre
  );
  const allure = geste || discret ? "btn-ghost k-depliant-discret" : "btn-secondary";
  return (
    <Collapsible.Root className={`k-depliant${geste ? " k-depliant-carte" : ""}`} open={ouvert || force} onOpenChange={setOuvert}>
      {children ? (
        <>
          <Collapsible.Trigger className={`btn btn-block ${allure}`}>
            {texte}
            <span className="k-chevron" aria-hidden />
          </Collapsible.Trigger>
          <Collapsible.Panel className="k-depliant-corps">{children}</Collapsible.Panel>
        </>
      ) : (
        <div className={`btn btn-block ${allure} k-depliant-lu`}>{texte}</div>
      )}
      {geste}
    </Collapsible.Root>
  );
}
