// La liste de courses, mise en texte pour remplir un panier de drive.
//
// L'APP NE PARLE PAS AU MAGASIN. Il n'y a pas d'API publique du drive ; ce qui
// sait remplir le panier, c'est un assistant à qui l'on colle ce texte. Le
// texte doit donc se lire SANS DEVINER : l'id de l'ingrédient, le code EAN du
// relevé quand il y en a un, le nombre de paquets du magasin, et le besoin brut
// à côté pour qui voudrait recompter.
//
// TROIS PARTIES, ET LA TROISIÈME COMPTE AUTANT QUE LA PREMIÈRE. Ce que le
// relevé trouve au magasin part au panier ; ce qu'il ne connaît pas est à
// chercher ; ce qu'il dit absent (le frais du marché, la boucherie) s'achète
// ailleurs — le mettre au panier serait acheter deux fois.
//
// LE NOMBRE DE PAQUETS EST UNE ESTIMATION PRUDENTE. Il ne se calcule que si le
// besoin et le paquet se mesurent dans la même grandeur (grammes, millilitres
// ou pièces) ; sinon la ligne le dit, plutôt que d'écrire « ×1 » au hasard.

import { UNITE_PLANCHER } from "./plancherGardeManger";
import type { LignePanier } from "./calcul";
import { referenceDe, type References } from "./references";

/** Une quantité dans les trois grandeurs qu'un emballage peut porter. */
export interface Mesure {
  g?: number;
  ml?: number;
  pieces?: number;
}

const NOMBRE = String.raw`(\d+(?:[.,]\d+)?)`;
const num = (s: string): number => Number(s.replace(",", "."));

/** Grammes ou millilitres d'une quantité et de son unité, ou rien. */
export function enBase(q: number, unite: string): Mesure | null {
  switch (unite.toLowerCase()) {
    case "g":
      return { g: q };
    case "kg":
      return { g: q * 1000 };
    case "ml":
      return { ml: q };
    case "cl":
      return { ml: q * 10 };
    case "l":
      return { ml: q * 1000 };
    default:
      return null;
  }
}

/**
 * Ce que dit un texte d'emballage : « filet 1,5 kg », « 2 × 25 g »,
 * « boîte de 10 », « brique 1 L », « pièce », « le kilo ». Un « 16 × 125 g »
 * porte DEUX grandeurs (16 pièces, 2 kg) : c'est ce qui permet de compter des
 * yaourts en pots comme en grammes.
 */
export function mesureDe(texte: string | undefined): Mesure | null {
  if (!texte) return null;
  const t = texte.replace(/\(.*?\)/g, " ");
  const lot = new RegExp(`${NOMBRE}\\s*[×x]\\s*${NOMBRE}\\s*(kg|g|ml|cl|l)\\b`, "i").exec(t);
  if (lot) {
    const n = num(lot[1]!);
    return { pieces: n, ...enBase(n * num(lot[2]!), lot[3]!) };
  }
  const poids = new RegExp(`${NOMBRE}\\s*(kg|g|ml|cl|l)\\b`, "i").exec(t);
  if (poids) return enBase(num(poids[1]!), poids[2]!);
  if (/\ble kilo\b/i.test(t)) return { g: 1000 };
  const compte = /\bde\s+(\d+)\b/i.exec(t) ?? /^\s*(\d+)\s+\p{L}/u.exec(t);
  if (compte) return { pieces: Number(compte[1]) };
  if (/\bpi[eè]ce\b/i.test(t)) return { pieces: 1 };
  return null;
}

/** Le besoin d'une ligne de courses, dans une grandeur mesurable, ou rien. */
export function besoinDe(l: LignePanier): Mesure | null {
  if (l.compte?.parUnite) {
    const total = l.compte.parUnite.amount * l.qty;
    return l.compte.parUnite.unit === "pièce" ? { pieces: total } : enBase(total, l.compte.parUnite.unit);
  }
  if (l.unit === UNITE_PLANCHER && !l.compte) {
    const une = mesureDe(l.achat);
    if (!une) return null;
    const m: Mesure = {};
    if (une.g != null) m.g = une.g * l.qty;
    if (une.ml != null) m.ml = une.ml * l.qty;
    if (une.pieces != null) m.pieces = une.pieces * l.qty;
    return m;
  }
  if (/^pi[eè]ces?$/i.test(l.unit)) return { pieces: l.qty };
  return enBase(l.qty, l.unit);
}

/** Combien de paquets couvrent le besoin, ou `null` quand on ne peut pas le
 *  dire sans deviner. Au moins un : la ligne est sur la liste. */
export function paquetsPour(besoin: Mesure | null, paquet: Mesure | null): number | null {
  if (!besoin || !paquet) return null;
  for (const k of ["g", "ml", "pieces"] as const) {
    const b = besoin[k];
    const p = paquet[k];
    // Un centième de tolérance : 3 × 333 g ne doit pas réclamer un 4e paquet.
    if (b != null && p != null && p > 0) return Math.max(1, Math.ceil(b / p - 0.01));
  }
  return null;
}

/** Le premier mot d'un emballage, au singulier : « sachets de 1 kg » → « sachet ». */
const contenant = (t: string | undefined): string | null => {
  const m = /^\s*(?:\d+\s+)?(\p{L}+)/u.exec(t ?? "");
  return m ? m[1]!.toLowerCase().replace(/s$/, "") : null;
};

