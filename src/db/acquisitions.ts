// Les acquisitions déclarées — « On l'a », « On sait faire », « On ne l'a plus ».
//
// UNE LIGNE PAR NŒUD, ET C'EST TOUT CE QUI EST ÉCRIT. Ce que le nœud ouvre se
// recalcule du catalogue (`model/acquisitions.ts`) : persister « 4 recettes de
// plus » figerait un chiffre qui doit suivre le corpus.
//
// RENDRE EMPORTE CE QUI EN DÉPEND. Rendre les bocaux rend aussi la
// lacto-fermentation déclarée par-dessus : un savoir-faire sans son outil ne
// compte pas (`effectifs`), et le laisser en base ferait réapparaître le geste
// tout seul le jour où l'outil revient. Ce que l'appelant passe est donc la
// liste entière ; `remettre` rend ces mêmes lignes, date comprise, pour
// « Annuler ».

import { base as baseApp, jourISO, type Acquisition, type Base } from "./schema";

export async function lireAcquisitions(b: Base = baseApp): Promise<Acquisition[]> {
  return b.acquisitions.toArray();
}

/** Le geste « On l'a » / « On sait faire ». Redéclarer garde la première date. */
export async function declarer(noeud: string, b: Base = baseApp, maintenant = new Date()): Promise<Acquisition> {
  return b.transaction("rw", b.acquisitions, async () => {
    const deja = await b.acquisitions.get(noeud);
    if (deja) return deja;
    const a: Acquisition = { noeud, le: jourISO(maintenant), maj: maintenant.getTime() };
    await b.acquisitions.put(a);
    return a;
  });
}

/** « On ne l'a plus » : retire ces nœuds, et rend ce qui a été retiré. */
export async function rendre(noeuds: readonly string[], b: Base = baseApp): Promise<Acquisition[]> {
  return b.transaction("rw", b.acquisitions, async () => {
    const lignes = (await b.acquisitions.bulkGet([...noeuds])).filter((a): a is Acquisition => !!a);
    await b.acquisitions.bulkDelete(lignes.map((a) => a.noeud));
    return lignes;
  });
}

/** « Annuler » un retrait : les mêmes lignes, avec leur date d'origine. */
export async function remettre(lignes: readonly Acquisition[], b: Base = baseApp): Promise<void> {
  if (lignes.length) await b.acquisitions.bulkPut([...lignes]);
}
