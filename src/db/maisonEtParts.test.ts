// « FAIT MAISON » ET « COMBIEN DE PARTS » SUR LE MÊME REPAS.
//
// `maison` dit d'où vient le bouillon ou la pâte, `cuisine` la taille de la
// casserole. Tout ce que la base maison donne — la ligne de la fiche, la liste de
// courses, la boîte qui descend — se compte sur ce qu'on CUISINE, pas sur ce
// qu'on mange à table.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { planDeCuisson } from "../ecrans/claude.vue";
import { maisonDeLaLigne, mesureDeLaFiche } from "../ecrans/cuisiner.vue";
import { calculer, prisesMaison } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import { contexte, rejouer } from "../model/journal";
import { hydraterGardeManger } from "./gardeManger";
import { annulerCuisson, journaliserCuisson, journaliserEntree, lireJournal, observerPoids } from "./journal";
import { reporterLesPoses } from "./report";
import { exporterBase, lireSauvegarde, restaurer } from "./sauvegarde";
import { Base, jourISO } from "./schema";
import { cleDuCreneau, faireMaison, hydrater, lireSemaine, oublier, poser, reglerCuisine, reglerParts, toutOublier } from "./semaine";
import { hydraterStock } from "./stock";

const brut = JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as { noeuds: { id: string }[] };
/** Le catalogue de l'export, bouillon et pâte feuilletée acquis. */
const CATALOGUE = lireCatalogue({
  ...brut,
  noeuds: brut.noeuds.map((n) => (n.id === "bouillon-maison" || n.id === "pate-feuilletee-maison" ? { ...n, acquis: true } : n)),
});
const MARDI = new Date(2026, 11, 29, 12, 0, 0);
const CUBE = "bouillon-legumes";
const VELOUTE = "veloute-de-courgettes"; // pour 4 : un cube, soit 50 cl de bouillon
const PATE = "pate-feuilletee";
const TARTE = "tarte-tomates-meme"; // pour 4 : un rouleau, soit un pâton
const BOUILLON = "bouillon-legumes-maison"; // 200 cl d'un coup
const PATON = "pate-feuilletee-maison"; // un pâton : 180 g de farine

let base: Base;
let n = 0;
beforeEach(async () => {
  base = new Base(`maison-parts-${++n}`);
  await base.open();
});
afterEach(async () => {
  await base.delete();
});

/** La semaine telle que l'écran la relit : décisions, dépôt, placard. */
async function relire(): Promise<Jeu> {
  const jeu = creerJeu(CATALOGUE, 7, MARDI);
  hydrater(jeu, await lireSemaine(base, jeu));
  hydraterStock(jeu, await base.stock.toArray());
  return hydraterGardeManger(jeu, rejouer(CATALOGUE, await lireJournal(base), contexte(CATALOGUE), jourISO(MARDI)));
}

/** Quatre à table, `cuisine` parts dans la casserole, la ligne `achat` faite maison. */
async function repas(plat: string, achat: string, cuisine: number | null, ici?: readonly string[]): Promise<Jeu> {
  const jeu = creerJeu(CATALOGUE, 7, MARDI);
  await poser(base, jeu, 0, plat, ici);
  await reglerParts(base, jeu, 0, 4);
  await faireMaison(base, jeu, 0, achat, true);
  await reglerCuisine(base, cleDuCreneau(jeu, 0)!, cuisine);
  return relire();
}

const boite = (type: string, qty: number, unite: string) =>
  base.stock.add({
    type, kind: "base", qty, unite, band: "3-repas",
    espace: "congelo", location: "congelo", born: "2026-12-20", origine: type, maj: 1,
  });
const auDepot = async (type: string) => (await base.stock.toArray()).filter((l) => l.type === type).map((l) => l.qty);
const auPanier = (jeu: Jeu, id: string) => [...calculer(jeu).panier.values()].find((l) => l.id === id)?.qty;

/** « Terminer », tel que la fiche l'écrit : `mesureDeLaFiche`, puis la cuisson. */
async function terminer(jeu: Jeu, plat: string): Promise<number> {
  const p = jeu.plats[plat]!;
  const { parts, midi, cuisinees } = mesureDeLaFiche(jeu, calculer(jeu), 0, p, false);
  return journaliserCuisson(base, {
    jour: jourISO(MARDI), repas: jeu.creneaux[0]!.repas, plat: p, parts, midi, cuisinees,
    rienGarde: true, maison: prisesMaison(jeu, 0, p), foyer: CATALOGUE.foyer,
  });
}

