// « FAIT MAISON » — un savoir-faire acquis rend un repas meilleur.
//
// Le bouillon maison n'ouvre aucune recette : il remplace le cube de celles qui en
// demandaient un. Ces tests vont du choix d'un doigt (rangé en base, suivi du plat)
// à la liste de courses, avec et sans le savoir-faire, la base prise au stock ou
// cuisinée dans la semaine.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { maisonDeLaLigne } from "../ecrans/cuisiner.vue";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, maisonPour, type Jeu } from "../model/jeu";
import type { Catalogue } from "../model/types";
import { Base } from "./schema";
import { faireMaison, hydrater, lireSemaine, oublier, poser, reglerParts } from "./semaine";

const brut = () => JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as Record<string, unknown>;
/** Le catalogue de l'export, avec — ou sans — le bouillon et la pâte feuilletée acquis. */
const avec = (acquis: boolean): Catalogue => {
  const b = brut();
  const noeuds = (b["noeuds"] as { id: string }[]).map((n) =>
    n.id === "bouillon-maison" || n.id === "pate-feuilletee-maison" ? { ...n, acquis } : n,
  );
  return lireCatalogue({ ...b, noeuds });
};
const SANS = avec(false);
const AVEC = avec(true);

const MARDI = new Date(2026, 11, 29, 12, 0, 0);
const CUBE = "bouillon-legumes";
const POTAGE = "veloute-de-courgettes"; // une ligne « cube de bouillon de légumes », 1 pièce

let base: Base;
let n = 0;
beforeEach(async () => {
  base = new Base(`maison-${++n}`);
  await base.open();
});
afterEach(async () => {
  await base.delete();
});

/** Un jeu où le potage est posé sur le créneau 0 ; le reste de la semaine est vide. */
async function semaine(catalogue: Catalogue): Promise<Jeu> {
  const jeu = creerJeu(catalogue, 7, MARDI);
  await poser(base, jeu, 0, POTAGE);
  return jeu;
}
const lignesDe = (jeu: Jeu) => jeu.plats[POTAGE]!.ingredients.filter((x) => x.id === CUBE);
const panier = (jeu: Jeu) => calculer(jeu).panier;
const ids = (p: ReturnType<typeof panier>) => [...p.values()].map((l) => l.id);
/** Le cube est au placard : il ne s'achète pas, il se « vérifie ». C'est là qu'il se lit. */
const verifies = (jeu: Jeu) => [...calculer(jeu).aVerifier.keys()];

describe("le choix, rangé en base", () => {
  test("le potage a bien un cube, et la carte du foyer propose « fait maison »", async () => {
    const jeu = await semaine(AVEC);
    expect(lignesDe(jeu)).toHaveLength(1);
    const m = maisonDeLaLigne(jeu, 0, jeu.plats[POTAGE]!, lignesDe(jeu)[0]!, 1);
    expect(m).toMatchObject({ id: CUBE, base: "Bouillon de légumes maison", choisi: false });
    expect(m!.quantite).toEqual({ amount: 50, unit: "cl" });
  });

  test("d'un doigt, le choix tient après réouverture ; un second doigt le rend", async () => {
    const jeu = await semaine(AVEC);
    await faireMaison(base, jeu, 0, CUBE, true);
    expect(maisonPour(jeu, 0, POTAGE)).toEqual([CUBE]);

    const rouvert = hydrater(creerJeu(AVEC, 7, MARDI), await lireSemaine(base, creerJeu(AVEC, 7, MARDI)));
    expect(maisonPour(rouvert, 0, POTAGE)).toEqual([CUBE]);
    expect(maisonPour(rouvert, 0, "autre-plat")).toEqual([]);

    await faireMaison(base, jeu, 0, CUBE, false);
    expect(maisonPour(jeu, 0, POTAGE)).toEqual([]);
    expect((await base.creneaux.toArray())[0]!.maison).toBeUndefined();
  });

  test("il suit les parts, et tombe avec le plat", async () => {
    const jeu = await semaine(AVEC);
    await faireMaison(base, jeu, 0, CUBE, true);
    await reglerParts(base, jeu, 0, 4);
    expect((await base.creneaux.toArray())[0]!.maison).toEqual([CUBE]);
    await poser(base, jeu, 0, "autre");
    expect((await base.creneaux.toArray())[0]!.maison).toBeUndefined();
    expect(maisonPour(jeu, 0, "autre")).toEqual([]);

    await poser(base, jeu, 0, POTAGE);
    await faireMaison(base, jeu, 0, CUBE, true);
    await oublier(base, jeu, 0);
    expect(maisonPour(jeu, 0, POTAGE)).toEqual([]);
  });

  test("un créneau sans plat n'a rien à faire maison", async () => {
    const jeu = creerJeu(AVEC, 7, MARDI);
    await expect(faireMaison(base, jeu, 1, CUBE, true)).rejects.toThrow(RangeError);
  });
});

