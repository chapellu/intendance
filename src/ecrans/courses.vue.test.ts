import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { base, cleDeLArticle, cocher, lireCourses, rentrer, rentrerLesCoches } from "../db";
import { lireJournal } from "../db/journal";
import { articles, calculer, type Calcul } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import type { Catalogue } from "../model/types";
import { UNITE_PLANCHER, type LignePlancher } from "../model/plancherGardeManger";
import {
  basculeDe,
  horsListe,
  marque,
  nomDeLArticle,
  sortesARanger,
  texteDeLaListe,
  phraseDuPlancher,
  quantiteDeLArticle,
  vueDesCourses,
} from "./courses.vue";

const LUNDI = new Date("2026-08-17T12:00:00Z");
const catalogue: Catalogue = lireCatalogue(
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown,
);

let jeu: Jeu;
let calc: Calcul;
beforeEach(async () => {
  jeu = creerJeu(catalogue, 7, LUNDI);
  const i = jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "diner");
  jeu.choix[i] = "lasagnes";
  const j = jeu.creneaux.findIndex((c) => c.jour === 1 && c.repas === "diner");
  jeu.choix[j] = "poulet-roti-du-dimanche";
  calc = calculer(jeu);
  await base.courses.clear();
});

const vue = async () => vueDesCourses(catalogue, calc.panier, await lireCourses(base));

describe("la liste", () => {
  test("elle est calculée, pas stockée : rien en base ne la fabrique", async () => {
    const v = await vue();
    expect(v.articles.length).toBe(articles(calc.panier).length);
    expect(await base.courses.count()).toBe(0);
  });

  test("elle suit l'ordre du magasin, et personne ne disparaît", async () => {
    const v = await vue();
    expect(v.rayons.length).toBeGreaterThan(1);
    // Chaque article de la liste appartient à exactement un rayon.
    expect(v.rayons.flatMap((r) => r.articles).length).toBe(v.articles.length);
  });
});

describe("cocher n'est pas rentrer", () => {
  test("au magasin, le doigt coche ; à la maison, il rentre", () => {
    const a = { cle: "x", ligne: {} as never, coche: false, rentre: false, plancher: null, aLaMain: null, sortes: [] };
    expect(basculeDe("magasin", a)).toEqual({ rentrer: false, valeur: true });
    expect(basculeDe("maison", a)).toEqual({ rentrer: true, valeur: true });
    // Et la puce s'allume sur l'état du mode où l'on est, pas sur l'autre.
    expect(marque("magasin", { ...a, coche: true })).toBe(true);
    expect(marque("maison", { ...a, coche: true })).toBe(false);
  });

  test("rentrer un article le sort du caddie", async () => {
    const cle = cleDeLArticle(articles(calc.panier)[0]!);
    await cocher(base, cle, true);
    expect((await vue()).coches).toBe(1);
    await rentrer(base, cle, true);
    const v = await vue();
    expect(v.coches).toBe(0);
    expect(v.rentres).toBe(1);
  });

  test("« tout rentrer » vide le caddie d'un coup", async () => {
    const arts = articles(calc.panier).slice(0, 3);
    for (const a of arts) await cocher(base, cleDeLArticle(a), true);
    expect((await rentrerLesCoches(base)).avant).toHaveLength(3);
    const v = await vue();
    expect(v.coches).toBe(0);
    expect(v.rentres).toBe(3);
  });

  test("les deux états survivent au rechargement — c'est tout le sujet", async () => {
    // Une liste qu'on met en poche entre deux rayons et qui se vide au retour
    // n'est pas une liste.
    const cle = cleDeLArticle(articles(calc.panier)[0]!);
    await cocher(base, cle, true);
    const relu = await lireCourses(base);
    expect(relu.get(cle)?.coche).toBe(true);
  });
});

describe("les orphelins", () => {
  test("un état qui ne correspond plus à aucun article se compte", async () => {
    await cocher(base, "quelque-chose-de-la-semaine-derniere|g", true);
    const v = await vue();
    expect(v.orphelins).toBe(1);
    // Et il ne se glisse pas dans la liste affichée.
    expect(v.articles.some((a) => a.cle.startsWith("quelque-chose"))).toBe(false);
  });

  test("un état ni coché ni rentré n'est pas un orphelin, c'est un vide", async () => {
    await cocher(base, "vieux|g", true);
    await cocher(base, "vieux|g", false);
    expect((await vue()).orphelins).toBe(0);
  });
});

/* ═══════════ T41 — ce qui est sous son plancher EST la liste Carrefour ════ */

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

