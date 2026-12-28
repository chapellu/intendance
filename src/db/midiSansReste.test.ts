// LE MIDI SANS RESTE — T206.
//
// L'année simulée (T204) l'a compté dans le monde parfait déjà : une quinzaine
// de midis par trimestre, le frigo vide, le foyer fait une omelette et ne le
// dit pas ; l'app croyait quatre boîtes d'œufs quand il en restait deux. Ces
// tests tiennent ce que l'app en fait : compter la ration une fois, pour les
// seules parts que rien n'a couvertes, laisser gagner une cuisson, et rendre
// « pas ce midi » réversible.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { lireCatalogue } from "../model/catalogue";
import { contexte, rejouer, type EvtCuisine } from "../model/journal";
import { unitesReelles } from "../model/plancherGardeManger";
import { couvertureDesMidis, partsDuMidi } from "../model/repas";
import type { Catalogue } from "../model/types";
import { SAUTE } from "../model/jeu";
import { dejaCuisine, journaliserCuisson, journaliserEntree, lireJournal } from "./journal";
import { CLE_MIDIS, clePasCeMidi, consommerLesRoutines, pasCeMidi, remettreLeMidi } from "./routines";
import { Base, cleCreneau, type LotStock } from "./schema";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const RATION = catalogue.creneaux.midiSansReste!.recette;
const PARTS = partsDuMidi(catalogue.foyer);
/** Lundi 28 décembre : après `midi_sans_reste.depuis`. */
const LUNDI = "2026-12-28";
const avant = new Date(2026, 11, 28, 11, 0);
const apres = new Date(2026, 11, 28, 15, 0);

let base: Base;
let n = 0;
beforeEach(async () => {
  base = new Base(`midi-${++n}`);
  await base.open();
  // Les midis d'avant sont réglés : on ne regarde que lundi.
  await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-27", maj: 1 });
});
afterEach(async () => {
  await base.delete();
});

const rations = async (): Promise<EvtCuisine[]> =>
  (await base.evenements.toArray()).flatMap((e) => (e.sorte === "cuisine" && e.plat === RATION ? [e] : []));
const reste = (band: string): LotStock =>
  ({ type: "goulasch-boeuf", kind: "reste-plat", location: "frigo", espace: "frigo", band, qty: null, unite: null, born: "2026-12-27", origine: null, maj: 1 }) as LotStock;
const sec = catalogue.plats.find((p) => p.role === "plat" && p.creneaux.includes("dejeuner") && p.emits.length === 0 && p.accepts.length === 0)!;

describe("T206 — la couverture des midis, jour par jour", () => {
  test("rien au frigo : tout le midi est sans reste", () => {
    expect(couvertureDesMidis(catalogue, [], [LUNDI], new Set(), new Set()).sansReste.get(LUNDI)).toBe(PARTS);
  });
  test("un reste de deux parts : seule la part qui manque", () => {
    const c = couvertureDesMidis(catalogue, [{ id: 1, ...reste("2-repas") }], [LUNDI], new Set(), new Set());
    expect(c.sansReste.get(LUNDI)).toBeCloseTo(PARTS - 2);
    expect(c.prises).toEqual([{ id: 1, band: null }]);
  });
  test("un midi cuisiné, ou prévu en entier, n'y est pas", () => {
    expect(couvertureDesMidis(catalogue, [], [LUNDI], new Set([LUNDI]), new Set()).sansReste.has(LUNDI)).toBe(false);
    expect(couvertureDesMidis(catalogue, [], [LUNDI], new Set(), new Set([LUNDI])).sansReste.has(LUNDI)).toBe(false);
  });
});