describe("quatre à table, six dans la casserole", () => {
  const ligne = (jeu: Jeu, plat: string, achat: string) => {
    const p = jeu.plats[plat]!;
    const { f, parts } = mesureDeLaFiche(jeu, calculer(jeu), 0, p, false);
    expect(parts).toBe(4);
    return maisonDeLaLigne(jeu, 0, p, p.ingredients.find((x) => x.id === achat)!, f);
  };

  test("la fiche demande 75 cl de bouillon et un pâton et demi", async () => {
    expect(ligne(await repas(VELOUTE, CUBE, 6), VELOUTE, CUBE)).toMatchObject({ choisi: true, quantite: { amount: 75, unit: "cl" } });
    expect(ligne(await repas(TARTE, PATE, 6), TARTE, PATE)).toMatchObject({ choisi: true, quantite: { amount: 1.5, unit: "pièce" } });
  });

  test("les boîtes descendent de ce qu'on a cuisiné, et l'annuler les remet", async () => {
    await boite(BOUILLON, 200, "cl");
    const id = await terminer(await repas(VELOUTE, CUBE, 6), VELOUTE);
    expect(await auDepot(BOUILLON)).toEqual([125]);
    expect(await base.evenements.get(id)).toMatchObject({ parts: 4, cuisinees: 6, maison: [CUBE], pris: [{ qty: 75 }] });
    await annulerCuisson(base, id);
    expect(await auDepot(BOUILLON)).toEqual([200]);

    await boite(PATON, 2, "pièce");
    const tarte = await terminer(await repas(TARTE, PATE, 6), TARTE);
    expect(await auDepot(PATON)).toEqual([0.5]);
    await annulerCuisson(base, tarte);
    expect(await auDepot(PATON)).toEqual([2]);
  });

  test("cuisiner moins que la table en prend moins", async () => {
    await boite(BOUILLON, 200, "cl");
    await terminer(await repas(VELOUTE, CUBE, 2), VELOUTE);
    expect(await auDepot(BOUILLON)).toEqual([175]);
  });

  test("dit à Claude, le même repas prend autant ; et ses parts à lui l'emportent", async () => {
    await boite(BOUILLON, 200, "cl");
    const jeu = await repas(VELOUTE, CUBE, 6);
    const cuisson = (parts?: number) =>
      planDeCuisson(
        {
          id: "c", type: "cuisson", creeeLe: MARDI.getTime(), jour: jourISO(MARDI), recette: VELOUTE, plat: VELOUTE,
          repas: jeu.creneaux[0]!.repas, ...(parts ? { parts } : {}),
        } as never,
        { jeu, calc: calculer(jeu), evts: [], rejeu: rejouer(CATALOGUE, [], contexte(CATALOGUE), jourISO(MARDI)), maintenant: MARDI },
      )!.pour("rien");
    const id = await journaliserCuisson(base, cuisson(), MARDI);
    expect(await auDepot(BOUILLON)).toEqual([125]);
    await annulerCuisson(base, id);
    await journaliserCuisson(base, cuisson(8), MARDI);
    expect(await auDepot(BOUILLON)).toEqual([100]);
  });

  test("le rouleau acheté ne part pas au rejeu, quelle que soit la taille", async () => {
    await journaliserEntree(base, [{ ingredient: PATE, unites: 2, parUnite: null, zone: null, etat: "frais" }], MARDI);
    await terminer(await repas(TARTE, PATE, 6), TARTE);
    const r = rejouer(CATALOGUE, await lireJournal(base), contexte(CATALOGUE), jourISO(MARDI));
    expect(r.parIngredient.get(PATE)?.unites).toBe(2);
  });
});

