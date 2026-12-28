// T228 — ce qui est dit, et ce que l'app en compte.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lireCatalogue } from "./catalogue";
import { denreeDe } from "../ecrans/claude.vue";
import { enPaquets, motDuPaquet, piecesDe } from "../ecrans/stock.vue";
import { contexte, rejouer, type Constat, type Evenement } from "./journal";
import { correctionDe, doseDite, lecturesDe, ligneDAchat, mesurerCeQuiEstDit, paquetsALister, type Denree } from "./mesure";

const catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const ctx = contexte(catalogue);
const d = (id: string): Denree => denreeDe(catalogue, id);
const inconnu: Denree = { id: "papier-toilette", nom: "papier toilette", contenu: null, mot: null };

const liste = (id: string | Denree, q: number, u?: string) => {
  const x = typeof id === "string" ? d(id) : id;
  return paquetsALister(x, mesurerCeQuiEstDit(x, q, u));
};
const achat = (id: string, q: number, u?: string) => {
  const { unites, parUnite } = ligneDAchat(d(id), mesurerCeQuiEstDit(d(id), q, u));
  return [unites, parUnite && `${parUnite.amount} ${parUnite.unit}`];
};
const reste = (id: string | Denree, q: number, u?: string) => {
  const x = typeof id === "string" ? d(id) : id;
  const c = correctionDe(x, mesurerCeQuiEstDit(x, q, u));
  return c && (c.sorte === "unites" ? c.n : `${c.reste.amount} ${c.reste.unit}`);
};

describe("à la liste : des paquets", () => {
  test("six œufs font une boîte, une douzaine deux", () => {
    expect(liste("oeufs", 6)).toBe(1);
    expect(liste("oeufs", 1, "douzaine")).toBe(2);
    expect(liste("oeufs", 2, "boîtes")).toBe(2);
    expect(liste("oeufs", 6, "œufs")).toBe(1);
  });

  test("au poids, au litre, à la pièce, et ce que l'app ne connaît pas", () => {
    expect(liste("pates", 500, "g")).toBe(1);
    expect(liste("pates", 2, "kg")).toBe(2);
    expect(liste("lait", 3, "L")).toBe(3);
    expect(liste("lait", 3)).toBe(3);
    expect(liste("carottes", 3)).toBe(1);
    expect(liste("banane", 3)).toBe(3);
    expect(liste("poireau", 3)).toBe(3);
    expect(liste("yaourt-nature", 8, "pots")).toBe(2);
    expect(liste(inconnu, 2)).toBe(2);
    expect(liste(inconnu, 2, "paquets")).toBe(2);
    expect(liste(inconnu, 300, "g")).toBe(1);
  });

  test("un nombre absurde ou une unité inconnue : un paquet, et la carte le dira", () => {
    expect(liste("pates", 500)).toBe(1);
    expect(liste("jambon-cru", 3, "tranches")).toBe(1);
    expect(liste("pates", 3, "poignées")).toBe(1);
    expect(liste("oeufs", 1, "constructor")).toBe(1);
    expect(liste("pates", 900, "kg")).toBe(50);
  });
});

describe("acheté : ce qui entre au stock", () => {
  test("le compte rond reste en paquets, le reste garde son poids", () => {
    expect(achat("oeufs", 12)).toEqual([2, null]);
    expect(achat("oeufs", 4)).toEqual([1, "4 pièce"]);
    expect(achat("oeufs", 1, "douzaine")).toEqual([2, null]);
    expect(achat("pates", 1, "kg")).toEqual([1, null]);
    expect(achat("pates", 700, "g")).toEqual([1, "700 g"]);
    expect(achat("poireau", 3)).toEqual([3, "1 pièce"]);
    expect(achat("banane", 5)).toEqual([5, null]);
    expect(achat("pates", 3, "poignées")).toEqual([1, null]);
  });

  test("ce qui se mange un par un rentre un par un : des pots, des tranches", () => {
    const entre = (id: string, q: number, u?: string) => {
      const { unites, parUnite, mot } = ligneDAchat(d(id), mesurerCeQuiEstDit(d(id), q, u));
      return [unites, parUnite?.amount, mot];
    };
    const pack = ctx.contenu("yaourt-nature")!.amount;
    expect(entre("yaourt-nature", 8, "pots")).toEqual([8, 1, "pot"]);
    expect(entre("yaourt-nature", 8)).toEqual([8, 1, "pot"]);
    expect(entre("yaourt-nature", 2, "packs")).toEqual([2 * pack, 1, "pot"]);
    expect(entre("jambon-cru", 3, "tranches")).toEqual([3, 1, "tranche"]);
    expect(entre("jambon", 180, "g")).toEqual([4, 1, "tranche"]);
  });
});

