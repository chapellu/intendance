// Les réglages, et les petits « fait » du quotidien.
//
// La table `reglages` est un clé-valeur, et c'est délibéré : un tableau typé
// par réglage obligerait une migration à chaque nouveau bouton. La forme vit
// donc dans le code qui lit — chaque clé a son helper juste ici, pour que
// personne n'invente la sienne dans un écran.

import { useLiveQuery } from "dexie-react-hooks";
import { base } from "./schema";

/** Un geste du jour marqué fait. La clé porte le JOUR : « sortir la sauce du
 *  congélo » est fait pour aujourd'hui, pas pour toujours — demain le même
 *  geste se reposera, et cochera à nouveau. */
export const cleGeste = (jour: string, type: string): string => `geste|${jour}|${type}`;

/** La veille d'un jour `AAAA-MM-JJ`, au calendrier local. */
export function veilleDe(jour: string): string {
  const [a, m, j] = jour.split("-").map(Number);
  const d = new Date(a!, m! - 1, j! - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Les types dont le geste « sortir du congélo » a été coché la veille de
 *  `jour` — ils ont passé la nuit au frigo. */
export function typesSortis(reglages: readonly { cle: string; valeur: unknown }[], jour: string): Set<string> {
  const prefixe = cleGeste(veilleDe(jour), "");
  return new Set(reglages.filter((r) => r.cle.startsWith(prefixe) && r.valeur === true).map((r) => r.cle.slice(prefixe.length)));
}

/** Un rappel armé sur un créneau. Ce n'est pas encore une notification : le
 *  jour où c'en sera une, c'est cette clé qui dira lesquelles sont armées. */
export const cleRappel = (jour: string, repas: string): string => `rappel|${jour}|${repas}`;

/**
 * Le nombre de fois qu'on a repioché sur un créneau.
 *
 * POURQUOI ÇA SE PERSISTE, alors qu'une main n'est pas une décision : la main
 * est déterministe en (créneau, repioches), donc sans ce compteur, quitter
 * l'écran et y revenir redonne la main qu'on venait justement de refuser. Ce
 * n'est pas une décision sur la semaine, c'est la mémoire d'un refus — et c'est
 * la seule chose qui rende le bouton crédible.
 */
export const cleRepioche = (jour: string, repas: string): string => `repioche|${jour}|${repas}`;

/** Où l'on en est dans une recette. Voir `ecrans/Cuisiner.tsx` : c'est le seul
 *  état de l'app dont la perte fait vraiment mal — un téléphone qui se
 *  verrouille à l'étape 5 sur 9, avec une casserole sur le feu. */
export const cleEtape = (jour: string, repas: string, plat: string): string =>
  `etape|${jour}|${repas}|${plat}`;

/** La mise en place d'une recette a été passée — T112. Sous le préfixe de
 *  `cleEtape` et sur la même clé de cuisson, parce que c'est le même avancement
 *  d'un cran plus tôt : sans elle, poser le téléphone à l'étape 1 et le
 *  reprendre ramènerait à la liste de ce qu'on a déjà sorti. Effacée avec
 *  l'avancement, quand la sortie a répondu. */
export const cleMiseEnPlace = (jour: string, repas: string, plat: string): string =>
  `etape|${jour}|${repas}|${plat}|mise-en-place`;

/** Le minuteur d'UNE étape. Par étape, pour qu'avancer dans la recette ne
 *  traîne pas la sonnerie de la précédente. */
export const cleMinuteur = (jour: string, repas: string, plat: string, etape: string): string =>
  `minuteur|${jour}|${repas}|${plat}|${etape}`;

export async function poserReglage(cle: string, valeur: unknown): Promise<void> {
  if (valeur === false || valeur == null) await base.reglages.delete(cle);
  else await base.reglages.put({ cle, valeur, maj: Date.now() });
}

/** Un réglage qui compte. `undefined` tant que la base n'a pas répondu, et
 *  l'appelant DOIT attendre : tirer une main sur un zéro provisoire la
 *  recalculerait entièrement une seconde fois, et c'est le calcul le plus cher
 *  de l'app. */
export function useNombre(cle: string | null): number | undefined {
  const r = useLiveQuery(async () => (cle ? ((await base.reglages.get(cle)) ?? null) : null), [cle]);
  if (r === undefined) return undefined;
  return typeof r?.valeur === "number" ? r.valeur : 0;
}

/** Un réglage qui porte une forme. `undefined` tant que la base n'a pas
 *  répondu, `null` quand il n'y a rien. La forme n'est pas vérifiée : cette
 *  table est un clé-valeur, et c'est le code qui lit qui sait ce qu'il a écrit. */
export function useObjet<T>(cle: string | null): T | null | undefined {
  const r = useLiveQuery(async () => (cle ? ((await base.reglages.get(cle)) ?? null) : null), [cle]);
  if (r === undefined) return undefined;
  return (r?.valeur as T | undefined) ?? null;
}

/** Plusieurs réglages d'un coup, dans l'ordre des clés ; `null` là où il n'y a rien. */
export function useObjets<T>(cles: readonly string[]): (T | null)[] | undefined {
  return useLiveQuery(
    async () => (await base.reglages.bulkGet([...cles])).map((r) => (r?.valeur as T | undefined) ?? null),
    [cles.join("\n")],
  );
}

/** `undefined` tant que la base n'a pas répondu — distinct de « pas coché ». */
export function useDrapeau(cle: string | null): boolean | undefined {
  const r = useLiveQuery(async () => (cle ? ((await base.reglages.get(cle)) ?? null) : null), [cle]);
  if (r === undefined) return undefined;
  return r !== null;
}

/**
 * Ce qui a été sorti du congélateur hier soir — pour la proposition de 15 h.
 * `undefined` tant que la base n'a pas répondu, comme les autres lectures.
 */
export function useSortisLaVeille(jour: string | null): ReadonlySet<string> | undefined {
  return useLiveQuery(async () => {
    if (!jour) return new Set<string>();
    const prefixe = cleGeste(veilleDe(jour), "");
    return typesSortis(await base.reglages.where("cle").startsWith(prefixe).toArray(), jour);
  }, [jour]);
}
