// « On mange ça » — T229. Un repas sans recette se décompte du stock, occupe son
// créneau, et se défait. La règle de débit est écrite en tête de `model/depannage.ts`.

import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { lireCatalogue } from "../model/catalogue";
import { COLIN_G, depannages, FECULENT_G, FROMAGE_G, LEGUME_G, POMME_DE_TERRE_G, prisesDuRepas } from "../model/depannage";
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
      ligne("fromage-rape", 1, "sec", 400),
      ligne("courgettes-surgelees", 1, "sec", 1000),
      ligne("legumes-surgeles", 1, "sec"),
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

  test("un fromage et un surgelé pesés perdent une portion, et restent entamés", async () => {
    const r = await rejeu();
    const parts = vide.foyer.parts;
    const d = { denrees: [{ id: "pates", nom: "pâtes" }, { id: "courgettes-surgelees", nom: "courgettes" }, { id: "fromage-rape", nom: "fromage râpé" }] };
    expect(prisesDuRepas(vide, d, r)).toEqual([
      { ingredient: "pates", grammes: FECULENT_G * parts },
      { ingredient: "courgettes-surgelees", grammes: LEGUME_G * parts },
      { ingredient: "fromage-rape", grammes: FROMAGE_G * parts },
    ]);

    const id = (await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT))!;
    const apres = await rejeu();
    expect(apres.parIngredient.get("fromage-rape")!.grammes).toBe(400 - FROMAGE_G * parts);
    expect(apres.parIngredient.get("courgettes-surgelees")!.grammes).toBe(1000 - LEGUME_G * parts);

    await annulerEvenement(base, id);
    const avant = await rejeu();
    expect(avant.parIngredient.get("fromage-rape")!.grammes).toBe(400);
    expect(avant.parIngredient.get("courgettes-surgelees")!.grammes).toBe(1000);
  });

  test("on ne retire jamais plus que ce qui reste", async () => {
    const r = await rejeu();
    const d = { denrees: [{ id: "fromage-rape", nom: "fromage râpé" }] };
    const [p] = prisesDuRepas(vide, d, { ...r, parIngredient: new Map([["fromage-rape", { ...r.parIngredient.get("fromage-rape")!, grammes: 10 }]]) } as never);
    expect(p).toEqual({ ingredient: "fromage-rape", grammes: 10 });
  });

  test("non pesé : le premier repas ouvre le lot, le suivant le finit, sans un gramme inventé", async () => {
    const d = { denrees: [{ id: "legumes-surgeles", nom: "légumes surgelés" }] };
    expect(prisesDuRepas(vide, d, await rejeu())).toEqual([{ ingredient: "legumes-surgeles", entame: true }]);

    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);
    const ouvert = (await rejeu()).parIngredient.get("legumes-surgeles")!;
    expect(ouvert.unites).toBe(1);
    expect(ouvert.grammes).toBeNull();

    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "dejeuner" }, MAINTENANT);
    expect((await rejeu()).parIngredient.has("legumes-surgeles")).toBe(false);
  });

  test.each(["sec", "frais"] as const)(
    "un morceau rentré sans poids (%s) ne se pèse pas au fond : il s'ouvre, puis se finit",
    async (etat) => {
      // Le fond dit qu'un morceau de fromage râpé fait 400 g ; le lot, lui, n'a
      // pas été pesé. Aucune portion n'en est retirée.
      expect(contexte(vide).contenu("fromage-rape")).not.toBeNull();
      await base.evenements.clear();
      await base.evenements.add(entree([{ ingredient: "fromage-rape", unites: 1, zone: null, etat, parUnite: null }]));
      const d = { denrees: [{ id: "fromage-rape", nom: "fromage râpé" }] };
      expect(prisesDuRepas(vide, d, await rejeu())).toEqual([{ ingredient: "fromage-rape", entame: true }]);

      const id = (await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT))!;
      const ouvert = (await rejeu()).parIngredient.get("fromage-rape")!;
      expect(ouvert.unites).toBe(1);
      expect(ouvert.lots.map((l) => l.etat)).toEqual(["entame"]);
      expect(ouvert.lots[0]!.entame).toBeNull();

      await annulerEvenement(base, id);
      const rendu = (await rejeu()).parIngredient.get("fromage-rape")!;
      expect(rendu.lots.map((l) => [l.etat, l.unites, l.entame])).toEqual([[etat, 1, null]]);

      await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);
      await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "dejeuner" }, MAINTENANT);
      expect((await rejeu()).parIngredient.has("fromage-rape")).toBe(false);
    },
  );

  test.each([
    ["pomme-de-terre", "pommes de terre", 2000, POMME_DE_TERRE_G],
    ["colin-surgele", "colin", 1000, COLIN_G],
  ] as const)("%s pesé : le sac ou le sachet reste entamé, moins la portion de la table", async (id, nom, total, portion) => {
    await base.evenements.clear();
    await base.evenements.add(entree([ligne(id, 1, "sec", total)]));
    const d = { denrees: [{ id, nom }] };
    const g = portion * vide.foyer.parts;
    expect(prisesDuRepas(vide, d, await rejeu())).toEqual([{ ingredient: id, grammes: g }]);

    const evt = (await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT))!;
    const apres = (await rejeu()).parIngredient.get(id)!;
    expect(apres.grammes).toBe(total - g);
    expect(apres.unites).toBe(1);

    await annulerEvenement(base, evt);
    expect((await rejeu()).parIngredient.get(id)!.grammes).toBe(total);
  });

  test("jamais plus que ce qui reste en pommes de terre", async () => {
    await base.evenements.clear();
    await base.evenements.add(entree([ligne("pomme-de-terre", 1, "sec", 100)]));
    const d = { denrees: [{ id: "pomme-de-terre", nom: "pommes de terre" }] };
    expect(prisesDuRepas(vide, d, await rejeu())).toEqual([{ ingredient: "pomme-de-terre", grammes: 100 }]);
  });

  test.each([
    ["pomme-de-terre", "pommes de terre"],
    ["colin-surgele", "colin"],
  ])("%s non pesé : le premier repas ouvre le lot, le suivant le finit", async (id, nom) => {
    await base.evenements.clear();
    await base.evenements.add(entree([{ ingredient: id, unites: 1, zone: null, etat: "sec", parUnite: null }]));
    const d = { denrees: [{ id, nom }] };
    expect(prisesDuRepas(vide, d, await rejeu())).toEqual([{ ingredient: id, entame: true }]);
    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "diner" }, MAINTENANT);
    // Le poids que le fond prête au paquet ne compte pas : le lot est ouvert, sans portion.
    const ouvert = (await rejeu()).parIngredient.get(id)!;
    expect(ouvert.unites).toBe(1);
    expect(ouvert.lots.map((l) => l.etat)).toEqual(["entame"]);
    expect(ouvert.lots[0]!.entame).toBeNull();
    await mangerSansRecette(base, vide, d, { jour: JOUR, repas: "dejeuner" }, MAINTENANT);
    expect((await rejeu()).parIngredient.has(id)).toBe(false);
  });

  test("les pommes de terre ne sont proposées que s'il en reste une portion pour la table", async () => {
    const idees = async (grammes?: number) => {
      await base.evenements.clear();
      await base.evenements.add(entree([
        ligne("pomme-de-terre", 1, "sec", grammes), ligne("haricots-verts-surgeles", 1, "sec"), ligne("colin-surgele", 1, "sec"),
      ]));
      const r = await rejeu();
      return depannages(vide, new Set(r.parIngredient.keys()), r).flatMap((x) => x.denrees.map((y) => y.id));
    };
    expect(await idees(POMME_DE_TERRE_G * vide.foyer.parts - 1)).not.toContain("pomme-de-terre");
    expect(await idees(POMME_DE_TERRE_G * vide.foyer.parts)).toContain("pomme-de-terre");
    expect(await idees()).toContain("pomme-de-terre");
  });

  test("un événement d'avant, `{ ingredient }` seul, se rejoue comme avant : une unité", async () => {
    await base.evenements.add({
      sorte: "sansRecette", jour: JOUR, repas: "diner", parts: 2, saisi: JOUR, maj: 9,
      prises: [{ ingredient: "fromage-rape" }, { ingredient: "sauce-bolognaise-bocal" }],
    } as never);
    const r = await rejeu();
    expect(r.parIngredient.has("fromage-rape")).toBe(false);
    expect(r.parIngredient.get("sauce-bolognaise-bocal")!.unites).toBe(1);
  });

  test("une quantité dite sort telle quelle, jamais sous zéro, et l'annuler rend le stock exact", async () => {
    await base.evenements.add(entree([ligne("oeufs", 1, "sec"), ligne("thon-boite", 3, "conserve", 140), ligne("riz", 1, "sec", 1000)]) as never);
    const stock = async () => {
      const r = await rejeu();
      return ["oeufs", "thon-boite", "riz", "sardines-boite"].map((id) => {
        const lots = r.parIngredient.get(id)?.lots ?? [];
        return lots.reduce((s, l) => s + (l.entame ?? 0) + l.unites * (id === "thon-boite" || id === "sardines-boite" ? 1 : l.parUnite!.amount), 0);
      });
    };
    expect(await stock()).toEqual([6, 3, 1000, 1]);
    const denrees = [
      { id: "oeufs", nom: "œufs", dite: { pieces: 2 } },
      { id: "thon-boite", nom: "thon", dite: { unites: 2 } },
      { id: "riz", nom: "riz", dite: { grammes: 200 } },
      { id: "sardines-boite", nom: "sardines", dite: { unites: 9 } },
    ];
    const id = (await mangerSansRecette(base, vide, { denrees }, { jour: JOUR, repas: "diner" }, MAINTENANT))!;
    expect(await stock()).toEqual([4, 1, 800, 0]);
    await annulerEvenement(base, id);
    expect(await stock()).toEqual([6, 3, 1000, 1]);
  });
});
