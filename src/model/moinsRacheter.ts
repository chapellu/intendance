// « Deux fois jetés de suite : en prendre moins » — T230.
//
// UNE DENRÉE HEBDO QU'ON JETTE DEUX FOIS D'AFFILÉE EST RACHETÉE TROP HAUT. La
// ligne des courses la remonte au `jusqua` du fond ; le foyer, lui, vient de
// dire deux fois que ça n'a pas été mangé. L'app le propose, le foyer répond
// d'un doigt, et la réponse est un RÉGLAGE DU FOYER (`db/planchers.ts`) : le
// catalogue ne bouge pas.
//
// LA SÉRIE SE LIT DES RÉPONSES « JETÉS, OU MANGÉS ? » ET DE ELLES SEULES, dans
// l'ordre des faits. Un « mangé » coupe la série ; un rachat entre deux ne la
// coupe pas — c'est la réponse qui compte, pas le panier.

import type { Evenement } from "./journal";
import { contexte } from "./journal";
import { nomDeLaDenree } from "./plancherGardeManger";
import type { Catalogue } from "./types";

export interface PropositionMoins {
  ingredient: string;
  nom: string;
  /** Les réponses reçues : ce que « Non, garder » retient. */
  reponses: number;
}

/** Les réponses « jetés, ou mangés ? » d'une denrée, dans l'ordre des faits. */
function reponsesParDenree(
  catalogue: Catalogue,
  evenements: readonly Evenement[],
): Map<string, ("jete" | "mange")[]> {
  const ctx = contexte(catalogue);
  const par = new Map<string, ("jete" | "mange")[]>();
  const ordonnes = evenements
    .filter((e) => e.sorte === "devenir")
    .sort((a, b) => a.jour.localeCompare(b.jour) || a.maj - b.maj);
  for (const e of ordonnes) {
    if (e.sorte !== "devenir") continue;
    const id = ctx.alias(e.ingredient);
    par.set(id, [...(par.get(id) ?? []), e.devenu]);
  }
  return par;
}

/** Combien de réponses la denrée a reçues : ce que le refus retient, pour ne
 *  revenir qu'après un NOUVEAU « jeté ». */
export function reponsesDe(catalogue: Catalogue, evenements: readonly Evenement[], ingredient: string): number {
  return reponsesParDenree(catalogue, evenements).get(contexte(catalogue).alias(ingredient))?.length ?? 0;
}

/**
 * Les denrées hebdo dont les deux dernières réponses sont « jeté ».
 *
 * `actifs` : déjà réglées « en prendre moins », rien à proposer. `refus` : le
 * nombre de réponses au moment du « Non, garder » — la proposition ne revient
 * que si une réponse de plus (un nouveau « jeté », puisque la série tient)
 * l'a suivi. Sans `jusqua`, ou à `jusqua` = minimum, il n'y a rien à baisser.
 */
export function aProposerMoins(
  catalogue: Catalogue,
  evenements: readonly Evenement[],
  actifs: ReadonlySet<string>,
  refus: ReadonlyMap<string, number>,
): PropositionMoins[] {
  const aliases = catalogue.rayons.aliases;
  const reponses = reponsesParDenree(catalogue, evenements);
  const propositions: PropositionMoins[] = [];
  for (const d of catalogue.fond?.denrees ?? []) {
    const id = aliases[d.ingredient] ?? d.ingredient;
    if (!d.hebdo || d.jusqua == null || d.jusqua <= d.minimum) continue;
    if (actifs.has(id)) continue;
    const r = reponses.get(id) ?? [];
    if (r.length < 2 || r[r.length - 1] !== "jete" || r[r.length - 2] !== "jete") continue;
    if (r.length <= (refus.get(id) ?? -1)) continue;
    propositions.push({ ingredient: id, nom: nomDeLaDenree(id), reponses: r.length });
  }
  return propositions;
}
