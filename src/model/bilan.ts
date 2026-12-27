// « Le mois » — ce qui a été jeté, et les repas qu'un reste a servis, ces 30
// jours contre les 30 d'avant.
//
// LECTURE SEULE, ET RIEN À STOCKER. Le journal dit déjà tout : une réponse
// « jeté » (`EvtDevenir`) et une cuisson (`EvtCuisine`) dont le plat se sert
// d'un reste ou d'une boîte du dépôt (`plat.accepts`) plutôt que de cuisiner.
// Le bilan se recalcule à chaque ouverture ; l'écrire en base, c'est se
// garantir qu'il divergera un jour du journal.
//
// LA FENÊTRE EST GLISSANTE ET FINIT AUJOURD'HUI, INCLUS : J-0 à J-29 pour la
// période courante, J-30 à J-59 pour celle d'avant. Les routines (petit-déj,
// goûter) ne comptent pour rien : elles ne sont ni une cuisine ni un choix.
//
// LES PARTS. « Avec des légumes » : le plat porte au moins une famille de
// légumes (`apports.legumes`). « De saison » : au moins un ingrédient à vraie
// saison, et de saison le mois du repas (`saisonDuPlat`). Un plat sans aucun
// ingrédient à vraie saison n'est ni de saison ni hors saison : il sort du
// dénominateur (`repasConcernes`) au lieu de tirer la part vers le bas.

import { auDixiemeDEuro, coutParPart, faisableAvecLeStock, type ContexteCout } from "./cout";
import type { EvtCuisine, Evenement } from "./journal";
import { saisonDuPlat } from "./saisons";
import type { Catalogue, EmitKind, Plat } from "./types";

export const JOURS_DU_BILAN = 30;
/** En dessous, une comparaison ne dit rien : trois repas notés d'un côté, vingt
 *  de l'autre, ce n'est pas une tendance. */
export const REPAS_MINIMUM = 5;

/** Une part qui baisse d'au moins un dixième (de repas) est un recul. */
export const SEUIL_DE_PART = 0.1;

export type Tendance = "mieux" | "pareil" | "moins-bien" | "pas-assez";

export interface Periode {
  /** Les repas notés : les cuissons, routines exclues. */
  repasNotes: number;
  /** Les réponses « jeté ». */
  jetes: number;
  /** Les ingrédients jetés, le plus souvent jeté d'abord (puis par nom). */
  ingredientsJetes: { ingredient: string; fois: number }[];
  /** Les repas servis par un reste ou une boîte, sans cuisiner. */
  servisParUnReste: number;
  /** Parmi les repas notés, ceux dont le plat contient une famille de légumes. */
  avecLegumes: number;
  /** Parmi les repas concernés, ceux qui sont de saison. */
  deSaison: number;
  /** Les repas dont le plat a au moins un ingrédient à vraie saison. */
  repasConcernes: number;
  /** Les repas dont le coût par part a pu être calculé (`cout.ts`). */
  repasChiffres: number;
  /** La somme de leurs coûts par part, en euros. */
  sommeParPart: number;
  /** Par plat chiffré, son coût moyen par part : le plus cher d'abord (puis par id). */
  platsChiffres: { plat: string; parPart: number }[];
}

export interface Part {
  courante: Periode;
  precedente: Periode;
  tendance: Tendance;
}

export interface Statistique {
  courante: number;
  precedente: number;
  tendance: Tendance;
}

export interface CoutBilan {
  /** Le coût moyen par part, en euros, ou `null` sans repas chiffré. */
  courante: number | null;
  precedente: number | null;
  /** « moins-bien » : le coût par part monte d'au moins `SEUIL_DE_COUT`. */
  tendance: Tendance;
}

/** Un coût par part qui monte (ou baisse) d'au moins un dixième. */
export const SEUIL_DE_COUT = 0.1;

