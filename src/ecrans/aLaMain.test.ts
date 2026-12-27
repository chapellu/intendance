// T215 — « Ajouter à la liste » : ce qu'un doigt (ou Claude) met sur la liste
// de courses, et comment ça en sort.

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { ajouterAuStock, annulerAjout, base, lireCourses, rentrer } from "../db";
import { ajouterALaListe, lireAAcheter, redemander, remettreALaListe, retirerDeLaListe } from "../db/aAcheter";
import { lireJournal } from "../db/journal";
import { encoreAAcheter, type LigneAAcheter } from "../model/aAcheter";
import { articles, calculer, type Calcul } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu } from "../model/jeu";
import type { Evenement } from "../model/journal";
import { UNITE_PLANCHER, type LignePlancher } from "../model/plancherGardeManger";
import type { Catalogue } from "../model/types";
import { aLaMainVisibles, quantiteDeLArticle, raisonDeLArticle, texteDeLaListe, vueDesCourses } from "./courses.vue";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);

let calc: Calcul;
beforeEach(async () => {
  const jeu = creerJeu(catalogue, 7, new Date("2026-08-17T12:00:00Z"));
  jeu.choix[jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "diner")] = "lasagnes";
  calc = calculer(jeu);
  await Promise.all([base.courses.clear(), base.reglages.clear(), base.evenements.clear()]);
});

const ligne = (p: Partial<LigneAAcheter> & { ingredient: string }): LigneAAcheter => ({
  nom: p.ingredient.replace(/-/g, " "),
  unites: 1,
  ajouteLe: new Date(2026, 11, 21, 9).getTime(),
  ...p,
});

const entree = (ingredient: string, jour: string, maj: number, unites = 1): Evenement => ({
  sorte: "entree",
  jour,
  saisi: jour,
  maj,
  lignes: [{ ingredient, unites, parUnite: null, zone: null, etat: "sec" }],
});

describe("ce qui reste à acheter", () => {
  const PT = ligne({ ingredient: "papier-toilette" });

  test("une entrée du même ingrédient, d'après l'ajout, la satisfait", () => {
    expect(encoreAAcheter([PT], [])).toEqual([PT]);
    expect(encoreAAcheter([PT], [entree("papier-toilette", "2026-12-21", PT.ajouteLe + 1)])).toEqual([]);
  });

  test("une entrée de la même milliseconde ne la satisfait pas : dans le doute, elle reste sur la liste", () => {
    expect(encoreAAcheter([PT], [entree("papier-toilette", "2026-12-21", PT.ajouteLe)])).toEqual([PT]);
  });

  test("une entrée d'avant l'ajout ne la satisfait pas", () => {
    expect(encoreAAcheter([PT], [entree("papier-toilette", "2026-12-20", PT.ajouteLe - 1)])).toEqual([PT]);
  });

  test("un vieux ticket importé après l'ajout ne la satisfait pas : il raconte des courses d'avant", () => {
    // Saisi après (maj), mais l'achat date de la veille (jour).
    expect(encoreAAcheter([PT], [entree("papier-toilette", "2026-12-20", PT.ajouteLe + 60_000)])).toEqual([PT]);
  });

  test("un autre ingrédient, ou zéro unité, ne la satisfait pas", () => {
    const j = [entree("beurre", "2026-12-21", PT.ajouteLe + 1), entree("papier-toilette", "2026-12-21", PT.ajouteLe + 1, 0)];
    expect(encoreAAcheter([PT], j)).toEqual([PT]);
  });

  test("les alias du catalogue comptent", () => {
    const [alias, cible] = Object.entries(catalogue.rayons.aliases)[0]!;
    const l = ligne({ ingredient: cible });
    expect(encoreAAcheter([l], [entree(alias, "2026-12-21", l.ajouteLe + 1)], catalogue.rayons.aliases)).toEqual([]);
  });
});

