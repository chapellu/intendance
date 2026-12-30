// Ce qu'un nœud ouvre — la fonction pure, sans écran.
//
// UN NŒUD N'ÉNUMÈRE JAMAIS CE QU'IL OUVRE. Il dit ses capacités ; ce qui s'ouvre
// est la différence entre deux calculs sur le même catalogue — « qu'est-ce qui
// est faisable avec ce que j'ai », puis « … avec ce nœud de plus ». Ajouter une
// recette n'oblige donc à toucher aucun nœud, et ajouter un nœud ne demande
// aucune liste : c'est le pari anti-explosion de `rules.yaml`, repris.
//
// RIEN ICI NE PARLE DE CUISINE hormis ce que le catalogue lui-même appelle
// `plats` et `conservation`. Le jardin y branchera ses propres consommateurs
// sur les mêmes `Noeud`, `chaines` et `capacitesNatives`.

import type { Catalogue, Emit, Noeud, Plat, Quantite, Remplacement } from "./types";

export interface Ouverture {
  /** Les prérequis à acquérir d'abord (transitifs, le plus profond en tête).
   *  Non vide : le nœud n'ouvre rien tant qu'ils manquent. */
  dAbord: Noeud[];
  /** Les plats que plus aucune étape ne laisse sans outil. */
  recettes: { id: string; titre: string }[];
  /** Les conservations qui se débloquent. */
  conservations: { id: string; label: string }[];
  /** Les recettes que le nœud rend MEILLEURES sans les ouvrir : celles qui
   *  emploient l'ingrédient acheté qu'il remplace (`Noeud.remplace`). */
  ameliore: { id: string; titre: string }[];
  /** « d'abord : … » quand des prérequis manquent, sinon `null`. */
  dit: string | null;
}

const RIEN: Ouverture = { dAbord: [], recettes: [], conservations: [], ameliore: [], dit: null };

/** Les nœuds acquis dont tous les prérequis le sont aussi : un savoir-faire
 *  coché sans son outil ne compte pas. */
export function effectifs(noeuds: readonly Noeud[], acquis: ReadonlySet<string>): Noeud[] {
  const par = new Map(noeuds.map((n) => [n.id, n]));
  const memo = new Map<string, boolean>();
  const bon = (id: string): boolean => {
    const connu = memo.get(id);
    if (connu !== undefined) return connu;
    memo.set(id, false); // coupe un cycle, que le chargeur et le vérificateur refusent
    const n = par.get(id);
    const ok = !!n && acquis.has(id) && n.prerequis.every(bon);
    memo.set(id, ok);
    return ok;
  };
  return noeuds.filter((n) => bon(n.id));
}

/** Ce que le foyer sait faire, avec ces nœuds : un test par capacité. Lu aussi
 *  par `acquisitions.ts`, pour juger une recette faisable avec ce qui est
 *  déclaré : une seule définition de « l'étape a son outil ». */
export function savoirFaire(catalogue: Catalogue, acquis: ReadonlySet<string>) {
  const effectif = effectifs(catalogue.noeuds, acquis);
  const dispo = new Set(effectif.map((n) => n.id));
  const parNoeud = new Set(catalogue.noeuds.map((n) => n.id));
  const apportees = new Set(effectif.flatMap((n) => n.capacites));
  const natives = new Set(catalogue.capacitesNatives);

  /** Une étape qui attend `cap` : avec chaîne, un maillon doit être praticable ;
   *  sans chaîne, le foyer ou un nœud doit la porter. */
  const capacite = (cap: string): boolean => {
    if (apportees.has(cap)) return true;
    const chaine = catalogue.chaines[cap];
    if (!chaine) return natives.has(cap);
    return chaine.some((m) =>
      m.outil === "none" || (parNoeud.has(m.outil) ? dispo.has(m.outil) : m.possede));
  };
  /** Une conservation : sa capacité, ou rien du tout si tout le monde l'a. */
  const methode = (besoin: string | null): boolean =>
    besoin === null || apportees.has(besoin) || natives.has(besoin);
  return { capacite, methode };
}

/**
 * Ce que gagnerait le foyer à ajouter `noeud` aux nœuds `acquis`.
 *
 * Un plat ne s'ouvre que s'il a des étapes et qu'aucune ne reste sans outil — un
 * plat « niveau plan » n'est pas cuisinable, avec ou sans nœud. Un nœud déjà
 * acquis n'ouvre rien de nouveau, et un nœud dont les prérequis manquent
 * n'ouvre rien non plus : il rend la liste de ce qui vient d'abord.
 */