export type Suggestion =
  | { sorte: "jete"; ingredient: string; fois: number }
  | { sorte: "reste"; auDepot: number }
  | { sorte: "cout"; plat: string; titre: string; parPart: number; moinsCher: { titre: string; parPart: number } | null }
  | { sorte: "saison"; plat: string; titre: string; legumes: boolean; saison: boolean };

export interface Bilan {
  courante: Periode;
  precedente: Periode;
  jete: Statistique;
  restes: Statistique;
  /** La part des repas avec des légumes (sur `repasNotes`). */
  legumes: Statistique;
  /** La part des repas de saison (sur `repasConcernes`). */
  saison: Statistique;
  /** `null` quand l'app n'a aucun prix : la ligne n'existe pas. */
  cout: CoutBilan | null;
  suggestions: Suggestion[];
  /** Rien à lire dans les deux périodes : ni repas noté, ni réponse. */
  vide: boolean;
}

const JOUR_MS = 86_400_000;

const rang = (jour: string): number => {
  const [a, m, j] = jour.split("-").map(Number) as [number, number, number];
  return Math.round(Date.UTC(a, m - 1, j) / JOUR_MS);
};

/** Ce plat se sert-il d'un reste ou d'une boîte du dépôt ? Un `accepts` requis
 *  qui vise un lot précis ou toute une classe de restes. */
export const serviParUnReste = (p: Plat | undefined): boolean =>
  !!p && p.accepts.some((a) => a.requis && (a.kind === "reste-plat" || a.type !== null));

/**
 * Les lots du dépôt qui peuvent servir un repas sans cuisiner : un reste de
 * plat, ou un lot dont un plat du catalogue a besoin par son type. LA MÊME
 * RÈGLE QUE `serviParUnReste` — sinon le bilan compterait des repas servis par
 * une boîte que la suggestion, elle, ne verrait jamais au dépôt.
 */
export function lotsQuiServent(
  lots: readonly { type: string; kind: EmitKind }[],
  catalogue: Catalogue,
): number {
  const vises = new Set(
    catalogue.plats.flatMap((p) => p.accepts.filter((a) => a.requis && a.type !== null).map((a) => a.type!)),
  );
  return lots.filter((l) => l.kind === "reste-plat" || vises.has(l.type)).length;
}

function periodeVide(): Periode {
  return {
    repasNotes: 0,
    jetes: 0,
    ingredientsJetes: [],
    servisParUnReste: 0,
    avecLegumes: 0,
    deSaison: 0,
    repasConcernes: 0,
    repasChiffres: 0,
    sommeParPart: 0,
    platsChiffres: [],
  };
}

function tendance(courante: Periode, precedente: Periode, a: number, b: number, pireSiHausse: boolean): Tendance {
  if (courante.repasNotes < REPAS_MINIMUM || precedente.repasNotes < REPAS_MINIMUM) return "pas-assez";
  if (a === b) return "pareil";
  return (a > b) === pireSiHausse ? "moins-bien" : "mieux";
}

const part = (n: number, sur: number): number => (sur === 0 ? 0 : n / sur);

/** La tendance d'une part : un recul (ou un gain) d'au moins `SEUIL_DE_PART`. */
function tendanceDePart(a: number, sura: number, b: number, surb: number): Tendance {
  if (sura < REPAS_MINIMUM || surb < REPAS_MINIMUM) return "pas-assez";
  const ecart = part(a, sura) - part(b, surb);
  if (ecart <= -SEUIL_DE_PART + 1e-9) return "moins-bien";
  if (ecart >= SEUIL_DE_PART - 1e-9) return "mieux";
  return "pareil";
}

/**
 * Un plat à proposer : de saison ce mois-ci, avec des légumes, qui ne se sert
 * pas d'un reste et qui n'a pas été cuisiné sur la période courante. Le premier
 * par identifiant, pour que la phrase ne change pas d'une ouverture à l'autre.
 */
