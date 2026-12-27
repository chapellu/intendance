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

import type { LigneEntree } from "./journal";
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
