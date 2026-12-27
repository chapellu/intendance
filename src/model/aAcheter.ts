// « Ajouter à la liste » — T215.
//
// LA LISTE SE CALCULE, SAUF CE QU'UN DOIGT Y MET. La semaine, les planchers et
// le fond font la liste à eux seuls ; mais « il faut du papier toilette » ne
// sort d'aucun calcul, et jusqu'ici il n'avait nulle part où aller. Une ligne
// voulue à la main est une DÉCISION, donc elle se persiste (la règle de tête de
// `db/schema.ts`) — dans `reglages`, une clé par ingrédient, comme les planchers.
//
// ELLE SORT DE LA LISTE QUAND QUELQUE CHOSE RENTRE, ET RIEN NE L'EFFACE. Être
// achetée n'est pas un état qu'on écrit : c'est un fait que le journal sait
// déjà. Une entrée au stock du même ingrédient, postérieure à l'ajout, la
// satisfait — quel que soit le chemin (rangé depuis la liste, ticket, facture
// du drive, « J'ai acheté »). Et quand on annule cette entrée, l'événement
// disparaît : la ligne revient d'elle-même, sans un mot de code de plus.

import type { Evenement } from "./journal";
import type { Quantite } from "./types";

export interface LigneAAcheter {
  /** L'id d'achat : celui du catalogue, ou tiré du nom (`idDuNom`). */
  ingredient: string;
  /** Le nom tel qu'il a été dit — « papier toilette », pas `papier-toilette`. */
  nom: string;
  /** Paquets, boîtes ou pièces : l'unité d'achat, comme un plancher. */
  unites: number;
  /** T225 — la sorte voulue : « spaghetti ». Une ligne par sorte. */
  variete?: string;
  /** T225 — l'unité choisie, comme au stock (T224) : « pot », « bocal », vide
   *  pour un poids. Absente : l'unité d'achat habituelle. */
  mot?: string;
  parUnite?: Quantite | null;
  /** Quand, en ms. C'est la borne : seule une entrée d'après la satisfait. */
  ajouteLe: number;
  /** Qui l'a mise là, quand ce n'est pas le doigt : « Claude » (T214). */
  par?: string;
  /** Un ticket l'a rayée : c'était un produit de la maison (lessive), qui ne
   *  rentre pas au stock et ne laisse donc rien au journal. Elle est satisfaite
   *  tant que `satisfaiteLe >= ajouteLe` : la redemander la rouvre. */
  satisfaiteLe?: number;
}

/** « 2026-12-21 » du jour local d'un instant — le même calcul que `jourISO`. */
const jourDe = (ms: number): string => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Ce qui rentre répond-il à ce qu'on voulait ? Sans sorte d'un côté ou de
 *  l'autre, oui : on ne sait pas dire le contraire. */
export const memeSorte = (voulue: string | undefined, rentree: string | undefined): boolean =>
  !voulue || !rentree || voulue === rentree;

/** Ce qui distingue deux lignes à la main : l'ingrédient et la sorte. */
export const cleDeLaLigne = (l: Pick<LigneAAcheter, "ingredient" | "variete">): string =>
  l.variete ? `${l.ingredient}|${l.variete}` : l.ingredient;

/**
 * Les lignes encore à acheter.
 *
 * DEUX BORNES, PAS UNE. `maj` dit quand l'entrée a été SAISIE ; `jour` dit
 * quand l'achat a eu lieu. Un vieux ticket importé après l'ajout a une `maj`
 * récente et un `jour` ancien : il raconte des courses d'avant, il ne répond
 * pas à la demande d'aujourd'hui.
 *
 * LES ALIAS COMPTENT. `oeuf` demandé, `oeufs-plein-air` rentré : c'est le même
 * achat si le catalogue le dit.
 *
 * LA SORTE AUSSI (T225) : des penne rentrées ne répondent pas à « spaghetti ».
 * Mais une entrée qui ne dit pas sa sorte répond à toutes — un ticket muet ne
 * doit pas laisser sur la liste ce qu'on vient d'acheter.
 */
export function encoreAAcheter(
  lignes: readonly LigneAAcheter[],
  journal: readonly Evenement[],
  aliases: Readonly<Record<string, string>> = {},
): LigneAAcheter[] {
  const canon = (id: string): string => aliases[id] ?? id;
  const rentrees = new Map<string, { maj: number; jour: string; variete: string | undefined }[]>();
  for (const e of journal) {
    if (e.sorte !== "entree") continue;
    for (const l of e.lignes) {
      if (!(l.unites > 0)) continue;
      const id = canon(l.ingredient);
      const vues = rentrees.get(id) ?? [];
      vues.push({ maj: e.maj, jour: e.jour, variete: l.variete });
      rentrees.set(id, vues);
    }
  }
  return lignes.filter((l) => {
    if (l.satisfaiteLe !== undefined && l.satisfaiteLe >= l.ajouteLe) return false;
    const depuis = jourDe(l.ajouteLe);
    return !(rentrees.get(canon(l.ingredient)) ?? []).some(
      (r) => r.maj > l.ajouteLe && r.jour >= depuis && memeSorte(l.variete, r.variete),
    );
  });
}
