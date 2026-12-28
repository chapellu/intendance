// Une quantité dite, et ce qu'elle veut dire pour le placard — T228.
//
// « SIX ŒUFS » N'EST PAS SIX BOÎTES. La boîte aux lettres comptait toute
// quantité sans unité en paquets : une douzaine d'œufs achetée au marché
// entrait comme douze boîtes, donc soixante-douze œufs, et « ajoute six œufs »
// demandait six boîtes. Dire et compter n'ont pas la même unité ; ce fichier
// passe de l'une à l'autre, une fois pour la liste, les achats et les constats.
//
// CE QU'IL NE SAIT PAS LIRE, IL LE DIT (`null`). « Trois tranches » d'un jambon
// que rien ne pèse ne deviennent pas trois paquets : la carte le montre, et le
// foyer corrige à la main.

import type { DenreeDite } from "./boite";
import type { LigneEntree, LotPlacard, PriseSansRecette } from "./journal";
import { sansAccents } from "./plancherGardeManger";
import type { Quantite } from "./types";
import { POIDS_PIECE } from "./unites";

export type Mesure =
  | { sorte: "poids"; quantite: Quantite }
  | { sorte: "pieces"; n: number }
  | { sorte: "paquets"; n: number };

/** Ce que l'app sait d'une denrée : le nom, et ce que contient son paquet. */
export interface Denree {
  id: string;
  nom: string;
  /** Le contenu d'un paquet (`contexte().contenu`), `null` si le fond ne le dit pas. */
  contenu: Quantite | null;
  /** Le mot de son paquet : « boîte », « sachet » (`motDuPaquet`). */
  mot: string | null;
  /** T224 — ce qui se mange un par un : un pot, une tranche, et son poids. */
  piece?: { mot: string; grammes: number } | null;
}

/** Au-delà, un nombre de paquets est un malentendu (« 500 » pour 500 g). */
export const UNITES_MAX = 50;

const MASSES = new Map<string, [number, "g" | "ml"]>([
  ["g", [1, "g"]], ["gr", [1, "g"]], ["gramme", [1, "g"]],
  ["kg", [1000, "g"]], ["kilo", [1000, "g"]], ["kilogramme", [1000, "g"]],
  ["ml", [1, "ml"]], ["millilitre", [1, "ml"]], ["cl", [10, "ml"]], ["centilitre", [10, "ml"]],
  ["dl", [100, "ml"]], ["l", [1000, "ml"]], ["litre", [1000, "ml"]],
]);
const PAQUETS = new Set([
  "paquet", "boite", "sachet", "bouteille", "brique", "bocal", "bocau", "plaquette", "pack", "filet", "barquette",
  "conserve", "tablette", "morceau", "sac", "tube", "botte", "tete", "bloc", "pot", "bidon", "rouleau", "portion",
]);
const PIECES = new Set(["piece", "unite", "pc"]);

const sansPluriel = (s: string): string =>
  sansAccents(s)
    .split(" ")
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m))
    .join(" ");

const estPiece = (unit: string): boolean => /^(pi[eè]ce|pot)$/.test(unit);

/** `null` : la phrase dit une quantité que l'app ne sait pas compter. */
export function mesurerCeQuiEstDit(d: Denree, quantite: number, unite?: string): Mesure | null {
  const u = unite ? sansPluriel(unite) : "";
  const masse = MASSES.get(u);
  if (masse) {
    // Un demi-litre d'une denrée qui se pèse : personne ici ne connaît sa densité.
    if (d.contenu && !estPiece(d.contenu.unit) && d.contenu.unit !== masse[1]) return null;
    return { sorte: "poids", quantite: { amount: quantite * masse[0], unit: masse[1] } };
  }
  if (u === "douzaine") return enPieces(d, quantite * 12);
  if (u === "demi douzaine") return enPieces(d, quantite * 6);
  if (d.piece && (!u || PIECES.has(u) || u === d.piece.mot || u === sansPluriel(d.nom))) return enPieces(d, quantite);
  const parPieces = d.contenu && estPiece(d.contenu.unit);
  // « Trois œufs » arrive aussi en `quantite: 3, unite: "œufs"`.
  if (!u || PIECES.has(u) || u === sansPluriel(d.nom)) {
    if (parPieces || POIDS_PIECE[d.id] != null) return enPieces(d, quantite);
    return enPaquets(d, quantite);
  }
  // Un pot de yaourt se compte dans son pack ; un pot de miso EST le paquet.
  if (u === "pot" && parPieces && d.mot !== "pot") return enPieces(d, quantite);
  return PAQUETS.has(u) ? enPaquets(d, quantite) : null;
}

