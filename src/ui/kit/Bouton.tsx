import type { ReactNode } from "react";

/** `primaire` : LE geste de l'écran. `secondaire` : une autre voie. `discret` : le reste. */
export type VarianteBouton = "primaire" | "secondaire" | "discret";

interface Allure {
  variante?: VarianteBouton;
  /** Toute la largeur de son conteneur. */
  large?: boolean;
  children: ReactNode;
}

const classe = (variante: VarianteBouton, large: boolean): string =>
  `btn btn-${{ primaire: "primary", secondaire: "secondary", discret: "ghost" }[variante]}${large ? " btn-block" : ""}`;

/** Un geste. Pour aller ailleurs, c'est `LienBouton` : un lien s'ouvre, se copie et s'annonce comme un lien. */
export function Bouton({
  variante = "secondaire",
  large = false,
  inactif = false,
  envoie = false,
  onClick,
  children,
}: Allure & {
  inactif?: boolean;
  /** Le bouton qui envoie son formulaire. */
  envoie?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type={envoie ? "submit" : "button"} className={classe(variante, large)} disabled={inactif} onClick={onClick}>
      {children}
    </button>
  );
}

export function LienBouton({ variante = "secondaire", large = false, href, children }: Allure & { href: string }) {
  return (
    <a className={classe(variante, large)} href={href}>
      {children}
    </a>
  );
}
