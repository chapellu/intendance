// T233 — la liste de courses lit le même stock que « Ce soir ».
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { ajouterAuStock, base, cocher, jourISO, lireCourses, rentrerLesCoches } from "../db";
import { hydraterGardeManger } from "../db/gardeManger";
import { lireJournal, observerIngredient } from "../db/journal";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu } from "../model/jeu";
import { contexte, rejouer, type Evenement } from "../model/journal";
import { sousLeurPlancher } from "../model/plancherGardeManger";
import { texteDeLaListe, vueDesCourses } from "./courses.vue";

const catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const PLAT = "soupe-orge-petits-pois"; // 200 g de petits pois
const JOUR = new Date();

beforeEach(async () => {
  await base.evenements.clear();
  await base.courses.clear();
});

const rejeu = async () => rejouer(catalogue, await lireJournal(base), contexte(catalogue), jourISO(JOUR));
const semaine = async (soirs = 1) => {
  const jeu = creerJeu(catalogue, 7, JOUR);
  jeu.creneaux.flatMap((c, i) => (c.repas === "diner" ? [i] : [])).slice(0, soirs).forEach((i) => (jeu.choix[i] = PLAT));
  jeu.parts = jeu.creneaux.map(() => jeu.plats[PLAT]!.portions);
  hydraterGardeManger(jeu, await rejeu());
  return calculer(jeu);
};
const pois = (c: Awaited<ReturnType<typeof semaine>>) => [...c.panier.values()].filter((l) => l.id.startsWith("petits-pois"));
const surgeles = (grammes: number) =>
  ajouterAuStock(base, {
    ingredient: "petits-pois-surgeles", unites: 1, zone: "congelo", mot: "sachet", parUnite: { amount: grammes, unit: "g" },
  });

describe("ce qu'on a ne se rachète pas", () => {
  test("des petits pois surgelés ajoutés au congélateur couvrent les « petits pois frais (ou surgelés) »", async () => {
    expect(pois(await semaine())).toHaveLength(1);
    await surgeles(1000);
    expect(pois(await semaine())).toEqual([]);
  });

  test("il y en a, mais pas assez : la liste demande ce qui manque", async () => {
    await surgeles(300);
    expect(pois(await semaine(1))).toEqual([]);
    expect(pois(await semaine(2))).toMatchObject([{ id: "petits-pois-surgeles", qty: 100, unit: "g", n: 1 }]);
  });

  test("ranger un article ne l'efface pas : il passe sous « Déjà rangés »", async () => {
    const avant = await semaine();
    const v = vueDesCourses(catalogue, avant.panier, new Map(), [], 0, [], avant.couverts);
    const a = v.articles.find((x) => x.ligne.id === "petits-pois")!;
    await cocher(base, a.cle, true);
    await rentrerLesCoches(base, v.panier);
    const apres = await semaine();
    expect(pois(apres)).toEqual([]);
    const w = vueDesCourses(catalogue, apres.panier, await lireCourses(base), [], 0, [], apres.couverts);
    expect(w.articles.find((x) => x.cle === a.cle)).toMatchObject({ rentre: true });
  });
});

describe("le fond compte ce qu'on voit", () => {
  const manque = async (ingredient: string, niveau: number) =>
    sousLeurPlancher(catalogue, await rejeu(), [{ ingredient, niveau }])[0];

  test("deux boîtes de sardines de 115 g sont deux boîtes", async () => {
    await ajouterAuStock(base, { ingredient: "sardines-boite", unites: 2, zone: null, mot: "boîte", parUnite: { amount: 115, unit: "g" } });
    expect(await manque("sardines-boite", 2)).toBeUndefined();
  });

  test("un demi-sachet reste un demi-sachet", async () => {
    await surgeles(500);
    expect(await manque("petits-pois-surgeles", 1)).toMatchObject({ a: 0.5 });
  });

  test("à zéro par la ration, ce n'est pas sûr ; à zéro sous un œil, si", async () => {
    const jour = (n: number) => jourISO(new Date(JOUR.getTime() - n * 86_400_000));
    const evt = (e: object) => base.evenements.add({ saisi: jour(3), maj: 1, ...e } as never);
    await evt({ sorte: "observation", portee: "ingredient", zone: null, jour: jour(3), constats: [{ ingredient: "yaourt-nature", unites: 1 }] } satisfies Partial<Evenement>);
    const l = await manque("yaourt-nature", 6);
    expect(l).toMatchObject({ a: 0 });
    expect(l!.confiance).not.toBe("sur");
    await observerIngredient(base, "yaourt-nature", 0);
    expect((await manque("yaourt-nature", 6))!.confiance).toBe("sur");
  });

  test("jamais compté : une question à part, et « Il en faut » en fait un achat", async () => {
    const vue = async () =>
      vueDesCourses(catalogue, new Map(), new Map(), sousLeurPlancher(catalogue, await rejeu(), [{ ingredient: "miso-blanc", niveau: 1 }]));
    const avant = await vue();
    expect(avant.articles[0]!.aVerifier).toBe(true);
    const texte = texteDeLaListe(avant.articles, null, "2026-12-28");
    expect(texte).toMatch(/À VÉRIFIER \(1\)/);
    expect(texte).not.toMatch(/À CHERCHER \(/);
    const { id } = { id: await observerIngredient(base, "miso-blanc", 0) };
    expect((await vue()).articles[0]!.aVerifier).toBeUndefined();
    await base.evenements.delete(id);
    await observerIngredient(base, "miso-blanc", 1);
    expect((await vue()).articles).toEqual([]);
  });
});
