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
import { base as baseDeLApp, cleCreneau, jourISO, type Base } from "./schema";
import {
  couvertureDesMidis,
  dernierMidiPasse,
  joursDe,
  midisPasses,
  prisesDesRoutines,
  RESTE_DE_LA_VEILLE,
} from "../model/repas";
import { bandRepas } from "../model/depot";
import { joue, SAUTE } from "../model/jeu";
import type { EvtCuisine } from "../model/journal";
import type { Catalogue, Plat } from "../model/types";

export const CLE_ROUTINES = "routines|fait";
/** T146 — le dernier midi dont `midisDuFrigo` a pris sa part. */
export const CLE_MIDIS = "routines|midis";

/** T206 — « pas ce midi » : la ration du midi sans reste ne se compte pas ce
 *  jour-là. La valeur garde les parts qu'elle avait retirées, pour « remettre ». */
export const clePasCeMidi = (jour: string): string => `midi|sans-reste|${jour}`;

/** En deçà, le midi est couvert : un quart de part, c'est une tartine. */
const PARTS_MIN = 0.25;

/** La ration du midi sans reste, telle que le journal la garde. */
export const rationDuMidi = (ration: Plat, jour: string, parts: number, maj: number): EvtCuisine => ({
  sorte: "cuisine",
  repas: "dejeuner",
  plat: ration.id,
  parts,
  jour,
  saisi: jour,
  maj,
  routine: true,
});

