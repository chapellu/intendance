// Le plancher du garde-manger — T39, T40, T41 et T46, tranchés par Workspace#43.
//
// C'EST LE MÊME MOT QUE `plancher.ts`, ET CE N'EST PAS LE MÊME OBJET. Là-bas un
// plancher compte des PORTIONS au congélateur et se recharge en CUISINANT ; ici
// il compte des UNITÉS D'ACHAT dans un placard et se recharge en ACHETANT. Deux
// fichiers plutôt qu'un paramètre, parce que tout diffère : la clé, l'unité, le
// canal, et le fait que celui-ci ne touche pas au score.
//
// ────────────────────────────────────────────────────────────────────────────
// LE PLANCHER PORTE SUR L'INGRÉDIENT, JAMAIS SUR LE LOT (T39).
//
// C'est déjà la discipline de T32 — « une correction porte sur un INGRÉDIENT,
// jamais sur un lot : c'est ce qu'un œil voit en ouvrant un placard, on compte
// des boîtes de maïs, pas le lot n°17 ». Un plancher par lot voudrait dire
// « toujours une boîte de 285 g ET une de 465 g », ce que personne ne pense en
// ouvrant un placard, et ce que le premier réassort rendrait faux.
//
// L'unité est donc celle du relevé : `EtatIngredient.unites`, c'est-à-dire les
// unités scellées plus l'entamé s'il y en a un. « Trois boîtes de maïs » est une
// phrase qu'un œil vérifie ; « 855 g de maïs » n'en est pas une.
//
// ────────────────────────────────────────────────────────────────────────────
// AUCUN ARBITRAGE CUISINER/ACHETER : L'OBJET DICTE LE CANAL (T41).
//
// Ce plancher-ci ne rapporte RIEN au score, et c'est le ticket entier. Un type
// du dépôt ne se recharge que par la cuisine, donc son plancher pousse un plat ;
// une denrée du garde-manger ne se recharge que par l'achat, donc son plancher
// pousse une ligne de courses. La bolognaise n'a l'air ambiguë que parce que les
// deux existent, et le catalogue les distingue DÉJÀ : `sauce-bolognaise` (base
// cuisinée, congélo) et `sauce-bolognaise-bocal` (bocal acheté, 300 g,
// garde-manger) sont deux ids.
//
// D'où l'absence, ici, de tout ce qui ressemble à un poids ou à un bonus. Ce
// fichier ne rend que des lignes de courses. **Ce qui est sous son plancher EST
// la liste Carrefour.**
//
// ────────────────────────────────────────────────────────────────────────────
// UN PLANCHER N'EXISTE QUE SUR CE QUE L'APP SAIT COMPTER (T46).
//
// La barrière est la CLASSE de T30, pas une liste d'ids : elle se dérive du
// rayon et des lots, elle suit donc le corpus au lieu de vieillir à côté de lui.
// Sur primeur, T30 dit que les fruits & légumes ne s'estiment pas DU TOUT
// (tolérance 0) ; sur frais court, qu'on ne parie jamais sans avoir vu ; sur les
// ids sans rayon, qu'il n'y a aucune prétention à avoir. « Toujours 3 oignons »
// serait donc une cible que l'app est structurellement incapable d'évaluer — et
// le premier endroit où elle réclamerait des courses à tort.
//
// POSITION DE DÉPART, PAS FRONTIÈRE ACQUISE : « ok pour le moment on verra à
// l'usage ». Elle se rouvrira côté frais le jour où Workspace#50 aura donné une
// horloge au frigo, exactement comme la restriction jumelle de `plancher.ts`.
//
// ────────────────────────────────────────────────────────────────────────────
// CE QUE LA MESURE A DIT, ET QUI CORRIGE LES TICKETS.
//
//  — T46 annonçait la barrière comme mordant « sur primeur, frais court et les
//    23 ids sans rayon ». Sur le vrai relevé elle ne mord QUE sur le primeur :
//    45 ingrédients distincts au garde-manger, dont 40 `epicerie`, 1
//    `fond-de-placard` (`farine`) et 4 `fruits-legumes` — ail, échalote, oignon,
//    pomme de terre. Zéro `frais-court`, zéro `non-suivi` : les 23 ids sans
//    rayon sont des ids de RECETTES, et aucun d'eux n'est dans un placard. La
//    barrière attrape donc précisément, et seulement, les quatre denrées que la
//    prose de T46 nommait — l'oignon en tête.
//  — 28 des 45 ingrédients du garde-manger ne sont cités par AUCUNE des 86
//    recettes. Plus de la moitié du placard est invisible au scoring, et le
//    restera : c'est ce trou-là que le canal d'achat referme, et l'apéro n'en
//    est que le cas nommé.