describe("T206 — la ration se compte après le déjeuner, une fois", () => {
  test("frigo vide, rien de cuisiné : rien à 11 h, la ration à 15 h, et une seule", async () => {
    await consommerLesRoutines(base, catalogue, avant);
    expect(await rations()).toEqual([]);
    await consommerLesRoutines(base, catalogue, apres);
    await consommerLesRoutines(base, catalogue, apres);
    const r = await rations();
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ jour: LUNDI, repas: "dejeuner", parts: PARTS, routine: true });
    // Elle ne marque pas le créneau : un midi cuisiné tard se note encore.
    expect(await dejaCuisine(base, LUNDI, "dejeuner")).toBe(false);
  });

  test("les œufs descendent au rejeu", async () => {
    const oeufs = async () =>
      unitesReelles(rejouer(catalogue, await lireJournal(base), contexte(catalogue), LUNDI).parIngredient.get("oeufs") ?? null);
    // Deux boîtes de six, rentrées dimanche.
    await journaliserEntree(
      base,
      [{ ingredient: "oeufs", unites: 2, parUnite: { amount: 6, unit: "pièce" }, zone: null, etat: "frais" }],
      new Date(2026, 11, 27, 18, 0),
    );
    const avantOeufs = await oeufs();
    expect(avantOeufs).toBeGreaterThan(0);
    await consommerLesRoutines(base, catalogue, apres);
    // Quatre œufs sur douze, pas une boîte entamée qu'on ne sait plus compter.
    expect(await oeufs()).toBeCloseTo(avantOeufs - 4 / 6);
  });

  // T236 — la ration portait l'heure d'ouverture de l'app, et passait après.
  test.each([
    ["rentrés avant le déjeuner, elle en prend", 11, 1 - 4 / 6],
    ["rentrés après le déjeuner, l'app rouverte plus tard : elle n'y touche pas", 14, 1],
  ])("les œufs %s", async (_, heure, attendu) => {
    const id = await journaliserEntree(
      base,
      [{ ingredient: "oeufs", unites: 1, parUnite: { amount: 6, unit: "pièce" }, zone: null, etat: "frais" }],
      new Date(2026, 11, 28, heure),
    );
    await base.evenements.update(id, { maj: new Date(2026, 11, 28, heure).getTime() });
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toHaveLength(1);
    const e = rejouer(catalogue, await lireJournal(base), contexte(catalogue), LUNDI).parIngredient.get("oeufs");
    expect(unitesReelles(e ?? null)).toBeCloseTo(attendu);
  });

  test("un reste de deux parts : l'omelette ne compte que la part qui manque", async () => {
    await base.stock.add(reste("2-repas"));
    await consommerLesRoutines(base, catalogue, apres);
    expect((await rations())[0]?.parts).toBeCloseTo(PARTS - 2);
  });

  test("un reste qui couvre tout : pas d'omelette", async () => {
    await base.stock.add(reste("4-repas"));
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
  });

  test("rien avant `depuis` : une base neuve ne rejoue pas des mois d'omelettes", async () => {
    await base.reglages.delete(CLE_MIDIS);
    await consommerLesRoutines(base, catalogue, apres);
    const jours = (await rations()).map((e) => e.jour).sort();
    expect(jours[0]).toBe(catalogue.creneaux.midiSansReste!.depuis);
    expect(jours.at(-1)).toBe(LUNDI);
  });
});

describe("T206 — une cuisson du midi gagne toujours", () => {
  test("cuisiné, même hors créneau : pas de ration", async () => {
    await journaliserCuisson(base, { jour: LUNDI, repas: "dejeuner", plat: sec, parts: 3, foyer: catalogue.foyer, horsCreneau: true });
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
  });

  test("noté tard, après la ration : la cuisson l'efface", async () => {
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toHaveLength(1);
    await journaliserCuisson(base, { jour: LUNDI, repas: "dejeuner", plat: sec, parts: 3, foyer: catalogue.foyer });
    expect(await rations()).toEqual([]);
  });

  test("un plat posé et pas noté, ou un midi sauté : on ne sait pas, rien ne se compte", async () => {
    await base.creneaux.put({ cle: cleCreneau(LUNDI, "dejeuner"), jour: LUNDI, repas: "dejeuner", plat: sec.id, parts: null, maj: 1 });
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
    await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-27", maj: 1 });
    await base.creneaux.put({ cle: cleCreneau(LUNDI, "dejeuner"), jour: LUNDI, repas: "dejeuner", plat: SAUTE, parts: null, maj: 1 });
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
  });
});

