// Le niveau réel du garde-manger, reposé sur le jeu.
//
// PENDANT DE `db/stock.ts`, ET LA MÊME BASCULE. Le catalogue porte un relevé,
// mais c'est une AMORCE : l'instantané du placard au moment de l'export. Dès
// qu'un œil relève une zone ou qu'une cuisson traverse un ingrédient, c'est le
// journal qui fait foi — et `model/journal.ts` sait déjà le rejouer.
//
// LA DIFFÉRENCE AVEC LE STOCK TIENT EN UN MOT : IL N'Y A RIEN À LIRE. Le stock
// du dépôt est une table ; le niveau du placard n'est stocké nulle part, c'est
// tout T25. On ne recopie donc pas une table dans le jeu, on y repose le
// résultat d'un rejeu — l'amorce du catalogue plus le journal.

import { estLa, reserveDu } from "../model/ici";
import type { Rejeu } from "../model/journal";
import type { Jeu } from "../model/jeu";
import { jourISO } from "./schema";

/**
 * Pose sur le jeu ce qui est dans la cuisine, et combien. MUTE `jeu` et le rend,
 * comme `hydraterStock`.
 *
 * T233 — TOUT LE STOCK, PLUS SEULEMENT LE RELEVÉ. On ne gardait que les denrées
 * du relevé du 26/08 qui avaient encore un lot, plus celles qu'un œil avait vues
 * dans une zone : ce qu'on ajoute au congélateur ou qu'on rentre des courses
 * n'existait pas pour la semaine, et la liste redemandait des petits pois qu'on
 * a. « Ce soir », qui lit tout le rejeu, disait au même moment « rien à acheter ».
 *
 * CE QUE L'ANCIENNE RÈGLE PROTÉGEAIT TIENT AUTREMENT : la ligne qu'on range ne
 * s'efface pas sous le doigt, elle passe sous « Déjà rangés » (`Calcul.couverts`,
 * lu par `vueDesCourses`).
 *
 * LE FRAIS COURT A UNE VIE (`estLa`) : une crème de dix jours n'est pas une
 * raison de ne pas en racheter. Ce qui n'est QUE dans `vus` — « j'ai regardé, il
 * n'y a plus de pâtes » — n'est pas là, et s'achète.
 */
export function hydraterGardeManger(jeu: Jeu, rejeu: Rejeu): Jeu {
  const aujourdhui = jourISO(jeu.jours[0]!.date);
  const la = [...rejeu.parIngredient.values()].filter((e) => estLa(jeu.catalogue, e, aujourdhui)).map((e) => e.ingredient);
  jeu.gardeManger = [
    ...new Set([...jeu.gardeManger.filter((id) => rejeu.parIngredient.has(id)), ...rejeu.ajoutes.keys(), ...la]),
  ];
  jeu.reserve = reserveDu(jeu.catalogue, rejeu);
  return jeu;
}