const veille = (iso: string): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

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
    for (const p of midisPasses(await base.stock.toArray(), aujourdhui)) {
      n += 1;
      if (p.band === null) await base.stock.delete(p.id);
      else
        await base.stock.update(p.id, (l) => {
          l.band = p.band!;
          l.qty = null;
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
      const majM = Date.now();
      const { prises, sansReste } = couvertureDesMidis(catalogue, await base.stock.toArray(), jours, cuits, prevus);
      for (const p of prises) {
        n += 1;
        if (p.band === null) await base.stock.delete(p.id);
        else await base.stock.update(p.id, { band: p.band, qty: null, maj: majM });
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
        const occupes = new Set(auMidi.map((e) => e.jour));
        for (const [j, parts] of sansReste) {
          if (j < msr.depuis || parts < PARTS_MIN || occupes.has(j)) continue;
          // « Pas ce midi », dit avant le déjeuner : rien ne se compte, mais le
          // réglage garde les parts qu'on aurait comptées — « remettre », plus
          // tard, les retrouve (revue Codex : sans elles, le jour était passé
          // et la ration ne revenait jamais).
          const pas = await base.reglages.get(clePasCeMidi(j));
          if (pas?.valeur != null) {
            if (pas.valeur === true) await base.reglages.put({ cle: clePasCeMidi(j), valeur: { parts }, maj: majM });
            continue;
          }
          // UN PLAT POSÉ SUR LE MIDI ET PAS NOTÉ, ON NE SAIT PAS : il a pu se
          // cuisiner sans le dire. Le report le reproposera. Sauté : personne
          // n'a mangé à la maison. Le reste de la veille, lui, est un midi
          // prévu (`prevus`) : s'il ne couvrait pas tout, l'omelette complète.
          const pose = (await base.creneaux.get(cleCreneau(j, "dejeuner")))?.plat ?? null;
          if (pose === SAUTE || (joue(pose) && pose !== RESTE_DE_LA_VEILLE)) continue;
          await base.evenements.add(rationDuMidi(ration, j, parts, majM) as never);
          n += 1;
        }
      }
      await base.reglages.put({ cle: CLE_MIDIS, valeur: dernier, maj: majM });
    }
    const fait = (await base.reglages.get(CLE_ROUTINES))?.valeur;
    const depuis = typeof fait === "string" && fait >= veille(r.depuis) ? fait : veille(r.depuis);
    if (depuis >= jour) return n;
    const jours = joursDe(depuis, jour).slice(1);
    const lots = await base.stock.toArray();
    const prises = prisesDesRoutines(r.liste, lots, jours);
    const maj = Date.now();
    for (const p of prises)
      if (p.band === null) await base.stock.delete(p.id);
      else await base.stock.update(p.id, { band: p.band, maj });
    await base.reglages.put({ cle: CLE_ROUTINES, valeur: jour, maj });
    return n + prises.length;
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
 * AVANT LE DÉJEUNER, un réglage suffit : `consommerLesRoutines` le lira. APRÈS,
 * l'événement est déjà écrit — il s'efface dans la même transaction, et le
 * réglage garde ses parts pour « remettre ». Le rejeu repart du journal : les
 * œufs reviennent d'eux-mêmes. Le reste du frigo pris ce midi-là (T146), lui,
 * ne revient pas : c'est un autre geste, et il était déjà là avant.
 */
export async function pasCeMidi(base: Base, catalogue: Catalogue, jour: string): Promise<void> {
  const recette = catalogue.creneaux.midiSansReste?.recette;
  if (!recette) return;
  await base.transaction("rw", base.evenements, base.reglages, async () => {
    const comptes = await base.evenements
      .where("jour")
      .equals(jour)
      .filter((e) => e.sorte === "cuisine" && e.plat === recette && !!e.routine)
      .toArray();
    const parts = comptes.reduce((s, e) => s + (e.sorte === "cuisine" ? e.parts : 0), 0);
    await base.evenements.bulkDelete(comptes.map((e) => e.id));
    await base.reglages.put({ cle: clePasCeMidi(jour), valeur: parts > 0 ? { parts } : true, maj: Date.now() });
  });
}

/** Annule « pas ce midi » : avant le déjeuner, le réglage tombe ; après, la
 *  ration revient avec les parts qu'elle avait. */
export async function remettreLeMidi(base: Base, catalogue: Catalogue, jour: string): Promise<void> {
  const msr = catalogue.creneaux.midiSansReste;
  const ration = msr ? catalogue.plats.find((p) => p.id === msr.recette) : undefined;
  await base.transaction("rw", base.evenements, base.reglages, async () => {
    const r = (await base.reglages.get(clePasCeMidi(jour)))?.valeur as { parts?: number } | true | undefined;
    await base.reglages.delete(clePasCeMidi(jour));
    const parts = typeof r === "object" ? r.parts : undefined;
    if (!ration || !parts) return;
    // Jamais deux : un second onglet, ou un double tap, trouve la ration là.
    const deja = await base.evenements
      .where("jour")
      .equals(jour)
      .filter((e) => e.sorte === "cuisine" && e.plat === ration.id)
      .count();
    if (!deja) await base.evenements.add(rationDuMidi(ration, jour, parts, Date.now()) as never);
  });
}

/** Ce que le cockpit dit du midi sans reste d'aujourd'hui. `undefined` tant
 *  que la base n'a pas répondu. */
export interface MidiCompte {
  /** Les parts comptées en omelette ce jour-là, ou `null` si rien n'est écrit. */
  parts: number | null;
  /** « Pas ce midi » a été touché. */
  pasCeMidi: boolean;
}

export function useMidiCompte(catalogue: Catalogue | null, jour: string): MidiCompte | undefined {
  const recette = catalogue?.creneaux.midiSansReste?.recette ?? null;
  return useLiveQuery(async () => {
    if (!recette) return { parts: null, pasCeMidi: false };
    const evts = await baseDeLApp.evenements.where("jour").equals(jour).toArray();
    const comptes = evts.flatMap((e) => (e.sorte === "cuisine" && e.plat === recette && e.routine ? [e.parts] : []));
    const r = await baseDeLApp.reglages.get(clePasCeMidi(jour));
    return { parts: comptes.length ? comptes.reduce((a, b) => a + b, 0) : null, pasCeMidi: r?.valeur != null };
  }, [recette, jour]);
}
