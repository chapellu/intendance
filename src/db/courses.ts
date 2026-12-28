// Les courses : cocher, puis rentrer.
//
// DEUX GESTES, DEUX LIEUX. Cocher se fait dans le magasin, l'article part dans
// le caddie ; rentrer se fait à la maison, et c'est seulement là que le stock
// change. Le proto les avait d'abord confondus, et la liste s'effaçait sous le
// doigt au milieu d'un rayon parce qu'un re-rendu passait par là.
//
// La liste elle-même n'est pas stockée : elle est recalculée par `calculer()` à
// partir de la semaine posée. Ce qui est stocké, c'est l'ÉTAT d'un article —
// coché, rentré — parce que ça, aucun calcul ne peut le retrouver.

import { cleAAcheter } from "./aAcheter";
import { oublierAchatMaison, retenirAchatMaison } from "./achatsMaison";
import { journaliserEntree } from "./journal";
import { cleArticle, jourISO, type Base, type EtatCourse } from "./schema";
import type { LigneAAcheter } from "../model/aAcheter";
import { boitesAAcheter, type LignePanier } from "../model/calcul";
import { UNITE_PLANCHER } from "../model/plancherGardeManger";
import type { LigneEntree } from "../model/journal";

/** T225 — une sorte voulue à la main a sa ligne, donc sa clé. Une ligne que la
 *  semaine porte garde la sienne, qu'on lui ait dit une sorte ou non. */
export const cleDeLArticle = (a: LignePanier): string =>
  cleArticle(a.id, a.unit, a.n === 0 ? a.variete : undefined);

export async function lireCourses(base: Base): Promise<Map<string, EtatCourse>> {
  const lignes = await base.courses.toArray();
  return new Map(lignes.map((l) => [l.cle, l]));
}

async function majEtat(base: Base, cle: string, patch: Partial<EtatCourse>): Promise<void> {
  const lu = await base.courses.get(cle);
  // T134 — l'état d'une ligne de plancher ne survit pas à son jour (même règle
  // que `vueDesCourses`) : sinon cocher les carottes revenues sous leur
  // plancher gardait `rentre: true`, et « Tout rentrer » les sautait.
  const perime = lu && cle.endsWith(`|${UNITE_PLANCHER}`) && lu.maj < new Date().setHours(0, 0, 0, 0);
  const e = perime ? undefined : lu;
  await base.courses.put({
    cle,
    coche: patch.coche ?? e?.coche ?? false,
    rentre: patch.rentre ?? e?.rentre ?? false,
    maj: Date.now(),
  });
}

export const cocher = (base: Base, cle: string, coche: boolean): Promise<void> =>
  majEtat(base, cle, { coche });

/**
 * Rentrer un article : il quitte le caddie ET la liste. Décocher au retour
 * serait un geste de plus pour rien — on ne le remet pas dans le caddie.
 *
 * ET IL ENTRE AU STOCK — T27. Ce fichier disait déjà « rentrer se fait à la
 * maison, et c'est seulement là que le stock change », mais rien ne changeait
 * : la boucle était coupée aux deux bouts, ici et à la cuisson. `panier`
 * fournit ce que la liste sait de l'article ; sans lui (dérentrer, ou un appel
 * qui ne l'a pas sous la main), on se contente de l'état, comme avant.
 */
export async function rentrer(
  base: Base,
  cle: string,
  rentre: boolean,
  panier?: Map<string, LignePanier>,
): Promise<void> {
  await majEtat(base, cle, rentre ? { rentre: true, coche: false } : { rentre: false });
  if (!rentre || !panier) return;
  const ligne = panier.get(cle);
  if (ligne) await entrerAuStock(base, [ligne]);
}

/** Ce qu'il faut pour défaire « Ranger au stock » : l'entrée au journal, et
 *  les lignes telles qu'elles étaient dans le sac. */
export interface Rangement {
  evenement: number | null;
  avant: EtatCourse[];
  /** L'instant du geste : ce qui a bougé depuis ne se défait pas. */
  maj: number;
  /** Les produits de la maison rangés dans le même geste : la ligne à la main
   *  telle qu'elle était, et si le jour d'achat est celui que ce geste a posé. */
  maison?: { ligne: LigneAAcheter; jour: string; nouveau: boolean }[];
}

/**
 * Rentre d'un coup tout ce qui est coché : le geste de vider le sac.
 *
 * `maison` dit quelles clés sont des produits de la maison (lessive) : comme
 * avec un ticket, ils ne rentrent PAS au stock de la cuisine. La ligne à la
 * main est rayée (`satisfaiteLe`) et l'achat se retient, au jour du rangement.
 */