describe("il reste : une correction", () => {
  test("dans l'unité où la denrée se compte ici", () => {
    expect(reste("oeufs", 3)).toBe("3 pièce");
    expect(reste("carottes", 3)).toBe("450 g");
    expect(reste("poireau", 2)).toBe("2 pièce");
    expect(reste("pates", 2, "paquets")).toBe(2);
    expect(reste("pates", 0.5, "paquet")).toBe("500 g");
    expect(reste("lait", 50, "cl")).toBe("500 ml");
    expect(reste("jambon-cru", 3, "tranches")).toBe("3 pièce");
    expect(reste(inconnu, 3)).toBe(3);
  });

  test("ce qui ne se compte pas n'est pas deviné", () => {
    expect(reste("pates", 3, "poignées")).toBeNull();
    expect(reste(inconnu, 0.5, "paquet")).toBeNull();
    expect(reste("pates", 500)).toBeNull();
  });
});

describe("au rejeu, le constat garde son unité", () => {
  const jour = "2026-12-27";
  const rejeu = (constats: Constat[], avant: Evenement[] = []) =>
    rejouer(
      catalogue,
      [...avant, { sorte: "observation", portee: "ingredient", zone: null, jour, saisi: jour, constats, maj: 2 } as Evenement],
      ctx,
      jour,
    );
  const entree = (ingredient: string, unites: number, parUnite: { amount: number; unit: string } | null) =>
    ({ sorte: "entree", jour, saisi: jour, lignes: [{ ingredient, unites, parUnite, zone: null, etat: "sec" }], maj: 1 }) as Evenement;

  test("trois œufs dits d'une ligne vide sont trois œufs, pas trois grammes", () => {
    const vide: Constat[] = [{ ingredient: "oeufs", unites: 0 }];
    const e = rejeu([...vide, { ingredient: "oeufs", unites: null, grammes: 3, unite: "pièce" }]).parIngredient.get("oeufs")!;
    expect(piecesDe(e.lots)).toBe(3);
    expect(e.lots).toMatchObject([{ parUnite: { amount: 6, unit: "pièce" }, entame: 3 }]);
  });

  test("500 g dits de poireaux comptés à la pièce ne font pas cinq cents poireaux", () => {
    const e = rejeu([{ ingredient: "poireau", unites: null, grammes: 500, unite: "g" }], [entree("poireau", 4, { amount: 1, unit: "pièce" })]);
    expect(e.parIngredient.get("poireau")!.grammes).toBe(500);
  });

  test("des millilitres de ce qui se pèse ne deviennent pas des grammes", () => {
    expect(mesurerCeQuiEstDit(d("pates"), 500, "ml")).toBeNull();
    expect(mesurerCeQuiEstDit(d("lait"), 500, "g")).toBeNull();
    // Un vieux constat, ou un catalogue changé depuis : l'unité écrite reste la sienne.
    const e = rejeu([{ ingredient: "pates", unites: null, grammes: 500, unite: "ml" }], [entree("pates", 1, null)]).parIngredient.get("pates")!;
    expect(e.lots.map((l) => [l.entame, l.parUnite?.unit])).toEqual([[500, "ml"]]);
  });

  test("trois tranches d'un jambon rentré au poids : trois tranches, et la recette en grammes sait en prendre", () => {
    const avant = [entree("jambon", 1, { amount: 180, unit: "g" })];
    const e = rejeu([{ ingredient: "jambon", unites: null, grammes: 3, unite: "pièce" }], avant).parIngredient.get("jambon")!;
    expect(enPaquets(e.lots, motDuPaquet(catalogue, "jambon"), "tranche")).toBe("3 tranches");
  });

  test("une sorte dite ne touche pas l'autre, et existe même si rien n'était là", () => {
    const sorte = (ingredient: string, variete: string) => {
      const e = entree(ingredient, 2, null);
      if (e.sorte === "entree") e.lignes[0]!.variete = variete;
      return e;
    };
    const vide: Evenement = { sorte: "observation", portee: "ingredient", zone: null, jour, saisi: jour, maj: 0, constats: [{ ingredient: "pates", unites: 0 }] };
    const e = rejeu(
      [
        { ingredient: "pates", unites: null, grammes: 200, unite: "g", variete: "spaghetti" },
        { ingredient: "pates", unites: null, grammes: 100, unite: "g", variete: "étoiles" },
      ],
      [vide, sorte("pates", "spaghetti"), sorte("pates", "penne")],
    ).parIngredient.get("pates")!;
    const de = (v: string) => e.lots.filter((l) => l.variete === v).map((l) => [l.unites, l.entame]);
    expect([de("spaghetti"), de("penne"), de("étoiles")]).toEqual([[[0, 200]], [[2, null]], [[0, 100]]]);
  });

  test("sans unité, l'ancien journal se rejoue comme avant", () => {
    const e = rejeu([{ ingredient: "oeufs", unites: null, grammes: 2 }], [entree("oeufs", 1, null)]).parIngredient.get("oeufs")!;
    expect(piecesDe(e.lots)).toBe(2);
  });
});

