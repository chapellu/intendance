// Ce que les routines prennent au dépôt — T142.
//
// LE PLACARD SE REJOUE, LE DÉPÔT S'ÉCRIT. La ration du placard (lait, flocons,
// yaourts) se recalcule à chaque lecture (`journal.evenementsDesRoutines`) ;
// les lots du dépôt, eux, sont des lignes de la table `stock` qu'un doigt
// corrige — le pain du matin et la part de fournée du goûter en sont donc
// retirés pour de bon, une fois par jour, au démarrage.
//
// UNE SEULE FOIS PAR JOUR : le dernier jour appliqué est un réglage, et la
// transaction le lit et l'écrit avec les lots. Deux onglets ouverts ne
// retirent pas deux goûters.

import { useLiveQuery } from "dexie-react-hooks";
import { base as baseDeLApp, cleCreneau, jourISO, type Base, type LotStock } from "./schema";
import {
  couvertureDesMidis,
  dernierMidiPasse,
  joursDe,
  midisPasses,
  prisesDesRoutines,
  RESTE_DE_LA_VEILLE,
  type LotsNommes,
} from "../model/repas";
import { bandRepas } from "../model/depot";
import { heureDe } from "../model/heures";
import { joue, SAUTE } from "../model/jeu";
import type { EvtCuisine } from "../model/journal";
import type { Catalogue, Plat } from "../model/types";

export const CLE_ROUTINES = "routines|fait";
/** T146 — le dernier midi dont `midisDuFrigo` a pris sa part. */
export const CLE_MIDIS = "routines|midis";

/** T206 — « pas ce midi » : la ration du midi sans reste ne se compte pas ce
 *  jour-là. La valeur garde les parts qu'elle avait retirées, pour « remettre ». */
export const clePasCeMidi = (jour: string): string => `midi|sans-reste|${jour}`;

/**
 * T228 — CE QUE LE MIDI A PRIS AU FRIGO, jour par jour. Écrit dans la
 * transaction qui avance `CLE_MIDIS` : « pas ce midi », dit après le déjeuner,
 * rend aux lots exactement ce que ce midi leur avait pris.
 */
export const clePrisAuMidi = (jour: string): string => `midi|pris|${jour}`;

/** Un lot que le midi a touché : son état d'avant (entier — un lot supprimé
 *  se recrée), et l'état que le comptage lui a laissé (`null` : supprimé). */
export interface LotPris {
  id: number;
  avant: LotStock;
  apres: { band: string; qty: number | null; maj: number } | null;
  /** T206 — le pain que la ration du midi sans reste a pris au dépôt, et non
   *  un reste du frigo : le cockpit ne le dit pas « reste », et une cuisson
   *  tardive qui efface la ration le rend seul. */
  ration?: true;
}

const lesPris = async (base: Base, jour: string): Promise<LotPris[]> =>
  ((await base.reglages.get(clePrisAuMidi(jour)))?.valeur as { lots?: LotPris[] } | undefined)?.lots ?? [];

const retenir = (base: Base, jour: string, lots: LotPris[], maj: number) =>
  lots.length ? base.reglages.put({ cle: clePrisAuMidi(jour), valeur: { lots }, maj }) : Promise.resolve();

/** Ajoute des lots à ce que le midi du jour a déjà retenu. */
async function retenirEnPlus(base: Base, jour: string, lots: LotPris[], maj: number): Promise<void> {
  if (lots.length) await retenir(base, jour, [...(await lesPris(base, jour)), ...lots], maj);
}

/**
 * T206 — LE PAIN DE LA RATION : une part du lot le plus ancien des types de
 * `midi_sans_reste.du_depot`, né avant le jour (la règle du petit-déjeuner,
 * `prisesDesRoutines`). Sans lot, rien ne part. Rend ce qui a été pris, pour
 * que `retient` le garde.
 */
