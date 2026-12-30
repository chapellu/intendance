// « FAIT MAISON » — un savoir-faire acquis rend un repas meilleur.
//
// Le bouillon maison n'ouvre aucune recette : il remplace le cube de celles qui en
// demandaient un. Ces tests vont du choix d'un doigt (rangé en base, suivi du plat)
// à la liste de courses, avec et sans le savoir-faire, la base prise au stock ou
// cuisinée dans la semaine.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { planDeCuisson } from "../ecrans/claude.vue";
import { maisonDeLaLigne } from "../ecrans/cuisiner.vue";
import { calculer, prisesMaison } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, dateDe, maisonPour, type Jeu } from "../model/jeu";
import { contexte, rejouer, type Evenement, type EvtCuisine } from "../model/journal";
import type { Catalogue } from "../model/types";
import { accepterCuisson } from "./boite";
import { annulerCuisson, journaliserCuisson, journaliserEntree, lireJournal } from "./journal";
import { Base, jourISO, type LotStock } from "./schema";
import { faireMaison, hydrater, lireSemaine, oublier, poser, reglerParts } from "./semaine";
import { hydraterStock } from "./stock";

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
    expect(ids(calc.panier)).toContain("petits-suisses");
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
    expect(ids(calc.panier)).toEqual(expect.arrayContaining(["carottes", "poireau"]));
    expect(calc.maison).toEqual([
      { creneau: 0, ingredient: CUBE, base: "bouillon-legumes-maison", depuis: "a-preparer" },
    ]);
    // Le lot de 200 cl a servi 50 cl : le reste attend au dépôt.
    const reste = calc.depot.lignes.find((l) => l.type === "bouillon-legumes-maison");
    expect(reste?.reste).toBeCloseTo(150);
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
    expect(ids(calc.panier)).not.toContain("poireau");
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
    expect(calc.panier.get("poireau|g")?.qty).toBe(150);
  });
});