describe("la liste de courses suit la casserole", () => {
  test("un pâton de plus à faire, et sa farine est au panier", async () => {
    expect(auPanier(await repas(TARTE, PATE, null), "petits-suisses")).toBe(3);
    const jeu = await repas(TARTE, PATE, 6);
    expect(auPanier(jeu, "petits-suisses")).toBe(6);
    expect(auPanier(jeu, PATE)).toBeUndefined();
  });

  test("une boîte qui suffit pour quatre ne suffit pas pour huit : la base se cuisine", async () => {
    await boite(BOUILLON, 60, "cl");
    const quatre = await repas(VELOUTE, CUBE, null);
    expect(calculer(quatre).maison[0]!.depuis).toBe("stock");
    expect(auPanier(quatre, "poireau")).toBeUndefined();
    const huit = await repas(VELOUTE, CUBE, 8);
    expect(calculer(huit).maison[0]!.depuis).toBe("a-preparer");
    expect(auPanier(huit, "poireau")).toBe(150);
  });

  test("ce qu'on a de farine se compare à tous les pâtons", async () => {
    await observerPoids(base, "farine-epeautre", 200, MARDI);
    expect(auPanier(await repas(TARTE, PATE, null), "farine-epeautre")).toBeUndefined();
    expect(auPanier(await repas(TARTE, PATE, 6), "farine-epeautre")).toBe(160);
  });

  test("« Je lance ça » tenait les carottes du plat pour là, pas celles du bouillon", async () => {
    // Six carottes (900 g) dans le plat, une (150 g) dans le bouillon, 900 g au frigo.
    const SOUPE = "veloute-carottes-lentilles-corail";
    await journaliserEntree(
      base, [{ ingredient: "carottes", unites: 1, parUnite: { amount: 900, unit: "g" }, zone: null, etat: "frais" }], MARDI,
    );
    const jeu = await repas(SOUPE, CUBE, null, ["carottes"]);
    expect(auPanier(jeu, "carottes")).toBe(150);
    // Sans « fait maison », ce que la carte a dit là reste tenu pour là.
    await faireMaison(base, jeu, 0, CUBE, false);
    expect(auPanier(await relire(), "carottes")).toBeUndefined();
  });
});

describe("les deux réglages suivent le plat de la même façon", () => {
  const ligne = async () => (await base.creneaux.toArray())[0];

  test("ils tiennent quand l'autre change, quand la table change et dans une sauvegarde", async () => {
    const jeu = await repas(VELOUTE, CUBE, 6);
    expect(await ligne()).toMatchObject({ parts: 4, maison: [CUBE], cuisine: 6 });
    await reglerParts(base, jeu, 0, 3);
    expect(await ligne()).toMatchObject({ parts: 3, maison: [CUBE], cuisine: 6 });
    await faireMaison(base, jeu, 0, CUBE, false);
    expect((await ligne())!.cuisine).toBe(6);
    await faireMaison(base, jeu, 0, CUBE, true);

    const s = lireSauvegarde(JSON.stringify(await exporterBase(base)), base.tables.map((t) => t.name));
    if (s.sorte !== "ok") throw new Error(s.raison);
    await base.creneaux.clear();
    await restaurer(s.sauvegarde, base);
    const relu = await relire();
    expect([relu.maison![0], relu.aCuisiner![0]]).toEqual([{ plat: VELOUTE, ids: [CUBE] }, { plat: VELOUTE, parts: 6 }]);
  });

  test("deux doigts coup sur coup : aucun n'efface l'autre", async () => {
    const jeu = await repas(VELOUTE, CUBE, null);
    await faireMaison(base, jeu, 0, CUBE, false);
    await Promise.all([faireMaison(base, jeu, 0, CUBE, true), reglerCuisine(base, cleDuCreneau(jeu, 0)!, 6)]);
    expect(await ligne()).toMatchObject({ maison: [CUBE], cuisine: 6 });
  });

  test("un plat reporté les garde tous les deux", async () => {
    await repas(VELOUTE, CUBE, 6);
    const demain = creerJeu(CATALOGUE, 7, new Date(2026, 11, 30, 12, 0, 0));
    expect((await reporterLesPoses(base, demain)).reportees).toBe(1);
    expect(await ligne()).toMatchObject({ jour: "2026-12-30", plat: VELOUTE, maison: [CUBE], cuisine: 6 });
  });

  test("un autre plat, un créneau oublié, « j'ai fini » : ils tombent ensemble", async () => {
    const vides = (jeu: Jeu) => expect([jeu.maison![0], jeu.aCuisiner![0]]).toEqual([null, null]);
    const autre = await repas(VELOUTE, CUBE, 6);
    await poser(base, autre, 0, TARTE);
    vides(autre);
    const posee = (await ligne())!;
    expect([posee.maison, posee.cuisine]).toEqual([undefined, undefined]);

    const oublie = await repas(VELOUTE, CUBE, 6);
    await oublier(base, oublie, 0);
    vides(oublie);
    const fini = await repas(VELOUTE, CUBE, 6);
    await toutOublier(base, fini);
    vides(fini);
  });
});
