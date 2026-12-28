// Le ticket photographié, côté base — T138.
//
// DEUX ÉCRITURES, ET C'EST TOUT. La table apprise retient ce que le doigt a
// choisi pour un libellé ; l'entrée au stock passe par `journaliserEntree`,
// LE MÊME CHEMIN que « Tout rentrer » de la liste — donc placard, planchers,
// fin de garde (T137) et « Ce soir » voient l'achat sans rien savoir du ticket.
//
// La photo, elle, n'arrive jamais ici : elle ne quitte pas l'écran.

import type { Base } from "./schema";
import { cleAAcheter, lireAAcheter } from "./aAcheter";
import { lireAchatsMaison, retenirAchatMaison } from "./achatsMaison";
import { retenirAchatTicket } from "./achatsTickets";
import { journaliserEntree, lireJournal } from "./journal";
import { encoreAAcheter, memeSorte } from "../model/aAcheter";
import type { LigneEntree } from "../model/journal";
import type { Appris } from "../model/ticketCorrespondance";

export async function lireAppris(base: Base): Promise<Map<string, Appris>> {
  return new Map((await base.libelles.toArray()).map((a) => [a.cle, a]));
}

/** Retenir des choix : `ingredient: null` = « pas pour la cuisine ». */
export async function apprendre(
  base: Base,
  choix: readonly Omit<Appris, "maj">[],
): Promise<void> {
  const maj = Date.now();
  await base.libelles.bulkPut(choix.map((c) => ({ ...c, maj })));
}

/** Une ligne de la liste que le ticket peut cocher. */
export interface ArticleAttendu {
  cle: string;
  variete?: string;
}

export interface LigneDuTicket {
  cle: string;
  ingredient: string | null;
  unites: number;
  parUnite: LigneEntree["parUnite"];
  prixTTC: number;
  /** T226 — la sorte, l'unité comptée, et le nombre par article à retenir. */
  variete?: string;
  mot?: string;
  pieces?: number;
  /** Produit de la maison : l'id de la ligne à la main que ce ticket raye. */
  maison?: string;
}

/**
 * Tout rentrer d'un ticket : la table apprise, l'entrée datée du jour de
 * l'ACHAT, et les lignes de la liste de courses que le ticket a couvertes.
 *
 * `jour` est obligatoire et c'est le point : un ticket sans date ne rentre pas
 * (T66). L'écran la réclame avant d'appeler ici.
 */
export async function rentrerUnTicket(
  base: Base,
  jour: string,
  lignes: readonly LigneDuTicket[],
  /** Les articles de la liste en cours, par ingrédient. */
  liste: ReadonlyMap<string, readonly ArticleAttendu[]> = new Map(),
  aujourdhui = new Date(),
  /** Ce que le ticket a coûté en tout (euros) et son nombre de lignes. */
  cout?: { montant: number; lignes: number },
): Promise<{ rentrees: number; cochees: number }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(jour)) throw new Error(`ticket sans date : « ${jour} »`);
  const achat = new Date(`${jour}T12:00:00`);
  const pourLaCuisine = lignes.filter((l): l is LigneDuTicket & { ingredient: string } => !!l.ingredient);

  return base.transaction("rw", base.libelles, base.evenements, base.courses, base.reglages, async () => {
    await apprendre(base, lignes.map((l) => ({
      cle: l.cle,
      ingredient: l.ingredient,
      ...(l.maison && !l.ingredient ? { maison: l.maison } : {}),
      ...(l.variete !== undefined ? { variete: l.variete } : {}),
      ...(l.pieces ? { pieces: l.pieces } : {}),
    })));
    if (pourLaCuisine.length) {
      await journaliserEntree(
        base,
        pourLaCuisine.map((l) => ({
          ingredient: l.ingredient,
          unites: l.unites,
          parUnite: l.parUnite,
          zone: null,
          // Même état que la liste (`entrerAuStock`) : la garde se lit sur
          // la famille de l'ingrédient, pas sur ce champ.
          etat: "sec" as const,
          prixTTC: l.prixTTC,
          ...(l.variete ? { variete: l.variete } : {}),
          ...(l.mot !== undefined ? { mot: l.mot } : {}),
        })),
        achat > aujourdhui ? aujourdhui : achat,
        aujourdhui,
      );
    }
    // LE TICKET SE RETIENT EN ENTIER, cuisine ou non : c'est ce qui se compare à l'enveloppe.
    if (cout) await retenirAchatTicket(base, jour, cout.montant, cout.lignes);
    // LA LISTE SE COCHE TOUTE SEULE : l'article est acheté ET rangé. Pas de
    // seconde entrée au stock — elle vient d'être faite, avec le vrai poids.
    const maj = Date.now();
    const cles = [...new Set(pourLaCuisine.flatMap((l) => (liste.get(l.ingredient) ?? []).filter((a) => memeSorte(a.variete, l.variete)).map((a) => a.cle)))];
    await base.courses.bulkPut(cles.map((cle) => ({ cle, coche: false, rentre: true, maj })));

    // UN PRODUIT DE LA MAISON SE RAYE, IL NE RENTRE PAS : pas d'entrée au journal
    // (le placard, les planchers et « Ce soir » ne le voient pas), la ligne à la
    // main est marquée satisfaite. Sans ligne sur la liste, rien ne s'écrit.
    const maisons = new Set(lignes.flatMap((l) => (!l.ingredient && l.maison ? [l.maison] : [])));
    const voulues = maisons.size ? (await lireAAcheter(base)).filter((l) => maisons.has(l.ingredient)) : [];
    const ouvertes = maisons.size ? encoreAAcheter(voulues, await lireJournal(base)) : [];
    // ET LA DATE SE RETIENT, liste ou pas : c'est elle qui donne le rythme. Le
    // jour du ticket, pas celui de la saisie.
    // Le nom : celui de la liste, sinon celui déjà retenu, sinon l'id dit à voix haute.
    const connus = maisons.size ? await lireAchatsMaison(base) : [];
    for (const id of maisons)
      await retenirAchatMaison(
        base,
        id,
        voulues.find((l) => l.ingredient === id)?.nom ?? connus.find((a) => a.ingredient === id)?.nom ?? id.replace(/-/g, " "),
        jour,
        maj,
      );
    for (const l of ouvertes)
      await base.reglages.put({ cle: cleAAcheter(l), valeur: { ...l, satisfaiteLe: Math.max(maj, l.ajouteLe) }, maj });
    return { rentrees: pourLaCuisine.length, cochees: cles.length + ouvertes.length };
  });
}