describe("la base", () => {
  test("une clé par ingrédient : le second ajout remplace le premier et rend l'ancien", async () => {
    expect(await ajouterALaListe(base, { ingredient: "pates", nom: "pâtes", unites: 2 }, 1_000)).toBeNull();
    const avant = await ajouterALaListe(base, { ingredient: "pates", nom: "pâtes", unites: 3, par: "Claude" }, 2_000);
    expect(avant?.unites).toBe(2);
    expect(await lireAAcheter(base)).toEqual([
      { ingredient: "pates", nom: "pâtes", unites: 3, ajouteLe: 2_000, par: "Claude" },
    ]);
    // Annuler remet exactement l'ancienne.
    await remettreALaListe(base, { ingredient: "pates" }, avant);
    expect(await lireAAcheter(base)).toEqual([avant]);
  });

  test("les quantités se comptent en entiers, au moins un", async () => {
    await ajouterALaListe(base, { ingredient: "pates", nom: "pâtes", unites: 0 });
    await ajouterALaListe(base, { ingredient: "riz", nom: "riz", unites: 2.6 });
    expect((await lireAAcheter(base)).map((l) => l.unites)).toEqual([1, 3]);
  });

  test("retirer l'enlève ; remettre sans ancienne aussi", async () => {
    await ajouterALaListe(base, { ingredient: "pates", nom: "pâtes", unites: 2 });
    await retirerDeLaListe(base, { ingredient: "pates" });
    expect(await lireAAcheter(base)).toEqual([]);
    await ajouterALaListe(base, { ingredient: "riz", nom: "riz", unites: 1 });
    await remettreALaListe(base, { ingredient: "riz" }, null);
    expect(await lireAAcheter(base)).toEqual([]);
  });

  test("ce que la base ne reconnaît pas comme une ligne est ignoré", async () => {
    await base.reglages.put({ cle: "a-acheter|x", valeur: { nom: 3 }, maj: 1 });
    expect(await lireAAcheter(base)).toEqual([]);
  });
});

/** Une ligne de plancher, réduite à ce que la vue en regarde. */
const sous = (p: Partial<LignePlancher> & { ingredient: string }): LignePlancher => ({
  nom: p.ingredient.replace(/-/g, " "),
  niveau: 2,
  a: 0,
  manque: 2,
  confiance: "sur",
  vuLe: "2026-08-26",
  rentreLe: null,
  usage: null,
  fond: false,
  ...p,
});

describe("la liste", () => {
  const vue = async (main: LigneAAcheter[], planchers: LignePlancher[] = []) =>
    vueDesCourses(catalogue, calc.panier, await lireCourses(base), planchers, 0, main);

  test("une ligne à la main fait la ligne à elle seule, dans son rayon, et le dit", async () => {
    const v = await vue([ligne({ ingredient: "papier-toilette", nom: "papier toilette", unites: 2 })]);
    const a = v.articles.find((x) => x.ligne.id === "papier-toilette")!;
    expect(a.cle).toBe(`papier-toilette|${UNITE_PLANCHER}`);
    expect(a.ligne).toMatchObject({ nom: "papier toilette", qty: 2, n: 0 });
    expect(raisonDeLArticle(a)).toBe("ajouté à la main");
    expect(quantiteDeLArticle(a.ligne)).toBe("2 unités");
    expect(v.panier.has(a.cle)).toBe(true);
  });

  test("ajoutée par Claude, elle le dit", async () => {
    const v = await vue([ligne({ ingredient: "papier-toilette", par: "Claude" })]);
    expect(raisonDeLArticle(v.articles.find((x) => x.ligne.id === "papier-toilette")!)).toBe("ajouté par Claude");
  });

  test("avec un plancher sur le même ingrédient : une ligne, la plus grande des deux quantités", async () => {
    const v = await vue([ligne({ ingredient: "graines-courge", unites: 3 })], [sous({ ingredient: "graines-courge", manque: 2 })]);
    const lignes = v.articles.filter((x) => x.ligne.id === "graines-courge");
    expect(lignes.length).toBe(1);
    expect(lignes[0]!.ligne.qty).toBe(3);
    expect(raisonDeLArticle(lignes[0]!)).toMatch(/ · aussi demandé à la main$/);
    // Et le plancher plus grand l'emporte.
    const w = await vue([ligne({ ingredient: "graines-courge", unites: 1 })], [sous({ ingredient: "graines-courge", manque: 2 })]);
    expect(w.articles.find((x) => x.ligne.id === "graines-courge")!.ligne.qty).toBe(2);
  });

  test("ce que la semaine réclame déjà ne fait pas une seconde ligne : la main annote, avec sa quantité", async () => {
    const deja = articles(calc.panier)[0]!;
    const v = await vue([ligne({ ingredient: deja.id, unites: 2 })]);
    const lignes = v.articles.filter((x) => x.ligne.id === deja.id);
    expect(lignes.length).toBe(1);
    expect(lignes[0]!.ligne.unit).toBe(deja.unit);
    expect(lignes[0]!.aLaMain?.unites).toBe(2);
    expect(raisonDeLArticle(lignes[0]!)).toMatch(/aussi demandé à la main \(2\)$/);
  });

  test("un alias de ce que la semaine réclame se fond dans sa ligne, et garde sa clé d'origine", async () => {
    const [alias, cible] = Object.entries(catalogue.rayons.aliases).find(([, c]) => [...calc.panier.values()].some((l) => l.id === c))
      ?? Object.entries(catalogue.rayons.aliases)[0]!;
    const v = await vue([ligne({ ingredient: alias, unites: 2 })]);
    expect(v.articles.filter((x) => x.ligne.id === alias)).toEqual([]);
    const lignes = v.articles.filter((x) => x.ligne.id === cible);
    expect(lignes.length).toBe(1);
    expect(lignes[0]!.aLaMain?.ingredient).toBe(alias);
  });

  test("un état d'avant l'ajout ne met pas la ligne dans le sac", async () => {
    const cle = `papier-toilette|${UNITE_PLANCHER}`;
    await base.courses.put({ cle, coche: true, rentre: false, maj: 1_000 });
    expect((await vue([ligne({ ingredient: "papier-toilette", ajouteLe: 2_000 })])).articles.find((a) => a.cle === cle)!.coche).toBe(false);
    expect((await vue([ligne({ ingredient: "papier-toilette", ajouteLe: 500 })])).articles.find((a) => a.cle === cle)!.coche).toBe(true);
  });
});

