// Ce qu'un repas a coûté — la matière de la ligne « Le coût » de « Le mois ».
//
// AUCUNE SAISIE, AUCUN PRIX INVENTÉ. On ne lit que ce que l'app sait déjà : le
// prix relevé d'une référence du magasin (`references.ts`, servi hors du dépôt
// public) et, à défaut, ce qu'un ticket a fait payer pour un ingrédient que
// l'app y a relié (`EvtEntree.prixTTC`). La référence passe avant le ticket :
// elle est un prix de conditionnement net de promotion, le ticket un prix de
// ligne qui dépend de ce qu'on a pesé.
//
// UN REPAS SANS PRIX SUR UNE LIGNE CENTRALE N'EST PAS CHIFFRÉ. Sans la viande,
// le poisson ou le féculent qui porte le plat, une somme n'est plus un coût
// mais un plancher qui flatte. Une ligne secondaire sans prix (le persil, un
// condiment) est ignorée : le coût est alors un peu bas, et l'écran dit
// combien de repas il a pu chiffrer plutôt que de prétendre au total.
//
// LE COÛT SE COMPTE PAR PART, sur la quantité cuisinée : les parts figées de
// l'événement, et le facteur d'échelle qu'en tire `calcul.facteur`.

import type { EvtEntree, Evenement } from "./journal";
import { facteur } from "./calcul";
import { enBase, mesureDe, type Mesure } from "./panierCarrefour";
import type { References } from "./references";
import type { Catalogue, Ingredient, Plat } from "./types";

/** Euros par gramme, par millilitre, par pièce — ce que le prix permet de dire. */
export type Prix = Mesure;
export type TablePrix = ReadonlyMap<string, Prix>;

export type EstCentral = (p: Plat, ligne: Pick<Ingredient, "id" | "central">) => boolean;

export interface ContexteCout {
  prix: TablePrix;
  central: EstCentral;
  /** Les ingrédients (ids d'achat, alias résolus) qu'on a en stock. */
  enStock: ReadonlySet<string>;
}

/** Un prix par unité de mesure, à partir d'un prix et de ce que le prix achète. */
function parMesure(prix: number, m: Mesure | null): Prix | null {
  if (!m) return null;
  const out: Prix = {};
  if (m.g) out.g = prix / m.g;
  if (m.ml) out.ml = prix / m.ml;
  if (m.pieces) out.pieces = prix / m.pieces;
  return Object.keys(out).length ? out : null;
}

/** Les prix des références (hors « absent », hors prix manquant). */
function prixDesReferences(refs: References | null | undefined, catalogue: Catalogue, table: Map<string, Prix>): void {
  if (!refs) return;
  for (const [id, r] of Object.entries(refs.articles)) {
    if (r.statut === "absent" || r.prix == null) continue;
    const p = parMesure(r.prix, mesureDe(r.conditionnement));
    if (p) table.set(catalogue.rayons.aliases[id] ?? id, p);
  }
}

/** Le dernier prix de ticket de chaque ingrédient, pour ce que les références ne couvrent pas. */
function prixDesTickets(evenements: readonly Evenement[], catalogue: Catalogue, table: Map<string, Prix>): void {
  const dernier = new Map<string, { jour: string; prix: Prix }>();
  for (const e of evenements) {
    if (e.sorte !== "entree") continue;
    for (const l of (e as EvtEntree).lignes) {
      if (l.prixTTC == null || !(l.prixTTC > 0) || !l.parUnite || !(l.unites > 0)) continue;
      const u = l.parUnite.unit;
      const total = l.unites * l.parUnite.amount;
      const m = /^pi[eè]ces?$/i.test(u) ? { pieces: total } : enBase(total, u);
      const p = parMesure(l.prixTTC, m);
      const id = catalogue.rayons.aliases[l.ingredient] ?? l.ingredient;
      const vu = dernier.get(id);
      if (p && (!vu || e.jour >= vu.jour)) dernier.set(id, { jour: e.jour, prix: p });
    }
  }
  for (const [id, v] of dernier) if (!table.has(id)) table.set(id, v.prix);
}

/** Tous les prix que l'app connaît déjà, par id d'ingrédient. Vide : pas de coût à dire. */
export function tableDesPrix(
  refs: References | null | undefined,
  evenements: readonly Evenement[],
  catalogue: Catalogue,
): TablePrix {
  const t = new Map<string, Prix>();
  prixDesReferences(refs, catalogue, t);
  prixDesTickets(evenements, catalogue, t);
  return t;
}

/** Le coût d'une ligne, ou `null` quand ni le prix ni l'unité ne le permettent. */
function coutDeLaLigne(l: Ingredient, f: number, p: Prix | undefined): number | null {
  if (!p) return null;
  const q = l.qty * f;
  const m = /^pi[eè]ces?$/i.test(l.unit) ? { pieces: q } : enBase(q, l.unit);
  if (!m) return null;
  for (const k of ["g", "ml", "pieces"] as const) if (m[k] != null && p[k] != null) return m[k]! * p[k]!;
  return null;
}

/**
 * Le coût PAR PART d'un plat cuisiné pour `parts` parts, ou `null` s'il ne se
 * chiffre pas. Les bases (cuisinées en amont) et le facultatif ne comptent pas.
 */
export function coutParPart(plat: Plat, parts: number, ctx: ContexteCout, catalogue: Catalogue): number | null {
  if (!(parts > 0)) return null;
  const f = facteur(plat, parts);
  let total = 0;
  let chiffrees = 0;
  for (const l of plat.ingredients) {
    if (l.base || l.facultatif) continue;
    const c = coutDeLaLigne(l, f, ctx.prix.get(catalogue.rayons.aliases[l.id] ?? l.id));
    if (c == null) {
      if (ctx.central(plat, l)) return null;
      continue;
    }
    total += c;
    chiffrees++;
  }
  return chiffrees > 0 ? total / parts : null;
}

/**
 * Toutes les lignes OBLIGATOIRES du plat sont-elles au stock ? Pas seulement
 * les centrales : l'écran dit « se fait avec le stock », une ligne secondaire
 * qui manque le rendrait faux. Ne comptent pas, comme ailleurs : la base
 * (cuisinée en amont), l'assaisonnement (tenu pour toujours là) et le
 * facultatif (le plat se fait sans).
 */
export function faisableAvecLeStock(plat: Plat, ctx: ContexteCout, catalogue: Catalogue): boolean {
  return plat.ingredients
    .filter((l) => !l.base && !l.assaisonnement && !l.facultatif)
    .every((l) => ctx.enStock.has(catalogue.rayons.aliases[l.id] ?? l.id));
}

/** À 10 centimes près. */
export const auDixiemeDEuro = (x: number): number => Math.round(x * 10 + 1e-9) / 10;
