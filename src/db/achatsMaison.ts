// Les achats des produits de la maison — la mémoire du rythme.
//
// UNE CLÉ PAR PRODUIT dans `reglages`, préfixe `achat-maison|`, comme les lignes
// à la main (`a-acheter|`) : pas de table, pas de migration, et ni le stock ni
// le journal de la cuisine n'en savent rien. Ce que le ticket rattache à un
// produit de la maison ne laisse aucune entrée au journal ; sans cette clé il
// ne laisserait aucune trace de la date.

import type { AchatsDuProduit } from "../model/rythmeMaison";
import type { Base } from "./schema";

const PREFIXE = "achat-maison|";

const estAchats = (v: unknown): v is AchatsDuProduit => {
  const a = v as Partial<AchatsDuProduit> | null;
  return !!a && typeof a.ingredient === "string" && typeof a.nom === "string" && Array.isArray(a.jours);
};

/**
 * Retenir l'achat d'un produit, au jour du ticket. Le même jour deux fois ne
 * compte qu'une. TOUS LES JOURS SONT GARDÉS : le rythme est la médiane de tous
 * les écarts successifs, et dix caractères par achat ne pèsent rien.
 *
 * Rend `true` quand le jour est NOUVEAU : c'est ce qu'il faut savoir pour le
 * retirer sans toucher à celui qu'un ticket avait déjà posé.
 */
export async function retenirAchatMaison(
  base: Base,
  ingredient: string,
  nom: string,
  jour: string,
  maintenant = Date.now(),
): Promise<boolean> {
  const cle = `${PREFIXE}${ingredient}`;
  const avant = (await base.reglages.get(cle))?.valeur;
  const connus = estAchats(avant) ? avant.jours : [];
  const jours = [...new Set([...connus, jour])].sort();
  await base.reglages.put({ cle, valeur: { ingredient, nom, jours } satisfies AchatsDuProduit, maj: maintenant });
  return !connus.includes(jour);
}

/** Le retour en arrière d'un achat retenu : ce jour-là seulement. Plus aucun
 *  jour, plus de clé — comme avant le premier achat. */
export async function oublierAchatMaison(base: Base, ingredient: string, jour: string): Promise<void> {
  const cle = `${PREFIXE}${ingredient}`;
  const avant = (await base.reglages.get(cle))?.valeur;
  if (!estAchats(avant)) return;
  const jours = avant.jours.filter((j) => j !== jour);
  if (jours.length) await base.reglages.put({ cle, valeur: { ...avant, jours }, maj: Date.now() });
  else await base.reglages.delete(cle);
}

export async function lireAchatsMaison(base: Base): Promise<AchatsDuProduit[]> {
  const lignes = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return lignes.map((r) => r.valeur).filter(estAchats);
}