import { POIDS_PIECE } from "./unites";
import { classeDe, contexte } from "./journal";
import type { Classe, EtatIngredient, LotPlacard, Rejeu } from "./journal";
import type { PiecesDAchat } from "./calcul";
import type { Catalogue, Quantite, Usage } from "./types";
import { contenuDUnite } from "./paquet";
import { deSaison } from "./saisons";

/* ════════════════════════════════════════════ ce que l'app sait compter (T46) */

/**
 * Les trois classes où un plancher veut dire quelque chose.
 *
 * DÉFINI PAR LA LISTE DES OUI, PAS PAR CELLE DES NON. Une classe qui s'ajouterait
 * demain — le frigo daté de Workspace#50 — serait interdite par défaut, ce qui
 * est le bon sens de sécurité : on n'autorise pas une cible sur une grandeur
 * dont personne n'a encore dit qu'elle se compte.
 */
export const COMPTABLES: ReadonlySet<Classe> = new Set<Classe>([
  "fond-de-placard",
  "epicerie",
  "congelateur",
  // AJOUTÉE LE 2026-10-18, et c'est exactement le cas que la phrase du dessus
  // prévoyait : quelqu'un a dit qu'elle se compte. Les pommes de terre, les
  // oignons, l'ail, les carottes et les œufs « se gardent des semaines » —
  // une famille de garde le chiffre, la classe le dérive (`journal.ts`).
  "de-garde",
]);

export const comptable = (classe: Classe): boolean => COMPTABLES.has(classe);

/**
 * Pourquoi cette classe ne peut pas porter de plancher, en français.
 *
 * DIT, JAMAIS MASQUÉ. Une denrée qui n'offre pas le geste sans expliquer
 * pourquoi laisse croire à une panne ; et la raison est la partie intéressante,
 * puisqu'elle vient d'une décision (T30) et non d'une limite technique.
 */
export function pourquoiPasDePlancher(classe: Classe): string {
  switch (classe) {
    case "fruits-legumes":
      return "les fruits et légumes ne s’estiment pas : il faut les voir";
    case "frais-court":
      return "le frais ne se parie jamais sans l’avoir vu";
    case "non-suivi":
      return "aucun rayon ne le suit, l’app n’en sait rien";
    default:
      return "";
  }
}

/* ═══════════════════════════════════════════════════════════════ le plancher */

export interface PlancherDenree {
  /** UN INGRÉDIENT, ALIAS RÉSOLU — c'est tout T39. */
  ingredient: string;
  /** En unités d'achat : ce qu'un œil compte en ouvrant le placard. */
  niveau: number;
}

/** Sans accents ni casse : la forme sous laquelle un id et un nom se comparent. */
export const sansAccents = (s: string): string =>
  s
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const NOMS = new Map<string, string>();

/**
 * Retient le vrai mot des recettes pour chaque id — « œufs », pas « oeufs ».
 *
 * SEULEMENT QUAND IL REDONNE EXACTEMENT L'ID une fois les accents ôtés : sans
 * quoi « beurre » deviendrait « beurre mou », ce qui est faux sur une étagère.
 * Appelé au chargement du catalogue.
 */
export function retenirLesNoms(
  plats: readonly { ingredients: readonly { id: string; nom?: string }[] }[],
  /** T194 — les noms écrits dans `rayons.yaml`, qui priment. */
  ecrits: Readonly<Record<string, string>> = {},
): void {
  for (const [id, nom] of Object.entries(ecrits)) NOMS.set(id, nom);
  for (const p of plats)
    for (const i of p.ingredients) {
      if (NOMS.has(i.id) || !i.nom) continue;
      if (sansAccents(i.nom) === sansAccents(i.id)) NOMS.set(i.id, i.nom.toLowerCase());
    }
}