async function prendreLePain(base: Base, catalogue: Catalogue, jour: string, maj: number): Promise<LotPris[]> {
  const dd = catalogue.creneaux.midiSansReste?.duDepot;
  if (!dd) return [];
  const lots = await base.stock.toArray();
  const prises = prisesDesRoutines([{ repas: "dejeuner", recette: "", duDepot: dd }], lots, [jour]);
  const out: LotPris[] = [];
  for (const p of prises) {
    const l = lots.find((x) => x.id === p.id)!;
    if (p.band === null) await base.stock.delete(p.id);
    else await base.stock.update(p.id, { band: p.band, maj });
    out.push({ id: p.id, avant: l, apres: p.band === null ? null : { band: p.band, qty: l.qty, maj }, ration: true });
  }
  return out;
}

/**
 * T206 — une cuisson du midi noté tard efface la ration : le pain qu'elle avait
 * pris revient au dépôt (seul : les restes du frigo retenus le même jour
 * restent pris). Dans la transaction de la cuisson.
 */
export async function rendreLePainDeLaRation(base: Base, jour: string): Promise<void> {
  const lots = await lesPris(base, jour);
  const pain = lots.filter((p) => p.ration);
  if (!pain.length) return;
  await rendreLesPris(base, pain);
  const reste = lots.filter((p) => !p.ration);
  if (reste.length) await base.reglages.put({ cle: clePrisAuMidi(jour), valeur: { lots: reste }, maj: Date.now() });
  else await base.reglages.delete(clePrisAuMidi(jour));
}

/** Le lot est tel que ce comptage l'a laissé (ou tel qu'il l'avait avant). */
const dansEtat = (l: LotStock | undefined, e: { band: string; qty: number | null; maj: number } | null, marque: boolean): boolean =>
  e === null ? l === undefined : !!l && l.band === e.band && l.qty === e.qty && l.maj === e.maj && (l.midiLe != null) === marque;

/** Rend aux lots ce que le midi leur avait pris — ceux qui sont encore dans
 *  l'état que le comptage leur a laissé. Rend le nombre de lots rendus. */
async function rendreLesPris(base: Base, lots: LotPris[]): Promise<number> {
  let n = 0;
  for (const p of lots) {
    const l = await base.stock.get(p.id);
    if (!dansEtat(l, p.apres, false)) continue;
    await base.stock.put(p.avant);
    n += 1;
  }
  return n;
}

/** L'inverse : reprend, pour ce midi, les lots que « pas ce midi » avait rendus. */
async function reprendreLesPris(base: Base, lots: LotPris[]): Promise<void> {
  for (const p of lots) {
    const l = await base.stock.get(p.id);
    if (!l || !dansEtat(l, p.avant, p.avant.midiLe != null)) continue;
    if (p.apres === null) await base.stock.delete(p.id);
    else {
      const { midiLe: _m, midi: _p, ...reste } = l;
      await base.stock.put({ ...reste, band: p.apres.band, qty: p.apres.qty, maj: p.apres.maj });
    }
  }
}

/** Les lots nommés par les repas, à partir de `depuis` — pour `couvertureDesMidis`. */
async function lotsNommes(base: Base, depuis: string): Promise<LotsNommes> {
  const poses = (await base.creneaux.where("jour").aboveOrEqual(depuis).toArray()).filter((c) => c.lot && joue(c.plat));
  return {
    midis: new Map(poses.filter((c) => c.repas === "dejeuner" && c.plat === RESTE_DE_LA_VEILLE).map((c) => [c.jour, c.lot!])),
    gardes: poses.map((c) => ({ ref: c.lot!.ref, jour: c.jour })),
  };
}

/** En deçà, le midi est couvert : un quart de part, c'est une tartine. */
const PARTS_MIN = 0.25;

/** L'heure du déjeuner, ce jour-là. */
const aMidi = (jour: string): number => {
  const [a, m, j] = jour.split("-").map(Number) as [number, number, number];
  return new Date(a, m - 1, j, 0, heureDe("dejeuner")).getTime();
};