describe("T225 — la sorte et l'unité", () => {
  const vue = async (main: LigneAAcheter[], planchers: LignePlancher[] = []) =>
    vueDesCourses(catalogue, new Map(), await lireCourses(base), planchers, 0, main);
  const dites = (v: Awaited<ReturnType<typeof vue>>) => v.articles.map((a) => `${a.ligne.nom} : ${quantiteDeLArticle(a.ligne)}`).sort();
  const SPAGHETTI = ligne({ ingredient: "pates", nom: "pâtes", variete: "spaghetti", unites: 2 });
  const PENNE = ligne({ ingredient: "pates", nom: "pâtes", variete: "penne" });
  const POT = { mot: "pot", parUnite: { amount: 1, unit: "pièce" } };

  test("deux sortes font deux lignes, que la base garde à part", async () => {
    await ajouterALaListe(base, SPAGHETTI, 1_000);
    await ajouterALaListe(base, PENNE, 1_000);
    const lues = await lireAAcheter(base);
    expect(lues.length).toBe(2);
    const v = await vue(lues);
    expect(dites(v)).toEqual(["pâtes (penne) : 1 paquet de 1 kg", "pâtes (spaghetti) : 2 paquets de 1 kg"]);
    expect(new Set(v.articles.map((a) => a.cle)).size).toBe(2);
    await retirerDeLaListe(base, PENNE);
    expect((await lireAAcheter(base)).map((l) => l.variete)).toEqual(["spaghetti"]);
  });

  test("une sorte voulue répond au plancher ; le reste garde sa ligne sans sorte", async () => {
    const couvert = await vue([SPAGHETTI], [sous({ ingredient: "pates", nom: "pâtes", manque: 2 })]);
    expect(dites(couvert)).toEqual(["pâtes (spaghetti) : 2 paquets de 1 kg"]);
    expect(couvert.articles[0]!.plancher).not.toBeNull();
    const partiel = await vue([PENNE], [sous({ ingredient: "pates", nom: "pâtes", manque: 3 })]);
    expect(dites(partiel)).toEqual(["pâtes (penne) : 1 paquet de 1 kg", "pâtes : 2 paquets de 1 kg"]);
    expect(partiel.articles.find((a) => a.ligne.variete)!.plancher).toBeNull();
  });

  test("les yaourts du fond se disent en pots, et rentrent en pots", async () => {
    const v = await vue([], [sous({ ingredient: "yaourt-nature", a: 1, niveau: 6, manque: 8 })]);
    const a = v.articles[0]!;
    expect(quantiteDeLArticle(a.ligne)).toBe("32 pots");
    expect(raisonDeLArticle(a)).toBe("il en reste 4 pots, vous en voulez 24 pots");
    await rentrer(base, a.cle, true, v.panier);
    const [e] = await lireJournal(base);
    expect(e?.sorte === "entree" && e.lignes[0]).toMatchObject({ unites: 32, ...POT });
  });

  test("une unité choisie se garde ; le plancher plus grand se dit dans la sienne", async () => {
    const seize = ligne({ ingredient: "yaourt-nature", unites: 16, ...POT });
    expect(dites(await vue([seize]))).toEqual(["yaourt nature : 16 pots"]);
    const v = await vue([seize], [sous({ ingredient: "yaourt-nature", manque: 6 })]);
    expect(dites(v)).toEqual(["yaourt nature : 24 pots"]);
    const vrac = ligne({ ingredient: "pommes", unites: 1, mot: "", parUnite: { amount: 1500, unit: "g" } });
    expect(dites(await vue([vrac]))).toEqual(["pommes : 1,5 kg"]);
    expect(dites(await vue([vrac], [sous({ ingredient: "pommes", manque: 2 })]))).toEqual(["pommes : 2 kg"]);
    const bocaux = ligne({ ingredient: "miel", unites: 2, mot: "bocal", parUnite: { amount: 750, unit: "g" } });
    expect(dites(await vue([bocaux]))).toEqual(["miel : 2 bocaux de 750 g"]);
  });

  test("la barquette de jambon s'achète en barquette, et rentre en tranches", async () => {
    const v = await vue([], [sous({ ingredient: "jambon-cru", manque: 1 })]);
    expect(quantiteDeLArticle(v.articles[0]!.ligne)).toBe("1 barquette de 90 g");
    await rentrer(base, v.articles[0]!.cle, true, v.panier);
    const [e] = await lireJournal(base);
    expect(e?.sorte === "entree" && e.lignes[0]).toMatchObject({ unites: 6, mot: "tranche" });
  });

  test("rangée, elle entre au stock avec sa sorte et ne satisfait pas l'autre", async () => {
    const hier = Date.now() - 5_000;
    await ajouterALaListe(base, SPAGHETTI, hier);
    await ajouterALaListe(base, PENNE, hier);
    const v = await vue(await lireAAcheter(base));
    await rentrer(base, v.articles.find((a) => a.ligne.variete === "penne")!.cle, true, v.panier);
    const j = await lireJournal(base);
    expect(j[0]?.sorte === "entree" && j[0].lignes[0]).toMatchObject({ ingredient: "pates", variete: "penne", unites: 1 });
    expect(encoreAAcheter(await lireAAcheter(base), j).map((l) => l.variete)).toEqual(["spaghetti"]);
  });

  test("une entrée qui ne dit pas sa sorte répond à toutes", () => {
    expect(encoreAAcheter([SPAGHETTI, PENNE], [entree("pates", "2026-12-21", SPAGHETTI.ajouteLe + 1)])).toEqual([]);
  });

  test("la semaine garde sa ligne et sa clé : elle prend la sorte, ou les annonce", async () => {
    const semaine = new Map([["pates|g", { id: "pates", nom: "pâtes", qty: 500, unit: "g", n: 1 }]]);
    const v = (m: LigneAAcheter[]) => vueDesCourses(catalogue, semaine, new Map(), [], 0, m);
    const une = v([SPAGHETTI]).articles;
    expect(une.map((a) => [a.cle, a.ligne.nom, a.ligne.variete])).toEqual([["pates|g", "pâtes (spaghetti)", "spaghetti"]]);
    const deux = v([SPAGHETTI, PENNE]).articles;
    expect(deux.length).toBe(1);
    expect(deux[0]!.ligne.variete).toBeUndefined();
    expect(raisonDeLArticle(deux[0]!)).toBe("pour 1 plat · aussi demandé à la main (2 spaghetti, 1 penne)");
    expect(semaine.get("pates|g")!.nom).toBe("pâtes");
  });

  test("le relevé du magasin ne met pas des penne pour des spaghetti", async () => {
    const refs = { magasin: "x", releve: "2026-12-20", articles: { pates: { statut: "ok", produit: "Penne rigate", ean: "1", conditionnement: "paquet 500 g" } } } as never;
    const v = await vue([SPAGHETTI, PENNE]);
    const t = texteDeLaListe(v.articles, refs, "2026-12-27");
    expect(t).toMatch(/AU PANIER \(1\)\npates \| Penne rigate/);
    expect(t).toMatch(/À CHERCHER \(1\)\npates \| pâtes \(spaghetti\) \| besoin 2 paquets/);
  });
});

