import type { ReactNode } from "react";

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

/** Une phrase d'accompagnement. Une, pas un paragraphe. */
export const Note = ({ children }: { children: ReactNode }) => <p className="co-note k-note">{children}</p>;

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
