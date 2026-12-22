// A3 — « Sortir du congélo » déplace le lot, dans la même écriture que le
// drapeau. L'année simulée (T204) : le geste était noté, la boîte restait au
// congélateur de l'app ; un changement d'avis laissait au frigo une boîte qui
// tourne en deux jours, et l'app un repas congelé pour des mois.

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test } from "vitest";
import { Base, type LotStock } from "./schema";
import { rentrerAuCongelo, sortirDuCongelo } from "./congelo";
import { journaliserCuisson } from "./journal";
import { cleGeste } from "./reglages";
import type { Plat } from "../model/types";

let base: Base;
let n = 0;

beforeEach(async () => {
  n += 1;
  base = new Base(`test-congelo-${n}`);
  await base.open();
});

const lot = (o: Partial<LotStock> & { type: string }): LotStock =>
  ({
    kind: "reste-plat", qty: null, unite: null, band: "3-repas", espace: "congelo", location: "congelo",
    born: "2026-11-01", origine: null, maj: 1, ...o,
  }) as LotStock;

const LUNDI = "2026-12-21";
const MARDI = "2026-12-22";

describe("A3 — le geste porte le lot, et le déplace", () => {
  test("« Fait » pose le drapeau ET passe CE lot au frigo, daté du soir", async () => {
    const vieux = await base.stock.add(lot({ type: "lasagnes", born: "2026-10-01" }));
    const nomme = await base.stock.add(lot({ type: "lasagnes", born: "2026-11-15" }));
    const id = await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: String(nomme) });
    expect(id).toBe(nomme);
    expect(await base.reglages.get(cleGeste(LUNDI, "lasagnes"))).toMatchObject({ valeur: true });
    expect(await base.stock.get(nomme)).toMatchObject({ location: "frigo", sortiLe: LUNDI, espace: "congelo" });
    // L'autre boîte n'a pas bougé : le geste porte un lot, plus un type.
    expect(await base.stock.get(vieux)).toMatchObject({ location: "congelo" });
    expect((await base.stock.get(vieux))!.sortiLe).toBeUndefined();
  });

  test("sans lot nommé (ou disparu), il sort le plus ancien de ce type au congélateur", async () => {
    await base.stock.add(lot({ type: "lasagnes", born: "2026-11-15" }));
    const vieux = await base.stock.add(lot({ type: "lasagnes", born: "2026-10-01" }));
    await base.stock.add(lot({ type: "lasagnes", born: "2026-09-01", location: "frigo" }));
    expect(await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: "999" })).toBe(vieux);
  });

  test("un second tap le même soir ne sort pas une seconde boîte", async () => {
    await base.stock.bulkAdd([lot({ type: "lasagnes" }), lot({ type: "lasagnes" })]);
    await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: null });
    expect(await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: null })).toBeNull();
    const auFrigo = (await base.stock.toArray()).filter((l) => l.location === "frigo");
    expect(auFrigo).toHaveLength(1);
  });

  test("une vieille valeur fausse du drapeau ne coche pas sans déplacer", async () => {
    const id = await base.stock.add(lot({ type: "lasagnes" }));
    await base.reglages.put({ cle: cleGeste(LUNDI, "lasagnes"), valeur: false, maj: 1 });
    expect(await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: String(id) })).toBe(id);
    expect(await base.stock.get(id)).toMatchObject({ location: "frigo", sortiLe: LUNDI });
  });

  test("plus rien au congélateur : le drapeau se pose quand même, rien ne bouge", async () => {
    expect(await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: "1" })).toBeNull();
    expect(await base.reglages.get(cleGeste(LUNDI, "lasagnes"))).toBeDefined();
  });

  test("décoché le soir même, la boîte retourne au congélateur, sans date de sortie", async () => {
    const id = await base.stock.add(lot({ type: "lasagnes" }));
    await sortirDuCongelo(base, { jour: LUNDI, type: "lasagnes", ref: String(id) });
    await rentrerAuCongelo(base, { jour: LUNDI, type: "lasagnes" });
    const l = (await base.stock.get(id))!;
    expect(l.location).toBe("congelo");
    expect(l.sortiLe).toBeUndefined();
    expect(await base.reglages.get(cleGeste(LUNDI, "lasagnes"))).toBeUndefined();
  });

  test("une boîte sortie hier a dégelé : décocher le geste d'aujourd'hui ne la recongèle pas", async () => {
    const id = await base.stock.add(lot({ type: "lasagnes", location: "frigo", sortiLe: LUNDI }));
    await rentrerAuCongelo(base, { jour: MARDI, type: "lasagnes" });
    expect(await base.stock.get(id)).toMatchObject({ location: "frigo", sortiLe: LUNDI });
  });
});

describe("A3 — la cuisson prend la boîte décongelée", () => {
  const reste = { id: "reste-de-la-veille", titre: "Reste réchauffé", portions: 0, minutes: 10, ingredients: [],
    accepts: [{ type: null, kind: "reste-plat", qty: null }], emits: [] } as unknown as Plat;

  test("au frigo, le décongelé passe devant un reste plus récent rangé avant lui", async () => {
    const frais = await base.stock.add(lot({ type: "gratin-pates", location: "frigo", born: "2026-12-21" }));
    const degele = await base.stock.add(lot({ type: "lasagnes", location: "frigo", born: "2026-11-01", sortiLe: LUNDI }));
    await journaliserCuisson(base, { jour: MARDI, repas: "diner", plat: reste, parts: 3 });
    expect(await base.stock.get(degele)).toBeUndefined();
    expect(await base.stock.get(frais)).toBeDefined();
  });

  test("sortie ce soir, la boîte est encore gelée : le reste réchauffé de 19 h prend le vrai reste", async () => {
    const gele = await base.stock.add(lot({ type: "lasagnes", location: "frigo", born: "2026-11-01", sortiLe: MARDI }));
    const curry = await base.stock.add(lot({ type: "curry", location: "frigo", born: "2026-12-21" }));
    await journaliserCuisson(base, { jour: MARDI, repas: "diner", plat: reste, parts: 3 });
    expect(await base.stock.get(curry)).toBeUndefined();
    expect(await base.stock.get(gele)).toBeDefined();
  });
});
