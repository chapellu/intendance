import { describe, expect, test } from "vitest";
import type { Evenement } from "../model/journal";
import type { Catalogue } from "../model/types";
import { PAS_ASSEZ, PHRASE_VIDE, vueDuBilan } from "./bilan.vue";

const catalogue = { plats: [{ id: "gratin", accepts: [] }] } as unknown as Catalogue;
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