export async function rentrerLesCoches(
  base: Base,
  panier?: Map<string, LignePanier>,
  maison: ReadonlyMap<string, LigneAAcheter> = new Map(),
): Promise<Rangement> {
  return base.transaction("rw", base.evenements, base.courses, base.reglages, async () => {
    const avant = await base.courses.filter((e) => e.coche && !e.rentre).toArray();
    const maj = Date.now();
    await base.courses.bulkPut(avant.map((e) => ({ ...e, coche: false, rentre: true, maj })));
    const lignes = avant.filter((e) => !maison.has(e.cle)).map((e) => panier?.get(e.cle)).filter((l): l is LignePanier => !!l);
    const jour = jourISO(new Date(maj));
    const rangees: NonNullable<Rangement["maison"]> = [];
    for (const l of avant.flatMap((e) => maison.get(e.cle) ?? [])) {
      const nouveau = await retenirAchatMaison(base, l.ingredient, l.nom, jour, maj);
      await base.reglages.put({ cle: cleAAcheter(l), valeur: { ...l, satisfaiteLe: Math.max(maj, l.ajouteLe) }, maj });
      rangees.push({ ligne: l, jour, nouveau });
    }
    return { avant, maj, evenement: lignes.length ? await entrerAuStock(base, lignes) : null, ...(rangees.length ? { maison: rangees } : {}) };
  });
}

/** Le retour en arrière de `rentrerLesCoches` : tout revient dans le sac, sauf
 *  une ligne touchée depuis — le dernier doigt a raison. */
export async function annulerRangement(base: Base, r: Rangement): Promise<void> {
  await base.transaction("rw", base.evenements, base.courses, base.reglages, async () => {
    if (r.evenement != null) await base.evenements.delete(r.evenement);
    for (const { ligne, jour, nouveau } of r.maison ?? []) {
      // La ligne revient telle qu'elle était, sauf si un doigt l'a touchée depuis.
      const cle = cleAAcheter(ligne);
      if ((await base.reglages.get(cle))?.maj === r.maj) await base.reglages.put({ cle, valeur: ligne, maj: Date.now() });
      if (nouveau) await oublierAchatMaison(base, ligne.ingredient, jour);
    }
    const ici = await base.courses.bulkGet(r.avant.map((e) => e.cle));
    await base.courses.bulkPut(r.avant.filter((_, i) => ici[i]?.maj === r.maj));
  });
}

/**
 * Une ligne de liste devient un lot du placard.
 *
 * LE POIDS QUE PORTE LE LOT EST CELUI QUE LA LISTE A CALCULÉ, pas un défaut par
 * ingrédient : `thon-boite` existe en 140 g ET 160 g, `petits-pois-carottes` en
 * 465 g et 530 g. Une liste porte déjà ses quantités, donc ça ne coûte rien —
 * et c'est ce qui évite d'avoir à remplir les 61 ids d'épicerie à la main.
 *
 * `unites: 1` et le poids entier sur l'unité : la liste dit « 500 g de pâtes »,
 * elle ne dit pas « un paquet de 500 g ». Prétendre compter des paquets ici
 * serait inventer un conditionnement que personne n'a vu — et le mode non
 * chiffré de T28 est fait exactement pour ce genre d'honnêteté.
 */
async function entrerAuStock(base: Base, lignes: readonly LignePanier[]): Promise<number> {
  return journaliserEntree(
    base,
    lignes.map((l) => ({
      ingredient: l.id,
      // UNE LIGNE DE PLANCHER COMPTE DÉJÀ EN UNITÉS, ET C'EST LA SEULE QUI LE
      // FASSE (T41). « Il en manque 2 » veut dire deux boîtes ; les rentrer
      // comme un seul lot perdrait la moitié de ce que le doigt vient de dire,
      // et le plancher redemanderait aussitôt ce qu'on vient de poser dans le
      // placard. Partout ailleurs le raisonnement du dessous tient : la liste
      // dit « 500 g de pâtes », pas « un paquet de 500 g ».
      // T140 : SAUF LES BOÎTES ENTIÈRES. Là, la liste a bien compté des
      // boîtes — « 2 boîtes (570 g) » —, et le placard en reçoit deux de 285 g.
      // T225 : ce qui se mange un par un rentre un par un, comme on le compte.
      ...(l.compte
        ? { unites: l.qty, parUnite: l.compte.parUnite, mot: l.compte.mot }
        : (unParUnDe(l) ??
          (boitesAAcheter(l) != null
            ? { unites: boitesAAcheter(l)!, parUnite: { ...l.boite!.contenu } }
            : {
                unites: l.unit === UNITE_PLANCHER ? Math.max(1, Math.round(l.qty)) : 1,
                parUnite: EN_MASSE.has(l.unit) ? { amount: l.qty, unit: l.unit } : null,
              }))),
      ...(l.variete ? { variete: l.variete } : {}),
      zone: null,
      etat: "sec" as const,
    })),
  );
}

