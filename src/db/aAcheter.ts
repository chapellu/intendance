// Les lignes voulues à la main — T215. Le pourquoi est dans `model/aAcheter.ts`.
//
// UNE CLÉ PAR INGRÉDIENT ET PAR SORTE (T225 : spaghetti et penne font deux
// lignes ; sans sorte, la clé est celle d'avant). Deux « ajoute des pâtes » ne
// font pas deux lignes : le second remplace le premier, et c'est ce que dit le
// panneau, qui s'ouvre sur la quantité déjà demandée. Une clé par ligne évite
// aussi le lire-modifier-écrire d'un tableau, que deux onglets — ou l'app et
// la relève de la boîte aux lettres — finiraient par écraser.
//
// RIEN N'EFFACE UNE LIGNE ACHETÉE : elle sort de la liste par le calcul
// (`encoreAAcheter`). Une ligne satisfaite reste donc en base, jusqu'au
// prochain ajout du même ingrédient qui la remplace — au plus une par
// ingrédient jamais demandé à la main.

import { cleDeLaLigne, type LigneAAcheter } from "../model/aAcheter";
import type { Base } from "./schema";

const PREFIXE = "a-acheter|";
export const cleAAcheter = (l: Pick<LigneAAcheter, "ingredient" | "variete">): string => `${PREFIXE}${cleDeLaLigne(l)}`;

const estLigne = (v: unknown): v is LigneAAcheter => {
  const l = v as Partial<LigneAAcheter> | null;
  return (
    !!l &&
    typeof l.ingredient === "string" &&
    typeof l.nom === "string" &&
    typeof l.unites === "number" &&
    l.unites > 0 &&
    typeof l.ajouteLe === "number"
  );
};

/** Toutes les lignes posées à la main, satisfaites ou non. */
export async function lireAAcheter(base: Base): Promise<LigneAAcheter[]> {
  const lignes = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return lignes.map((r) => r.valeur).filter(estLigne);
}

/**
 * Mettre un ingrédient sur la liste. Rend ce qu'il y avait avant sous la même
 * clé, pour qu'« Annuler » le remette tel quel.
 */
export async function ajouterALaListe(
  base: Base,
  quoi: Omit<LigneAAcheter, "ajouteLe">,
  maintenant = Date.now(),
): Promise<LigneAAcheter | null> {
  const unites = Math.max(1, Math.round(quoi.unites));
  const ligne: LigneAAcheter = {
    ingredient: quoi.ingredient,
    nom: quoi.nom.trim() || quoi.ingredient,
    unites,
    ajouteLe: maintenant,
    ...(quoi.variete ? { variete: quoi.variete } : {}),
    ...(quoi.mot !== undefined ? { mot: quoi.mot, parUnite: quoi.parUnite ?? null } : {}),
    ...(quoi.par ? { par: quoi.par } : {}),
  };
  const cle = cleAAcheter(ligne);
  return base.transaction("rw", base.reglages, async () => {
    const avant = await base.reglages.get(cle);
    await base.reglages.put({ cle, valeur: ligne, maj: maintenant });
    return estLigne(avant?.valeur) ? avant.valeur : null;
  });
}

/**
 * Toucher une ligne à la main déjà rangée : elle revient sur la liste.
 *
 * UNE SEULE TRANSACTION, ET C'EST TOUT LE PROPOS. Dérentrer puis ré-ajouter en
 * deux écritures laissait un instant où la ligne n'était ni rangée ni
 * demandée — l'entrée au stock la satisfait — : une app fermée à ce moment-là
 * perdait la demande pour de bon. L'entrée au stock, elle, reste (comme pour
 * toute ligne dérentrée).
 */
export async function redemander(
  base: Base,
  /** La clé de l'article à l'écran — celle de l'id d'achat, alias résolu. */
  cle: string,
  ligne: LigneAAcheter,
  maintenant = Date.now(),
): Promise<void> {
  await base.transaction("rw", base.courses, base.reglages, async () => {
    await base.courses.put({ cle, coche: false, rentre: false, maj: maintenant });
    await base.reglages.put({ cle: cleAAcheter(ligne), valeur: { ...ligne, ajouteLe: maintenant }, maj: maintenant });
  });
}

/** L'enlever — « finalement non ». */
export async function retirerDeLaListe(base: Base, quoi: Pick<LigneAAcheter, "ingredient" | "variete">): Promise<void> {
  await base.reglages.delete(cleAAcheter(quoi));
}

/** Remettre exactement ce qu'il y avait — l'« Annuler » d'un ajout ou d'un
 *  retrait. `null` : il n'y avait rien. */
export async function remettreALaListe(
  base: Base,
  quoi: Pick<LigneAAcheter, "ingredient" | "variete">,
  avant: LigneAAcheter | null,
): Promise<void> {
  if (avant) await base.reglages.put({ cle: cleAAcheter(quoi), valeur: avant, maj: Date.now() });
  else await retirerDeLaListe(base, quoi);
}