describe("T41 — la liste vit sans plan", () => {
  test("une denrée sous son plancher entre dans la liste sans qu'aucun plat la demande", async () => {
    // LA PROMESSE ENTIÈRE DU TICKET. `graines-courge` n'est cité par aucune des
    // 86 recettes : il n'existe donc aucun chemin par lequel la semaine puisse
    // le faire apparaître. S'il est dans la liste, c'est le plancher.
    const avant = await vue();
    expect(avant.articles.some((a) => a.ligne.id === "graines-courge")).toBe(false);

    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: "graines-courge", usage: "apero" }),
    ]);
    const ligne = v.articles.find((a) => a.ligne.id === "graines-courge");
    expect(ligne).toBeDefined();
    expect(ligne!.ligne.n).toBe(0);
    expect(ligne!.plancher?.usage).toBe("apero");
    expect(v.parPlancher).toBe(1);
  });

  test("T184 — une ligne du fond porte son unité d'achat, dite au rayon", async () => {
    const demandes = new Set([...calc.panier.values()].map((l) => l.id));
    const d = catalogue.fond!.denrees.find((x) => x.unite === "boîte de 6" && !demandes.has(x.ingredient))
      ?? catalogue.fond!.denrees.find((x) => !demandes.has(x.ingredient))!;
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: d.ingredient, manque: 3 }),
    ]);
    const ligne = v.articles.find((a) => a.ligne.id === d.ingredient)!;
    expect(ligne.ligne.achat).toBe(d.unite);
    expect(quantiteDeLArticle(ligne.ligne)).not.toContain("unité");
  });

  test("T134 — rentrée un autre jour et revenue sous son plancher, elle se rachète", async () => {
    // La clé `id|unité` ne change jamais : sans date, les graines rentrées
    // samedi restaient « déjà rentré » à chaque liste suivante.
    const cle = `graines-courge|${UNITE_PLANCHER}`;
    await base.courses.put({ cle, coche: false, rentre: true, maj: 1_000 });
    const etats = await lireCourses(base);
    const ligne = (depuis: number) =>
      vueDesCourses(catalogue, calc.panier, etats, [sous({ ingredient: "graines-courge" })], depuis)
        .articles.find((a) => a.ligne.id === "graines-courge")!;
    expect(ligne(0).rentre).toBe(true);
    expect(ligne(2_000).rentre).toBe(false);
    // Et cocher puis tout rentrer la fait bien entrer, au lieu de la sauter.
    await cocher(base, cle, true);
    expect((await rentrerLesCoches(base)).avant).toHaveLength(1);
  });

  test("elle se range dans son rayon, pas dans une section à part", async () => {
    // Un rayon se traverse UNE FOIS. Une seconde liste obligerait à revenir sur
    // ses pas devant les conserves.
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: "graines-courge" }),
    ]);
    const rayon = v.rayons.find((r) => r.articles.some((a) => a.ligne.id === "graines-courge"));
    expect(rayon?.nom).toBe("épicerie");
  });

  test("un ingrédient que la semaine réclame DÉJÀ ne fait pas une seconde ligne", async () => {
    // Sinon on achèterait deux fois, ce qu'une liste de courses n'a pas le droit
    // de faire. La demande de la semaine porte la ligne, le plancher l'annote.
    const deja = articles(calc.panier)[0]!;
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: deja.id }),
    ]);
    const lignes = v.articles.filter((a) => a.ligne.id === deja.id);
    expect(lignes.length).toBe(1);
    expect(lignes[0]!.plancher).not.toBeNull();
    // Et la ligne reste celle de la semaine : sa quantité n'a pas été remplacée.
    expect(lignes[0]!.ligne.unit).toBe(deja.unit);
    expect(v.parPlancher).toBe(0);
  });

  test("le panier rendu porte les lignes de plancher — sinon rentrer ne range rien", async () => {
    // C'est `panier` qui donne sa quantité à un article au moment où il entre au
    // stock (T27). Sans les lignes de plancher dedans, cocher « 2 boîtes » puis
    // les rentrer ne mettrait rien dans le placard, et le plancher les
    // redemanderait le lendemain.
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: "graines-courge" }),
    ]);
    const ligne = v.panier.get(`graines-courge|${UNITE_PLANCHER}`);
    expect(ligne).toBeDefined();
    expect(ligne!.qty).toBe(2);
  });

  test("cocher une ligne de plancher n'atteint aucune ligne de la semaine", async () => {
    // La clé est `id|unité`, et le corpus n'emploie pas ce mot : les deux états
    // ne peuvent pas se marcher dessus.
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: "graines-courge" }),
    ]);
    const cle = v.articles.find((a) => a.ligne.id === "graines-courge")!.cle;
    await cocher(base, cle, true);
    const apres = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [
      sous({ ingredient: "graines-courge" }),
    ]);
    expect(apres.coches).toBe(1);
    expect(apres.articles.filter((a) => a.coche).map((a) => a.ligne.id)).toEqual([
      "graines-courge",
    ]);
  });

  test("la phrase dit le placard, jamais « 0 plat »", () => {
    const p = sous({ ingredient: "mais", a: 1, niveau: 3, manque: 2 });
    expect(phraseDuPlancher(p, 0)).toBe("il en reste 1, vous en voulez 3");
    // Quand la semaine en demande aussi, les deux raisons se disent.
    expect(phraseDuPlancher(p, 2)).toBe("pour 2 plats · il en reste 1, vous en voulez 3");
    // Et un chiffre qu'on n'a pas vu récemment ne se donne pas pour sûr.
    expect(phraseDuPlancher({ ...p, confiance: "probable" }, 0)).toContain("à vérifier");
    // T193 — avec l'unité du fond, la phrase compte comme la ligne.
    expect(phraseDuPlancher(p, 0, "boîte de 6")).toBe("il en reste 1 boîte de 6, vous en voulez 3 boîtes de 6");
    expect(phraseDuPlancher(p, 0, "1 kg en vrac")).toBe("il en reste 1 kg, vous en voulez 3 kg");
  });

  test("les unités d'achat s'accordent, les grammes non", () => {
    expect(quantiteDeLArticle({ id: "x", nom: "x", qty: 2, unit: UNITE_PLANCHER, n: 0 }))
      .toBe("2 unités");
    expect(quantiteDeLArticle({ id: "x", nom: "x", qty: 1, unit: UNITE_PLANCHER, n: 0 }))
      .toBe("1 unité");
    expect(quantiteDeLArticle({ id: "x", nom: "x", qty: 500, unit: "g", n: 1 })).toBe("500 g");
  });

  test("T184 — une unité du fond se dit comme on l'achète", () => {
    const q = (qty: number, achat: string) =>
      quantiteDeLArticle({ id: "x", nom: "x", qty, unit: UNITE_PLANCHER, n: 0, achat });
    expect(q(3, "1 kg en vrac")).toBe("3 kg");
    expect(q(5, "500 g en vrac")).toBe("2,5 kg");
    expect(q(1, "500 g en vrac")).toBe("500 g");
    expect(q(3, "boîte de 6")).toBe("3 boîtes de 6");
    expect(q(8, "pack de 4")).toBe("8 packs de 4");
    expect(q(1, "plaquette de 250 g")).toBe("1 plaquette de 250 g");
    expect(q(1, "morceau de 400 g (en bloc, à râper)")).toBe("1 morceau de 400 g");
    expect(q(2, "pièce")).toBe("2 pièces");
  });
});