/** « 6 packs de 4 » → 24 pots, « 90 g » → 6 tranches ; `null` quand l'ingrédient
 *  ne se compte pas ainsi, ou que l'unité ne le permet pas. */
function unParUnDe(l: LignePanier): Pick<LigneEntree, "unites" | "parUnite" | "mot"> | null {
  if (!l.pieces) return null;
  const { mot, grammes, parAchat } = l.pieces;
  const n =
    l.unit === UNITE_PLANCHER ? l.qty * parAchat
    : l.unit === "g" ? l.qty / grammes
    : l.unit === "pièce" || l.unit === mot ? l.qty
    : null;
  return n === null ? null : { unites: Math.max(1, Math.round(n)), parUnite: { amount: 1, unit: "pièce" }, mot };
}

/** Les unités dont le modèle sait faire une masse. « 2 gousses » n'en est pas
 *  une, et l'écrire comme telle fabriquerait un faux chiffre. */
const EN_MASSE = new Set(["g", "ml"]);

/**
 * Efface l'état des courses. À faire quand la semaine change — sinon un article
 * rentré la semaine dernière rendrait invisible le même article cette semaine,
 * et la liste mentirait par omission, ce qui est la pire façon de mentir pour
 * une liste de courses.
 *
 * Rend ce qu'elle efface : `remettreCourses` le repose.
 */
export const viderCourses = (base: Base): Promise<EtatCourse[]> =>
  base.transaction("rw", base.courses, async () => {
    const avant = await base.courses.toArray();
    await base.courses.clear();
    return avant;
  });

export const remettreCourses = async (base: Base, avant: readonly EtatCourse[]): Promise<void> => {
  await base.transaction("rw", base.courses, async () => {
    const ici = await base.courses.bulkGet(avant.map((e) => e.cle));
    await base.courses.bulkPut(avant.filter((_, i) => !ici[i]));
  });
};

/**
 * « J'ai acheté ça » — l'entrée à la main, hors liste comme dans la liste.
 *
 * Le même événement qu'un article rentré ou qu'un ticket : une `entree` au
 * journal, au poids dernier vu pour cet ingrédient. Si l'ingrédient est sur la
 * liste en cours, ses lignes passent « rangé » — sans quoi la liste
 * redemanderait ce qu'on vient de poser dans le placard.
 *
 * Rend de quoi annuler : l'id de l'événement et les clés marquées.
 */
export async function ajouterAuStock(
  base: Base,
  // T180 — `zone` : où on vient de le ranger. Absente, la course attend sous
  // « Rentrés, à ranger », comme avant.
  ligne: Pick<LigneEntree, "ingredient" | "unites" | "parUnite" | "variete" | "mot"> & { zone?: string | null },
  cles: readonly string[] = [],
): Promise<{ evenement: number; cles: string[] }> {
  return base.transaction("rw", base.evenements, base.courses, async () => {
    const evenement = await journaliserEntree(base, [
      { ingredient: ligne.ingredient, unites: ligne.unites, parUnite: ligne.parUnite, zone: ligne.zone ?? null, etat: "sec",
        ...(ligne.variete ? { variete: ligne.variete } : {}),
        ...(ligne.mot !== undefined ? { mot: ligne.mot } : {}),
      },
    ]);
    const maj = Date.now();
    await base.courses.bulkPut(cles.map((cle) => ({ cle, coche: false, rentre: true, maj })));
    return { evenement, cles: [...cles] };
  });
}

/** Le retour en arrière d'`ajouterAuStock`. */
export async function annulerAjout(base: Base, ajout: { evenement: number; cles: readonly string[] }): Promise<void> {
  await base.transaction("rw", base.evenements, base.courses, async () => {
    await base.evenements.delete(ajout.evenement);
    await base.courses.bulkDelete([...ajout.cles]);
  });
}