const enPieces = (d: Denree, n: number): Mesure | null =>
  d.contenu && !estPiece(d.contenu.unit) && !d.piece && POIDS_PIECE[d.id] == null
    ? null
    : { sorte: "pieces", n };

function enPaquets(d: Denree, n: number): Mesure | null {
  if (Number.isInteger(n)) return n <= UNITES_MAX ? { sorte: "paquets", n } : null;
  if (!d.contenu) return null;
  const amount = n * d.contenu.amount;
  return estPiece(d.contenu.unit) ? { sorte: "pieces", n: amount } : { sorte: "poids", quantite: { amount, unit: d.contenu.unit } };
}

/* ──────────────────────────────────────────────── ce qu'on en écrit */

const poidsDUn = (d: Denree): number | null => d.piece?.grammes ?? POIDS_PIECE[d.id] ?? null;

/** Un paquet de tranches, en tranches ; un pack de yaourts, en pots. Ce qui se
 *  mange un par un se compte un par un, comme dans « + Ajouter » (T224). */
function enUnParUn(d: Denree, m: Mesure): number | null {
  if (!d.piece) return null;
  const c = d.contenu;
  if (m.sorte === "pieces") return m.n;
  if (m.sorte === "poids") return m.quantite.unit === "g" ? Math.max(1, Math.round(m.quantite.amount / d.piece.grammes)) : null;
  const parAchat = c?.unit === "g" ? Math.round(c.amount / d.piece.grammes) : (c?.amount ?? 1);
  return m.n * Math.max(1, parAchat);
}

/** Combien de paquets mettre sur la liste. Ce qui ne se compte pas en vaut un. */
export function paquetsALister(d: Denree, m: Mesure | null): number {
  const borne = (n: number): number => Math.max(1, Math.min(UNITES_MAX, Math.ceil(n - 1e-9)));
  if (!m) return 1;
  if (m.sorte === "paquets") return borne(m.n);
  const c = d.contenu;
  if (m.sorte === "pieces") {
    if (c && estPiece(c.unit)) return borne(m.n / c.amount);
    const poids = poidsDUn(d);
    // Trois tranches d'un jambon dont on ignore la barquette : une barquette.
    if (d.piece && !c) return 1;
    return c && poids != null ? borne((m.n * poids) / c.amount) : borne(m.n);
  }
  return c && !estPiece(c.unit) ? borne(m.quantite.amount / c.amount) : 1;
}

/** Ce qui rentre au stock d'un achat. Un compte rond de paquets reste en paquets. */
export function ligneDAchat(d: Denree, m: Mesure | null): LigneEntree {
  const ligne = (unites: number, parUnite: Quantite | null): LigneEntree => ({
    ingredient: d.id, unites, parUnite, zone: null, etat: "sec",
  });
  const unParUn = enUnParUn(d, m ?? { sorte: "paquets", n: 1 });
  if (unParUn != null) return { ...ligne(Math.max(1, Math.round(unParUn)), { amount: 1, unit: "pièce" }), mot: d.piece!.mot };
  if (!m) return ligne(1, null);
  if (m.sorte === "paquets") return ligne(m.n, null);
  const q: Quantite = m.sorte === "poids" ? m.quantite : { amount: m.n, unit: "pièce" };
  const c = d.contenu;
  if (c && estPiece(c.unit) === estPiece(q.unit) && Number.isInteger(q.amount / c.amount) && q.amount / c.amount <= UNITES_MAX)
    return ligne(q.amount / c.amount, null);
  // Des poireaux achetés à la pièce se comptent à la pièce ; le rejeu les pèse
  // quand une recette en veut en grammes (T198).
  return m.sorte === "pieces" && Number.isInteger(m.n) && m.n <= UNITES_MAX && !(c && estPiece(c.unit))
    ? ligne(m.n, { amount: 1, unit: "pièce" })
    : ligne(1, q);
}