describe("T206 — « pas ce midi », et le remettre", () => {
  test("avant le déjeuner : rien ne se compte — et « remettre », l'après-midi, la retrouve", async () => {
    await pasCeMidi(base, catalogue, LUNDI);
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
    // Le jour est passé (`CLE_MIDIS`) : sans les parts gardées, rien ne
    // reviendrait (revue Codex).
    await remettreLeMidi(base, catalogue, LUNDI);
    expect((await rations()).map((e) => e.parts)).toEqual([PARTS]);
  });

  test("« remettre » deux fois ne fait pas deux omelettes", async () => {
    await consommerLesRoutines(base, catalogue, apres);
    await pasCeMidi(base, catalogue, LUNDI);
    await Promise.all([remettreLeMidi(base, catalogue, LUNDI), remettreLeMidi(base, catalogue, LUNDI)]);
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await rations()).toHaveLength(1);
  });

  test("après : la ration s'efface, garde ses parts, et revient", async () => {
    await consommerLesRoutines(base, catalogue, apres);
    await pasCeMidi(base, catalogue, LUNDI);
    expect(await rations()).toEqual([]);
    expect((await base.reglages.get(clePasCeMidi(LUNDI)))?.valeur).toEqual({ parts: PARTS });
    // Rouvrir l'app ne la recompte pas.
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
    await remettreLeMidi(base, catalogue, LUNDI);
    expect((await rations()).map((e) => e.parts)).toEqual([PARTS]);
    expect(await base.reglages.get(clePasCeMidi(LUNDI))).toBeUndefined();
  });
  // L'ACCIDENT « MIDI DEHORS » DE L'ANNÉE SIMULÉE (T204) : les restes restaient
  // au frigo, l'app les comptait mangés.
  test("dit avant le déjeuner, il vaut pour tout le midi : le reste du frigo reste", async () => {
    const id = (await base.stock.add(reste("2-repas"))) as number;
    await pasCeMidi(base, catalogue, LUNDI);
    await consommerLesRoutines(base, catalogue, apres);
    expect(await base.stock.get(id)).toMatchObject({ band: "2-repas" });
    expect(await rations()).toEqual([]);
  });

  test("la part mise de côté pour ce midi reste dans sa boîte, sans sa marque", async () => {
    const id = (await base.stock.add({ ...reste("4-repas"), midiLe: LUNDI, midi: PARTS })) as number;
    await pasCeMidi(base, catalogue, LUNDI);
    await consommerLesRoutines(base, catalogue, apres);
    const l = (await base.stock.get(id))!;
    expect(l.band).toBe("4-repas");
    expect(l.midiLe).toBeUndefined();
  });

  test("« remettre » un midi exclu, après coup : le reste, puis l'omelette pour ce qu'il ne couvre pas", async () => {
    const id = (await base.stock.add(reste("2-repas"))) as number;
    await pasCeMidi(base, catalogue, LUNDI);
    await consommerLesRoutines(base, catalogue, apres);
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await base.stock.get(id)).toBeUndefined();
    expect((await rations()).map((e) => e.parts)).toEqual([expect.closeTo(PARTS - 2, 5)]);
    // Et une seconde fois ne reprend rien.
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await rations()).toHaveLength(1);
  });

  test("« remettre » un jour d'avant les routines ne prend rien au frigo (revue Codex)", async () => {
    const tot = catalogue.creneaux.routines!.depuis;
    const jour = new Date(Date.parse(`${tot}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const veille = new Date(Date.parse(`${jour}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    const id = (await base.stock.add({ ...reste("2-repas"), born: veille })) as number;
    await base.reglages.put({ cle: clePasCeMidi(jour), valeur: true, maj: 1 });
    await remettreLeMidi(base, catalogue, jour);
    expect(await base.stock.get(id)).toMatchObject({ band: "2-repas" });
    expect(await base.reglages.get(clePasCeMidi(jour))).toBeUndefined();
  });
});

