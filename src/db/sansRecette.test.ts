// « On mange ça » — T229. Un repas sans recette se décompte du stock, occupe son
// créneau, et se défait. La règle de débit est écrite en tête de `model/depannage.ts`.

import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { lireCatalogue } from "../model/catalogue";
import { depannages, FECULENT_G, prisesDuRepas } from "../model/depannage";
import { contexte, rejouer, type Evenement, type EvtEntree } from "../model/journal";
import type { Catalogue } from "../model/types";
import { annulerEvenement, dejaCuisine, lireJournal, mangerSansRecette } from "./journal";
import { Base } from "./schema";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")));
// Le relevé du catalogue ne compte pas : ce placard-ci, et rien d'autre.
const vide: Catalogue = { ...catalogue, gardeManger: { ...catalogue.gardeManger, denrees: [] } };
const JOUR = "2026-12-27";
const MAINTENANT = new Date(2026, 11, 27, 15, 0);

let base: Base;
let n = 0;

const ligne = (ingredient: string, unites: number, etat: "sec" | "bocal" | "conserve", grammes?: number) => ({
  ingredient, unites, zone: null, etat, parUnite: grammes ? { amount: grammes, unit: "g" } : null,
});
const entree = (lignes: EvtEntree["lignes"]): Evenement => ({
  sorte: "entree", jour: JOUR, saisi: JOUR, maj: 1, lignes,
}) as Evenement;

const rejeu = async () => rejouer(vide, await lireJournal(base), contexte(vide), JOUR);
const unites = async (id: string) => (await rejeu()).parIngredient.get(id)?.unites ?? 0;

beforeEach(async () => {
  n += 1;
  base = new Base(`test-sans-recette-${n}`);
  await base.open();
  await base.evenements.add(
    entree([
      ligne("pates", 1, "sec", 500),
      ligne("sauce-bolognaise-bocal", 2, "bocal"),
      ligne("couscous", 1, "sec"),
      ligne("ratatouille-boite", 1, "conserve"),
      ligne("sardines-boite", 1, "conserve"),
    ]) as never,
  );
});

describe("T229 — « On mange ça »", () => {
  test("rien ne se débite tant qu'on n'a pas touché", async () => {
    const r = await rejeu();
    expect(depannages(vide, new Set(r.parIngredient.keys()), r)).not.toEqual([]);
    expect(await dejaCuisine(base, JOUR, "diner")).toBe(false);
    expect(await unites("sauce-bolognaise-bocal")).toBe(2);
  });

  test("un bocal perd une unité, un féculent pesé sa portion du foyer", async () => {
    const r = await rejeu();
    const d = depannages(vide, new Set(r.parIngredient.keys()), r).find((x) => x.denrees[0]!.id === "pates")!;
    expect(prisesDuRepas(vide, d, r)).toEqual([
      { ingredient: "pates", grammes: FECULENT_G * vide.foyer.parts },
      { ingredient: "sauce-bolognaise-bocal" },
    ]);

    expect(await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT)).not.toBeNull();

    const apres = await rejeu();
    expect(apres.parIngredient.get("sauce-bolognaise-bocal")!.unites).toBe(1);
    // 500 g − 150 g : le paquet est entamé, et il en reste 350 g.
    expect(apres.parIngredient.get("pates")!.grammes).toBe(500 - FECULENT_G * vide.foyer.parts);
  });

  test("une boîte épuisée n'est plus proposée ; un féculent non pesé part en entier", async () => {
    const r = await rejeu();
    const ds = depannages(vide, new Set(r.parIngredient.keys()), r);
    const d = ds.find((x) => x.denrees.some((y) => y.id === "sardines-boite"))!;
    expect(d.denrees.map((x) => x.id)).toEqual(["couscous", "ratatouille-boite", "sardines-boite"]);
    expect(prisesDuRepas(vide, d, r)).toEqual([
      { ingredient: "couscous", tout: true },
      { ingredient: "ratatouille-boite" },
      { ingredient: "sardines-boite" },
    ]);

    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);

    const apres = await rejeu();
    for (const id of ["couscous", "ratatouille-boite", "sardines-boite"]) expect(apres.parIngredient.has(id), id).toBe(false);
    const idees = depannages(vide, new Set(apres.parIngredient.keys()), apres);
    for (const x of idees) for (const y of x.denrees) expect(["couscous", "ratatouille-boite", "sardines-boite"]).not.toContain(y.id);
  });

  test("le créneau est mangé ; un second toucher ne débite pas deux fois", async () => {
    const r = await rejeu();
    const d = depannages(vide, new Set(r.parIngredient.keys()), r)[0]!;
    const premier = await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);
    expect(premier).not.toBeNull();
    expect(await dejaCuisine(base, JOUR, "diner")).toBe(true);
    expect(await dejaCuisine(base, JOUR, "dejeuner")).toBe(false);
    const avant = await unites("sauce-bolognaise-bocal");
    expect(await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT)).toBeNull();
    expect(await unites("sauce-bolognaise-bocal")).toBe(avant);
    expect((await lireJournal(base)).filter((e) => e.sorte === "sansRecette")).toHaveLength(1);
  });

  test("l'événement est daté du jour, sans plat ni cuisson", async () => {
    const r = await rejeu();
    const d = depannages(vide, new Set(r.parIngredient.keys()), r)[0]!;
    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);
    const evts = await lireJournal(base);
    expect(evts.filter((e) => e.sorte === "cuisine")).toEqual([]);
    expect(evts.find((e) => e.sorte === "sansRecette")).toMatchObject({ jour: JOUR, repas: "diner", parts: vide.foyer.parts });
  });

  test("annuler rend au stock ce qui a été pris et libère le créneau", async () => {
    const r = await rejeu();
    const d = depannages(vide, new Set(r.parIngredient.keys()), r)[0]!;
    const id = (await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT))!;
    expect(await unites("sauce-bolognaise-bocal")).toBe(1);
    await annulerEvenement(base, id);
    expect(await unites("sauce-bolognaise-bocal")).toBe(2);
    expect((await rejeu()).parIngredient.get("pates")!.grammes).toBe(500);
    expect(await dejaCuisine(base, JOUR, "diner")).toBe(false);
  });
});
