// La sauvegarde : toute la base aller-retour, sauf la clé de l'appareil.

import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { declarer, lireAcquisitions } from "./acquisitions";
import { lireAchatsTickets, retenirAchatTicket } from "./achatsTickets";
import { CLE_CLE } from "./references";
import { CLE_DERNIERE, demanderLaPersistance, exporterBase, FORMAT, lireSauvegarde, nomDuFichier, restaurer, resumer } from "./sauvegarde";
import { Base, VERSION } from "./schema";

let a: Base, b: Base;
let n = 0;
beforeEach(async () => {
  a = new Base(`sauvegarde-a-${++n}`);
  b = new Base(`sauvegarde-b-${n}`);
  await Promise.all([a.open(), b.open()]);
});
afterEach(async () => {
  await Promise.all([a.delete(), b.delete()]);
});

const connues = () => a.tables.map((t) => t.name);

async function remplir(x: Base) {
  await x.evenements.bulkAdd([
    { sorte: "observation", jour: "2026-12-01", ingredient: "riz", etat: "vide" } as never,
    { sorte: "observation", jour: "2026-12-02", ingredient: "pates", etat: "vide" } as never,
  ]);
  await x.stock.add({ type: "sauce-bolognaise", espace: "congelo" } as never);
  await x.reglages.bulkPut([
    { cle: "geste|2026-12-02|sauce", valeur: true, maj: 1 },
    { cle: CLE_CLE, valeur: "secret-de-a", maj: 1 },
  ]);
  await x.operations.put({ cle: "op1", compte: "c1", jour: "2026-12-01" } as never);
}

describe("exporterBase", () => {
  test("toutes les tables, la date, le schéma — et jamais la clé de l'appareil", async () => {
    await remplir(a);
    const s = await exporterBase(a, 1_700_000_000_000);
    expect(s).toMatchObject({ app: "intendance", format: FORMAT, schema: VERSION, le: 1_700_000_000_000 });
    expect(Object.keys(s.tables).sort()).toEqual(connues().sort());
    expect(s.tables.evenements).toHaveLength(2);
    expect(s.tables.reglages!.map((r) => (r as { cle: string }).cle)).toEqual(["geste|2026-12-02|sauce"]);
    expect(JSON.stringify(s)).not.toContain("secret-de-a");
  });
});

describe("restaurer", () => {
  test("la réponse « jetés, ou mangés ? » passe dans la sauvegarde comme les autres événements", async () => {
    await a.evenements.add({ sorte: "devenir", jour: "2026-10-19", saisi: "2026-10-19", maj: 1, ingredient: "banane", devenu: "mange" } as never);
    await restaurer(JSON.parse(JSON.stringify(await exporterBase(a))), b);
    expect(await b.evenements.toArray()).toEqual(await a.evenements.toArray());
  });

  test("les achats des tickets passent dans la sauvegarde", async () => {
    await retenirAchatTicket(a, "2026-12-02", 41.5, 12);
    await restaurer(JSON.parse(JSON.stringify(await exporterBase(a))), b);
    expect(await lireAchatsTickets(b)).toEqual([{ jour: "2026-12-02", montant: 4150, lignes: 12 }]);
  });

  test("les outils et savoir-faire déclarés passent dans la sauvegarde, date comprise", async () => {
    await declarer("gaufrier", a, new Date(2026, 11, 20, 18, 0));
    await declarer("bocaux-a-joint", a, new Date(2026, 11, 21, 9, 0));
    await declarer("bocaux-a-joint", b, new Date(2020, 0, 1));
    const s = JSON.parse(JSON.stringify(await exporterBase(a)));
    expect(resumer(s)).toContain("2 outils ou savoir-faire déclarés");
    await restaurer(s, b);
    expect(await lireAcquisitions(b)).toEqual(await lireAcquisitions(a));
    expect((await lireAcquisitions(b)).map((x) => [x.noeud, x.le])).toEqual([
      ["bocaux-a-joint", "2026-12-21"],
      ["gaufrier", "2026-12-20"],
    ]);
  });

  test("une sauvegarde d'avant les acquisitions se restaure, et n'en laisse aucune", async () => {
    await declarer("gaufrier", b);
    const s = await exporterBase(a);
    delete s.tables["acquisitions"];
    s.schema = 6;
    await restaurer(JSON.parse(JSON.stringify(s)), b);
    expect(await lireAcquisitions(b)).toEqual([]);
  });

  test("l'aller-retour rend la même base, et ÉCRASE ce qui était là", async () => {
    await remplir(a);
    await b.evenements.add({ sorte: "observation", jour: "2020-01-01", ingredient: "sel", etat: "vide" } as never);
    const s = await exporterBase(a);
    await restaurer(JSON.parse(JSON.stringify(s)), b);
    expect(await b.evenements.toArray()).toEqual(await a.evenements.toArray());
    expect(await b.stock.toArray()).toEqual(await a.stock.toArray());
    expect(await b.operations.toArray()).toEqual(await a.operations.toArray());
    expect((await b.reglages.get(CLE_DERNIERE))?.valeur).toBe(s.le);
  });

  test("la clé de l'appareil qui restaure reste la sienne", async () => {
    await remplir(a);
    await b.reglages.put({ cle: CLE_CLE, valeur: "secret-de-b", maj: 1 });
    await restaurer(await exporterBase(a), b);
    expect((await b.reglages.get(CLE_CLE))?.valeur).toBe("secret-de-b");
  });

  test("une clé glissée dans le fichier n'entre pas", async () => {
    const s = await exporterBase(a);
    s.tables.reglages = [{ cle: CLE_CLE, valeur: "pirate", maj: 1 }];
    await restaurer(s, b);
    expect(await b.reglages.get(CLE_CLE)).toBeUndefined();
  });
});