/**
 * La ration du midi sans reste, telle que le journal la garde.
 *
 * T236 — À L'HEURE DU DÉJEUNER, PAS À CELLE OÙ L'APP S'OUVRE. Le rejeu range les
 * gestes d'un jour par `maj` : datée de l'ouverture, l'omelette de midi mangeait
 * les œufs rentrés, ou comptés, entre le repas et l'ouverture.
 */
export const rationDuMidi = (ration: Plat, jour: string, parts: number): EvtCuisine => ({
  sorte: "cuisine",
  repas: "dejeuner",
  plat: ration.id,
  parts,
  jour,
  saisi: jour,
  maj: aMidi(jour),
  routine: true,
});

const veille = (iso: string): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * La ration du midi sans reste, si ce midi-là en compte une. Rend vrai si elle
 * s'est écrite. Appelée dans une transaction qui tient `creneaux` et
 * `evenements`.
 *
 * UN PLAT POSÉ SUR LE MIDI ET PAS NOTÉ, ON NE SAIT PAS : il a pu se cuisiner
 * sans le dire. Le report le reproposera. Sauté : personne n'a mangé à la
 * maison. Le reste de la veille, lui, est un midi prévu (`prevus`) : s'il ne
 * couvrait pas tout, l'omelette complète.
 */
async function ajouterLaRation(base: Base, ration: Plat, j: string, parts: number): Promise<boolean> {
  if (parts < PARTS_MIN) return false;
  const pose = (await base.creneaux.get(cleCreneau(j, "dejeuner")))?.plat ?? null;
  if (pose === SAUTE || (joue(pose) && pose !== RESTE_DE_LA_VEILLE)) return false;
  await base.evenements.add(rationDuMidi(ration, j, parts) as never);
  return true;
}

/** Retire du dépôt ce que les routines ont pris depuis le dernier passage,
 *  jusqu'à aujourd'hui inclus. Rend le nombre de lots touchés. */
