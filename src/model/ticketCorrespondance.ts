// Du libellé de caisse à l'ingrédient du catalogue — T138.
//
// LE VRAI TRAVAIL D'UN LECTEUR DE TICKET EST ICI, pas dans l'OCR : le papier
// n'a ni EAN ni code (sauf le PLU du boucher), et Grand Frais coupe ses
// libellés à 22 caractères — `MELANGE VITALITE + 500`. Rien ne devine sûrement
// ce que c'est. Donc on ne devine pas : la première fois, on PROPOSE trois
// ingrédients et le doigt choisit ; ensuite la table apprise reconnaît.
//
// LA CLÉ EST COMPOSITE — (enseigne, vendeur, libellé) — parce qu'un même
// libellé tronqué ne veut pas dire la même chose chez deux commerçants, et que
// la liste des vendeurs d'un ticket Grand Frais change d'un papier à l'autre.
// Sauf quand la ligne porte un EAN (facture drive, T160) : c'est lui la clé.

import type { Catalogue, Quantite } from "./types";
import { piecesDAchat } from "./plancherGardeManger";
import { formatDe, type Enseigne, type LigneLue } from "./ticket";

export interface Candidat {
  id: string;
  nom: string;
}

/** Ce que la table apprise sait d'une clé : un id, ou `null` = « pas pour la
 *  cuisine » (papier toilette, lessive) — appris lui aussi, pour ne plus
 *  jamais le redemander. */
export interface Appris {
  cle: string;
  ingredient: string | null;
  /** Un produit de la maison (lessive) : l'id d'achat de la ligne à la main que
   *  ce libellé raye. Toujours avec `ingredient: null` — rien ne rentre au stock. */
  maison?: string;
  /** T226 — la sorte dite pour ce libellé : `""` = aucune, absent = jamais dite. */
  variete?: string;
  /** T226 — combien de pots ou de tranches dans un article, quand le doigt l'a
   *  dit : un pack de seize dont le libellé se tait. */
  pieces?: number;
  maj: number;
}

export const cleDuLibelle = (enseigne: Enseigne | string, vendeur: string, libelle: string): string =>
  `${enseigne}|${vendeur.trim().toUpperCase()}|${libelle.trim().toUpperCase()}`;

/**
 * La clé d'une ligne. T160 — UNE LIGNE QUI A UN EAN EST APPRISE PAR SON EAN :
 * le même pot de lait de coco a le même code au drive comme en magasin, d'une
 * facture à l'autre, là où son libellé se replie différemment à chaque page.
 */
export const cleDeLaLigne = (enseigne: Enseigne, ligne: Pick<LigneLue, "vendeur" | "libelle" | "ean">): string =>
  ligne.ean ? `ean|${ligne.ean}` : cleDuLibelle(enseigne, ligne.vendeur, ligne.libelle);

/**
 * Ce qui ne s'achète pas : un sous-produit (épluchures, fanes, parures, un
 * reste) ou un état de cuisson (« lentilles cuites »). Un ticket ne rentre
 * jamais ça, donc on ne le propose pas.
 */
const SOUS_PRODUIT = /(^|[\s-])(epluchures?|fanes?|parures?|restes?|cuit|cuits|cuite|cuites|cuisson)([\s-]|$)/;

const plat = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Les ingrédients qu'on peut rentrer : ceux des plats, du placard et du fond,
 *  sous leur nom CANONIQUE — « poires », pas « poires pas trop grosses ». */