/**
 * Le fond dit « 2 sachets » sans poids, le magasin vend un « sachet 1 kg » :
 * MÊME CONTENANT, UN POUR UN. Ce n'est vrai que si le mot est le même — deux
 * « têtes » d'ail ne font pas deux « filets » de 250 g, et la ligne reste à
 * juger.
 */
export function memeContenant(l: LignePanier, conditionnement: string | undefined): number | null {
  if (l.unit !== UNITE_PLANCHER) return null;
  const a = l.compte ? l.compte.mot : contenant(l.achat);
  return a && a === contenant(conditionnement) ? Math.max(1, Math.ceil(l.qty)) : null;
}

export interface LigneCarrefour {
  id: string;
  nom: string;
  /** Le besoin tel que la liste l'écrit (« 2 paquets de 500 g »). */
  besoin: string;
  produit?: string;
  ean?: string;
  conditionnement?: string;
  prix?: number;
  approx?: boolean;
  note?: string;
  /** Paquets du magasin à prendre ; `null` = à juger. */
  paquets: number | null;
}

export interface PanierCarrefour {
  auPanier: LigneCarrefour[];
  aChercher: LigneCarrefour[];
  ailleurs: LigneCarrefour[];
}

const plat = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const ditLaSorte = (produit: string | undefined, variete: string): boolean =>
  !!produit && plat(produit).includes(plat(variete));

/** Trier les lignes de la liste selon ce que le relevé en sait. */
export function panierCarrefour(
  lignes: readonly { ligne: LignePanier; besoin: string }[],
  refs: References | null,
): PanierCarrefour {
  const out: PanierCarrefour = { auPanier: [], aChercher: [], ailleurs: [] };
  for (const { ligne, besoin } of lignes) {
    const r = referenceDe(refs, ligne.id);
    const base: LigneCarrefour = { id: ligne.id, nom: ligne.nom, besoin, paquets: null };
    // T225 — LE RELEVÉ NE CONNAÎT QU'UN PRODUIT PAR INGRÉDIENT. « spaghetti »
    // demandé, des penne au relevé : on cherche, on ne met pas les penne.
    const autreSorte = !!ligne.variete && r?.statut !== "absent" && !ditLaSorte(r?.produit, ligne.variete);
    if (!r || autreSorte) {
      out.aChercher.push(base);
      continue;
    }
    if (r.statut === "absent") {
      out.ailleurs.push({ ...base, ...(r.note ? { note: r.note } : {}) });
      continue;
    }
    out.auPanier.push({
      ...base,
      ...(r.produit ? { produit: r.produit } : {}),
      ...(r.ean ? { ean: r.ean } : {}),
      ...(r.conditionnement ? { conditionnement: r.conditionnement } : {}),
      ...(r.prix != null ? { prix: r.prix } : {}),
      ...(r.statut === "approx" ? { approx: true } : {}),
      ...(r.note ? { note: r.note } : {}),
      paquets: paquetsPour(besoinDe(ligne), mesureDe(r.conditionnement)) ?? memeContenant(ligne, r.conditionnement),
    });
  }
  return out;
}

const jourFr = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Le texte à coller. Une ligne par article, des champs séparés par « | » : un
 * humain le lit, un assistant le découpe sans ambiguïté.
 */
export function texteCarrefour(
  p: PanierCarrefour,
  jour: string,
  refs: References | null,
  /** T233 — ce que le foyer a peut-être encore. */
  aVerifier: readonly { ligne: LignePanier; besoin: string }[] = [],
): string {
  const total = p.auPanier.length + p.aChercher.length + p.ailleurs.length;
  const tete = [
    `Panier Carrefour — liste de courses du ${jourFr(jour)}, ${total} article${total > 1 ? "s" : ""}.`,
    refs ? `Références : relevé du ${jourFr(refs.releve)} (${refs.magasin}).` : "Pas de relevé de références sur ce téléphone.",
    "Remplis le panier avec la partie AU PANIER (par EAN), cherche la partie À CHERCHER, ignore la partie AILLEURS.",
  ];
  const parties: string[] = [tete.join("\n")];
  if (p.auPanier.length) {
    parties.push(
      [
        `AU PANIER (${p.auPanier.length})`,
        ...p.auPanier.map((l) =>
          [
            l.id,
            `${l.approx ? "≈ " : ""}${l.produit ?? l.nom}`,
            l.ean ? `EAN ${l.ean}` : "sans EAN",
            l.conditionnement ?? "?",
            l.paquets != null ? `×${l.paquets}` : "× à juger",
            `besoin ${l.besoin}`,
            ...(l.note ? [l.note] : []),
          ].join(" | "),
        ),
      ].join("\n"),
    );
  }
  if (p.aChercher.length) {
    parties.push(
      [`À CHERCHER (${p.aChercher.length})`, ...p.aChercher.map((l) => `${l.id} | ${l.nom} | besoin ${l.besoin}`)].join("\n"),
    );
  }
  if (p.ailleurs.length) {
    parties.push(
      [
        `AILLEURS — pas chez Carrefour (${p.ailleurs.length})`,
        ...p.ailleurs.map((l) => [l.id, l.nom, `besoin ${l.besoin}`, ...(l.note ? [l.note] : [])].join(" | ")),
      ].join("\n"),
    );
  }
  if (aVerifier.length) {
    parties.push(
      [
        `À VÉRIFIER (${aVerifier.length}) — il en reste peut-être : demande avant de les mettre au panier`,
        ...aVerifier.map(({ ligne, besoin }) => `${ligne.id} | ${ligne.nom} | besoin ${besoin}`),
      ].join("\n"),
    );
  }
  return parties.join("\n\n") + "\n";
}