export async function consommerLesRoutines(base: Base, catalogue: Catalogue, aujourdhui = new Date()): Promise<number> {
  const r = catalogue.creneaux.routines;
  if (!r) return 0;
  const jour = jourISO(aujourdhui);
  return base.transaction("rw", [base.stock, base.reglages, base.evenements, base.creneaux], async () => {
    // T146 — les midis prévus au dîner de la veille, lus AVANT que
    // `midisPasses` n'efface leur marque : ceux-là ne prennent rien au frigo.
    // T155 — avec leurs parts : un midi prévu plus petit prend le reste au frigo.
    const prevus = new Map<string, number>();
    for (const l of await base.stock.toArray())
      if (l.midiLe) prevus.set(l.midiLe, (prevus.get(l.midiLe) ?? 0) + (l.midi ?? bandRepas(l.band)));
    // T144 — LES MIDIS PASSÉS d'abord, à chaque ouverture : un lot mis de côté
    // pour un déjeuner mangé perd ses parts (`midisPasses`). Idempotent, la
    // marque `midiLe` part avec.
    let n = 0;
    const maj0 = Date.now();
    // T206 — « PAS CE MIDI », DIT AVANT LE DÉJEUNER : personne n'a mangé à la
    // maison. Ni la part mise de côté, ni le reste du frigo, ni l'omelette.
    const dehors = new Map<string, boolean>();
    const estDehors = async (j: string): Promise<boolean> => {
      if (!dehors.has(j)) dehors.set(j, (await base.reglages.get(clePasCeMidi(j)))?.valeur != null);
      return dehors.get(j)!;
    };
    const avant = new Map((await base.stock.toArray()).map((l) => [l.id, l]));
    // T228 — ce que ce passage prend, retenu par jour de midi.
    const pris = new Map<string, LotPris[]>();
    // T206 — les jours dont la ration s'est écrite : leur pain se prend après
    // les routines, qui touchent le même lot (le petit-déjeuner).
    const rationsEcrites: string[] = [];
    const retient = (j: string, l: LotPris) => pris.set(j, [...(pris.get(j) ?? []), l]);
    for (const p of midisPasses([...avant.values()], aujourdhui)) {
      n += 1;
      // La part prévue d'un midi pris dehors reste dans sa boîte : elle perd
      // sa marque, pas ses parts.
      const lot = avant.get(p.id);
      const garde = await estDehors(lot?.midiLe ?? "");
      if (lot?.midiLe && !garde) retient(lot.midiLe, { id: p.id, avant: lot, apres: p.band === null ? null : { band: p.band, qty: null, maj: maj0 } });
      if (p.band === null && !garde) await base.stock.delete(p.id);
      else
        await base.stock.update(p.id, (l) => {
          if (!garde) {
            l.band = p.band!;
            l.qty = null;
          }
          l.maj = maj0;
          delete l.midiLe;
          delete l.midi;
        });
    }
    // T146 — LES MIDIS SANS GESTE : le plus ancien reste du frigo perd les
    // parts du midi, chaque jour dont le déjeuner est passé (`midisDuFrigo`).
    const dernier = dernierMidiPasse(aujourdhui);
    const faitsMidi = (await base.reglages.get(CLE_MIDIS))?.valeur;
    const depuisMidi = typeof faitsMidi === "string" && faitsMidi >= veille(r.depuis) ? faitsMidi : veille(r.depuis);
    if (depuisMidi < dernier) {
      const jours = joursDe(depuisMidi, dernier).slice(1);
      const evts = await base.evenements.where("jour").between(jours[0]!, dernier, true, true).toArray();
      const auMidi = evts.flatMap((e) => (e.sorte === "cuisine" && e.repas === "dejeuner" ? [e] : []));
      const cuits = new Set(auMidi.filter((e) => !e.horsCreneau && !e.routine).map((e) => e.jour));
      // T229 — un midi « On mange ça » est mangé : il ne prend rien au frigo.
      for (const e of evts) if (e.sorte === "sansRecette" && e.repas === "dejeuner") cuits.add(e.jour);
      // Un midi dehors ne prend rien au frigo : il compte comme cuisiné ailleurs.
      for (const j of jours) if (await estDehors(j)) cuits.add(j);
      const majM = Date.now();
      const avantMidis = await base.stock.toArray();
      const nommes = await lotsNommes(base, jours[0]!);
      const { prises, sansReste } = couvertureDesMidis(catalogue, avantMidis, jours, cuits, prevus, nommes);
      for (const p of prises) {
        n += 1;
        if (p.band === null) await base.stock.delete(p.id);
        else await base.stock.update(p.id, { band: p.band, qty: null, maj: majM });
      }
      // T228 — jour par jour, ce que chaque midi a pris : la couverture
      // cumulée, dont on garde la différence d'un jour au suivant.
      let prec = new Map(avantMidis.map((l) => [l.id!, { band: l.band as string | null, qty: l.qty, maj: l.maj }]));
      for (let k = 1; k <= jours.length; k++) {
        const suite = new Map(prec);
        for (const p of couvertureDesMidis(catalogue, avantMidis, jours.slice(0, k), cuits, prevus, nommes).prises)
          suite.set(p.id, { band: p.band, qty: null, maj: majM });
        for (const [id, e] of suite) {
          const d = prec.get(id)!;
          if (e.band === d.band) continue;
          retient(jours[k - 1]!, {
            id,
            avant: { ...avantMidis.find((l) => l.id === id)!, band: d.band!, qty: d.qty, maj: d.maj },
            apres: e.band === null ? null : { band: e.band, qty: null, maj: majM },
          });
        }
        prec = suite;
      }
      // T206 — LE MIDI SANS RESTE : ce que ni un reste, ni un midi prévu, ni
      // une cuisson n'ont couvert, le foyer l'a mangé en omelette. Écrit ICI,
      // dans la transaction qui avance `CLE_MIDIS` et retire les restes : deux
      // onglets ne comptent pas deux omelettes, une reprise ne la recompte pas.
      const msr = catalogue.creneaux.midiSansReste;
      const ration = msr ? catalogue.plats.find((p) => p.id === msr.recette) : undefined;
      if (msr && ration) {
        // Une cuisson du midi gagne toujours, hors créneau comprise ; une
        // ration déjà là ne se double pas.
        const occupes = new Set([...auMidi.map((e) => e.jour), ...evts.flatMap((e) => (e.sorte === "sansRecette" && e.repas === "dejeuner" ? [e.jour] : []))]);
        // Un midi dehors n'est pas dans `sansReste` : il est parmi les `cuits`.
        // « Remettre », plus tard, le recompte en entier (`remettreLeMidi`).
        for (const [j, parts] of sansReste)
          if (j >= msr.depuis && !occupes.has(j) && (await ajouterLaRation(base, ration, j, parts))) {
            n += 1;
            rationsEcrites.push(j);
          }
      }
      await base.reglages.put({ cle: CLE_MIDIS, valeur: dernier, maj: majM });
    }
    for (const [j, lots] of pris) await retenir(base, j, lots, maj0);
    const fait = (await base.reglages.get(CLE_ROUTINES))?.valeur;
    const depuis = typeof fait === "string" && fait >= veille(r.depuis) ? fait : veille(r.depuis);
    if (depuis < jour) {
      const jours = joursDe(depuis, jour).slice(1);
      const lots = await base.stock.toArray();
      const prises = prisesDesRoutines(r.liste, lots, jours);
      const maj = Date.now();
      for (const p of prises)
        if (p.band === null) await base.stock.delete(p.id);
        else await base.stock.update(p.id, { band: p.band, maj });
      await base.reglages.put({ cle: CLE_ROUTINES, valeur: jour, maj });
      n += prises.length;
    }
    // T206 — le pain des tartines, une part par ration écrite, après le pain
    // du matin : l'état retenu est celui que le lot a gardé.
    for (const j of rationsEcrites) {
      const pain = await prendreLePain(base, catalogue, j, Date.now());
      n += pain.length;
      await retenirEnPlus(base, j, pain, Date.now());
    }
    return n;
  });
}

