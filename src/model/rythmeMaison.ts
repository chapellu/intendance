// Le rythme d'un produit de la maison — la lessive revient quand c'est son heure.
//
// LE RYTHME EST L'ÉCART MÉDIAN entre achats successifs, et rien d'autre : un
// achat seul ne dit rien, et la médiane ne se laisse pas tromper par un trou
// (des vacances, un gros stock) comme le ferait une moyenne. Ce module ne
// connaît ni la base ni l'écran : des jours « 2026-12-21 » en entrée, des
// propositions en sortie.

/** Les achats d'un produit : son id d'achat, son nom, les jours où le ticket l'a rayé. */
export interface AchatsDuProduit {
  ingredient: string;
  nom: string;
  /** « 2026-12-21 », le jour du ticket — pas celui de la saisie. */
  jours: readonly string[];
}

export interface Proposition {
  ingredient: string;
  nom: string;
  /** Jours depuis le dernier achat. */
  depuis: number;
  /** L'écart habituel, en jours. */
  rythme: number;
  /** Le dernier jour d'achat retenu — ce que « Il en reste » garde en mémoire. */
  dernier: string;
  /** Le texte de la rangée : « Lessive — achetée il y a 7 semaines, d'habitude toutes les 6 ». */
  texte: string;
}

/**
 * « Il en reste » : un produit proposé trop tôt se tait pour un temps. On garde
 * le dernier jour d'achat connu au geste : un achat plus récent rend le report
 * caduc, sans écriture de plus.
 */
export interface Report {
  ingredient: string;
  /** « 2026-12-27 » : le produit revient à ce jour-là, s'il est toujours dû. */
  jusquau: string;
  /** Le dernier jour d'achat connu quand on a dit « Il en reste ». */
  dernier: string;
}

const MS_PAR_JOUR = 86_400_000;

/** Jours entiers de `a` à `b` (« 2026-12-01 » → « 2026-12-08 » : 7). */
export const joursEntre = (a: string, b: string): number =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / MS_PAR_JOUR);

/** « 2026-12-01 » + 7 jours : « 2026-12-08 ». */
export const ajouteJours = (jour: string, n: number): string =>
  new Date(Date.parse(`${jour}T00:00:00Z`) + n * MS_PAR_JOUR).toISOString().slice(0, 10);

/** La moitié du rythme, arrondie, sept jours au moins. */
export const joursDeReport = (rythme: number): number => Math.max(7, Math.round(rythme / 2));

/** Les jours d'achat, distincts et du plus ancien au plus récent. */
const distincts = (jours: readonly string[]): string[] => [...new Set(jours)].sort();

/**
 * L'écart médian entre achats successifs, en jours. `null` sous deux jours
 * d'achat distincts : un seul achat ne fait pas un rythme.
 */
export function rythmeEnJours(jours: readonly string[]): number | null {
  const j = distincts(jours);
  if (j.length < 2) return null;
  const ecarts = j.slice(1).map((d, i) => joursEntre(j[i]!, d)).sort((a, b) => a - b);
  const m = ecarts.length >> 1;
  const mediane = ecarts.length % 2 ? ecarts[m]! : (ecarts[m - 1]! + ecarts[m]!) / 2;
  return Math.max(1, Math.round(mediane));
}

/** Une durée à dire : des jours sous deux semaines, des semaines ensuite. */
const duree = (jours: number): { n: number; unite: "jour" | "semaine" } =>
  jours < 14 ? { n: jours, unite: "jour" } : { n: Math.round(jours / 7), unite: "semaine" };

const mot = (d: { n: number; unite: string }): string => `${d.n} ${d.unite}${d.n > 1 ? "s" : ""}`;

/** « 3 semaines », « 9 jours » : une durée à dire. */
export const dureeDite = (jours: number): string => mot(duree(jours));

/** « Lessive — achetée il y a 7 semaines, d'habitude toutes les 6 ». */
export function phraseDeLaProposition(nom: string, depuis: number, rythme: number): string {
  const a = duree(depuis);
  const r = duree(rythme);
  const habitude = r.unite === "semaine" ? "toutes les" : "tous les";
  const apres = r.unite === a.unite ? String(r.n) : mot(r);
  return `${nom} — achetée il y a ${mot(a)}, d'habitude ${habitude} ${apres}`;
}

/**
 * Ce que la liste peut proposer : un produit au rythme connu, dont le dernier
 * achat date d'au moins ce rythme, et qui n'est pas déjà sur la liste.
 * Le plus en retard d'abord. Un produit reporté (« Il en reste ») se tait
 * jusqu'à l'échéance, sauf si un achat plus récent que le report a eu lieu.
 */
export function proposees(
  achats: readonly AchatsDuProduit[],
  /** Les ids d'achat déjà sur la liste (lignes à la main encore ouvertes). */
  surLaListe: ReadonlySet<string>,
  /** « 2026-12-27 » */
  aujourdhui: string,
  /** Les « Il en reste » : un report en cours écarte le produit, un achat plus récent l'annule. */
  reports: readonly Report[] = [],
): Proposition[] {
  const out: (Proposition & { retard: number })[] = [];
  for (const a of achats) {
    if (surLaListe.has(a.ingredient)) continue;
    const rythme = rythmeEnJours(a.jours);
    const dernier = distincts(a.jours).at(-1);
    if (rythme === null || !dernier) continue;
    const depuis = joursEntre(dernier, aujourdhui);
    if (depuis < rythme) continue;
    const r = reports.find((x) => x.ingredient === a.ingredient);
    if (r && r.dernier >= dernier && aujourdhui < r.jusquau) continue;
    out.push({
      ingredient: a.ingredient,
      nom: a.nom,
      depuis,
      rythme,
      dernier,
      texte: phraseDeLaProposition(a.nom, depuis, rythme),
      retard: depuis / rythme,
    });
  }
  return out.sort((x, y) => y.retard - x.retard || x.nom.localeCompare(y.nom)).map(({ retard: _, ...p }) => p);
}
