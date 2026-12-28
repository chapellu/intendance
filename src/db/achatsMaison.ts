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
 */
export async function retenirAchatMaison(
  base: Base,
  ingredient: string,
  nom: string,
  jour: string,
  maintenant = Date.now(),
): Promise<void> {
  const cle = `${PREFIXE}${ingredient}`;
  const avant = (await base.reglages.get(cle))?.valeur;
  const jours = [...new Set([...(estAchats(avant) ? avant.jours : []), jour])].sort();
  await base.reglages.put({ cle, valeur: { ingredient, nom, jours } satisfies AchatsDuProduit, maj: maintenant });
}

export async function lireAchatsMaison(base: Base): Promise<AchatsDuProduit[]> {
  const lignes = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return lignes.map((r) => r.valeur).filter(estAchats);
}