/**
 * Les routines du jour, UNE FOIS PAR JOUR ET PAR ONGLET — T146.
 *
 * L'ONGLET RESTE OUVERT PLUSIEURS JOURS. `useAmorce` ne tourne qu'au
 * démarrage : l'année simulée (run 9) n'a jamais rechargé la page, et le pain
 * de la fournée du 17/10 restait « 6 matins » le 2 novembre — le pain ne
 * passait jamais sous `SEUIL_PAIN`, et la fournée de pain n'était plus
 * proposée (316 matins sans pain). Le report des posés roule déjà au
 * changement de jour (`useReport`) ; les routines passent avec lui.
 *
 * La promesse est gardée par jour : deux écrans montés le même jour ne
 * lancent qu'une transaction — qui, de toute façon, ne retire rien deux fois.
 */
const DU_JOUR = new Map<string, Promise<number>>();

export function routinesDuJour(base: Base, catalogue: Catalogue, maintenant = new Date()): Promise<number> {
  // Avant et après le déjeuner : le midi passé libère ses boîtes avant la
  // carte de 15 h (`dernierMidiPasse`).
  const cle = `${base.name}|${dernierMidiPasse(maintenant)}|${jourISO(maintenant)}`;
  let p = DU_JOUR.get(cle);
  if (!p) {
    p = consommerLesRoutines(base, catalogue, maintenant).catch(() => 0);
    DU_JOUR.set(cle, p);
  }
  return p;
}

