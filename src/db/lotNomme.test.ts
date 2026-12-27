// LE LOT NOMMÉ — « le chili du congélo, demain soir ».
//
// Deux restes au stock, un seul plat pour les manger (« Reste réchauffé ») : le
// repas ne gardait que le plat, et le plat prenait le premier reste du dépôt.
// La carte disait « chili », le cockpit faisait sortir le dahl. Ces tests vont
// de la proposition à la base ROUVERTE, puis à ce que le cockpit, le plan et la
// cuisson notée en lisent.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { gesteDuJour } from "../ecrans/aujourdhui.vue";
import { planDuMenu } from "../ecrans/claude.vue";
import { lignesDuJour } from "../ecrans/repas.vue";
import { vueDesPoses } from "../ecrans/poses.vue";
import { refDuLot, type CaseProposee } from "../model/boite";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import { contexte, rejouer } from "../model/journal";
import { RESTE_DE_LA_VEILLE } from "../model/repas";
import { nomDuType } from "../model/typesLisibles";
import type { Catalogue } from "../model/types";
import { accepterMenu } from "./boite";
import { sortirDuCongelo } from "./congelo";
import { journaliserCuisson } from "./journal";
import { reporterLesPoses } from "./report";
import { CLE_MIDIS, consommerLesRoutines } from "./routines";
import { exporterBase, lireSauvegarde, restaurer } from "./sauvegarde";
import { Base, cleCreneau, type LotStock } from "./schema";
import { hydrater, indexDuCreneau, lireSemaine, oublier, poser, poserCeSoir, reglerParts } from "./semaine";
import { hydraterStock } from "./stock";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const muet = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
const LUNDI = new Date(2026, 11, 28, 15, 0);
const MARDI = "2026-12-29";
const PATES = "pates-bolognaise";
type Repas = "dejeuner" | "diner";

const reste = (type: string, o: Partial<LotStock> = {}): LotStock =>
  ({ type, kind: "reste-plat", qty: null, unite: null, band: "3-repas", espace: "congelo", location: "congelo", born: "2026-12-26", origine: null, maj: 1, ...o }) as LotStock;
const sauce = (o: Partial<LotStock> = {}) => reste("sauce-bolognaise", { kind: "base", qty: 700, unite: "g", ...o });

let base: Base;
let n = 0;
beforeEach(async () => {
  base = new Base(`lot-nomme-${++n}`);
  await base.open();
});
afterEach(async () => {
  await base.delete();
});

/** Ferme et rouvre : ce qui suit ne tient que de la base. */
async function rouvrir(): Promise<void> {
  const nom = base.name;
  base.close();
  base = new Base(nom);
  await base.open();
}
async function lire(quand = LUNDI): Promise<Jeu> {
  const jeu = hydraterStock(creerJeu(catalogue, 7, quand), await base.stock.toArray());
  return hydrater(jeu, await lireSemaine(base, jeu));
}
const semer = async (...lots: LotStock[]): Promise<number[]> => {
  const ids: number[] = [];
  for (const l of lots) ids.push((await base.stock.add(l)) as number);
  return ids;
};
const pret = (id: number, type: string, repas: Repas, jour = MARDI): CaseProposee => ({
  jour, repas, geste: "poser", pret: refDuLot(id), plat: nomDuType(type),
});
/** La carte lue sur la base, puis « Mettre au menu ». */
async function accepter(...cases: CaseProposee[]) {
  const rejeu = rejouer(catalogue, [], contexte(catalogue), "2026-12-28");
  const lignes = planDuMenu(await lire(), new Set(), cases, "2026-12-28", rejeu);
  await accepterMenu(`p${++n}`, catalogue, lignes.filter((l) => !l.refus).map((l) => l.cas), base, muet, LUNDI);
  return lignes;
}
const creneau = (repas: Repas, jour = MARDI) => base.creneaux.get(cleCreneau(jour, repas));
const cuire = (repas: Repas, plat: string, jour = MARDI) =>
  journaliserCuisson(base, { jour, repas, plat: catalogue.plats.find((p) => p.id === plat)!, parts: 2.5, rienGarde: true });
const types = async () => (await base.stock.toArray()).map((l) => l.type).sort();

const COMBINAISONS = (["dahl", "chili"] as const).flatMap((premier) =>
  (["dahl", "chili"] as const).flatMap((voulu) => (["dejeuner", "diner"] as const).map((repas) => ({ premier, voulu, repas }))),
);