/** Une correction : un nombre de paquets, ou ce qu'il reste en tout. */
export type Correction = { sorte: "unites"; n: number } | { sorte: "reste"; reste: Quantite };

/**
 * « Il reste trois œufs », dans l'unité où la denrée se compte ici. Trois
 * carottes d'un filet pesé font 450 g : c'est en grammes que la fiche et la
 * liste demandent ce qu'il en reste.
 */
export function correctionDe(d: Denree, m: Mesure | null): Correction | null {
  if (!m) return null;
  const unParUn = enUnParUn(d, m);
  if (unParUn != null) return { sorte: "reste", reste: { amount: unParUn, unit: "pièce" } };
  if (m.sorte === "paquets") return { sorte: "unites", n: m.n };
  if (m.sorte === "poids") return { sorte: "reste", reste: m.quantite };
  const poids = POIDS_PIECE[d.id];
  if (d.contenu && !estPiece(d.contenu.unit) && poids != null)
    return { sorte: "reste", reste: { amount: m.n * poids, unit: "g" } };
  if (d.contenu || poids != null) return { sorte: "reste", reste: { amount: m.n, unit: "pièce" } };
  return Number.isInteger(m.n) && m.n <= UNITES_MAX ? { sorte: "unites", n: m.n } : null;
}

/* ──────────────────────────────────────────── ce qu'un repas en a pris */

/** Une prise comptée par le foyer : des paquets, des pièces, ou un poids. */
export type Dose = Pick<PriseSansRecette, "unites" | "pieces" | "grammes" | "ml">;

/**
 * « Deux œufs », « une boîte de thon », « 200 g de riz » : ce qui sort de CES
 * lots-là, jamais plus que ce qu'ils portent. `null` : la quantité ne se
 * convertit pas dans l'unité du stock — on ne devine pas, l'appelant garde la
 * prise d'office.
 *
 * `auPoids` : la prise d'office est une portion, pas un paquet. Un nombre sans
 * unité (« un riz ») n'y vaut pas un paquet d'un kilo.
 */
export function doseDite(d: Denree, lots: readonly LotPlacard[], quantite: number, unite: string | undefined, auPoids: boolean): Dose | null {
  if (!lots.length) return null;
  const u = unite ? sansPluriel(unite) : "";
  const nu = !u || PIECES.has(u) || u === sansPluriel(d.nom);
  const unParUn = lots.every((l) => l.parUnite && estPiece(l.parUnite.unit));
  // Ce qui est compté à la pièce sur l'étagère se compte à la pièce : deux avocats.
  const m: Mesure | null = nu && unParUn ? { sorte: "pieces", n: quantite } : mesurerCeQuiEstDit(d, quantite, unite);
  if (!m) return null;
  const contenu = (l: LotPlacard): number => (l.entame ?? 0) + l.unites * (l.parUnite?.amount ?? 0);
  const total = lots.reduce((n, l) => n + contenu(l), 0);
  const poids = poidsDUn(d);

  if (unParUn) {
    // « Une boîte d'œufs » en fait six ; « une botte » de poireaux, on ne sait pas.
    const parPaquet = d.contenu && estPiece(d.contenu.unit) ? d.contenu.amount : null;
    const n =
      enUnParUn(d, m) ??
      (m.sorte === "pieces"
        ? m.n
        : m.sorte === "paquets"
          ? parPaquet && m.n * parPaquet
          : poids && m.quantite.unit === "g"
            ? Math.max(1, Math.round(m.quantite.amount / poids))
            : null);
    // Comme une recette : on ne casse pas la moitié d'un œuf.
    return n ? { pieces: Math.min(Math.ceil(n - 1e-9), total) } : null;
  }
  if (m.sorte === "paquets") {
    // Un morceau, un filet d'huile, une portion : une part du paquet, pas le paquet.
    if (u === "morceau" || u === "filet" || (u === "portion" && d.mot !== "portion") || (nu && auPoids)) return null;
    return { unites: Math.min(m.n, lots.reduce((n, l) => n + l.unites + (l.entame != null ? 1 : 0), 0)) };
  }
  const q = m.sorte === "poids" ? m.quantite : poids ? { amount: m.n * poids, unit: "g" } : null;
  if (!q || !lots.every((l) => l.parUnite?.unit === q.unit)) return null;
  return { grammes: Math.min(q.amount, total), ...(q.unit === "ml" ? { ml: true as const } : {}) };
}

