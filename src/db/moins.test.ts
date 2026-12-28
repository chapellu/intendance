// T230 — le réglage « en prendre moins » et son refus, dans `reglages`.

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { vueDesCourses } from "../ecrans/courses.vue";
import { lireCatalogue } from "../model/catalogue";
import { contexte, rejouer } from "../model/journal";
import { fondARacheter } from "../model/plancherGardeManger";
import type { Catalogue } from "../model/types";
import { base } from "./schema";
import { accepterMoins, lireMoins, refuserMoins } from "./planchers";

beforeEach(async () => {
  await base.reglages.clear();
});

describe("en prendre moins", () => {
  test("accepter pose le réglage, annuler le retire", async () => {
    const defaire = await accepterMoins(base, "yaourt-nature");
    expect([...(await lireMoins(base)).actifs]).toEqual(["yaourt-nature"]);
    await defaire();
    expect((await lireMoins(base)).actifs.size).toBe(0);
  });

  test("refuser retient le nombre de réponses ; annuler l'efface", async () => {
    const defaire = await refuserMoins(base, "yaourt-nature", 2);
    expect((await lireMoins(base)).refus.get("yaourt-nature")).toBe(2);
    await defaire();
    expect((await lireMoins(base)).refus.size).toBe(0);
  });

  test("annuler une acceptation rend le refus d'avant ; revenir au `jusqua` écrit un refus", async () => {
    await refuserMoins(base, "yaourt-nature", 2);
    const defaire = await accepterMoins(base, "yaourt-nature");
    expect((await lireMoins(base)).refus.size).toBe(0);
    await defaire();
    expect((await lireMoins(base)).refus.get("yaourt-nature")).toBe(2);
    await accepterMoins(base, "yaourt-nature");
    await refuserMoins(base, "yaourt-nature", 3);
    const l = await lireMoins(base);
    expect(l.actifs.size).toBe(0);
    expect(l.refus.get("yaourt-nature")).toBe(3);
  });
});

// LE CHEMIN DE LA LISTE, DE LA BASE À LA LIGNE : le réglage écrit, relu, donné à
// `fondARacheter` (ce que `useListeDeCourses` appelle), et la quantité que
// l'article affiche. Le modèle seul ne disait pas que le fruit de la semaine,
// qui n'a pas de plancher, n'entendait jamais le réglage.
describe("en prendre moins, jusqu'à la liste de courses", () => {
  const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")));
  const OCTOBRE = 10;
  const rejeu = rejouer(catalogue, [], contexte(catalogue), "2026-10-20");
  const vide = { ...rejeu, parIngredient: new Map(), vus: new Map() };
  const planchers = [{ ingredient: "yaourt-nature", niveau: 6 }];

  const quantite = async (ingredient: string): Promise<number | undefined> => {
    const { actifs } = await lireMoins(base);
    const lignes = fondARacheter(catalogue, vide, planchers, actifs, OCTOBRE);
    return vueDesCourses(catalogue, new Map(), new Map(), lignes).articles.find((a) => a.ligne.id === ingredient)?.ligne.qty;
  };

  test.each([
    ["yaourt-nature", 9, 6],
    ["pommes", 3, 2],
    ["banane", 7, 4],
  ])("%s : %i, puis %i, et retour par « annuler » comme par les réglages", async (ingredient, avant, apres) => {
    expect(await quantite(ingredient)).toBe(avant);

    const defaire = await accepterMoins(base, ingredient);
    expect(await quantite(ingredient)).toBe(apres);
    await defaire();
    expect(await quantite(ingredient)).toBe(avant);

    // « Racheter comme avant », dans les réglages du stock.
    await accepterMoins(base, ingredient);
    await refuserMoins(base, ingredient, 2);
    expect(await quantite(ingredient)).toBe(avant);
  });
});
