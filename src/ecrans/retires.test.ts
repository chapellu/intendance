// T237 — retirer un article de la liste de courses.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { base, lirePlanchersDenrees, poserPlancherDenree } from "../db";
import { ajouterALaListe, lireAAcheter } from "../db/aAcheter";
import { cesserDeGarder, lireRetraits, remettreArticle, retirerArticle } from "../db/retires";
import type { LignePanier } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { contexte, rejouer } from "../model/journal";
import { sousLeurPlancher } from "../model/plancherGardeManger";
import { ajouteJours } from "../model/rythmeMaison";
import { jourISO } from "../db";
import { aAcheterEncore, vueDesCourses } from "./courses.vue";

const catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const ID = "oignon-rouge";
const CLE = `${ID}|pièce`;
const JOUR = jourISO(new Date());

beforeEach(async () => {
  await base.reglages.clear();
});

const semaine = (qty: number): Map<string, LignePanier> => new Map([[CLE, { id: ID, nom: "oignon rouge", qty, unit: "pièce", n: 1 }]]);
const vue = async (panier: Map<string, LignePanier> = new Map(), jour = JOUR) => {
  const sous = sousLeurPlancher(catalogue, rejouer(catalogue, [], contexte(catalogue), JOUR), await lirePlanchersDenrees(base));
  return vueDesCourses(catalogue, panier, new Map(), sous.filter((p) => p.ingredient === ID), 0, await lireAAcheter(base), new Map(), await lireRetraits(base, jour));
};
const ids = (v: Awaited<ReturnType<typeof vue>>) => ({ liste: v.articles.map((a) => a.ligne.id), retires: v.retires.map((a) => a.ligne.id) });
const SUR = { liste: [ID], retires: [] };
const HORS = { liste: [], retires: [ID] };

describe("ce que le fond demande", () => {
  beforeEach(() => poserPlancherDenree(base, ID, 1));

  test("retiré, il quitte la liste et ce qu'on copie ; une semaine plus tard il revient", async () => {
    expect(ids(await vue())).toEqual(SUR);
    await retirerArticle(base, { ingredient: ID, mains: [] });
    expect(ids(await vue())).toEqual(HORS);
    expect(aAcheterEncore(await vue())).toEqual([]);
    expect(ids(await vue(undefined, ajouteJours(JOUR, 6)))).toEqual(HORS);
    expect(ids(await vue(undefined, ajouteJours(JOUR, 7)))).toEqual(SUR);
  });

  test("annuler et remettre le ramènent", async () => {
    const defaire = await retirerArticle(base, { ingredient: ID, mains: [] });
    await defaire();
    expect(ids(await vue())).toEqual(SUR);
    await retirerArticle(base, { ingredient: ID, mains: [] });
    await remettreArticle(base, ID);
    expect(ids(await vue())).toEqual(SUR);
  });

  test("un plat qui en demande le ramène", async () => {
    await retirerArticle(base, { ingredient: ID, mains: [] });
    expect(ids(await vue(semaine(1)))).toEqual(SUR);
  });

  test("ne plus en garder d'avance : il ne revient plus, sauf pour un plat ; et ça s'annule", async () => {
    await retirerArticle(base, { ingredient: ID, mains: [] });
    const defaire = await cesserDeGarder(base, ID);
    expect(ids(await vue(undefined, ajouteJours(JOUR, 30)))).toEqual({ liste: [], retires: [] });
    expect(ids(await vue(semaine(1)))).toEqual(SUR);
    await defaire();
    expect(ids(await vue())).toEqual(HORS);
  });
});

describe("ce qu'un plat demande", () => {
  const retirer = (qty: number) => retirerArticle(base, { ingredient: ID, mains: [], ligne: { cle: CLE, qty } });

  test("retiré, il ne revient que si on en demande davantage", async () => {
    await retirer(2);
    expect(ids(await vue(semaine(2)))).toEqual(HORS);
    expect(ids(await vue(semaine(1)))).toEqual(HORS);
    expect(ids(await vue(semaine(3)))).toEqual(SUR);
  });

  test("le plat s'en va : le fond ne le ramène pas", async () => {
    await poserPlancherDenree(base, ID, 1);
    await retirer(2);
    expect(ids(await vue())).toEqual(HORS);
  });
});

describe("ce qu'on a mis à la main", () => {
  test("retirer efface la demande, annuler la remet, et la redemander gagne sur le retrait", async () => {
    await poserPlancherDenree(base, ID, 1);
    await ajouterALaListe(base, { ingredient: ID, nom: "oignon rouge", unites: 2 });
    const defaire = await retirerArticle(base, { ingredient: ID, mains: await lireAAcheter(base) });
    expect(await lireAAcheter(base)).toEqual([]);
    expect(ids(await vue())).toEqual(HORS);
    await defaire();
    expect(await lireAAcheter(base)).toHaveLength(1);
    await retirerArticle(base, { ingredient: ID, mains: await lireAAcheter(base) });
    await ajouterALaListe(base, { ingredient: ID, nom: "oignon rouge", unites: 1 });
    expect(ids(await vue())).toEqual(SUR);
  });
});