/** Une denrée dite en français. Le vocabulaire des rayons est en ids tiretés ;
 *  le mot accentué vient des recettes quand elles le portent. */
export const nomDeLaDenree = (id: string): string => NOMS.get(id) ?? id.replace(/-/g, " ");

/**
 * L'unité d'une ligne de courses née d'un plancher.
 *
 * ICI ET PAS DANS UN ÉCRAN, PARCE QUE DEUX COUCHES LA LISENT. La vue des courses
 * s'en sert pour fabriquer la clé `id|unité` ; `db/courses.ts` s'en sert pour
 * savoir qu'une telle ligne compte des unités d'achat et non des grammes. Deux
 * constantes finiraient par ne plus dire la même chose — c'est l'argument que
 * `garde_manger.py` fait déjà à propos des alertes de rangement.
 *
 * MESURÉ : aucune des 744 lignes d'ingrédients du corpus n'emploie ce mot (30
 * unités distinctes : `g`, `pièce`, `c. à s.`, `pincée`…). La clé de course ne
 * peut donc pas entrer en collision avec une demande de la semaine, ce qui
 * compte puisque c'est elle qui porte l'état coché/rentré.
 */
export const UNITE_PLANCHER = "unité";

/** Ingrédient (alias résolu) → ce qu'est une unité d'achat au fond de roulement :
 *  « 1 kg en vrac », « boîte de 6 ». Absent hors du fond. */
export function unitesDAchat(catalogue: Catalogue): Map<string, string> {
  const aliases = catalogue.rayons.aliases;
  return new Map(
    (catalogue.fond?.denrees ?? []).map((d) => [aliases[d.ingredient] ?? d.ingredient, d.unite]),
  );
}

/**
 * Ce qui se mange un par un, et combien une unité d'achat en contient — T225.
 * « pack de 4 » → 4 pots ; « barquette de 90 g » → 6 tranches. `null` pour le
 * reste, et quand l'achat ne dit pas son contenu.
 */
export function piecesDAchat(catalogue: Catalogue, id: string, achat: string | undefined): PiecesDAchat | null {
  const p = catalogue.rayons.pieces?.[id];
  if (!p) return null;
  const contenu = achat ? contenuDUnite(achat) : null;
  const parAchat = contenu?.unit === "pièce" ? contenu.amount : contenu?.unit === "g" ? Math.round(contenu.amount / p.grammes) : 1;
  return { mot: p.mot, grammes: p.grammes, parAchat: Math.max(1, parAchat), aLaPiece: contenu?.unit === "pièce" };
}

/** Ce que pèsent `n` unités choisies à la main, en unités d'achat du fond —
 *  T225. Un emballage au contenu inconnu en vaut un. */
export function enAchats(
  catalogue: Catalogue,
  id: string,
  achat: string | undefined,
  l: { unites: number; mot?: string; parUnite?: Quantite | null },
): number {
  if (l.mot === undefined) return l.unites;
  const lot: LotPlacard = { ingredient: id, zone: "", unites: l.unites, parUnite: l.parUnite ?? null, etat: "sec", entame: null, court: false, mot: l.mot };
  return unitesReelles(
    { lots: [lot], unites: l.unites },
    achat ? contenuDUnite(achat) : null,
    catalogue.rayons.pieces?.[id]?.grammes,
  );
}

/**
 * « 3 unités » de pommes, dites comme on les achète — T184.
 *
 * LE MOT « UNITÉ » NE DISAIT PAS CE QU'IL COMPTAIT. Au rayon, « pommes, 3
 * unités » se lisait trois pommes, alors que le fond les achète au kilo. Le
 * vrac devient donc un poids (« 3 kg », « 2,5 kg »), le reste un nombre de
 * paquets nommés (« 3 boîtes de 6 », « 8 packs de 4 ») ; la précision entre
 * parenthèses (« en bloc, à râper ») reste au catalogue, la ligne n'a pas la
 * place. Sans unité connue, on retombe sur « unité ».
 */
