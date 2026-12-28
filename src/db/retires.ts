// Les articles retirés de la liste — T237. Le pourquoi est dans `model/retires.ts`.
//
// UNE CLÉ PAR INGRÉDIENT dans `reglages`, préfixe `retire|`, à côté des lignes à
// la main (`a-acheter|`) que le même geste enlève.

import type { LigneAAcheter } from "../model/aAcheter";
import { JOURS_DE_RETRAIT, type Retrait } from "../model/retires";
import { ajouteJours } from "../model/rythmeMaison";
import { cleAAcheter } from "./aAcheter";
import { clePlancherDenree } from "./planchers";
import { jourISO, type Base, type Reglage } from "./schema";

const PREFIXE = "retire|";
export const cleRetrait = (ingredient: string): string => `${PREFIXE}${ingredient}`;

const estRetrait = (v: unknown): v is Retrait => {
  const r = v as Partial<Retrait> | null;
  return !!r && typeof r.ingredient === "string" && typeof r.jusquau === "string" && !!r.lignes && typeof r.lignes === "object";
};

/** Les retraits qui valent encore ce jour-là, par ingrédient. */
export async function lireRetraits(base: Base, jour = jourISO(new Date())): Promise<Map<string, Retrait>> {
  const lus = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return new Map(lus.map((l) => l.valeur).filter(estRetrait).filter((r) => jour < r.jusquau).map((r) => [r.ingredient, r]));
}

/** Écrit des réglages, et rend de quoi reposer exactement ceux d'avant. */
async function ecrire(base: Base, cles: string[], geste: () => Promise<unknown>): Promise<() => Promise<void>> {
  return base.transaction("rw", base.reglages, async () => {
    const avant = await base.reglages.bulkGet(cles);
    await geste();
    return () =>
      base.transaction("rw", base.reglages, async () => {
        await base.reglages.bulkDelete(cles);
        await base.reglages.bulkPut(avant.filter((l): l is Reglage => !!l));
      });
  });
}

/**
 * Retirer un article : ce que la main demandait s'efface, ce que la semaine ou
 * le fond demande se tait. `ligne` : la clé et la quantité, quand un plat la
 * demande. Rend le retour en arrière.
 */
export function retirerArticle(
  base: Base,
  quoi: { ingredient: string; mains: readonly Pick<LigneAAcheter, "ingredient" | "variete">[]; ligne?: { cle: string; qty: number } },
  maintenant = new Date(),
): Promise<() => Promise<void>> {
  const cle = cleRetrait(quoi.ingredient);
  const mains = quoi.mains.map(cleAAcheter);
  return ecrire(base, [cle, ...mains], async () => {
    // En grammes et en pièces, un ingrédient fait deux lignes : retirer la
    // seconde ne ramène pas la première.
    const lu = (await base.reglages.get(cle))?.valeur;
    const lignes = estRetrait(lu) && jourISO(maintenant) < lu.jusquau ? lu.lignes : {};
    const valeur: Retrait = {
      ingredient: quoi.ingredient,
      jusquau: ajouteJours(jourISO(maintenant), JOURS_DE_RETRAIT),
      lignes: { ...lignes, ...(quoi.ligne ? { [quoi.ligne.cle]: quoi.ligne.qty } : {}) },
    };
    await base.reglages.bulkDelete(mains);
    await base.reglages.put({ cle, valeur, maj: maintenant.getTime() });
  });
}

/** « Remettre » : la liste le propose de nouveau. */
export const remettreArticle = (base: Base, ingredient: string): Promise<void> => base.reglages.delete(cleRetrait(ingredient));

/** « Ne plus en garder d'avance » : le plancher s'en va. Rend le retour en arrière. */
export const cesserDeGarder = (base: Base, ingredient: string): Promise<() => Promise<void>> =>
  ecrire(base, [clePlancherDenree(ingredient)], () => base.reglages.delete(clePlancherDenree(ingredient)));
