import { describe, expect, test } from "vitest";
import type { Evenement } from "../model/journal";
import type { Catalogue } from "../model/types";
import { PAS_ASSEZ, PHRASE_VIDE, vueDuBilan } from "./bilan.vue";

const catalogue = { rayons: { aliases: {} }, plats: [{ id: "gratin", apports: { legumes: [] }, ingredients: [], avec: [], accepts: [] }] } as unknown as Catalogue;
const jete = (jour: string, ingredient: string): Evenement =>
  ({ sorte: "devenir", jour, saisi: jour, maj: 0, ingredient, devenu: "jete" }) as Evenement;
const cuisine = (jour: string): Evenement =>
  ({ sorte: "cuisine", jour, saisi: jour, maj: 0, repas: "diner", plat: "gratin", parts: 2 }) as Evenement;

describe("vueDuBilan", () => {
  test("journal vide : une phrase, aucun chiffre", () => {
    const v = vueDuBilan([], catalogue, "2026-12-27", 0);
    expect(v).toMatchObject({ vide: true, phraseVide: PHRASE_VIDE, jete: null, restes: null, suggestions: [] });
  });
  test("peu de repas : le constat se lit, la comparaison dit qu'elle manque", () => {
    const v = vueDuBilan([cuisine("2026-12-26"), jete("2026-12-26", "poireau")], catalogue, "2026-12-27", 0);
    expect(v.jete?.constat).toContain("Jeté 1 fois");
    expect(v.jete?.comparaison).toBe(PAS_ASSEZ);
    expect(v.suggestions).toEqual([]);
  });
  test("le jeté qui se dégrade : phrase d'action sur l'ingrédient", () => {
    const evts: Evenement[] = [];
    for (let i = 0; i < 5; i++) evts.push(cuisine(`2026-12-${20 + i}`), cuisine(`2026-11-${10 + i}`));
    evts.push(jete("2026-12-20", "poireau"), jete("2026-12-21", "poireau"));
    const v = vueDuBilan(evts, catalogue, "2026-12-27", 0);
    expect(v.suggestions).toEqual(["Poireau, jeté 2 fois : en prendre moins la prochaine fois."]);
  });
});

describe("légumes et saison en phrases", () => {
  const plat = (id: string, legumes: string[], ing: string) => ({
    id, titre: `Plat ${id}`, accepts: [], apports: { legumes }, ingredients: [{ id: ing }], avec: [],
  });
  const cat = {
    plats: [plat("soupe", ["racine"], "potiron"), plat("pates", [], "pates"), plat("gratin", ["chou"], "chou")],
    rayons: { aliases: {} },
    saisons: { mois: { potiron: [11, 12], chou: [12] } },
  } as unknown as Catalogue;
  const repas = (id: string, n: number, depart: number): Evenement[] =>
    Array.from({ length: n }, (_, i) => ({ ...cuisine(`2026-12-27`), plat: id, jour: new Date(Date.UTC(2026, 11, 27 - depart - i)).toISOString().slice(0, 10) }) as Evenement);

  test("des phrases, pas de pourcentage ; les repas écartés sont dits", () => {
    const v = vueDuBilan([...repas("soupe", 3, 0), ...repas("pates", 2, 3), ...repas("soupe", 5, 30)], cat, "2026-12-27", 0);
    expect(v.legumes?.constat).toBe("3 repas sur 5 avec des légumes ces 30 derniers jours.");
    expect(v.saison?.constat).toBe("3 repas de saison sur 3 repas concernés ces 30 derniers jours (2 sans ingrédient à saison, non comptés).");
    expect(v.legumes?.comparaison).toContain("moins bien (5 repas sur 5 les 30 jours d’avant)");
    expect(JSON.stringify(v)).not.toContain("%");
  });
  test("la suggestion nomme le plat de saison", () => {
    const v = vueDuBilan([...repas("pates", 5, 0), ...repas("soupe", 5, 30)], cat, "2026-12-27", 0);
    expect(v.suggestions).toContain("Pour remettre des légumes au menu : Plat gratin, de saison ce mois-ci.");
  });
});

describe("le coût en phrases", () => {
  // Prix FICTIFS.
  const ligne = (id: string, qty: number) => ({ id, ref: id, nom: id, qty, unit: "g", base: false, assaisonnement: false, central: true });
  const plat = (id: string, ing: string, qty: number) => ({
    id, titre: `Plat ${id}`, portions: 4, accepts: [], apports: { legumes: [] }, ingredients: [ligne(ing, qty)],
    avec: [], cuisinable: true, role: "plat", emits: [], lotEntier: false,
  });
  const cat = { plats: [plat("cher", "a", 1000), plat("bon", "b", 1000)], rayons: { aliases: {} } } as unknown as Catalogue;
  const ctx = (prix: Map<string, { g: number }>) => ({ prix, central: () => true, enStock: new Set(["b"]) });
  const jour = (d: number) => new Date(Date.UTC(2026, 11, 27 - d)).toISOString().slice(0, 10);
  const repas = (id: string, depart: number): Evenement[] =>
    Array.from({ length: 5 }, (_, i) => ({ ...cuisine(jour(depart + i)), plat: id, parts: 4, jour: jour(depart + i) }) as Evenement);
  const prix = new Map([["a", { g: 0.01 }], ["b", { g: 0.002 }]]);

  test("coût moyen sur N repas chiffrés sur M, arrondi à 10 centimes, et la suggestion", () => {
    const v = vueDuBilan([...repas("cher", 0), ...repas("bon", 30)], cat, "2026-12-27", 0, ctx(prix));
    expect(v.cout?.constat).toBe("Coût moyen sur 5 repas chiffrés sur 5 : 2,50 € la part, ces 30 derniers jours.");
    expect(v.cout?.comparaison).toBe("C’est moins bien (0,50 € la part, sur 5 repas chiffrés sur 5, les 30 jours d’avant).");
    expect(v.suggestions).toEqual([
      "Le coût par part monte : Plat cher a le plus pesé (2,50 € la part). Plat bon coûte moins (0,50 € la part) et se fait avec le stock.",
    ]);
  });
  test("moins de 5 repas chiffrés d'un côté : rien", () => {
    const v = vueDuBilan([...repas("cher", 0), ...repas("bon", 30).slice(1)], cat, "2026-12-27", 0, ctx(prix));
    expect(v.cout).toBeNull();
    expect(v.suggestions).toEqual([]);
  });
  test("sans prix : la ligne n'apparaît pas, le reste se lit", () => {
    const v = vueDuBilan([...repas("cher", 0), ...repas("bon", 30)], cat, "2026-12-27", 0, ctx(new Map()));
    expect(v.cout).toBeNull();
    expect(v.vide).toBe(false);
    expect(v.legumes).not.toBeNull();
  });
});
