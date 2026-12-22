// SORTIR DU CONGÉLO, POUR DE BON — A3, après l'année simulée T204.
//
// LE GESTE NE FAISAIT QUE COCHER. « Fait » posait un drapeau `geste|jour|type`,
// et le lot restait au congélateur dans la base. Tant que le foyer mangeait le
// lendemain ce qu'il avait sorti, personne ne voyait rien : le drapeau de la
// veille débloquait le type pour un soir (`useSortisLaVeille`). Mais l'année
// simulée a vu les deux autres cas, qui sont ordinaires :
//
//   — on change d'avis le lendemain. La boîte dégelée tourne au frigo en deux
//     jours ; l'app, elle, gardait un repas congelé pour des mois, et ne disait
//     jamais de le jeter ;
//   — il y a deux boîtes du même plat. Le drapeau portait un TYPE : il
//     débloquait les deux, et la carte du soir comptait deux lasagnes quand une
//     seule avait passé la nuit au frigo.
//
// LE GESTE PORTE DONC LE LOT, ET LE DÉPLACE. L'identifiant vient de la
// proposition (`ASortir.lot.ref`, `GesteDuJour.ref`) ; le lot passe au frigo
// avec la date du soir (`sortiLe`), qui lui donne la vie courte d'un décongelé
// (`DECONGELE_JOURS`). Le drapeau reste posé : c'est lui que les deux écrans
// lisent pour « Fait », et les gestes cochés avant ce correctif n'ont que lui.
//
// TOUT EN UNE TRANSACTION, le drapeau et le lot : un drapeau sans lot déplacé
// est exactement le bug ; un lot déplacé sans drapeau ferait reparaître la
// tâche qu'on vient de finir.

import { cleGeste } from "./reglages";
import type { Base, LotStock } from "./schema";

export interface ASortirDuCongelo {
  /** Le soir du geste, `AAAA-MM-JJ` — la clé du drapeau, et `sortiLe`. */
  jour: string;
  type: string;
  /** La clé de base du lot proposé (`LigneDepot.ref`), si la proposition l'a. */
  ref: string | null;
}

const ou = (l: LotStock) => l.location ?? l.espace;

/**
 * Le lot que le geste déplace : celui que la proposition a nommé, s'il est
 * encore au congélateur et du bon type ; sinon le plus ancien de ce type au
 * congélateur — celui que `Depot.prelever` aurait servi. `null` s'il n'y en a
 * plus (sorti d'un autre téléphone, jeté entre-temps) : le drapeau se pose
 * quand même, puisque le geste a eu lieu.
 */
function leLot(lots: readonly LotStock[], type: string, ref: string | null): LotStock | null {
  const nomme = ref == null ? undefined : lots.find((l) => String(l.id) === ref);
  if (nomme && nomme.type === type && ou(nomme) === "congelo") return nomme;
  return (
    lots
      .filter((l) => l.type === type && ou(l) === "congelo")
      .sort((a, b) => a.born.localeCompare(b.born) || (a.id ?? 0) - (b.id ?? 0))[0] ?? null
  );
}

/** « Fait » : le drapeau du geste, et le lot au frigo. Rend l'id du lot déplacé. */
export async function sortirDuCongelo(base: Base, { jour, type, ref }: ASortirDuCongelo): Promise<number | null> {
  return base.transaction("rw", base.reglages, base.stock, async () => {
    const maj = Date.now();
    // UN GESTE PAR JOUR ET PAR TYPE. Un second tap — l'autre écran, l'autre
    // téléphone, le doigt qui insiste — ne sort pas une seconde boîte.
    // Seul un drapeau VRAI dit le geste fait : une vieille valeur fausse ne
    // doit pas cocher sans déplacer (revue Codex).
    const deja = (await base.reglages.get(cleGeste(jour, type)))?.valeur === true;
    await base.reglages.put({ cle: cleGeste(jour, type), valeur: true, maj });
    if (deja) return null;
    const lot = leLot(await base.stock.where("type").equals(type).toArray(), type, ref);
    if (!lot?.id) return null;
    await base.stock.update(lot.id, { location: "frigo", sortiLe: jour, maj });
    return lot.id;
  });
}

/**
 * « Fait ✓ » retiré : le drapeau tombe, et le lot sorti CE SOIR-LÀ retourne au
 * congélateur. Seulement ce soir-là : une boîte sortie hier a dégelé, et la
 * recongeler serait faux — et dangereux. Elle reste au frigo, sur son horloge.
 */
export async function rentrerAuCongelo(base: Base, { jour, type }: Omit<ASortirDuCongelo, "ref">): Promise<void> {
  await base.transaction("rw", base.reglages, base.stock, async () => {
    await base.reglages.delete(cleGeste(jour, type));
    const sortis = (await base.stock.where("type").equals(type).toArray()).filter(
      (l) => l.sortiLe === jour && ou(l) === "frigo",
    );
    const maj = Date.now();
    for (const l of sortis) {
      const rentre: LotStock = { ...l, location: "congelo", maj };
      delete rentre.sortiLe;
      await base.stock.put(rentre);
    }
  });
}