describe("T228 — « pas ce midi », dit après le déjeuner, rend le reste au frigo", () => {
  const lots = async () => (await base.stock.toArray()).map(({ id, band, qty, midiLe, midi, maj }) => ({ id, band, qty, midiLe, midi, maj }));

  // Six parts au frigo : le midi en prend PARTS, il en reste.
  const RESTE = `${6 - PARTS}-repas`;
  test("le reste le plus ancien : compté, rendu, repris — sans rien prendre deux fois", async () => {
    const id = (await base.stock.add(reste("6-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect((await base.stock.get(id))?.band).toBe(RESTE);
    await pasCeMidi(base, catalogue, LUNDI);
    expect(await base.stock.get(id)).toMatchObject({ band: "6-repas", qty: null, maj: 1 });
    // Deux touchers : rien de plus ne revient.
    await Promise.all([pasCeMidi(base, catalogue, LUNDI), pasCeMidi(base, catalogue, LUNDI)]);
    expect(await base.stock.toArray()).toHaveLength(1);
    expect((await base.stock.get(id))?.band).toBe("6-repas");
    // Rouvrir l'app ne le reprend pas.
    await consommerLesRoutines(base, catalogue, apres);
    expect((await base.stock.get(id))?.band).toBe("6-repas");
    await Promise.all([remettreLeMidi(base, catalogue, LUNDI), remettreLeMidi(base, catalogue, LUNDI)]);
    expect((await base.stock.get(id))?.band).toBe(RESTE);
    expect(await base.stock.toArray()).toHaveLength(1);
    // Et le cycle recommence.
    await pasCeMidi(base, catalogue, LUNDI);
    expect((await base.stock.get(id))?.band).toBe("6-repas");
  });

  test("un reste mangé en entier : supprimé au comptage, recréé une fois, supprimé de nouveau", async () => {
    const id = (await base.stock.add(reste("2-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect(await base.stock.get(id)).toBeUndefined();
    expect(await rations()).toHaveLength(1);
    await Promise.all([pasCeMidi(base, catalogue, LUNDI), pasCeMidi(base, catalogue, LUNDI)]);
    expect(await lots()).toEqual([{ id, band: "2-repas", qty: null, midiLe: undefined, midi: undefined, maj: 1 }]);
    expect(await rations()).toEqual([]);
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await base.stock.toArray()).toEqual([]);
    expect((await rations()).map((e) => e.parts)).toEqual([expect.closeTo(PARTS - 2, 5)]);
  });

  test("la part prévue au dîner : rendue avec sa marque, reprise sans elle", async () => {
    const id = (await base.stock.add({ ...reste(`${PARTS}-repas`), midiLe: LUNDI, midi: PARTS })) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect(await base.stock.get(id)).toBeUndefined();
    await pasCeMidi(base, catalogue, LUNDI);
    expect(await lots()).toEqual([{ id, band: `${PARTS}-repas`, qty: null, midiLe: LUNDI, midi: PARTS, maj: 1 }]);
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await base.stock.get(id)).toBeUndefined();
  });

  test("un lot modifié depuis le comptage ne revient pas", async () => {
    const id = (await base.stock.add(reste("6-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    await base.stock.update(id, { band: "1-repas", maj: Date.now() + 5 });
    await pasCeMidi(base, catalogue, LUNDI);
    expect((await base.stock.get(id))?.band).toBe("1-repas");
    // Rien n'est repris non plus : le lot n'est pas dans l'état rendu.
    await remettreLeMidi(base, catalogue, LUNDI);
    expect((await base.stock.get(id))?.band).toBe("1-repas");
  });

  test("un midi compté avant T228, sans rien de retenu : l'omelette s'efface, aucun reste n'est inventé", async () => {
    const id = (await base.stock.add(reste("6-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    await base.reglages.delete(`midi|pris|${LUNDI}`);
    await pasCeMidi(base, catalogue, LUNDI);
    expect((await base.stock.get(id))?.band).toBe(RESTE);
    expect(await rations()).toEqual([]);
  });

  test("deux midis d'un coup : chacun rend ce qu'il a pris", async () => {
    await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-26", maj: 1 });
    const id = (await base.stock.add({ ...reste(`${2 * PARTS + 2}-repas`), born: "2026-12-25" })) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect((await base.stock.get(id))?.band).toBe("2-repas");
    await pasCeMidi(base, catalogue, LUNDI);
    expect((await base.stock.get(id))?.band).toBe(`${PARTS + 2}-repas`);
    await pasCeMidi(base, catalogue, "2026-12-27");
    expect(await base.stock.get(id)).toMatchObject({ band: `${2 * PARTS + 2}-repas`, maj: 1 });
  });
});

describe("T206 — les tartines prennent leur pain", () => {
  const PAIN = catalogue.creneaux.midiSansReste!.duDepot!.types[0]!;
  const pain = (band: string, born = "2026-12-20"): LotStock =>
    ({ type: PAIN, kind: "base", location: "congelo", espace: "congelo", band, qty: null, unite: null, born, origine: null, maj: 1 }) as LotStock;
  const bande = async (id: number) => (await base.stock.get(id))?.band;

  beforeEach(async () => {
    // Les petits-déjeuners d'avant lundi sont réglés : lundi matin prend sa part.
    await base.reglages.put({ cle: "routines|fait", valeur: "2026-12-27", maj: 1 });
  });

  test("le catalogue porte le pain de mie maison, une part", () => {
    expect(catalogue.creneaux.midiSansReste!.duDepot).toEqual({ types: ["pain-de-mie-maison"], parts: 1 });
  });

  test("une part du lot le plus ancien, une seule fois, en plus du petit-déjeuner", async () => {
    const vieux = (await base.stock.add(pain("20-repas", "2026-12-18"))) as number;
    const neuf = (await base.stock.add(pain("20-repas", "2026-12-22"))) as number;
    await consommerLesRoutines(base, catalogue, avant);
    expect(await bande(vieux)).toBe("19-repas"); // le matin seulement
    await consommerLesRoutines(base, catalogue, apres);
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(vieux)).toBe("18-repas");
    expect(await bande(neuf)).toBe("20-repas");
  });

  test("un lot né après le jour n'est pas pris", async () => {
    const id = (await base.stock.add(pain("5-repas", "2026-12-29"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(id)).toBe("5-repas");
    expect(await rations()).toHaveLength(1);
  });

  test("sans lot de pain : la ration se compte, rien d'autre ne part", async () => {
    await base.stock.add(reste("1-repas"));
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toHaveLength(1);
    expect(await base.stock.toArray()).toEqual([]);
  });

  test("un midi couvert par un reste, ou dit « pas ce midi » avant : pas de pain", async () => {
    const id = (await base.stock.add(pain("20-repas"))) as number;
    await base.stock.add(reste(`${PARTS}-repas`));
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toEqual([]);
    expect(await bande(id)).toBe("19-repas");
    await pasCeMidi(base, catalogue, "2026-12-29");
    expect(await bande(id)).toBe("19-repas");
  });

  test("une cuisson du midi ne prend pas de pain", async () => {
    const id = (await base.stock.add(pain("20-repas"))) as number;
    await journaliserCuisson(base, { jour: LUNDI, repas: "dejeuner", plat: sec, parts: 3, foyer: catalogue.foyer });
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(id)).toBe("19-repas");
  });

  test("« pas ce midi » après rend le pain, « remettre » le reprend, sans rien prendre deux fois", async () => {
    const id = (await base.stock.add(pain("20-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(id)).toBe("18-repas");
    await Promise.all([pasCeMidi(base, catalogue, LUNDI), pasCeMidi(base, catalogue, LUNDI)]);
    expect(await rations()).toEqual([]);
    expect(await bande(id)).toBe("19-repas"); // reste le pain du matin
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(id)).toBe("19-repas");
    await Promise.all([remettreLeMidi(base, catalogue, LUNDI), remettreLeMidi(base, catalogue, LUNDI)]);
    expect(await bande(id)).toBe("18-repas");
    expect(await rations()).toHaveLength(1);
  });

  test("« pas ce midi » dit avant, puis « remettre » : le pain se prend alors", async () => {
    const id = (await base.stock.add(pain("20-repas"))) as number;
    await pasCeMidi(base, catalogue, LUNDI);
    await consommerLesRoutines(base, catalogue, apres);
    expect(await bande(id)).toBe("19-repas");
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await bande(id)).toBe("18-repas");
    await remettreLeMidi(base, catalogue, LUNDI);
    expect(await bande(id)).toBe("18-repas");
  });

  test("une cuisson notée tard efface la ration et rend son pain, pas le reste du frigo", async () => {
    const id = (await base.stock.add(pain("20-repas"))) as number;
    const r = (await base.stock.add(reste("1-repas"))) as number;
    await consommerLesRoutines(base, catalogue, apres);
    expect(await rations()).toHaveLength(1);
    expect(await bande(id)).toBe("18-repas");
    expect(await base.stock.get(r)).toBeUndefined();
    await journaliserCuisson(base, { jour: LUNDI, repas: "dejeuner", plat: sec, parts: 3, foyer: catalogue.foyer });
    expect(await rations()).toEqual([]);
    expect(await bande(id)).toBe("19-repas"); // reste le pain du matin
    expect(await base.stock.get(r)).toBeUndefined();
    // Rien ne se rend deux fois.
    await journaliserCuisson(base, { jour: LUNDI, repas: "dejeuner", plat: sec, parts: 3, foyer: catalogue.foyer, horsCreneau: true });
    expect(await bande(id)).toBe("19-repas");
  });
});