export function candidatsDu(catalogue: Catalogue): Candidat[] {
  const noms = new Map<string, string>();
  const vu = (id: string, nom?: string) => {
    // L'id décide de l'exclusion ; un nom qui parle de cuisson (« … à la
    // cuisson ») n'est qu'une consigne, et retombe sur l'id.
    if (SOUS_PRODUIT.test(id)) return;
    // Le nom de recette n'est gardé que s'il NOMME l'ingrédient : pas plus
    // d'un mot de plus que l'id (« crème fraîche » pour `creme`), et court.
    // Sinon c'est une consigne (« poires pas trop grosses, mûres… ») et le
    // libellé du placard — l'id lui-même — dit mieux ce qu'on achète.
    // Le nom accentué du catalogue quand il en a un : « pâtes », pas « pates ».
    const dit = catalogue.rayons.noms?.[id];
    const parId = dit && dit.length <= 24 && !/[,(]/.test(dit) ? dit : id.replace(/-/g, " ");
    const n =
      nom && !SOUS_PRODUIT.test(plat(nom)) && nom.length <= 24 && !/[,(—–]/.test(nom) && mots(nom).length <= mots(parId).length + 1 ? nom : parId;
    const avant = noms.get(id);
    if (!avant || n.length < avant.length) noms.set(id, n);
  };
  for (const p of catalogue.plats) for (const i of p.ingredients) vu(i.id, i.nom);
  for (const d of catalogue.gardeManger.denrees) vu(d.ingredient);
  for (const d of catalogue.fond.denrees) vu(d.ingredient);
  return [...noms].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/* ════════════════════════════════════════════════════════ ressemblance */

const VIDES = new Set([
  "de", "du", "des", "la", "le", "les", "a", "au", "aux", "en", "et", "ou", "d", "l", "sur",
  "bio", "vrac", "kg", "g", "gr", "cl", "ml", "btl", "bte", "bqte", "botte", "filet", "sachet",
  "france", "pa", "pp", "x", "s", "os", "sans", "avec", "pur", "frais", "fraiche", "fraiches",
]);

function mots(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .split(/[^a-z]+/)
    .filter((m) => m.length > 1 && !VIDES.has(m))
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m));
}

function distance(a: string, b: string): number {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = d[0]!;
    d[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const t = d[j]!;
      d[j] = Math.min(d[j]! + 1, d[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = t;
    }
  }
  return d[b.length]!;
}

/** Deux mots se ressemblent : égaux, l'un tronqué de l'autre, ou une faute. */
function proche(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length >= 3 && b.startsWith(a)) return 0.9; // libellé coupé : « COTELEE » / « CAB »
  // Le libellé plus long que le mot : seulement un pluriel ou un accord
  // (« CAROTTES » / carotte) — « POIREAU » n'est pas des poires.
  if (b.length >= 4 && a.startsWith(b) && a.length - b.length <= 1) return 0.9;
  if (Math.min(a.length, b.length) >= 5 && distance(a, b) <= 1) return 0.8;
  return 0;
}

function score(libelle: string[], c: Candidat): number {
  const ids = mots(c.id.replace(/-/g, " "));
  const noms = mots(c.nom).slice(0, 6);
  let total = 0;
  const idsTouches = new Set<number>();
  let premier = 0;
  libelle.forEach((a, rang) => {
    let meilleur = 0;
    ids.forEach((b, k) => {
      const s = proche(a, b);
      if (s > 0) idsTouches.add(k);
      meilleur = Math.max(meilleur, s);
    });
    for (const b of noms) meilleur = Math.max(meilleur, proche(a, b) * 0.85);
    // Le premier mot d'un libellé est presque toujours le produit : « MELON
    // CHARENTAIS JAUNE » n'est pas des jeunes pousses parce que jaune ≈ jeune.
    if (rang === 0) premier = meilleur;
    total += rang === 0 ? meilleur * 1.5 : meilleur;
  });
  if (total === 0) return 0;
  const manques = ids.length - idsTouches.size;
  return (total / (libelle.length + 0.5 + 0.6 * manques)) * (premier > 0 ? 1 : 0.4);
}

/** Les `n` ingrédients qui ressemblent le plus au libellé, du meilleur au moins bon. */
export function suggerer(libelle: string, candidats: readonly Candidat[], n = 3): Candidat[] {
  return classer(libelle, candidats, n).map(([c]) => c);
}

/**
 * Les candidats et leur score. Un candidat bien en dessous du premier n'est
 * pas proposé : « petits pois carottes » n'a rien à faire à côté de carottes.
 */
function classer(libelle: string, candidats: readonly Candidat[], n = 3): (readonly [Candidat, number])[] {
  const l = mots(libelle);
  if (!l.length) return [];
  return candidats
    .map((c) => [c, score(l, c)] as const)
    .filter(([, s]) => s > 0.2)
    .sort((a, b) => b[1] - a[1] || a[0].id.length - b[0].id.length)
    .filter(([, s], _i, tous) => s >= 0.6 * tous[0]![1])
    .slice(0, n);
}

/* ══════════════════════════════════════════════════════════════ la sorte */

/** Les mots qui comptent d'une sorte ou d'un libellé, chiffres compris (« T65 »). */
const motsDeSorte = (s: string): string[] =>
  plat(s)
    .replace(/œ/g, "oe")
    .split(/[^a-z0-9]+/)
    .filter((m) => m && !VIDES.has(m))
    .map((m) => (m.length > 3 ? m.replace(/[sx]$/, "") : m));

/** « SPAGHET » dit spaghetti : la caisse coupe ses libellés. Une lettre de
 *  moins n'est pas une coupe mais un autre mot : des macarons, des macaronis. */
const memeMot = (lu: string, voulu: string): boolean =>
  lu === voulu || (lu.length >= 5 && voulu.startsWith(lu) && voulu.length - lu.length >= 2);

/**
 * La sorte que dit un libellé, parmi celles qu'on connaît — T226. `""` quand il
 * n'en dit aucune : on ne devine pas. La plus précise gagne (« pommes-poires »
 * avant « pommes »).
 */
export function sorteDuLibelle(libelle: string, sortes: readonly string[]): string {
  const lus = motsDeSorte(libelle);
  let mieux = "";
  let n = 0;
  for (const s of sortes) {
    const m = motsDeSorte(s);
    if (m.length > n && m.every((x) => lus.some((l) => memeMot(l, x)))) [mieux, n] = [s, m.length];
  }
  return mieux;
}

/**
 * L'ingrédient que nomme une sorte en tête de libellé : « SPAGHETTI N5 » sont
 * des pâtes, sans que le mot y soit. Une sorte qui est aussi un ingrédient
 * (« pommes », pour la compote) ne dit rien.
 */
function parLaSorte(libelle: string, candidats: readonly Candidat[], catalogue: Catalogue): Candidat | null {
  const tete = motsDeSorte(libelle)[0];
  if (!tete || tete.length < 5) return null;
  if (candidats.some((c) => motsDeSorte(c.id).some((m) => memeMot(tete, m)))) return null;
  for (const [id, sortes] of Object.entries(catalogue.rayons.sortes ?? {}))
    if (sortes.some((s) => memeMot(tete, motsDeSorte(s)[0] ?? ""))) return candidats.find((c) => c.id === id) ?? null;
  return null;
}

/* ════════════════════════════════════════════════════════ proposition */

export interface Proposition {
  cle: string;
  /** L'id retenu, `null` = pas pour la cuisine, `undefined` = à choisir. */
  ingredient: string | null | undefined;
  /** Vrai quand c'est la table apprise qui a répondu. */
  reconnu: boolean;
  suggestions: Candidat[];
  /** Le premier, quand il l'emporte nettement : présélectionné à l'écran. */
  evidente: Candidat | null;
}

export function proposer(
  enseigne: Enseigne,
  ligne: LigneLue,
  appris: ReadonlyMap<string, Appris>,
  candidats: readonly Candidat[],
  catalogue?: Catalogue,
): Proposition {
  const cle = cleDeLaLigne(enseigne, ligne);
  const a = appris.get(cle);
  const classes = classer(ligne.libelle, candidats);
  const nommee = catalogue ? parLaSorte(ligne.libelle, candidats, catalogue) : null;
  const suggestions = [...(nommee ? [nommee] : []), ...classes.map(([c]) => c).filter((c) => c.id !== nommee?.id)].slice(0, 3);
  const [premier, second] = classes;
  const evidente = nommee ? nommee : premier && premier[1] >= 0.6 && (!second || premier[1] >= 1.4 * second[1]) ? premier[0] : null;
  if (a) return { cle, ingredient: a.ingredient, reconnu: true, suggestions, evidente };
  return { cle, ingredient: undefined, reconnu: false, suggestions, evidente };
}

/** « 16X125G », « 3 x 80 g » : combien, et de quoi. */
function lotDe(libelle: string): { n: number; format: Quantite } | null {
  const m = /\b(\d{1,2})\s*[X×]\s*(\d+(?:[.,]\d+)?\s*(?:KG|GR|G|CL|ML|L))\b/i.exec(libelle);
  const format = m ? formatDe(m[2]!) : null;
  return m && format && Number(m[1]) > 0 ? { n: Number(m[1]), format } : null;
}

/** « X16 », « 16 POTS », « 4 TR » — le nombre écrit d'un article. */
function piecesEcrites(libelle: string, mot: string): number | undefined {
  const m =
    /\bX\s?(\d{1,2})\b/i.exec(libelle) ??
    (mot === "tranche" ? /\b(\d{1,2})\s?(?:TRANCHES?|TRCHES?|TR|T)\b/i : /\b(\d{1,2})\s?POTS?\b/i).exec(libelle);
  return m && Number(m[1]) > 0 ? Number(m[1]) : undefined;
}

/**
 * Ce qui rentre au stock pour une ligne : le poids pesé (kg → g), sinon le
 * nombre × le format — lu dans le libellé (« OIGNON FILET 1,5KG ») ou dans
 * l'unité du fond (« sachet de 500 g ») —, sinon le nombre seul, non chiffré.
 */
export function quantiteDe(
  ligne: Pick<LigneLue, "libelle" | "poidsKg" | "quantite">,
  ingredient: string,
  catalogue: Catalogue,
  /** T226 — combien de pots dans un article, appris de la dernière fois. */
  apprises?: number,
): { unites: number; parUnite: Quantite | null; mot?: string } {
  // T226 — CE QUI SE MANGE UN PAR UN RENTRE UN PAR UN : « X16 » fait seize pots,
  // « 4 TR » quatre tranches, un poids se divise. Rien de lisible : l'article
  // reste un paquet, on n'invente pas son compte.
  const id = catalogue.rayons.aliases[ingredient] ?? ingredient;
  const lot = lotDe(ligne.libelle);
  const piece = catalogue.rayons.pieces?.[id];
  if (piece) {
    const articles = Math.max(1, ligne.quantite);
    const achat = catalogue.fond.denrees.find((d) => (catalogue.rayons.aliases[d.ingredient] ?? d.ingredient) === id)?.unite;
    const g = formatDe(ligne.libelle);
    const n = ligne.poidsKg
      ? (ligne.poidsKg * 1000) / piece.grammes / articles
      : (apprises ??
        lot?.n ??
        piecesEcrites(ligne.libelle, piece.mot) ??
        (g?.unit === "g" ? g.amount / piece.grammes : null) ??
        (achat ? piecesDAchat(catalogue, id, achat)?.parAchat : undefined));
    if (n) return { unites: Math.max(1, Math.round(n * articles)), parUnite: { amount: 1, unit: "pièce" }, mot: piece.mot };
  }
  // « 3X80G » : trois boîtes de 80 g, pas une.
  if (lot && !ligne.poidsKg) return { unites: Math.max(1, ligne.quantite) * lot.n, parUnite: lot.format };
  if (ligne.poidsKg) return { unites: 1, parUnite: { amount: Math.round(ligne.poidsKg * 1000), unit: "g" } };
  const fond = catalogue.fond.denrees.find((d) => d.ingredient === ingredient);
  // Le format du fond est celui d'un PAQUET : il ne dit rien d'une ligne
  // vendue au poids (« CAROTTES VRAC » n'est pas un sac de 1 kg).
  const vrac = /VRAC|\bKG\b/i.test(ligne.libelle);
  const format = formatDe(ligne.libelle.replace(/\bKG\b/i, "")) ?? (fond && !vrac ? formatDe(fond.unite) : null);
  return { unites: Math.max(1, ligne.quantite), parUnite: format };
}