export function ceQuOuvre(
  noeud: Noeud,
  catalogue: Catalogue,
  acquis: ReadonlySet<string>,
): Ouverture {
  if (acquis.has(noeud.id)) return RIEN;

  const par = new Map(catalogue.noeuds.map((n) => [n.id, n]));
  const dAbord: Noeud[] = [];
  const vu = new Set<string>([noeud.id]);
  const descendre = (n: Noeud) => {
    for (const p of n.prerequis) {
      const pre = par.get(p);
      if (!pre || vu.has(p)) continue;
      vu.add(p);
      descendre(pre);
      if (!acquis.has(p)) dAbord.push(pre);
    }
  };
  descendre(noeud);
  if (dAbord.length)
    return { ...RIEN, dAbord, dit: `d'abord : ${dAbord.map((n) => n.titre).join(", ")}` };

  const avant = savoirFaire(catalogue, acquis);
  const apres = savoirFaire(catalogue, new Set([...acquis, noeud.id]));

  const recettes = catalogue.plats
    .filter((p) => p.steps.length > 0)
    .filter((p) => {
      const besoins = p.steps.flatMap((s) => s.needs);
      return !besoins.every(avant.capacite) && besoins.every(apres.capacite);
    })
    .map((p) => ({ id: p.id, titre: p.titre }));

  const conservations = catalogue.conservation
    .filter((c) => !avant.methode(c.besoin) && apres.methode(c.besoin))
    .map((c) => ({ id: c.id, label: c.label }));

  return { ...RIEN, recettes, conservations, ameliore: recettesAmeliorees(noeud, catalogue) };
}

/* ───────────────────────────────────────────── ce qu'un savoir-faire améliore */

// UN SAVOIR-FAIRE N'OUVRE PAS TOUJOURS : savoir faire un bouillon n'ouvre aucune
// recette, il en rend meilleures — celles qui demandaient un cube. Ce que le
// nœud remplace s'écrit une fois (`remplace`), et les recettes concernées se
// retrouvent comme les recettes ouvertes : par calcul, jamais par liste.

const alias = (catalogue: Catalogue, id: string): string => catalogue.rayons.aliases[id] ?? id;

/** Les recettes qui emploient l'ingrédient acheté que `noeud` remplace. */
export function recettesAmeliorees(noeud: Noeud, catalogue: Catalogue): { id: string; titre: string }[] {
  const r = noeud.remplace;
  if (!r) return [];
  const cible = alias(catalogue, r.ingredient);
  return catalogue.plats
    .filter((p) => p.id !== r.base && p.steps.length > 0)
    .filter((p) => p.ingredients.some((x) => alias(catalogue, x.id) === cible))
    .map((p) => ({ id: p.id, titre: p.titre }));
}

/** Une base « fait maison » à portée : le savoir-faire acquis, sa recette, et ce
 *  qu'elle sort en un lot. */
export interface Maison {
  noeud: Noeud;
  remplace: Remplacement;
  base: Plat;
  /** La sortie de la base, chiffrée : un lot. */
  lot: Emit & { qty: Quantite };
}

const MAISONS = new WeakMap<Catalogue, ReadonlyMap<string, Maison>>();

/**
 * Les « fait maison » possibles, par id d'achat (alias résolu) : un savoir-faire
 * qui remplace un ingrédient, ACQUIS avec ses prérequis, dont la base existe et
 * se chiffre. Rien d'autre n'en propose — sans le savoir-faire, la carte est
 * vide et ni la fiche ni la liste de courses ne bougent.
 */
export function maisons(catalogue: Catalogue): ReadonlyMap<string, Maison> {
  const connu = MAISONS.get(catalogue);
  if (connu) return connu;
  const res = new Map<string, Maison>();
  const acquis = new Set(catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id));
  for (const n of effectifs(catalogue.noeuds, acquis)) {
    if (!n.remplace) continue;
    const base = catalogue.plats.find((p) => p.id === n.remplace!.base);
    const lot = base?.emits.find((e) => e.kind === "base" && e.qty);
    if (!base || !lot?.qty) continue;
    res.set(alias(catalogue, n.remplace.ingredient), { noeud: n, remplace: n.remplace, base, lot: lot as Maison["lot"] });
  }
  MAISONS.set(catalogue, res);
  return res;
}

/** Ce que `qty unit` de l'ingrédient acheté devient en base, ou `null` quand
 *  l'unité de la ligne n'a pas de conversion. */
export function enBase(m: Maison, qty: number, unit: string): Quantite | null {
  const un = m.remplace.pour[unit];
  return un ? { amount: un.amount * qty, unit: un.unit } : null;
}