export function enUnitesDAchat(n: number, achat: string | undefined): string {
  const mot = (achat ?? "").replace(/\s*\(.*?\)\s*/g, " ").trim();
  if (!mot) return `${n} ${UNITE_PLANCHER}${n > 1 ? "s" : ""}`;
  const vrac = /^(\d+(?:[.,]\d+)?)\s*(g|kg)\s+en vrac$/.exec(mot);
  if (vrac) {
    const g = n * Number(vrac[1]!.replace(",", ".")) * (vrac[2] === "kg" ? 1000 : 1);
    const dire = (x: number) => String(Math.round(x * 100) / 100).replace(".", ",");
    return g >= 1000 ? `${dire(g / 1000)} kg` : `${dire(g)} g`;
  }
  const [tete, ...reste] = mot.split(" ");
  const nom = n > 1 ? (tete!.endsWith("al") ? `${tete!.slice(0, -2)}aux` : `${tete}s`) : tete;
  return [String(n), nom, ...reste].join(" ");
}

/**
 * À quoi sert chaque denrée du relevé, quand ce n'est pas à cuisiner — T40.
 *
 * LU AU CATALOGUE, PAS AUX LOTS. « Ces graines de courge sont pour l'apéro » est
 * une phrase sur la denrée, pas sur le bocal du moment : elle doit rester vraie
 * le jour où le bocal est vide, sinon le plancher perdrait sa raison d'être
 * exactement quand il devient utile.
 */
/** Ingrédient (alias résolu) → minimum du fond de roulement. `?? []` pour les
 *  catalogues fabriqués à la main des tests, antérieurs au fond. */
export function minimumsDuFond(catalogue: Catalogue): Map<string, number> {
  const aliases = catalogue.rayons.aliases;
  return new Map(
    (catalogue.fond?.denrees ?? []).map((d) => [aliases[d.ingredient] ?? d.ingredient, d.minimum]),
  );
}

export function usages(catalogue: Catalogue): Map<string, Usage> {
  const aliases = catalogue.rayons.aliases;
  const par = new Map<string, Usage>();
  for (const d of catalogue.gardeManger.denrees)
    if (d.usage) par.set(aliases[d.ingredient] ?? d.ingredient, d.usage);
  return par;
}

/* ═════════════════════════════════════════════ sur quoi un plancher se pose */

export interface Posable {
  ingredient: string;
  nom: string;
  classe: Classe;
  /** L'app sait-elle compter ça ? (T46) */
  comptable: boolean;
  /** Pourquoi pas, quand ce n'est pas comptable. Vide sinon. */
  raison: string;
  /** Ce qu'il y en a en ce moment, en unités d'achat. */
  a: number;
  usage: Usage | null;
  /** Le minimum que le fond de roulement propose, en unités d'achat — une
   *  PROPOSITION à valider d'un doigt, jamais un plancher posé tout seul.
   *  `null` hors du fond. */
  minimumDuFond: number | null;
}

/**
 * Tout ce dont le placard a des nouvelles, avec le droit d'y poser un plancher.
 *
 * ET TOUT LE FOND DE ROULEMENT, MÊME JAMAIS VU (2026-10-18). Les lentilles
 * corail, les pois cassés, les surgelés n'étaient dans aucun relevé : le geste
 * n'existait donc pas sur eux, alors que ce sont précisément les denrées qu'on
 * a décidé de toujours avoir. Une denrée du fond sans nouvelles est rendue à
 * zéro — c'est vrai, l'app n'en connaît aucune unité — avec sa classe dérivée
 * comme les autres.
 *
 * LES DEUX CARTES DU REJEU, PARCE QUE CE SONT DEUX CONNAISSANCES. `parIngredient`
 * dit ce qui EST LÀ ; `vus` dit ce dont on a des nouvelles sans qu'il en reste —
 * « j'ai regardé, il n'y a plus de maïs ». Or c'est précisément sur celui-là
 * qu'un plancher a le plus de sens : il est à zéro, il est sous son seuil, il
 * doit entrer dans la liste. N'offrir le geste que sur ce qui reste en stock le
 * rendrait indisponible au moment exact où il sert.
 *
 * LES NON-COMPTABLES SONT RENDUS AUSSI, avec leur raison. C'est ce qui permet à
 * l'écran de dire « pas sur l'oignon, et voilà pourquoi » plutôt que de laisser
 * un trou dans une liste.
 */