describe("lireSauvegarde", () => {
  test("le fichier exporté se relit", async () => {
    await remplir(a);
    const lu = lireSauvegarde(JSON.stringify(await exporterBase(a)), connues());
    expect(lu.sorte).toBe("ok");
  });

  test.each([
    ["pas du JSON", "{oups", /illisible/],
    ["une autre app", JSON.stringify({ app: "autre", format: 1, schema: 1, le: 1, tables: {} }), /pas une sauvegarde d’intendance/],
    ["un autre format", JSON.stringify({ app: "intendance", format: 99, schema: 1, le: 1, tables: {} }), /Format/],
    ["une app plus récente", JSON.stringify({ app: "intendance", format: 1, schema: VERSION + 1, le: 1, tables: {} }), /plus récente/],
    ["une table inconnue", JSON.stringify({ app: "intendance", format: 1, schema: 1, le: 1, tables: { inconnue: [] } }), /inconnue/],
    ["une table qui n'est pas une liste", JSON.stringify({ app: "intendance", format: 1, schema: 1, le: 1, tables: { stock: {} } }), /illisible/],
  ])("refuse %s", (_, texte, raison) => {
    const lu = lireSauvegarde(texte, connues());
    expect(lu.sorte).toBe("refus");
    if (lu.sorte === "refus") expect(lu.raison).toMatch(raison);
  });

  test("une sauvegarde d'un schéma plus ancien se lit (les tables neuves partent vides)", () => {
    const lu = lireSauvegarde(JSON.stringify({ app: "intendance", format: 1, schema: 2, le: 1, tables: { evenements: [] } }), connues());
    expect(lu.sorte).toBe("ok");
  });
});

test("resumer dit ce que le fichier contient, sans les tables vides", () => {
  expect(resumer({ tables: { evenements: [1, 2, 3], stock: [1], operations: [] } })).toEqual(["3 gestes du journal", "1 lot au stock"]);
});

test("le nom du fichier porte le jour local", () => {
  expect(nomDuFichier(new Date(2026, 11, 19, 23, 30).getTime())).toBe("intendance-2026-12-19.json");
});

describe("demanderLaPersistance", () => {
  test("sans l'API, non ; déjà persistée, oui sans redemander ; sinon la réponse du navigateur", async () => {
    expect(await demanderLaPersistance(undefined)).toBe(false);
    expect(await demanderLaPersistance({ storage: {} } as never)).toBe(false);
    let demandes = 0;
    const nav = (deja: boolean, rep: boolean) =>
      ({ storage: { persisted: async () => deja, persist: async () => (demandes++, rep) } }) as never;
    expect(await demanderLaPersistance(nav(true, false))).toBe(true);
    expect(demandes).toBe(0);
    expect(await demanderLaPersistance(nav(false, true))).toBe(true);
    expect(demandes).toBe(1);
  });
});