describe("deux restes au congélateur, un seul nommé", () => {
  test.each(COMBINAISONS)("$premier d'abord au stock, $voulu voulu, $repas", async ({ premier, voulu, repas }) => {
    const autre = voulu === "dahl" ? "chili" : "dahl";
    const second = premier === "dahl" ? "chili" : "dahl";
    const ids = await semer(reste(premier), reste(second));
    const id = ids[premier === voulu ? 0 : 1]!;

    const [ligne] = await accepter(pret(id, voulu, repas));
    expect(ligne!.quoi).toBe(`${nomDuType(voulu)}, la boîte du congélo`);
    await rouvrir();

    // Le cockpit fait sortir celui-là, et le plan ne compte que lui.
    const jeu = await lire();
    const calc = calculer(jeu);
    expect(gesteDuJour(jeu, calc)).toMatchObject({ type: voulu, ref: String(id) });
    expect(calc.depot.lignes.filter((l) => l.epuise).map((l) => l.type)).toEqual([voulu]);
    expect(calc.partis).toEqual([]);
    // Le menu le nomme.
    expect(vueDesPoses(jeu, calc, new Set()).lignes.map((l) => l.slot.nom)).toEqual([`Reste réchauffé : ${nomDuType(voulu)}`]);

    // « Fait » : le geste reste le même, sur la même boîte.
    await sortirDuCongelo(base, { jour: "2026-12-28", type: voulu, ref: String(id) });
    const apres = await lire();
    expect(gesteDuJour(apres, calculer(apres))).toMatchObject({ type: voulu, ref: String(id) });

    // Le repas noté retire celui-là, et laisse l'autre.
    await cuire(repas, RESTE_DE_LA_VEILLE);
    expect(await types()).toEqual([autre]);
  });

  test.each(["dahl", "chili"])("le midi passé sans un geste retire le reste nommé (%s), et lui seul", async (voulu) => {
    await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-28", maj: 1 });
    const ids = await semer(reste("dahl", { location: "frigo", band: "2-repas" }), reste("chili", { location: "frigo", born: "2026-12-27", band: "2-repas" }));
    await accepter(pret(ids[voulu === "dahl" ? 0 : 1]!, voulu, "dejeuner"));
    const midi = lignesDuJour(await lire(new Date(2026, 11, 29, 9)), null).find((l) => l.cle === "dejeuner");
    expect(midi!.texte).toBe(`Midi : le reste prévu — ${nomDuType(voulu)}`);
    await consommerLesRoutines(base, catalogue, new Date(2026, 11, 29, 15));
    expect(await types()).toEqual([voulu === "dahl" ? "chili" : "dahl"]);
  });
});

describe("le lot suit le plat, et part avec lui", () => {
  test("les parts réglées le gardent ; un autre plat, ou rien, l'emporte", async () => {
    const [, chili] = await semer(reste("dahl"), reste("chili"));
    await accepter(pret(chili!, "chili", "diner"));
    const jeu = await lire();
    const i = indexDuCreneau(jeu, MARDI, "diner");
    await reglerParts(base, jeu, i, 4);
    expect((await creneau("diner"))!.lot).toEqual({ ref: String(chili), type: "chili" });
    await poser(base, jeu, i, PATES);
    expect(await creneau("diner")).not.toHaveProperty("lot");
    expect(jeu.lots![i]).toBeNull();
    await accepter(pret(chili!, "chili", "diner"));
    await oublier(base, jeu, i);
    expect(await creneau("diner")).toBeUndefined();
  });

  test("le même « Reste réchauffé » avec un autre lot : la carte le dit, et le lot change", async () => {
    const [dahl, chili] = await semer(reste("dahl"), reste("chili"));
    await accepter(pret(dahl!, "dahl", "diner"));
    const [l] = await accepter(pret(chili!, "chili", "diner"));
    expect(l!.remplace).toBe(`Reste réchauffé : ${nomDuType("dahl")}`);
    expect((await creneau("diner"))!.lot!.ref).toBe(String(chili));
    expect((await accepter(pret(chili!, "chili", "diner")))[0]!.remplace).toBeNull();
  });

  test("il remplace le reste que le dîner de la veille gardait pour ce midi", async () => {
    const [marque, chili] = await semer(reste("dahl", { location: "frigo", midiLe: MARDI, midi: 3 }), reste("chili"));
    await poserCeSoir(base, catalogue, "hachis-parmentier-50-50", [], LUNDI, 3);
    await accepter(pret(chili!, "chili", "dejeuner"));
    expect(await creneau("dejeuner")).toMatchObject({ lot: { ref: String(chili) } });
    expect(await creneau("dejeuner")).not.toHaveProperty("de");
    expect(await creneau("diner", "2026-12-28")).not.toHaveProperty("midi");
    expect(await base.stock.get(marque!)).not.toHaveProperty("midiLe");
  });

  test("un plat dédié prend le bocal nommé, et le report l'emmène avec lui", async () => {
    const [premier, second] = await semer(sauce(), sauce({ born: "2026-12-27" }));
    await accepter(pret(second!, "sauce-bolognaise", "diner"));
    expect(await creneau("diner")).toMatchObject({ plat: PATES, lot: { ref: String(second) } });
    const jeu = await lire();
    expect(calculer(jeu).chaine[0]!.refs[0]).toBe(String(second));
    expect(gesteDuJour(jeu, calculer(jeu))!.ref).toBe(String(second));

    const jeudi = new Date(2026, 11, 31, 9);
    await reporterLesPoses(base, creerJeu(catalogue, 7, jeudi));
    const [reporte] = await base.creneaux.toArray();
    expect(reporte).toMatchObject({ jour: "2026-12-31", plat: PATES, lot: { ref: String(second) } });
    await cuire("diner", PATES, "2026-12-31");
    expect(await base.stock.get(premier!)).toMatchObject({ qty: 700 });
    expect((await base.stock.get(second!))?.qty ?? 0).toBeLessThan(700);
  });

  test("la sauvegarde l'emporte et le rend", async () => {
    const [, chili] = await semer(reste("dahl"), reste("chili"));
    await accepter(pret(chili!, "chili", "diner"));
    const lue = lireSauvegarde(JSON.stringify(await exporterBase(base)), base.tables.map((t) => t.name));
    await base.creneaux.clear();
    if (lue.sorte === "ok") await restaurer(lue.sauvegarde, base);
    const jeu = await lire();
    expect(gesteDuJour(jeu, calculer(jeu))!.ref).toBe(String(chili));
  });
});

