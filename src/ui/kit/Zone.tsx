import type { ReactNode } from "react";

/** Un bloc entier qui se touche (une carte, un chiffre) : ce qu'il contient se
 *  dessine à l'intérieur, la zone n'apporte que le toucher, d'au moins 44 px. */
export function Zone({ nom, onClick, children }: { nom?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="k-zone" aria-label={nom} onClick={onClick}>
      {children}
    </button>
  );
}