function platDeSaison(catalogue: Catalogue, cuisines: ReadonlySet<string>, mois: number): Plat | null {
  const candidats = catalogue.plats
    .filter(
      (p) =>
        p.apports.legumes.length > 0 &&
        !serviParUnReste(p) &&
        !cuisines.has(p.id) &&
        saisonDuPlat(catalogue, p, mois).deSaison.length > 0,
    )
    .sort((a, b) => a.id.localeCompare(b.id));
  return candidats[0] ?? null;
}

/**
 * Le plat le moins cher par part, de ceux qui se chiffrent, se font avec le
 * stock et ne sont pas le plat qui pèse : la suggestion « essayez plutôt ».
 */
function platMoinsCher(catalogue: Catalogue, ctx: ContexteCout, cher: { plat: string; parPart: number }) {
  let meilleur: { plat: Plat; parPart: number } | null = null;
  for (const p of catalogue.plats) {
    if (p.id === cher.plat || !p.cuisinable || p.role !== "plat" || serviParUnReste(p)) continue;
    const c = coutParPart(p, p.portions, ctx, catalogue);
    if (c == null || auDixiemeDEuro(c) >= auDixiemeDEuro(cher.parPart)) continue;
    if (!faisableAvecLeStock(p, ctx, catalogue)) continue;
    if (!meilleur || c < meilleur.parPart - 1e-9 || (Math.abs(c - meilleur.parPart) <= 1e-9 && p.id < meilleur.plat.id))
      meilleur = { plat: p, parPart: c };
  }
  return meilleur;
}

/**
 * `restesAuDepot` : ce que le dépôt contient aujourd'hui en restes ou en boîtes.
 * Sans lui (0), un recul des restes ne suggère rien : on ne propose pas de
 * mettre au menu ce qui n'est pas là.
 */