describe("une quantité restée dans le nom", () => {
  const lues = (nom: string) => lecturesDe({ nom }).slice(1).map((x) => [x.quantite, x.unite, x.nom].filter((v) => v !== undefined).join("|"));

  test("devant, entre parenthèses, en chiffres ou en lettres", () => {
    expect(lues("deux œufs")).toEqual(["2|œufs"]);
    expect(lues("œufs (3)")).toEqual(["3|œufs"]);
    expect(lues("œufs × 3")).toEqual(["3|œufs"]);
    expect(lues("thon (1 boîte)")).toEqual(["1|boîte|thon"]);
    expect(lues("200 g de riz")).toEqual(["200|g|de riz"]);
    expect(lues("1,5kg de riz")).toEqual(["1.5|kg|de riz"]);
    expect(lues("une demi-boîte de thon")).toEqual(["0.5|boîte de thon", "0.5|boîte|de thon"]);
    // Le nom entier d'abord : « filets de poulet » est peut-être celui du stock.
    expect(lues("deux filets de poulet")).toEqual(["2|filets de poulet", "2|filets|de poulet"]);
  });

  test("rien d'autre ne s'enlève d'un nom", () => {
    for (const nom of ["riz", "riz cuit", "riz (reste)", "reste de riz", "quatre-épices", "beurre demi-sel", "pommes de terre", "noix"]) expect(lues(nom), nom).toEqual([]);
  });

  test("la quantité donnée à part gagne, sauf sur une paire entière du nom", () => {
    expect(lecturesDe({ nom: "deux œufs", quantite: 3 }).at(-1)).toEqual({ nom: "œufs", quantite: 3 });
    expect(lecturesDe({ nom: "200 g de riz", quantite: 1 }).at(-1)).toEqual({ nom: "de riz", quantite: 200, unite: "g" });
    expect(lecturesDe({ nom: "riz", quantite: 1, unite: "reste" })).toEqual([{ nom: "reste de riz" }]);
  });
});

describe("ce qu'un repas en a pris : dans l'unité de ces lots-là", () => {
  type Lot = Parameters<typeof doseDite>[1][number];
  const lot = (unites: number, parUnite: Lot["parUnite"], entame: number | null = null): Lot => ({
    ingredient: "x", zone: "", unites, parUnite, etat: "sec", entame, court: false,
  });
  const prise = (id: string | Denree, lots: Lot[], q: number, u?: string, auPoids = false) =>
    doseDite(typeof id === "string" ? d(id) : id, lots, q, u, auPoids);
  const boiteDeSix = { amount: 6, unit: "pièce" };
  const piece = { amount: 1, unit: "pièce" };
  const kilo = { amount: 1000, unit: "g" };

  test("des œufs, des boîtes, des grammes, des centilitres", () => {
    expect(prise("oeufs", [lot(2, boiteDeSix)], 2)).toEqual({ pieces: 2 });
    expect(prise("oeufs", [lot(2, boiteDeSix)], 1, "boîte")).toEqual({ pieces: 6 });
    expect(prise("thon-boite", [lot(2, { amount: 140, unit: "g" })], 1, "boîte")).toEqual({ unites: 1 });
    expect(prise("pates", [lot(1, kilo)], 300, "g", true)).toEqual({ grammes: 300 });
    expect(prise("creme", [lot(1, { amount: 200, unit: "ml" })], 10, "cl")).toEqual({ grammes: 100, ml: true });
    expect(prise("oignon", [lot(1, kilo)], 2)).toEqual({ grammes: 300 });
    expect(prise("poireau", [lot(4, piece)], 2)).toEqual({ pieces: 2 });
    expect(prise(inconnu, [lot(3, null)], 2)).toEqual({ unites: 2 });
  });

  test("jamais plus que ce qu'il y a", () => {
    expect(prise("oeufs", [lot(0, boiteDeSix, 4)], 6)).toEqual({ pieces: 4 });
    expect(prise("thon-boite", [lot(2, null)], 5, "boîtes")).toEqual({ unites: 2 });
    expect(prise("pates", [lot(0, kilo, 200)], 1, "kg")).toEqual({ grammes: 200 });
    expect(prise("oeufs", [], 2)).toBeNull();
  });

  test("ce qui ne se convertit pas n'est pas deviné", () => {
    expect(prise("oeufs", [lot(1, boiteDeSix)], 100, "g")).toBeNull();
    expect(prise("oeufs", [lot(1, null)], 2)).toBeNull();
    expect(prise("pates", [lot(1, null)], 200, "g", true)).toBeNull();
    expect(prise("pates", [lot(1, kilo)], 2, "assiettes", true)).toBeNull();
    expect(prise("pates", [lot(1, kilo)], 1, "portion", true)).toBeNull();
    expect(prise("pates", [lot(1, kilo)], 1, undefined, true)).toBeNull();
    expect(prise("poireau", [lot(4, piece)], 1, "botte")).toBeNull();
  });
});