describe("le lot nommé n'est plus là", () => {
  test("le plan le dit et ne prend pas l'autre ; la cuisson notée non plus", async () => {
    const [, chili] = await semer(reste("dahl"), reste("chili"));
    await accepter(pret(chili!, "chili", "diner"));
    await base.stock.delete(chili!);
    const jeu = await lire();
    const calc = calculer(jeu);
    expect(gesteDuJour(jeu, calc)).toBeNull();
    expect(calc.depot.lignes.some((l) => l.epuise)).toBe(false);
    expect(vueDesPoses(jeu, calc, new Set()).lignes[0]!.slot.souci).toBe(`${nomDuType("chili")} : plus au stock, ou passé d’ici là`);
    await cuire("diner", RESTE_DE_LA_VEILLE);
    expect(await types()).toEqual(["dahl"]);
  });

  test("au midi, l'app reprend le reste du frigo comme sans rien de prévu, et la ligne le nomme", async () => {
    await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-28", maj: 1 });
    const [, chili] = await semer(reste("dahl", { location: "frigo" }), reste("chili"));
    await accepter(pret(chili!, "chili", "dejeuner"));
    await base.stock.delete(chili!);
    const midi = lignesDuJour(await lire(new Date(2026, 11, 29, 9)), null).find((l) => l.cle === "dejeuner");
    expect(midi!.texte).toBe(`Midi : le reste au frigo — ${nomDuType("dahl")}`);
    await consommerLesRoutines(base, catalogue, new Date(2026, 11, 29, 15));
    expect(await types()).toEqual([]);
  });

  test("un plat dédié prend l'autre bocal de la même sauce", async () => {
    const [premier, second] = await semer(sauce(), sauce());
    await accepter(pret(second!, "sauce-bolognaise", "diner"));
    await base.stock.delete(second!);
    expect(calculer(await lire()).chaine[0]!.refs).toEqual([String(premier)]);
  });
});

describe("les autres repas laissent le lot à celui qui l'a nommé", () => {
  test("un reste quelconque posé avant ne se sert pas dedans", async () => {
    const [dahl] = await semer(reste("dahl"), reste("chili"));
    await accepter(pret(dahl!, "dahl", "diner"));
    const jeu = await lire();
    await poser(base, jeu, indexDuCreneau(jeu, MARDI, "dejeuner"), RESTE_DE_LA_VEILLE);
    expect(calculer(await lire()).chaine.map((c) => c.type)).toEqual(["chili", "dahl"]);
  });

  test("le midi sans geste prend l'autre reste du frigo, celui que la ligne nomme", async () => {
    await base.reglages.put({ cle: CLE_MIDIS, valeur: "2026-12-28", maj: 1 });
    const [dahl] = await semer(reste("dahl", { location: "frigo" }), reste("chili", { location: "frigo", born: "2026-12-27" }));
    await accepter(pret(dahl!, "dahl", "diner"));
    const midi = lignesDuJour(await lire(new Date(2026, 11, 29, 9)), null).find((l) => l.cle === "dejeuner");
    expect(midi!.texte).toContain(nomDuType("chili"));
    await consommerLesRoutines(base, catalogue, new Date(2026, 11, 29, 15));
    expect(await types()).toEqual(["dahl"]);
  });
});

test("un repas enregistré avant, sans lot, se lit et se note comme avant", async () => {
  const [dahl] = await semer(reste("dahl"), reste("chili"));
  await base.creneaux.put({ cle: `${MARDI}|diner`, jour: MARDI, repas: "diner", plat: RESTE_DE_LA_VEILLE, parts: null, maj: 1 });
  await rouvrir();
  const jeu = await lire();
  const calc = calculer(jeu);
  expect(gesteDuJour(jeu, calc)).toMatchObject({ type: "dahl", ref: String(dahl) });
  expect(vueDesPoses(jeu, calc, new Set()).lignes[0]!.slot).toMatchObject({ nom: "Reste réchauffé", souci: "" });
  await cuire("diner", RESTE_DE_LA_VEILLE);
  expect(await types()).toEqual(["chili"]);
});
