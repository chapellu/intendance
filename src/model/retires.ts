// « Pas celui-là » — un article retiré de la liste de courses (T237).
//
// LA LISTE SE CALCULE, DONC ON NE PEUT PAS L'EFFACER : la semaine ou le fond
// ramènerait l'article au rendu suivant. On retient le geste, et ce qu'il
// répondait : cette demande-là, à cette quantité-là.
//
// IL NE DOIT PAS FAIRE OUBLIER UN VRAI BESOIN. Un retrait tombe au bout d'une
// semaine, le temps des courses en cours, et avant si un plat de plus en demande
// davantage. Ce qu'on redemande à la main revient toujours.

import type { LignePanier } from "./calcul";

export interface Retrait {
  ingredient: string;
  /** Le jour (AAAA-MM-JJ) où la liste recommence à le proposer. */
  jusquau: string;
  /** Les lignes de la semaine retirées, à la quantité d'alors. Vide : c'est le
   *  fond qu'on a retiré, et un plat qui en demande le ramène. */
  lignes: Record<string, number>;
}

export const JOURS_DE_RETRAIT = 7;

/** Ce retrait vaut-il encore pour cette ligne ? */
export const estRetire = (r: Retrait | undefined, cle: string, ligne: Pick<LignePanier, "n" | "qty">): boolean => {
  if (!r) return false;
  // Une ligne que seul le fond demande : retirer le plat ne doit pas la ramener.
  if (ligne.n === 0) return true;
  const alors = r.lignes[cle];
  return alors !== undefined && ligne.qty <= alors + 1e-6;
};
