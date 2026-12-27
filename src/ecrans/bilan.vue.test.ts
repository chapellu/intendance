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