describe("de la liste au placard, et retour", () => {
  const visibles = async () => {
    const toutes = await lireAAcheter(base);
    const etats = await lireCourses(base);
    const ouvertes = encoreAAcheter(toutes, await lireJournal(base), catalogue.rayons.aliases);
    return { ouvertes, etats, lignes: aLaMainVisibles(toutes, ouvertes, etats, new Date().setHours(0, 0, 0, 0)) };
  };

  test("rangée depuis la liste : elle entre au stock, reste dans « déjà rangés » aujourd'hui, et ne se redemande plus", async () => {
    await ajouterALaListe(base, { ingredient: "papier-toilette", nom: "papier toilette", unites: 2 }, Date.now() - 1_000);
    const { lignes, etats } = await visibles();
    const v = vueDesCourses(catalogue, calc.panier, etats, [], 0, lignes);
    const a = v.articles.find((x) => x.ligne.id === "papier-toilette")!;
    await rentrer(base, a.cle, true, v.panier);

    const j = await lireJournal(base);
    const e = j.find((x) => x.sorte === "entree");
    expect(e?.sorte === "entree" && e.lignes[0]).toMatchObject({ ingredient: "papier-toilette", unites: 2 });

    const apres = await visibles();
    expect(apres.ouvertes).toEqual([]);
    expect(apres.lignes.map((l) => l.ingredient)).toEqual(["papier-toilette"]);
    const w = vueDesCourses(catalogue, calc.panier, apres.etats, [], 0, apres.lignes);
    expect(w.articles.find((x) => x.ligne.id === "papier-toilette")!.rentre).toBe(true);
  });

  test("redemander une ligne rangée : rouverte, pas rangée, et l'entrée au stock reste", async () => {
    await ajouterALaListe(base, { ingredient: "papier-toilette", nom: "papier toilette", unites: 2 }, Date.now() - 2_000);
    const cle = `papier-toilette|${UNITE_PLANCHER}`;
    const { lignes, etats } = await visibles();
    const v = vueDesCourses(catalogue, calc.panier, etats, [], 0, lignes);
    await rentrer(base, cle, true, v.panier);
    const [m] = await lireAAcheter(base);
    await redemander(base, cle, m!, Date.now() + 1);

    const apres = await visibles();
    expect(apres.ouvertes.map((l) => [l.ingredient, l.unites])).toEqual([["papier-toilette", 2]]);
    const w = vueDesCourses(catalogue, calc.panier, apres.etats, [], 0, apres.lignes);
    expect(w.articles.find((x) => x.cle === cle)).toMatchObject({ rentre: false, coche: false });
    expect((await lireJournal(base)).filter((e) => e.sorte === "entree").length).toBe(1);
  });

  test("« J'ai acheté » la satisfait aussi, et « Annuler » la ramène", async () => {
    await ajouterALaListe(base, { ingredient: "papier-toilette", nom: "papier toilette", unites: 1 }, Date.now() - 1_000);
    const r = await ajouterAuStock(base, { ingredient: "papier-toilette", unites: 1, parUnite: null });
    expect((await visibles()).ouvertes).toEqual([]);
    await annulerAjout(base, r);
    expect((await visibles()).ouvertes.map((l) => l.ingredient)).toEqual(["papier-toilette"]);
  });
});
