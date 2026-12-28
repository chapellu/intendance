// T235 — « Combien de parts ? » se règle sur la fiche, et tout suit.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { base, cleCreneau, jourISO } from "../db";
import { journaliserCuisson, lireJournal, observerPoids } from "../db/journal";
import { hydrater, poser, reglerCuisine } from "../db/semaine";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu } from "../model/jeu";
import { contexte, rejouer } from "../model/journal";
import { mesureDeLaFiche } from "./cuisiner.vue";

const catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const JOUR = new Date();
const plat = (id: string) => catalogue.plats.find((p) => p.id === id)!;
const SOUPE = plat("soupe-orge-petits-pois");
const cle = cleCreneau(jourISO(JOUR), "diner");

beforeEach(async () => {
  await Promise.all([base.evenements.clear(), base.creneaux.clear(), base.stock.clear()]);
});

const semaine = async () => {
  const jeu = creerJeu(catalogue, 7, JOUR);
  jeu.gardeManger = [];
  hydrater(jeu, new Map((await base.creneaux.toArray()).map((d) => [d.cle, d])));
  const i = jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "diner");
  return { jeu, i, calc: calculer(jeu) };
};

describe("les parts à cuisiner", () => {
  test("le plat prévu : la fiche et la liste de courses suivent, et un autre plat repart de zéro", async () => {
    const { jeu, i } = await semaine();
    await poser(base, jeu, i, SOUPE.id);
    await reglerCuisine(base, cle, SOUPE.portions * 2);
    const s = await semaine();
    expect(mesureDeLaFiche(s.jeu, s.calc, i, SOUPE, false)).toMatchObject({ f: 2, cuisinees: SOUPE.portions * 2 });
    expect([...s.calc.panier.values()].find((l) => l.id === "petits-pois")?.qty).toBe(400);

    await reglerCuisine(base, cle, null);
    const h = await semaine();
    expect(mesureDeLaFiche(h.jeu, h.calc, i, SOUPE, false).cuisinees).toBeNull();

    await reglerCuisine(base, cle, 8);
    await poser(base, jeu, i, "chili-sin-carne");
    expect((await base.creneaux.get(cle))?.cuisine).toBeUndefined();
  });

  test("on ne mange pas plus qu'on ne cuisine, et un plat qui se garde ne nourrit pas plus de monde", async () => {
    const { jeu, i, calc } = await semaine();
    const garde = catalogue.plats.find((p) => !p.lotEntier && p.emits.some((e) => e.kind === "reste-plat"))!;
    const mange = catalogue.plats.find((p) => !p.lotEntier && p.role === "plat" && !p.emits.length)!;
    const table = catalogue.foyer.parts;
    expect(mesureDeLaFiche(jeu, calc, i, garde, true, 1).parts).toBe(1);
    expect(mesureDeLaFiche(jeu, calc, i, garde, true, 8).parts).toBe(table);
    expect(mesureDeLaFiche(jeu, calc, i, mange, true, 8).parts).toBeCloseTo(8);
  });

  test("un objet entier reste entier", async () => {
    const { jeu, i, calc } = await semaine();
    const entier = catalogue.plats.find((p) => p.lotEntier)!;
    expect(mesureDeLaFiche(jeu, calc, i, entier, true, entier.portions + 1).f).toBe(2);
  });

  test("le stock descend de ce qu'on a cuisiné, pas de la taille habituelle", async () => {
    await observerPoids(base, "orge", 1000);
    await journaliserCuisson(base, { jour: jourISO(JOUR), repas: "diner", plat: SOUPE, parts: 2.5, cuisinees: SOUPE.portions * 2 });
    const r = rejouer(catalogue, await lireJournal(base), contexte(catalogue), jourISO(JOUR));
    expect(r.parIngredient.get("orge")?.grammes).toBe(600);
  });
});
