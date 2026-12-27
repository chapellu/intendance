import { describe, expect, test } from "vitest";
import { bilan, REPAS_MINIMUM } from "./bilan";
import { auDixiemeDEuro, coutParPart, faisableAvecLeStock, tableDesPrix, type ContexteCout } from "./cout";
import type { Evenement } from "./journal";
import type { References } from "./references";
import type { Catalogue, Plat } from "./types";

// Prix FICTIFS : aucune vraie référence ne se copie ici.
const refs: References = {
  releve: "2026-12-01",
  magasin: "le test",
  articles: {
    riz: { statut: "ok", produit: "Riz", conditionnement: "1 kg", prix: 2 },
    poulet: { statut: "ok", produit: "Poulet", conditionnement: "500 g", prix: 5 },
    boeuf: { statut: "ok", produit: "Bœuf", conditionnement: "500 g", prix: 10 },
    oeufs: { statut: "ok", produit: "Œufs", conditionnement: "boîte de 10", prix: 3 },
    sel: { statut: "absent" },
  },
};

const ligne = (id: string, qty: number, unit: string, extra: object = {}) =>
  ({ id, ref: id, nom: id, qty, unit, base: false, assaisonnement: false, central: false, ...extra });
const plat = (id: string, ingredients: object[], extra: object = {}): Plat =>
  ({
    id, titre: `Plat ${id}`, portions: 4, ingredients, accepts: [], apports: { legumes: [] },
    cuisinable: true, role: "plat", emits: [], lotEntier: false, avec: [], ...extra,
  }) as unknown as Plat;

const catalogue = {
  rayons: { aliases: { "riz-long": "riz" } },
  plats: [
    plat("poulet-riz", [ligne("poulet", 400, "g", { central: true }), ligne("riz", 200, "g")]),
    plat("boeuf-riz", [ligne("boeuf", 400, "g", { central: true }), ligne("riz", 200, "g")]),
    plat("oeufs-riz", [ligne("oeufs", 4, "pièce", { central: true }), ligne("riz-long", 200, "g")]),
    plat("sans-prix", [ligne("inconnu", 400, "g", { central: true }), ligne("riz", 200, "g")]),
    plat("persil", [ligne("poulet", 400, "g", { central: true }), ligne("persil", 1, "botte")]),
  ],
} as unknown as Catalogue;

const central = (_p: Plat, l: { central?: boolean }) => !!l.central;
const ctx = (stock: string[] = ["poulet", "oeufs", "riz"], evts: Evenement[] = []): ContexteCout => ({
  prix: tableDesPrix(refs, evts, catalogue),
  central,
  enStock: new Set(stock),
});
const p = (id: string) => catalogue.plats.find((x) => x.id === id)!;

describe("le coût d'un plat", () => {
  test("lignes à la quantité cuisinée, par part", () => {
    // 400 g de poulet (4 €) + 200 g de riz (0,40 €) pour 4 parts.
    expect(coutParPart(p("poulet-riz"), 4, ctx(), catalogue)).toBeCloseTo(1.1);
    // Moitié des parts : moitié du plat, même coût par part.
    expect(coutParPart(p("poulet-riz"), 2, ctx(), catalogue)).toBeCloseTo(1.1);
  });
  test("pièces, et alias résolu", () => {
    expect(coutParPart(p("oeufs-riz"), 4, ctx(), catalogue)).toBeCloseTo((1.2 + 0.4) / 4);
  });
  test("une ligne centrale sans prix : pas chiffré", () => {
    expect(coutParPart(p("sans-prix"), 4, ctx(), catalogue)).toBeNull();
  });
  test("une ligne secondaire sans prix est ignorée", () => {
    expect(coutParPart(p("persil"), 4, ctx(), catalogue)).toBeCloseTo(1);
  });
  test("un statut absent ne donne pas de prix", () => {
    expect(ctx().prix.has("sel")).toBe(false);
  });
  test("le ticket comble ce que les références ne couvrent pas, sans les remplacer", () => {
    const entree = (ingredient: string, prixTTC: number): Evenement =>
      ({ sorte: "entree", jour: "2026-12-10", saisi: "2026-12-10", maj: 0, lignes: [{ ingredient, unites: 2, parUnite: { amount: 250, unit: "g" }, zone: null, etat: "sec", prixTTC }] }) as unknown as Evenement;
    const t = tableDesPrix(refs, [entree("inconnu", 3), entree("riz", 99)], catalogue);
    expect(t.get("inconnu")?.g).toBeCloseTo(0.006);
    expect(t.get("riz")?.g).toBeCloseTo(0.002);
  });
  test("faisable : toutes les lignes obligatoires au stock, pas seulement les centrales", () => {
    const pl = plat("x", [
      ligne("oeufs", 4, "pièce", { central: true }),
      ligne("riz-long", 200, "g"),
      ligne("sel", 1, "pincée", { assaisonnement: true }),
      ligne("fond", 1, "l", { base: true }),
      ligne("persil", 1, "botte", { facultatif: true }),
    ]);
    expect(faisableAvecLeStock(pl, ctx(["oeufs", "riz"]), catalogue)).toBe(true);
    // Le riz est secondaire, mais obligatoire : sans lui, le plat ne se fait pas.
    expect(faisableAvecLeStock(pl, ctx(["oeufs"]), catalogue)).toBe(false);
  });
  test("arrondi à 10 centimes", () => {
    expect(auDixiemeDEuro(1.14)).toBe(1.1);
    expect(auDixiemeDEuro(1.16)).toBe(1.2);
  });
});

