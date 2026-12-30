import { useEffect, useRef, type ReactNode } from "react";

/** Le titre de l'écran. Un seul de niveau 1 par écran : c'est lui qu'un lecteur d'écran cherche. */
export function Titre({ niveau = 1, children }: { niveau?: 1 | 2; children: ReactNode }) {
  const H = `h${niveau}` as const;
  return <H className="co-h k-titre">{children}</H>;
}

/** Un bloc nommé, titre compris. */
export function Section({ titre, geste, children }: { titre: string; /** Un `Bouton` discret, au bout du titre. */ geste?: ReactNode; children: ReactNode }) {
  return (
    <section className="k-pile" data-espace="s">
      <div className="k-section-tete">
        <h2 className="co-kicker k-section-titre">{titre}</h2>
        {geste}
      </div>
      {children}
    </section>
  );
}

/** Une phrase d'accompagnement. Une, pas un paragraphe. `annonce` : elle répond à
 *  un geste, donc elle se dit (lecteur d'écran) et se montre sans qu'on la cherche. */
export const Note = ({ annonce = false, children }: { annonce?: boolean; children: ReactNode }) =>
  annonce ? <Annonce>{children}</Annonce> : <p className="co-note k-note">{children}</p>;

/** Plus long qu'un double toucher : rien ne bouge sous un doigt qui rebondit. */
const APRES_LE_DOIGT = 600;

/** SOUS LE BORD DE L'ÉCRAN, UNE RÉPONSE NE RÉPOND À PERSONNE : le geste touché tout en
 *  bas glissait la sienne sous la barre. `nearest` ne fait rien quand elle se voit. */
function Annonce({ children }: { children: ReactNode }) {
  const p = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const doux = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = setTimeout(() => p.current?.scrollIntoView({ block: "nearest", behavior: doux ? "smooth" : "auto" }), APRES_LE_DOIGT);
    return () => clearTimeout(t);
  }, [children]);
  return (
    <p ref={p} className="co-note k-note k-annonce" role="status">
      {children}
    </p>
  );
}

/** L'écran ou la liste sans rien : ce qu'il y aurait ici, et comment l'y mettre. */
export const Vide = ({ children }: { children: ReactNode }) => <div className="co-vide">{children}</div>;

/** L'espace entre des blocs, l'un sous l'autre. Il remplace les marges en `style`. */
export const Pile = ({ espace = "m", children }: { espace?: "s" | "m" | "l"; children: ReactNode }) => (
  <div className="k-pile" data-espace={espace}>
    {children}
  </div>
);

/** Deux gestes de même poids, à parts égales. */
export const Partage = ({ children }: { children: ReactNode }) => <div className="k-partage">{children}</div>;

/** Des gestes côte à côte, qui passent à la ligne plutôt que de se serrer. */
export const Rangee = ({ children }: { children: ReactNode }) => <div className="k-rangee">{children}</div>;