/**
 * « Pas ce midi » — T206. On a mangé dehors, chez les grands-parents, ou rien
 * de ce que l'app croit : la ration du midi sans reste ne se compte pas.
 *
 * AVANT LE DÉJEUNER, un réglage suffit, et il vaut pour tout le midi :
 * `consommerLesRoutines` le lit, et ce midi-là ne prend ni la part mise de
 * côté, ni le reste du frigo (T146), ni l'omelette. C'est l'accident que
 * l'année simulée appelait « midi dehors » : les restes restaient au frigo,
 * l'app les comptait mangés.
 *
 * APRÈS, l'omelette est déjà écrite — elle s'efface dans la même transaction,
 * et le réglage garde ses parts pour « remettre ». Le rejeu repart du journal :
 * les œufs reviennent d'eux-mêmes. Le reste du frigo pris ce midi-là, lui, ne
 * revient pas : le cockpit n'offre le geste sur un reste qu'avant le déjeuner.
 */
export async function pasCeMidi(base: Base, catalogue: Catalogue, jour: string): Promise<void> {
  const recette = catalogue.creneaux.midiSansReste?.recette ?? null;
  await base.transaction("rw", base.evenements, base.reglages, base.stock, async () => {
    // Déjà dit (un second toucher, un second onglet) : ses parts sont gardées,
    // et les lots rendus ne se rendent pas deux fois.
    if (await base.reglages.get(clePasCeMidi(jour))) return;
    const comptes = await base.evenements
      .where("jour")
      .equals(jour)
      .filter((e) => e.sorte === "cuisine" && e.plat === recette && !!e.routine)
      .toArray();
    const parts = comptes.reduce((s, e) => s + (e.sorte === "cuisine" ? e.parts : 0), 0);
    await base.evenements.bulkDelete(comptes.map((e) => e.id));
    // T228 — APRÈS LE DÉJEUNER, le midi avait pris des lots : ils reviennent.
    // `rendu` dit à « remettre » qu'il faut les reprendre ; sans lot retenu
    // (midi compté avant T228), rien de tel, l'omelette seule s'efface.
    const lots = await lesPris(base, jour);
    const rendu = lots.length > 0;
    if (rendu) await rendreLesPris(base, lots);
    await base.reglages.put({
      cle: clePasCeMidi(jour),
      valeur: rendu ? { ...(parts > 0 ? { parts } : {}), rendu: true } : parts > 0 ? { parts } : true,
      maj: Date.now(),
    });
  });
}

/**
 * Annule « pas ce midi ».
 *
 * TROIS CAS. Le midi n'est pas encore passé : le réglage tombe, et le
 * démarrage d'après le comptera comme les autres. Il est passé et « pas ce
 * midi » avait été dit APRÈS (le réglage porte les parts de l'omelette
 * effacée) : elle revient, telle quelle. Il est passé et il avait été dit
 * AVANT : ce midi n'a rien pris — on le compte maintenant, en entier, sur le
 * frigo tel qu'il est (le reste, puis l'omelette pour ce qu'il ne couvre pas).
 */