describe("la base elle-même", () => {
  test("les deux bases créditent une source, page à l'appui", () => {
    for (const id of ["bouillon-legumes-maison", "pate-feuilletee-maison"]) {
      const p = AVEC.plats.find((x) => x.id === id)!;
      expect(p.source?.auteur, id).toBeTruthy();
      expect(p.source?.url, id).toMatch(/^https:\/\//);
    }
  });

  test("le bouillon ne met que ses légumes au panier", async () => {
    const jeu = await semaine(AVEC);
    const sans = new Set(ids(panier(jeu)));
    await faireMaison(base, jeu, 0, CUBE, true);
    const ajoutes = ids(panier(jeu)).filter((x) => !sans.has(x)).sort();
    expect(ajoutes).toEqual(["carottes", "persil", "poireau"]);
  });
});

describe("cuisiné : la boîte descend de ce qui a servi", () => {
  const BASE = "bouillon-legumes-maison";
  const muet = (async () => new Response("{}")) as unknown as typeof fetch;
  const boite = (o: Partial<LotStock> = {}): LotStock => ({
    type: BASE, kind: "base", qty: 150, unite: "cl", band: "3-repas",
    espace: "congelo", location: "congelo", born: "2026-12-20", origine: BASE, maj: 1, ...o,
  });
  const bouillon = async () =>
    (await base.stock.orderBy("id").toArray()).filter((l) => l.type === BASE).map((l) => l.qty);

  /** Le jeu, ses choix « fait maison » faits et le dépôt relu. */
  const pret = async (plat = POTAGE, achat = CUBE, i = 0): Promise<Jeu> => {
    const jeu = creerJeu(AVEC, 7, MARDI);
    await poser(base, jeu, i, plat);
    await faireMaison(base, jeu, i, achat, true);
    return hydraterStock(jeu, await base.stock.toArray());
  };
  /** Le repas noté d'une carte : `planDeCuisson`, puis ce que son oui engage. */
  const accepter = async (jeu: Jeu, plat: string, id = "c1") => {
    const evts = await lireJournal(base);
    const plan = planDeCuisson(
      { id, type: "cuisson", creeeLe: MARDI.getTime(), jour: jourISO(MARDI), recette: plat, plat, repas: jeu.creneaux[0]!.repas } as never,
      { jeu, calc: calculer(jeu), evts, rejeu: rejouer(jeu.catalogue, evts, contexte(jeu.catalogue), jourISO(MARDI)), maintenant: MARDI },
    )!;
    expect(await accepterCuisson(id, plan.pour("rien"), base, muet, MARDI)).toBe(true);
    return (await lireJournal(base)).find((e) => e.sorte === "cuisine" && e.plat === plat) as EvtCuisine & { id: number };
  };
  /** Ce que « Terminer » écrit depuis la fiche. */
  const terminer = (jeu: Jeu, plat = POTAGE, { i = 0, parts = 0 } = {}) => {
    const p = jeu.plats[plat]!;
    return journaliserCuisson(base, {
      jour: jourISO(dateDe(jeu, i)), repas: jeu.creneaux[i]!.repas, plat: p, parts: parts || p.portions,
      rienGarde: true, maison: prisesMaison(jeu, i, p), foyer: jeu.catalogue.foyer,
    });
  };

  test("un velouté noté de loin prend ses 50 cl dans la boîte, et l'annuler les y remet", async () => {
    await base.stock.add(boite());
    const jeu = await pret();
    expect(await bouillon()).toEqual([150]);
    const { id } = await accepter(jeu, POTAGE);
    expect(await bouillon()).toEqual([100]);
    await annulerCuisson(base, id);
    expect(await bouillon()).toEqual([150]);
    expect((await base.stock.toArray())[0]).toMatchObject({ band: "3-repas", born: "2026-12-20", location: "congelo" });
  });

  test("terminé depuis la fiche, pareil ; et sans « fait maison », la boîte ne bouge pas", async () => {
    await base.stock.add(boite());
    const jeu = await pret();
    const id = await terminer(jeu);
    expect(await bouillon()).toEqual([100]);
    expect((await base.stock.toArray())[0]!.band).toBe("2-repas");
    await annulerCuisson(base, id);
    expect(await bouillon()).toEqual([150]);

    await faireMaison(base, jeu, 0, CUBE, false);
    expect(prisesMaison(jeu, 0, jeu.plats[POTAGE]!)).toBeNull();
    const evt = (await base.evenements.get(await terminer(jeu))) as EvtCuisine;
    expect(await bouillon()).toEqual([150]);
    expect([evt.maison, evt.pris]).toEqual([undefined, undefined]);
  });

  test("un lot double prend deux fois 50 cl", async () => {
    await base.stock.add(boite());
    const jeu = await pret();
    const { portions } = jeu.plats[POTAGE]!;
    await terminer(jeu, POTAGE, { parts: portions * 2 });
    expect(await bouillon()).toEqual([50]);
  });

  test("la boîte du frigo d'abord, celle du congélateur pour le reste ; défaire recrée la première", async () => {
    await base.stock.bulkAdd([
      boite({ born: "2026-10-01" }),
      boite({ qty: 20, band: "1-repas", born: "2026-12-28", location: "frigo" }),
    ]);
    const id = await terminer(await pret());
    expect(await bouillon()).toEqual([120]);
    await annulerCuisson(base, id);
    expect(await bouillon()).toEqual([150, 20]);
    expect((await base.stock.orderBy("id").toArray())[1]).toMatchObject({ location: "frigo", band: "1-repas" });
  });

  test("une boîte de frigo périmée ne sert pas, comme la fiche l'annonce", async () => {
    await base.stock.bulkAdd([boite({ born: "2026-12-01", location: "frigo" }), boite()]);
    const jeu = await pret();
    expect(calculer(jeu).maison[0]!.depuis).toBe("stock");
    await terminer(jeu);
    expect(await bouillon()).toEqual([150, 100]);
  });

  test("trop petite, la boîte donne ce qu'elle a ; et rien au stock ne retire rien", async () => {
    await base.stock.add(boite({ qty: 30, band: "1-repas" }));
    const jeu = await pret();
    const id = await terminer(jeu);
    expect(await bouillon()).toEqual([]);
    await annulerCuisson(base, id);
    expect(await bouillon()).toEqual([30]);
    await base.stock.clear();
    await annulerCuisson(base, await terminer(jeu));
    expect(await bouillon()).toEqual([]);
  });

  test("une boîte jamais mesurée part en entier, et revient telle quelle", async () => {
    await base.stock.add(boite({ qty: null, unite: null }));
    const id = await terminer(await pret());
    expect(await bouillon()).toEqual([]);
    await annulerCuisson(base, id);
    expect(await bouillon()).toEqual([null]);
  });

  test("défaire ne rend que sa part : un autre repas a puisé dans la même boîte", async () => {
    await base.stock.add(boite());
    const jeu = await pret();
    await poser(base, jeu, 2, POTAGE);
    await faireMaison(base, jeu, 2, CUBE, true);
    const premier = await terminer(jeu);
    await terminer(jeu, POTAGE, { i: 2 });
    expect(await bouillon()).toEqual([50]);
    await annulerCuisson(base, premier);
    expect(await bouillon()).toEqual([100]);
  });

  test("une base enregistrée avant ces champs s'ouvre, se rejoue et se défait", async () => {
    // Tel quel, ce que l'app écrivait : ni `maison` ni `pris` sur l'événement, et
    // un créneau sans `maison`.
    await base.stock.add(boite());
    const jour = jourISO(MARDI);
    const { repas } = creerJeu(AVEC, 7, MARDI).creneaux[0]!;
    const id = (await base.evenements.add({ sorte: "cuisine", jour, saisi: jour, repas, plat: POTAGE, parts: 4, maj: 1 } as never)) as number;
    await base.creneaux.put({ cle: `${jour}|${repas}`, jour, repas, plat: POTAGE, maj: 1 } as never);
    const jeu = hydrater(creerJeu(AVEC, 7, MARDI), await lireSemaine(base, creerJeu(AVEC, 7, MARDI)));
    expect(jeu.choix[0]).toBe(POTAGE);
    expect(prisesMaison(jeu, 0, jeu.plats[POTAGE]!)).toBeNull();
    const avant = await lireJournal(base);
    expect(avant).toHaveLength(1);
    expect(() => rejouerLeJournal(avant)).not.toThrow();
    await annulerCuisson(base, id);
    expect(await lireJournal(base)).toEqual([]);
    expect(await bouillon()).toEqual([150]);
  });

  const rejouerLeJournal = (evts: Evenement[], jour = MARDI) => rejouer(AVEC, evts, contexte(AVEC), jourISO(jour));

  test("le rouleau acheté reste au placard quand la pâte est la nôtre, et part sinon", async () => {
    const TARTE = "tarte-tomates-meme";
    const PATE = "pate-feuilletee";
    const hier = new Date(2026, 11, 28, 12, 0, 0);
    await journaliserEntree(base, [{ ingredient: PATE, unites: 2, parUnite: null, zone: null, etat: "frais" }], hier);
    const rouleaux = async (jour = MARDI) =>
      rejouerLeJournal(await lireJournal(base), jour).parIngredient.get(PATE)?.unites ?? 0;
    expect(await rouleaux()).toBe(2);
    await accepter(await pret(TARTE, PATE), TARTE);
    expect(await rouleaux()).toBe(2);

    const jeu = creerJeu(AVEC, 7, MARDI);
    await poser(base, jeu, 2, TARTE);
    await terminer(jeu, TARTE, { i: 2 });
    expect(await rouleaux(dateDe(jeu, 2))).toBe(1);
  });
});