export function bilan(
  evenements: readonly Evenement[],
  catalogue: Catalogue,
  aujourdhui: string,
  restesAuDepot = 0,
  /** Les prix connus, le stock : sans lui, pas de ligne de coût. */
  cout: ContexteCout | null = null,
): Bilan {
  const plats = new Map(catalogue.plats.map((p) => [p.id, p]));
  const periodes = [periodeVide(), periodeVide()] as const;
  const fois = [new Map<string, number>(), new Map<string, number>()] as const;
  const origine = rang(aujourdhui);
  const cuisinesRecemment = new Set<string>();
  const parPlat = [new Map<string, number[]>(), new Map<string, number[]>()] as const;

  for (const e of evenements) {
    const age = origine - rang(e.jour);
    if (age < 0 || age >= 2 * JOURS_DU_BILAN) continue;
    const i = age < JOURS_DU_BILAN ? 0 : 1;
    const p = periodes[i]!;
    if (e.sorte === "cuisine") {
      if ((e as EvtCuisine).routine) continue;
      p.repasNotes++;
      const plat = plats.get(e.plat);
      if (serviParUnReste(plat)) p.servisParUnReste++;
      if (i === 0) cuisinesRecemment.add(e.plat);
      if (plat && cout) {
        const c = coutParPart(plat, e.parts, cout, catalogue);
        if (c != null) {
          p.repasChiffres++;
          p.sommeParPart += c;
          parPlat[i]!.set(e.plat, [...(parPlat[i]!.get(e.plat) ?? []), c]);
        }
      }
      if (plat) {
        if (plat.apports.legumes.length > 0) p.avecLegumes++;
        const s = saisonDuPlat(catalogue, plat, Number(e.jour.slice(5, 7)));
        if (s.deSaison.length + s.horsSaison.length > 0) {
          p.repasConcernes++;
          if (s.deSaison.length > 0) p.deSaison++;
        }
      }
    } else if (e.sorte === "devenir" && e.devenu === "jete") {
      p.jetes++;
      fois[i]!.set(e.ingredient, (fois[i]!.get(e.ingredient) ?? 0) + 1);
    }
  }
  for (const i of [0, 1] as const)
    periodes[i]!.ingredientsJetes = [...fois[i]!]
      .map(([ingredient, n]) => ({ ingredient, fois: n }))
      .sort((x, y) => y.fois - x.fois || x.ingredient.localeCompare(y.ingredient));

  for (const i of [0, 1] as const)
    periodes[i]!.platsChiffres = [...parPlat[i]!]
      .map(([plat, cs]) => ({ plat, parPart: cs.reduce((a, b) => a + b, 0) / cs.length }))
      .sort((x, y) => y.parPart - x.parPart || x.plat.localeCompare(y.plat));

  const [courante, precedente] = periodes;
  const jete: Statistique = {
    courante: courante.jetes,
    precedente: precedente.jetes,
    tendance: tendance(courante, precedente, courante.jetes, precedente.jetes, true),
  };
  const restes: Statistique = {
    courante: courante.servisParUnReste,
    precedente: precedente.servisParUnReste,
    tendance: tendance(courante, precedente, courante.servisParUnReste, precedente.servisParUnReste, false),
  };

  const legumes: Statistique = {
    courante: courante.avecLegumes,
    precedente: precedente.avecLegumes,
    tendance: tendanceDePart(courante.avecLegumes, courante.repasNotes, precedente.avecLegumes, precedente.repasNotes),
  };
  const saison: Statistique = {
    courante: courante.deSaison,
    precedente: precedente.deSaison,
    tendance: tendanceDePart(courante.deSaison, courante.repasConcernes, precedente.deSaison, precedente.repasConcernes),
  };

  const suggestions: Suggestion[] = [];
  const premier = courante.ingredientsJetes[0];
  if (jete.tendance === "moins-bien" && premier)
    suggestions.push({ sorte: "jete", ingredient: premier.ingredient, fois: premier.fois });
  if (restes.tendance === "moins-bien" && restesAuDepot > 0)
    suggestions.push({ sorte: "reste", auDepot: restesAuDepot });

  if (legumes.tendance === "moins-bien" || saison.tendance === "moins-bien") {
    const choisi = platDeSaison(catalogue, cuisinesRecemment, Number(aujourdhui.slice(5, 7)));
    if (choisi)
      suggestions.push({
        sorte: "saison",
        plat: choisi.id,
        titre: choisi.titre,
        legumes: legumes.tendance === "moins-bien",
        saison: saison.tendance === "moins-bien",
      });
  }

  let coutBilan: CoutBilan | null = null;
  if (cout && cout.prix.size > 0) {
    const moy = (q: Periode) => (q.repasChiffres > 0 ? q.sommeParPart / q.repasChiffres : null);
    const [a, b] = [moy(courante), moy(precedente)];
    let t: Tendance = "pas-assez";
    if (a != null && b != null && courante.repasChiffres >= REPAS_MINIMUM && precedente.repasChiffres >= REPAS_MINIMUM) {
      t = a >= b * (1 + SEUIL_DE_COUT) - 1e-9 ? "moins-bien" : a <= b * (1 - SEUIL_DE_COUT) + 1e-9 ? "mieux" : "pareil";
    }
    coutBilan = { courante: a, precedente: b, tendance: t };
    const cher = courante.platsChiffres[0];
    if (t === "moins-bien" && cher) {
      const autre = platMoinsCher(catalogue, cout, cher);
      suggestions.push({
        sorte: "cout",
        plat: cher.plat,
        titre: plats.get(cher.plat)?.titre ?? cher.plat,
        parPart: cher.parPart,
        moinsCher: autre ? { titre: autre.plat.titre, parPart: autre.parPart } : null,
      });
    }
  }

  const vide = periodes.every((p) => p.repasNotes === 0 && p.jetes === 0);
  return { courante, precedente, jete, restes, legumes, saison, cout: coutBilan, suggestions, vide };
}