export function posables(catalogue: Catalogue, rejeu: Rejeu): Posable[] {
  const par = usages(catalogue);
  const minimums = minimumsDuFond(catalogue);
  const posable = (ingredient: string, classe: Classe, a: number): Posable => ({
    ingredient,
    nom: nomDeLaDenree(ingredient),
    classe,
    comptable: comptable(classe),
    raison: pourquoiPasDePlancher(classe),
    a,
    usage: par.get(ingredient) ?? null,
    minimumDuFond: minimums.get(ingredient) ?? null,
  });
  const vu = (e: EtatIngredient): Posable => posable(e.ingredient, e.classe, e.unites);

  const out = new Map<string, Posable>();
  for (const e of rejeu.parIngredient.values()) out.set(e.ingredient, vu(e));
  for (const e of rejeu.vus.values()) if (!out.has(e.ingredient)) out.set(e.ingredient, vu(e));
  const ctx = contexte(catalogue);
  // T144 — LE FRUIT DE LA SEMAINE N'EST PAS UN PLANCHER À PROPOSER : sa ligne
  // vient de `hebdo` (`fruitsDeLaSemaine`), pas d'un doigt.
  const hebdos = new Set((catalogue.fond?.denrees ?? []).filter((d) => d.hebdo).map((d) => catalogue.rayons.aliases[d.ingredient] ?? d.ingredient));
  for (const id of minimums.keys())
    if (!out.has(id) && !fruitHebdo(catalogue, ctx, id, null, hebdos.has(id))) out.set(id, posable(id, classeDe(ctx, id, []), 0));
  // T142 — UN PRODUIT INDUSTRIEL N'A PAS DE PLANCHER À PROPOSER : un plancher,
  // c'est une ligne de courses, et le foyer ne le rachète plus.
  for (const id of industriels(catalogue)) out.delete(id);
  return [...out.values()].sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** T142 — les ids du relevé que le foyer ne rachète plus (`industriel: true`). */
export function industriels(catalogue: Catalogue): Set<string> {
  const aliases = catalogue.rayons.aliases;
  return new Set(
    catalogue.gardeManger.denrees.filter((d) => d.industriel).map((d) => aliases[d.ingredient] ?? d.ingredient),
  );
}

/* ═══════════════════════════════════════════════ ce qui part au magasin (T41) */

export interface LignePlancher {
  ingredient: string;
  nom: string;
  niveau: number;
  /** Ce qu'il y en a, en unités d'achat. */
  a: number;
  /** Combien il en manque pour tenir le plancher — jusqu'au `jusqua` du fond
   *  quand il en a un (T142). Toujours ≥ 1. */
  manque: number;
  /** T233 — jusqu'où l'achat remonte. « Vous en voulez 24 » à côté de « 36 pots »
   *  disait le seuil qui déclenche, pas ce qu'on achète. */
  cible?: number;
  /** T142 — le frais de la semaine (`fond.yaml`, `hebdo: true`). */
  hebdo?: boolean;
  /** T144 — une ligne du fruit de la semaine : aucun plancher ne la porte. */
  sansPlancher?: boolean;
  /**
   * Peut-on croire le chiffre ?
   *
   * PORTÉE JUSQU'À LA LISTE, ET C'EST LE POINT. T46 garantit que l'app SAIT
   * compter cette classe-là ; il ne garantit pas qu'elle a regardé récemment.
   * « Il en manque 2 » et « il en manque 2, à vérifier » n'appellent pas le même
   * geste dans un rayon, et fondre les deux ferait rentrer du maïs en trop.
   */
  confiance: EtatIngredient["confiance"];
  /** Le jour de la dernière observation, `null` si jamais vu. */
  vuLe: string | null;
  /** T137 : le dernier jour d'entrée par les courses, `null` si jamais rentré.
   *  Un article acheté puis mangé n'a jamais été « vu », mais il n'est pas
   *  inconnu pour autant. */
  rentreLe: string | null;
  /** T40 : dire pourquoi cette ligne existe alors qu'aucun plat ne la demande. */
  usage: Usage | null;
  /** T134 : la denrée est du fond de roulement — la liste le dit « pour le fond ». */
  fond: boolean;
}

/**
 * Ce qui est sous son plancher, et qu'il faut donc acheter.
 *
 * ZÉRO N'EST PAS UNE ABSENCE DE RÉPONSE, C'EST LA RÉPONSE. Un ingrédient qui a
 * un plancher et plus aucun lot manque de tout son plancher — c'est le cas
 * ordinaire d'un placard qui se vide, pas un cas limite. Le lire comme « on ne
 * sait pas » ferait disparaître de la liste exactement ce qu'on n'a plus.
 *
 * AUCUN SCORE N'EST RENDU, ET C'EST DÉLIBÉRÉ (T41). Cette fonction ne connaît ni
 * les plats ni les poids ; il n'y a rien à brancher au scoring, et c'est ce qui
 * rend la promesse « le plancher du garde-manger ne bouge aucune carte »
 * vérifiable en lisant la signature.
 */
export function sousLeurPlancher(
  catalogue: Catalogue,
  rejeu: Rejeu,
  planchers: readonly PlancherDenree[],
  /** T230 — les denrées que le foyer a décidé d'en racheter moins : la ligne
   *  vise le minimum, jamais le `jusqua`. Le catalogue, lui, ne bouge pas. */
  moins: ReadonlySet<string> = new Set(),
): LignePlancher[] {
  const par = usages(catalogue);
  const duFond = minimumsDuFond(catalogue);
  const aliases = catalogue.rayons.aliases;
  const fond = new Map((catalogue.fond?.denrees ?? []).map((d) => [aliases[d.ingredient] ?? d.ingredient, d]));
  const lignes: LignePlancher[] = [];

  for (const p of planchers) {
    const e = rejeu.parIngredient.get(p.ingredient) ?? rejeu.vus.get(p.ingredient) ?? null;
    const d = fond.get(p.ingredient);
    // T150 — L'ENTAME À SA FRACTION (`unitesReelles`).
    const a = unitesReelles(e, d ? contenuDUnite(d.unite) : null, catalogue.rayons.pieces?.[p.ingredient]?.grammes);
    if (a >= p.niveau - 1e-9) continue;
    // T142 — LE MINIMUM DÉCLENCHE, `jusqua` CHIFFRE. Sous le plancher, on
    // remonte jusqu'où le fond le dit, jamais en dessous du plancher posé.
    // T230 — « EN PRENDRE MOINS » : le réglage du foyer remplace le `jusqua`
    // par le minimum, pour cette denrée seulement.
    const cible = Math.max(p.niveau, moins.has(p.ingredient) ? (d?.minimum ?? 0) : (d?.jusqua ?? 0));
    lignes.push({
      ingredient: p.ingredient,
      nom: nomDeLaDenree(p.ingredient),
      niveau: p.niveau,
      a: auDixieme(a),
      manque: aRacheter(a, p.niveau, cible),
      cible,
      ...(d?.hebdo ? { hebdo: true } : {}),
      // JAMAIS VU DU TOUT = INCONNU, et pas « sûr » par défaut. Un plancher peut
      // survivre à la denrée sur laquelle il a été posé — le relevé d'une zone
      // efface les lots, pas les décisions — et prétendre être sûr d'un placard
      // dont l'app n'a aucune nouvelle est la faute que T30 existe pour éviter.
      confiance: e?.finiParRation && e.confiance === "sur" ? "probable" : (e?.confiance ?? "inconnu"),
      vuLe: e?.vuLe ?? null,
      rentreLe: rejeu.rentres?.get(p.ingredient) ?? null,
      usage: par.get(p.ingredient) ?? null,
      fond: duFond.has(p.ingredient),
    });
  }

  // CE QUI MANQUE LE PLUS EN TÊTE. Une liste de courses se lit en marchant, et
  // le rayon la réordonnera de toute façon ; cet ordre-ci est celui qui survit
  // quand on n'en montre que les trois premières lignes.
  return lignes.sort((a, b) => b.manque - a.manque || a.nom.localeCompare(b.nom, "fr"));
}

/**
 * Combien d'unités d'achat il reste VRAIMENT — T149, T150.
 *
 * UN PAQUET ENTAMÉ PÈSE CE QU'IL LUI RESTE, PAS UN PAQUET. Le rejeu compte un
 * lot ouvert pour une unité entière (`unitesDe`) : c'est juste pour « y en
 * a-t-il », faux pour « faut-il en racheter ». Le beurre (minimum 2
 * plaquettes) ne passait sous son plancher qu'avec moins d'UNE plaquette au
 * frigo — 230 g pour une semaine qui en mange 240, et la liste n'est lue que
 * le mercredi et le samedi : 36 matins sans beurre sur l'année simulée n° 10.
 * Le sachet de pommes entamé valait un sachet plein jusqu'à sa dernière pomme.
 * Quand le lot est pesé, son entame compte pour sa fraction ; sinon, pour un.
 */
export function unitesReelles(
  e: Pick<EtatIngredient, "lots" | "unites"> | null,
  /** T224 — l'unité d'achat du fond : 200 g comptés au poids ne valent pas un
   *  paquet d'un kilo. Ne sert qu'aux lots dont la main a choisi l'emballage. */
  achat: Quantite | null = null,
  /** Le poids d'un pot, d'une tranche, quand le fond achète au poids. */
  poidsPiece: number | null = null,
): number {
  if (!e) return 0;
  if (!e.lots.length) return e.unites;
  return e.lots.reduce((n, l) => {
    if (l.mot !== undefined && achat && l.parUnite && l.parUnite.unit === achat.unit)
      return n + l.unites * enUnPaquet(l.mot, l.parUnite.amount / achat.amount) + (l.entame ?? 0) / achat.amount;
    if (l.mot !== undefined && achat?.unit === "g" && poidsPiece && l.parUnite?.unit === "pièce")
      return n + ((l.unites * l.parUnite.amount + (l.entame ?? 0)) * poidsPiece) / achat.amount;
    if (l.entame == null) return n + l.unites;
    // T198 — une boîte de pièces entamée aussi : 14 sacs sur 20, 2 œufs sur 6.
    // Une pièce qui a un poids s'entame en grammes (`journal.contenuUnite`).
    const parPiece = l.parUnite?.unit === "pièce" ? (POIDS_PIECE[l.ingredient] ?? 1) : 1;
    const pu = l.parUnite && (l.parUnite.unit === "g" || l.parUnite.unit === "ml" || l.parUnite.unit === "pièce") ? l.parUnite.amount * parPiece : null;
    return n + l.unites + (pu ? Math.min(1, l.entame / pu) : 1);
  }, 0);
}

/**
 * T233 — UNE BOÎTE EST UNE BOÎTE. Le fond compte des boîtes de sardines de
 * 135 g, le rayon en vend de 115 : deux boîtes au placard en valaient 1,7, et la
 * liste en redemandait. Un emballage presque aussi gros que celui du fond compte
 * pour un ; au poids (`mot` vide), et en dessous de quatre cinquièmes, la balance
 * a raison.
 */
const enUnPaquet = (mot: string, part: number): number => (mot && part >= 0.8 && part < 1 ? 1 : part);

/**
 * Combien en racheter : de quoi repasser le plancher, et jusqu'au `jusqua`
 * sans le dépasser d'une unité entière — T150. Avec l'entame comptée à sa
 * fraction, « 3 − 1,9 » ne se dit pas « 1,1 sachet » : une plaquette ramène
 * le beurre à 2,9 ; avec 0,6 sachet de lentilles sur un plancher de 1, un
 * sachet en remet 1,6. Toujours au moins un.
 */
export const aRacheter = (reel: number, niveau: number, cible: number): number =>
  Math.max(1, Math.ceil(niveau - reel - 1e-9), Math.floor(cible - reel + 1e-9));

/** L'unité d'achat dite à la liste : un chiffre après la virgule au plus,
 *  arrondi vers le bas — 490 g de beurre se disent « 1,9 sur 2 », pas « 2 sur 2 ». */
const auDixieme = (n: number): number => Math.floor(n * 10 + 1e-9) / 10;

/** Une denrée du fond que seul `hebdo` fait entrer : elle ne se compte pas au
 *  relevé, donc aucun plancher ne la porte (`fruitsDeLaSemaine`). */
// T145 — ET LE FRUIT DE SAISON AUSSI, MÊME COMPTABLE. La pomme s'achète en
// sachet, donc elle se comptait : sa ligne attendait un plancher validé d'un
// doigt, que personne ne pose — 46 goûters sans pomme sur l'année simulée. Un
// fruit `hebdo` qui a une saison (`saisons.yaml`) est du frais de la semaine.
const fruitHebdo = (
  catalogue: Catalogue,
  ctx: ReturnType<typeof contexte>,
  id: string,
  e: EtatIngredient | null,
  hebdo: boolean,
): boolean => hebdo && (!comptable(e?.classe ?? classeDe(ctx, id, [])) || deSaison(catalogue, id, 1) !== null);

/**
 * LE FRUIT DE LA SEMAINE, SANS PLANCHER — T144.
 *
 * Une banane ne se compte pas au relevé (`comptable`), donc aucun plancher ne
 * peut la porter — et 30 matins simulés sont passés sans fruit. Le fond la
 * déclare `hebdo` : la ligne vient de lui, jusqu'à son `jusqua`, et pas hors
 * saison (des poires en juin). Les denrées comptables du frais (lait, yaourts,
 * pommes) restent des PROPOSITIONS de plancher, validées d'un doigt.
 *
 * La liste les met APRÈS les planchers : `[...sousLeurPlancher(…), ...ceci]`.
 */
export function fruitsDeLaSemaine(
  catalogue: Catalogue,
  rejeu: Rejeu,
  mois: number,
  /** T230 — « en prendre moins », comme pour `sousLeurPlancher` : la ligne vise
   *  le minimum du fond, jamais moins. */
  moins: ReadonlySet<string> = new Set(),
): LignePlancher[] {
  const aliases = catalogue.rayons.aliases;
  const par = usages(catalogue);
  const ctx = contexte(catalogue);
  const lignes: LignePlancher[] = [];
  for (const d of catalogue.fond?.denrees ?? []) {
    const id = aliases[d.ingredient] ?? d.ingredient;
    const e = rejeu.parIngredient.get(id) ?? rejeu.vus.get(id) ?? null;
    if (!fruitHebdo(catalogue, ctx, id, e, !!d.hebdo)) continue;
    if (deSaison(catalogue, id, mois) === false) continue;
    // T149 — le sachet entamé à sa fraction (`unitesReelles`).
    const a = unitesReelles(e, contenuDUnite(d.unite), catalogue.rayons.pieces?.[id]?.grammes);
    if (a >= d.minimum - 1e-9) continue;
    lignes.push({
      ingredient: id,
      nom: nomDeLaDenree(id),
      niveau: d.minimum,
      a: auDixieme(a),
      manque: aRacheter(a, d.minimum, moins.has(id) ? d.minimum : Math.max(d.minimum, d.jusqua ?? 0)),
      hebdo: true,
      sansPlancher: true,
      confiance: e?.confiance ?? "inconnu",
      vuLe: e?.vuLe ?? null,
      rentreLe: rejeu.rentres?.get(id) ?? null,
      usage: par.get(id) ?? null,
      fond: true,
    });
  }
  return lignes;
}

/**
 * Tout ce que le fond met sur la liste : les planchers, puis le fruit de la
 * semaine. Un fruit qui a déjà un plancher validé ne fait pas deux lignes (T145).
 *
 * UNE SEULE FONCTION, ET LE RÉGLAGE « EN PRENDRE MOINS » Y EST OBLIGATOIRE :
 * composée dans l'écran, la liste le donnait aux planchers et l'oubliait pour
 * les fruits — le bouton du cockpit répondait « Noté », et rien ne changeait.
 */
export function fondARacheter(
  catalogue: Catalogue,
  rejeu: Rejeu,
  planchers: readonly PlancherDenree[],
  moins: ReadonlySet<string>,
  mois: number,
): LignePlancher[] {
  const lignes = sousLeurPlancher(catalogue, rejeu, planchers, moins);
  const fruits = fruitsDeLaSemaine(catalogue, rejeu, mois, moins);
  return [...lignes, ...fruits.filter((f) => !lignes.some((p) => p.ingredient === f.ingredient))];
}