describe("la pâte feuilletée, qui s'achète vraiment", () => {
  const TARTE = "tarte-tomates-meme";
  const PATE = "pate-feuilletee";
  const tarte = async (c: Catalogue): Promise<Jeu> => {
    const jeu = creerJeu(c, 7, MARDI);
    await poser(base, jeu, 0, TARTE);
    return jeu;
  };

  test("sans le savoir-faire, la pâte est sur la liste ; avec, elle la quitte", async () => {
    expect(ids(panier(await tarte(SANS)))).toContain(PATE);
    const jeu = await tarte(AVEC);
    expect(ids(panier(jeu))).toContain(PATE);
    await faireMaison(base, jeu, 0, PATE, true);
    const calc = calculer(jeu);
    expect(ids(calc.panier)).not.toContain(PATE);
    expect(ids(calc.panier)).toContain("farine-complete");
    expect(calc.maison[0]).toMatchObject({ ingredient: PATE, base: "pate-feuilletee-maison", depuis: "a-preparer" });
  });
});

describe("la liste de courses", () => {
  test("sans le savoir-faire, rien ne change — ni la fiche, ni la liste", async () => {
    const jeu = await semaine(SANS);
    const avant = panier(jeu);
    expect(maisonDeLaLigne(jeu, 0, jeu.plats[POTAGE]!, lignesDe(jeu)[0]!, 1)).toBeNull();
    // Même un choix déjà rangé (le savoir-faire a été retiré depuis) est sans effet.
    await faireMaison(base, jeu, 0, CUBE, true);
    const apres = calculer(jeu);
    expect(apres.maison).toEqual([]);
    expect([...apres.panier.entries()]).toEqual([...avant.entries()]);
    expect(verifies(jeu)).toContain(CUBE);
  });

  test("avec le savoir-faire mais sans le choix, la liste est celle d'avant", async () => {
    const jeu = await semaine(AVEC);
    expect([...panier(jeu).entries()]).toEqual([...panier(await semaine(SANS)).entries()]);
  });

  test("choisi, le cube sort de la liste et les légumes de la base y entrent", async () => {
    const jeu = await semaine(AVEC);
    expect(verifies(jeu)).toContain(CUBE);
    await faireMaison(base, jeu, 0, CUBE, true);
    const calc = calculer(jeu);
    expect([...calc.aVerifier.keys()]).not.toContain(CUBE);
    // La base se cuisine dans la semaine : ses ingrédients sont au panier.
    expect(ids(calc.panier)).toEqual(expect.arrayContaining(["celeri-branche", "poireau"]));
    expect(calc.maison).toEqual([
      { creneau: 0, ingredient: CUBE, base: "bouillon-legumes-maison", depuis: "a-preparer" },
    ]);
    // Le lot de 150 cl a servi 50 cl : le reste attend au dépôt.
    const reste = calc.depot.lignes.find((l) => l.type === "bouillon-legumes-maison");
    expect(reste?.reste).toBeCloseTo(100);
  });

  test("une boîte de cette base au stock est prise avant d'en cuisiner une", async () => {
    const jeu = await semaine(AVEC);
    jeu.stock.push({
      type: "bouillon-legumes-maison", kind: "base", qty: { amount: 150, unit: "cl" },
      qty_band: "3-repas", born: "2026-12-27", location: "congelo", ref: "boite-1",
    });
    await faireMaison(base, jeu, 0, CUBE, true);
    const calc = calculer(jeu);
    expect([...calc.aVerifier.keys()]).not.toContain(CUBE);
    expect(ids(calc.panier)).not.toContain("celeri-branche");
    expect(calc.maison[0]!.depuis).toBe("stock");
    expect(calc.chaine.some((c) => c.type === "bouillon-legumes-maison")).toBe(true);
  });

  test("deux repas se partagent un seul lot de base", async () => {
    const jeu = await semaine(AVEC);
    await poser(base, jeu, 2, POTAGE);
    await faireMaison(base, jeu, 0, CUBE, true);
    await faireMaison(base, jeu, 2, CUBE, true);
    const calc = calculer(jeu);
    expect(calc.maison.map((m) => m.depuis)).toEqual(["a-preparer", "stock"]);
    expect(calc.panier.get("celeri-branche|pièce")?.qty).toBe(2);
  });
});
