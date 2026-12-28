// Ce qu'un ticket a coûté en tout — la somme des courses du mois.
//
// UNE CLÉ PAR ACHAT dans `reglages`, préfixe `achat-ticket|` : pas de table, pas
// de migration, et la sauvegarde l'emporte avec le reste. La clé porte le jour
// et le montant : rentrer deux fois le même ticket réécrit la même ligne.

import type { Base } from "./schema";

const PREFIXE = "achat-ticket|";

export interface AchatTicket {
  /** `AAAA-MM-JJ`, le jour du ticket. */
  jour: string;
  /** Ce que l'achat a coûté, en centimes. */
  montant: number;
  /** Combien de lignes sur le papier, cuisine ou non. */
  lignes: number;
}

const estAchat = (v: unknown): v is AchatTicket => {
  const a = v as Partial<AchatTicket> | null;
  return !!a && typeof a.jour === "string" && typeof a.montant === "number" && typeof a.lignes === "number";
};

/** Retenir l'achat d'un ticket. `euros` : le montant tel que le papier le dit. */
export async function retenirAchatTicket(
  base: Base,
  jour: string,
  euros: number,
  lignes: number,
  maintenant = Date.now(),
): Promise<void> {
  const montant = Math.round(euros * 100);
  if (!(montant > 0)) return;
  await base.reglages.put({
    cle: `${PREFIXE}${jour}|${montant}`,
    valeur: { jour, montant, lignes } satisfies AchatTicket,
    maj: maintenant,
  });
}

export async function lireAchatsTickets(base: Base): Promise<AchatTicket[]> {
  const lignes = await base.reglages.where("cle").startsWith(PREFIXE).toArray();
  return lignes.map((r) => r.valeur).filter(estAchat);
}
