// T205 — LE CERCLE DU NON CHIFFRÉ. Une denrée achetée sans poids (la courge à
// la pièce, le sachet surgelé « sachet ») et pesée par les recettes : la première
// recette l'entamait sans un gramme, l'app la croyait entière jusqu'au plat
// suivant — qui ne se faisait pas, faute de la denrée. « Rien à acheter » sans fin.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lireCatalogue } from "./catalogue";
import { contexte, rejouer, type Evenement } from "./journal";
import { unitesReelles } from "./plancherGardeManger";
import type { Catalogue } from "./types";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")));
const ctx = contexte(catalogue);
const entree = (ingredient: string, unites: number): Evenement => ({
  sorte: "entree", jour: "2026-11-02", saisi: "2026-11-02", maj: 1,
  lignes: [{ ingredient, unites, parUnite: { amount: 1, unit: "pièce" }, zone: null, etat: "frais" }],
});
const cuisine = (plat: string, jour = "2026-11-03"): Evenement => ({
  sorte: "cuisine", jour, saisi: jour, maj: 2, repas: "diner", plat, parts: catalogue.plats.find((p) => p.id === plat)!.portions,
});
const courges = (evts: Evenement[]) => unitesReelles(rejouer(catalogue, evts, ctx, "2026-11-05").parIngredient.get("courge") ?? null);

describe("la courge à la pièce, pesée par la recette", () => {
  test("une recette de 500 g en laisse une demi-courge", () => {
    expect(courges([entree("courge", 1), cuisine("poulet-etouffee-legumes")])).toBeCloseTo(0.5, 5);
  });

  test("une recette d'un kilo finit la courge : la suivante la dira manquante", () => {
    expect(courges([entree("courge", 1), cuisine("gratin-courge-riz")])).toBe(0);
  });

  test("deux courges, un velouté d'1,5 kg : il en reste une demie", () => {
    expect(courges([entree("courge", 2), cuisine("veloute-potiron")])).toBeCloseTo(0.5, 5);
  });
});

// T205 — le sachet surgelé du fond, même cercle : « sachet » sans poids, une
// recette en grammes ne pouvait que l'entamer.
describe("le sachet surgelé du fond a un poids", () => {
  test.each(["epinards-surgeles", "petits-pois-surgeles", "champignons-surgeles"])("%s : le fond dit le kilo", (id) => {
    expect(ctx.contenu(id)).toEqual({ amount: 1000, unit: "g" });
  });

  test("un velouté de 400 g d'épinards, pris au sachet surgelé d'un kilo, en laisse 600 g", () => {
    const sachet: Evenement = {
      sorte: "entree", jour: "2026-11-02", saisi: "2026-11-02", maj: 1,
      lignes: [{ ingredient: "epinards-surgeles", unites: 1, parUnite: ctx.contenu("epinards-surgeles")!, zone: null, etat: "sec" }],
    };
    const e = rejouer(catalogue, [sachet, cuisine("veloute-epinards-frais-corail")], ctx, "2026-11-05").parIngredient.get("epinards-surgeles")!;
    expect(unitesReelles(e)).toBeCloseTo(0.6, 5);
  });
});