describe("le hors-liste", () => {
  test("ce qui ne s'achète pas est nommé en français, jamais « courses »", () => {
    const h = horsListe(catalogue, calc.provenances);
    expect(h.length).toBeGreaterThan(0);
    for (const [label, n] of h) {
      expect(label).not.toBe("courses");
      expect(n).toBeGreaterThan(0);
      // Le libellé vient du catalogue, pas d'un identifiant recraché tel quel.
      expect(Object.values(catalogue.provenances)).toContain(label);
    }
  });

  test("une provenance à zéro ne s'affiche pas", () => {
    expect(horsListe(catalogue, { placard: 0, frigo: 2 })).toEqual([
      [catalogue.provenances.frigo, 2],
    ]);
  });
});

describe("T225 — la sorte annote la ligne", () => {
  const sortes = (id: string) => (id === calc.panier.values().next().value?.id ? ["spaghetti", "penne"] : []);

  test("la ligne, le texte copié et le rangement disent la même sorte", async () => {
    const sans = vueDesCourses(catalogue, calc.panier, await lireCourses(base));
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [], 0, [], sortes);
    // Le calcul ne change pas : mêmes lignes, mêmes quantités.
    expect(v.articles.map((a) => a.ligne)).toEqual(sans.articles.map((a) => a.ligne));
    const a = v.articles.find((x) => x.sortes.length)!;
    expect(nomDeLArticle(a)).toBe(`${a.ligne.nom} · spaghetti, penne`);
    expect(nomDeLArticle(sans.articles[0]!)).toBe(sans.articles[0]!.ligne.nom);
    expect(texteDeLaListe([a], null, "2026-12-27")).toContain(`${a.ligne.nom} · spaghetti, penne`);
    // Deux sortes : on range sans sorte.
    expect(sortesARanger([a]).size).toBe(0);
  });

  test("une seule sorte : on range sous cette sorte", async () => {
    const v = vueDesCourses(catalogue, calc.panier, await lireCourses(base), [], 0, [], (id) =>
      sortes(id).slice(0, 1),
    );
    const a = v.articles.find((x) => x.sortes.length)!;
    expect(sortesARanger(v.articles).get(a.ligne.id)).toBe("spaghetti");
    await base.evenements.clear();
    await cocher(base, a.cle, true);
    await rentrerLesCoches(base, v.panier, sortesARanger(v.articles));
    const entree = (await lireJournal(base)).find((e) => e.sorte === "entree");
    expect(entree?.sorte === "entree" && entree.lignes[0]?.variete).toBe("spaghetti");
  });
});