export async function remettreLeMidi(base: Base, catalogue: Catalogue, jour: string): Promise<void> {
  const msr = catalogue.creneaux.midiSansReste;
  const ration = msr ? catalogue.plats.find((p) => p.id === msr.recette) : undefined;
  await base.transaction("rw", [base.evenements, base.reglages, base.stock, base.creneaux], async () => {
    const r = (await base.reglages.get(clePasCeMidi(jour)))?.valeur as { parts?: number; rendu?: true } | true | undefined;
    await base.reglages.delete(clePasCeMidi(jour));
    const parts = typeof r === "object" ? r.parts : undefined;
    // T228 — dit après le déjeuner : les mêmes lots, ceux qui sont encore dans
    // l'état rendu, puis l'omelette éventuelle. Rien n'est pris deux fois.
    if (typeof r === "object" && r.rendu) await reprendreLesPris(base, await lesPris(base, jour));
    const traite = (await base.reglages.get(CLE_MIDIS))?.valeur;
    if (!parts) {
      // Avant `routines.depuis`, les midis ne prennent rien au frigo (revue
      // Codex) : rien à recompter.
      const depuis = catalogue.creneaux.routines?.depuis;
      if (r !== true || typeof traite !== "string" || traite < jour || !depuis || jour < depuis) return;
      const evts = await base.evenements.where("jour").equals(jour).toArray();
      const auMidi = evts.filter((e) => (e.sorte === "cuisine" || e.sorte === "sansRecette") && e.repas === "dejeuner");
      if (auMidi.length) return;
      const maj = Date.now();
      const lots = await base.stock.toArray();
      const { prises, sansReste } = couvertureDesMidis(catalogue, lots, [jour], new Set(), new Map(), await lotsNommes(base, jour));
      for (const p of prises)
        if (p.band === null) await base.stock.delete(p.id);
        else await base.stock.update(p.id, { band: p.band, qty: null, maj });
      await retenir(
        base,
        jour,
        prises.map((p) => ({
          id: p.id,
          avant: lots.find((l) => l.id === p.id)!,
          apres: p.band === null ? null : { band: p.band, qty: null, maj },
        })),
        maj,
      );
      const reste = sansReste.get(jour);
      if (ration && msr && jour >= msr.depuis && reste != null && (await ajouterLaRation(base, ration, jour, reste)))
        await retenirEnPlus(base, jour, await prendreLePain(base, catalogue, jour, maj), maj);
      return;
    }
    if (!ration) return;
    // Jamais deux : un second onglet, ou un double tap, trouve la ration là.
    const deja = await base.evenements
      .where("jour")
      .equals(jour)
      .filter((e) => e.sorte === "cuisine" && e.plat === ration.id)
      .count();
    if (!deja) await base.evenements.add(rationDuMidi(ration, jour, parts) as never);
  });
}

/** Ce que le cockpit dit du midi sans reste d'aujourd'hui. `undefined` tant
 *  que la base n'a pas répondu. */
export interface MidiCompte {
  /** Les parts comptées en omelette ce jour-là, ou `null` si rien n'est écrit. */
  parts: number | null;
  /** « Pas ce midi » a été touché. */
  pasCeMidi: boolean;
  /** Ce midi est déjà compté (`CLE_MIDIS`). */
  traite: boolean;
  /** T228 — les types des lots que le midi a pris au frigo (le plus ancien
   *  d'abord), tant qu'il compte ; vide si rien n'est retenu. */
  pris: string[];
}

export function useMidiCompte(catalogue: Catalogue | null, jour: string): MidiCompte | undefined {
  const recette = catalogue?.creneaux.midiSansReste?.recette ?? null;
  return useLiveQuery(async () => {
    const r = await baseDeLApp.reglages.get(clePasCeMidi(jour));
    const fait = (await baseDeLApp.reglages.get(CLE_MIDIS))?.valeur;
    const traite = typeof fait === "string" && fait >= jour;
    const lots = r ? [] : await lesPris(baseDeLApp, jour);
    // Le pain de la ration n'est pas un reste du frigo.
    const pris = [...new Set(lots.filter((p) => !p.ration).map((p) => p.avant.type))];
    if (!recette) return { parts: null, pasCeMidi: r?.valeur != null, traite, pris };
    const evts = await baseDeLApp.evenements.where("jour").equals(jour).toArray();
    const comptes = evts.flatMap((e) => (e.sorte === "cuisine" && e.plat === recette && e.routine ? [e.parts] : []));
    return { parts: comptes.length ? comptes.reduce((a, b) => a + b, 0) : null, pasCeMidi: r?.valeur != null, traite, pris };
  }, [recette, jour]);
}