/* ────────────────────────────────────── une quantité restée dans le nom */

const NOMBRES = new Map(
  ["un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze"].map((m, i) => [m, i + 1]),
).set("une", 1);

const lireNombre = (mot: string | undefined): number | undefined =>
  mot && /^\d+([.,]\d+)?$/.test(mot) ? Number(mot.replace(",", ".")) : NOMBRES.get(mot?.toLowerCase() ?? "");

const estUneUnite = (mot: string | undefined): mot is string => {
  const u = mot ? sansPluriel(mot) : "";
  return MASSES.has(u) || PAQUETS.has(u) || PIECES.has(u) || u === "douzaine" || u === "tranche";
};

/** « deux boîtes de thon » → 2, « boîtes », « de thon ». */
function lireLaTete(texte: string): { n?: number; unite?: string; suite: string[] } {
  const suite = texte.trim().replace(/^(\d+(?:[.,]\d+)?)(?=[a-z])/i, "$1 ").replace(/\b(demie?)-/i, "$1 ").split(/\s+/);
  let n = lireNombre(suite[0]);
  if (n !== undefined) suite.shift();
  if (/^demie?$/i.test(suite[0] ?? "")) {
    n = (n ?? 1) / 2;
    suite.shift();
  }
  const unite = estUneUnite(suite[0]) ? suite.shift() : undefined;
  return { ...(n ? { n } : {}), ...(unite ? { unite } : {}), suite };
}

/**
 * Les façons de lire une denrée dite, de la plus littérale à la plus défaite :
 * « deux filets de poulet », puis deux « filets de poulet », puis deux filets de
 * « poulet ». L'appelant garde la première qui nomme une denrée du stock.
 *
 * Le modèle doit mettre la quantité à part (`quantite`, `unite`) ; il l'écrit
 * parfois dans le nom : « deux œufs », « œufs (3) », « thon (1 boîte) ». Rien
 * d'autre ne s'enlève d'un nom : « riz (reste) » reste entier.
 */
export function lecturesDe(a: DenreeDite): DenreeDite[] {
  // « Un reste de riz » n'est pas du riz, même quand le reste est dans l'unité.
  if (a.unite && /^(reste|cuit)/.test(sansAccents(a.unite))) return [{ nom: `${a.unite} de ${a.nom}` }];
  const lire = (nom: string, n: number | undefined, unite: string | undefined): DenreeDite => {
    const [q, u] = n && unite ? [n, unite] : [a.quantite ?? n, a.unite ?? unite];
    return { nom, ...(q ? { quantite: q } : {}), ...(u ? { unite: u } : {}) };
  };
  const lectures = [a];
  const fin = /^(.*\S)\s*(?:\((?:[x×]\s*)?([^()]+)\)|\s[x×]\s*(\d.*))$/i.exec(a.nom);
  if (fin) {
    const t = lireLaTete(fin[2] ?? fin[3]!);
    if (!t.suite.length && (t.n || t.unite)) lectures.push(lire(fin[1]!, t.n, t.unite));
  }
  const t = lireLaTete(a.nom);
  const nom = t.suite.join(" ");
  // « Filets de poulet » est peut-être son nom ; « g de riz », jamais.
  if (nom && t.n && !(t.unite && MASSES.has(sansPluriel(t.unite)))) lectures.push(lire([t.unite, nom].filter(Boolean).join(" "), t.n, undefined));
  if (nom && t.unite) lectures.push(lire(nom, t.n, t.unite));
  return lectures;
}