describe("le coût dans le bilan", () => {
  const avant = (n: number) => new Date(Date.UTC(2026, 11, 27 - n)).toISOString().slice(0, 10);
  const cuisine = (n: number, id: string): Evenement =>
    ({ sorte: "cuisine", jour: avant(n), saisi: avant(n), maj: 0, repas: "diner", plat: id, parts: 4 }) as unknown as Evenement;
  const serie = (ids: string[], depart: number) => ids.map((id, i) => cuisine(depart + i, id));
  const n = REPAS_MINIMUM;
  const fois = (id: string, k: number) => Array<string>(k).fill(id);

  test("moins de 5 repas chiffrés dans une période : pas de tendance", () => {
    const b = bilan(serie(fois("poulet-riz", n - 1), 0).concat(serie(fois("poulet-riz", n), 30)), catalogue, "2026-12-27", 0, ctx());
    expect(b.cout?.tendance).toBe("pas-assez");
  });
  test("un repas non chiffré compte parmi les notés, pas parmi les chiffrés", () => {
    const b = bilan(serie([...fois("poulet-riz", n), "sans-prix"], 0), catalogue, "2026-12-27", 0, ctx());
    expect(b.courante.repasNotes).toBe(n + 1);
    expect(b.courante.repasChiffres).toBe(n);
  });
  test("hausse de 10 % : le plat le plus cher est nommé, avec une alternative faisable et moins chère", () => {
    const evts = [...serie(fois("boeuf-riz", n), 0), ...serie(fois("poulet-riz", n), 30)];
    const b = bilan(evts, catalogue, "2026-12-27", 0, ctx());
    expect(b.cout?.tendance).toBe("moins-bien");
    const s = b.suggestions.find((x) => x.sorte === "cout");
    expect(s).toMatchObject({ plat: "boeuf-riz", moinsCher: { titre: "Plat oeufs-riz" } });
  });
  test("alternative absente du stock : à défaut, en faire moins souvent", () => {
    const evts = [...serie(fois("boeuf-riz", n), 0), ...serie(fois("poulet-riz", n), 30)];
    const b = bilan(evts, catalogue, "2026-12-27", 0, ctx(["riz"]));
    expect(b.suggestions.find((x) => x.sorte === "cout")).toMatchObject({ moinsCher: null });
  });
  test("alternative dont une ligne secondaire manque au stock : pas proposée", () => {
    const evts = [...serie(fois("boeuf-riz", n), 0), ...serie(fois("poulet-riz", n), 30)];
    // Œufs et poulet là, mais pas le riz qui les accompagne.
    const b = bilan(evts, catalogue, "2026-12-27", 0, ctx(["poulet", "oeufs"]));
    expect(b.suggestions.find((x) => x.sorte === "cout")).toMatchObject({ plat: "boeuf-riz", moinsCher: null });
  });
  test("coût stable : aucune suggestion", () => {
    const evts = [...serie(fois("poulet-riz", n), 0), ...serie(fois("poulet-riz", n), 30)];
    const b = bilan(evts, catalogue, "2026-12-27", 0, ctx());
    expect(b.cout?.tendance).toBe("pareil");
    expect(b.suggestions.some((x) => x.sorte === "cout")).toBe(false);
  });
  test("sans prix : pas de ligne de coût", () => {
    const vide: ContexteCout = { prix: new Map(), central, enStock: new Set() };
    expect(bilan(serie(fois("poulet-riz", n), 0), catalogue, "2026-12-27", 0, vide).cout).toBeNull();
    expect(bilan(serie(fois("poulet-riz", n), 0), catalogue, "2026-12-27", 0).cout).toBeNull();
  });
});
