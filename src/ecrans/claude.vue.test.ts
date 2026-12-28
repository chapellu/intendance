// T228 — ce que Claude lit de la cuisine, et ce que chaque carte écrira.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import type { LotStock } from "../db/schema";
import { nomDuType } from "../model/typesLisibles";
import { RESTE_DE_LA_VEILLE } from "../model/repas";
import { hydraterStock } from "../db/stock";
import { cuisinePourLaBoite, type CaseProposee, type DenreeDite, type Proposition } from "../model/boite";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, SAUTE, type Jeu } from "../model/jeu";
import { prisesDuRepas } from "../model/depannage";
import { contexte, rejouer, type Evenement, type EvtCuisine } from "../model/journal";
import { proposerCeSoir } from "../model/pause";
import { retenirLesNoms } from "../model/plancherGardeManger";
import { PASSE_VIDE } from "../model/questions";
import type { Catalogue } from "../model/types";
import {
  chercherAuStock,
  cuisineAEnvoyer,
  denreesDites,
  denreesDuPlatDit,
  denreesDuStock,
  lignesDArticles,
  lotsFinis,
  nomEtDose,
  phraseDesRestes,
  planDeCuisson,
  planDuMenu,
  planDuMidiSaute,
  planDuPlusDe,
  planDuStock,
  phraseDesPrises,
  repasHorsCatalogue,
  refDuLot,
  sorteDite,
} from "./claude.vue";
import { gesteDuJour } from "./aujourdhui.vue";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
retenirLesNoms(catalogue.plats, catalogue.rayons.noms);
const LUNDI = new Date(2026, 9, 19, 15, 0, 0);
const DAHL = "dahl-riz-lentilles-corail-carottes";
const HACHIS = "hachis-parmentier-50-50";

const entree = (ingredient: string, unites: number): Evenement => ({
  sorte: "entree", jour: "2026-10-18", saisi: "2026-10-18", maj: 1,
  lignes: [{ ingredient, unites, parUnite: null, zone: null, etat: "sec" }],
});
const cuisson = (plat: string, repas: "dejeuner" | "diner" = "diner", o: Partial<EvtCuisine> = {}): Evenement => ({
  sorte: "cuisine", jour: "2026-10-19", saisi: "2026-10-19", repas, plat, parts: 2, maj: 2, ...o,
});
const lot = (o: Partial<LotStock> = {}): LotStock => ({
  id: 7, type: "dahl", kind: "reste-plat", qty: null, unite: null, band: "2-repas",
  espace: "frigo", location: "frigo", born: "2026-10-18", origine: DAHL, maj: 1, ...o,
}) as LotStock;

function monde(o: { evts?: Evenement[]; stock?: LotStock[]; poses?: [number, "dejeuner" | "diner", string][]; maintenant?: Date } = {}) {
  const maintenant = o.maintenant ?? LUNDI;
  const evts = o.evts ?? [];
  const rejeu = rejouer(catalogue, evts, contexte(catalogue), "2026-10-19");
  const jeu: Jeu = creerJeu(catalogue, 7, maintenant);
  hydraterStock(jeu, o.stock ?? []);
  for (const [j, r, id] of o.poses ?? []) jeu.choix[jeu.creneaux.findIndex((c) => c.jour === j && c.repas === r)] = id;
  const cuisines = new Set(
    evts.flatMap((e) => (e.sorte === "cuisine" && !e.horsCreneau && !e.routine ? [`${e.jour}|${e.repas}`] : [])),
  );
  return { jeu, rejeu, evts, cuisines, maintenant, calc: calculer(jeu, jeu.choix, [], jeu.parts, cuisines) };
}

const instantane = (m: ReturnType<typeof monde>, pasCeMidi = false) => {
  const p = proposerCeSoir({
    jeu: m.jeu,
    savoir: { rejeu: m.rejeu, passe: PASSE_VIDE, cuisinesRecemment: new Set(), planchers: [] },
    recents: new Set(),
    maintenant: m.maintenant,
  });
  return cuisineAEnvoyer({ ...m, cartes: [...p.cartes, ...p.plus], pasCeMidi });
};

describe("la cuisine envoyée", () => {
  test("le stock se dit comme à l'écran, avec sa porte", () => {
    const c = instantane(monde({ evts: [entree("oeufs", 2)] }));
    const oeufs = c.stock.find((x) => x.id === "oeufs")!;
    expect(oeufs.reste).toMatch(/^\d+ œufs$/);
    expect(oeufs.ou).toBe("au frigo");
    expect(new Set(c.stock.map((x) => x.ou))).toEqual(new Set(c.stock.map((x) => x.ou).filter((o) => /^(au frigo|au congélo|au placard|dans la corbeille)$/.test(o!))));
  });

  test("un plat prêt porte sa ref, sa place et son jour", () => {
    const c = instantane(monde({ stock: [lot()] }));
    expect(c.prets).toMatchObject([{ ref: refDuLot(7), ou: "au frigo", depuis: "2026-10-18" }]);
  });

  test("le menu : à cuisiner, cuisiné, dehors, libre", () => {
    const c = instantane(
      monde({ evts: [cuisson(HACHIS)], poses: [[0, "diner", DAHL], [1, "diner", DAHL], [2, "diner", SAUTE]] }),
      true,
    );
    const de = (jour: string, repas: string) => c.menu.find((x) => x.jour === jour && x.repas === repas);
    expect(de("2026-10-19", "dejeuner")).toMatchObject({ etat: "dehors" });
    // Ce qui a été cuisiné, pas ce qui était prévu.
    expect(de("2026-10-19", "diner")).toMatchObject({ etat: "cuisine", recette: HACHIS });
    expect(de("2026-10-20", "diner")).toMatchObject({ etat: "a-cuisiner", recette: DAHL, titre: expect.any(String) });
    expect(de("2026-10-21", "diner")).toMatchObject({ etat: "dehors" });
    expect(de("2026-10-22", "diner")).toMatchObject({ etat: "libre" });
  });

  test("un reste nommé pour un repas se dit avec son nom", () => {
    const m = monde({ stock: [lot()], poses: [[1, "diner", RESTE_DE_LA_VEILLE], [2, "diner", RESTE_DE_LA_VEILLE]] });
    m.jeu.lots![m.jeu.creneaux.findIndex((c) => c.jour === 1 && c.repas === "diner")] = { plat: RESTE_DE_LA_VEILLE, ref: "7", type: "dahl" };
    const restes = instantane(m).menu.filter((x) => x.etat === "reste");
    expect(restes[0]!.titre).toBe(`Reste réchauffé : ${nomDuType("dahl")}`);
    expect(restes[1]).not.toHaveProperty("titre");
  });

  test("les plats : deux manques au plus, les complets d'abord, aucune ration", () => {
    const { plats } = instantane(monde());
    expect(plats.length).toBeGreaterThan(5);
    const manques = plats.map((p) => p.manque.length);
    expect(Math.max(...manques)).toBeLessThanOrEqual(2);
    expect(manques).toEqual([...manques].sort((a, b) => a - b));
    expect(plats.some((p) => p.id === catalogue.creneaux.midiSansReste?.recette)).toBe(false);
  });

  test("rien n'a bougé : la même version ; un œuf de moins : une autre", () => {
    const v = (m: ReturnType<typeof monde>) => cuisinePourLaBoite(instantane(m)).version;
    expect(v(monde({ stock: [lot()] }))).toBe(v(monde({ stock: [lot()] })));
    expect(v(monde({ evts: [entree("oeufs", 2)] }))).not.toBe(v(monde({ evts: [entree("oeufs", 1)] })));
  });
});

describe("ce qui a été dit, et ce qui s'écrit", () => {
  const r = (ingredient: string, nom: string, nouveau = false) => ({ ingredient, nom, nouveau });

  test("une douzaine d'œufs n'est pas douze boîtes ; le poids acheté reste un poids", () => {
    const oeufs = { a: { nom: "œufs", quantite: 1, unite: "douzaine" }, r: r("oeufs", "œufs") };
    const [liste] = lignesDArticles(catalogue, [oeufs], "liste");
    expect(liste!.aLister.unites).toBeLessThanOrEqual(3);
    const [achat] = lignesDArticles(catalogue, [oeufs], "stock");
    const contenu = contexte(catalogue).contenu("oeufs")!.amount;
    expect(achat!.auStock.unites * (achat!.auStock.parUnite?.amount ?? contenu)).toBe(12);
    const [farine] = lignesDArticles(catalogue, [{ a: { nom: "farine", quantite: 700, unite: "g" }, r: r("farine", "farine") }], "stock");
    expect(farine!.compte).toBeNull();
    expect(farine!.auStock.parUnite).toEqual({ amount: 700, unit: "g" });
  });

  test("un produit nouveau se compte comme il est dit", () => {
    const [x] = lignesDArticles(catalogue, [{ a: { nom: "papier toilette", quantite: 2 }, r: r("papier-toilette", "papier toilette", true) }], "liste");
    expect(x).toMatchObject({ dit: "2", compte: null, nouveau: true, aLister: { unites: 2 } });
  });

  test("un constat dit l'avant et l'après ; ce qui ne se compte pas le dit", () => {
    const m = monde({ evts: [entree("oeufs", 2)] });
    const [oeufs, truc] = planDuStock(catalogue, m.rejeu, [
      { a: { nom: "œufs", quantite: 3 }, r: r("oeufs", "œufs") },
      { a: { nom: "truc", quantite: 3, unite: "tranches" }, r: r("truc", "truc", true) },
    ]);
    expect(oeufs!.avant).toMatch(/^\d+ œufs$/);
    expect(oeufs!.apres).toBe("3 œufs");
    expect(truc).toMatchObject({ avant: "rien", apres: null, correction: null, dit: "3 tranches" });
  });
});

test("« plus de » ne retire que ce qui est au stock ; l'absent et l'inconnu se disent", () => {
  const m = monde();
  const r = (ingredient: string, nom: string, nouveau = false) => ({ ingredient, nom, nouveau });
  expect(planDuPlusDe(m.rejeu, [r("riz", "riz"), r("lait", "lait"), r("truc", "truc", true), r("riz", "riz basmati")])).toEqual({
    retires: ["riz"],
    absents: ["lait"],
    inconnus: ["truc"],
  });
  expect(planDuPlusDe(monde({ evts: [entree("lait", 2)] }).rejeu, [r("lait", "lait")]).retires).toEqual(["lait"]);
});

describe("la sorte dite", () => {
  const spaghetti = (id: string, unites: number, variete: string): Evenement => ({
    sorte: "entree", jour: "2026-10-18", saisi: "2026-10-18", maj: 1,
    lignes: [{ ingredient: id, unites, parUnite: null, zone: null, etat: "sec", variete }],
  });

  test("se lit dans le nom, la plus précise d'abord", () => {
    const sortes = catalogue.rayons.sortes!["pates"]!;
    expect(sorteDite(sortes, "spaghetti")).toBe("spaghetti");
    expect(sorteDite(["complètes", "spaghetti complètes"], "des spaghettis complètes")).toBe("spaghetti complètes");
    expect(sorteDite(sortes, "pâtes")).toBeUndefined();
  });

  test("elle part avec le stock, se corrige seule, et rentre avec l'achat", () => {
    const m = monde({ evts: [spaghetti("pates", 3, "spaghetti"), spaghetti("pates", 1, "penne")] });
    const noms = instantane(m).stock.filter((x) => x.id === "pates").map((x) => x.nom);
    expect(noms).toEqual(expect.arrayContaining(["pâtes (penne)", "pâtes (spaghetti)"]));
    const r = { ingredient: "pates", nom: "spaghetti", nouveau: false, variete: "spaghetti" };
    const [l] = planDuStock(catalogue, m.rejeu, [{ a: { nom: "spaghetti", quantite: 2, unite: "paquets" }, r }]);
    expect(l).toMatchObject({ nom: "pâtes (spaghetti)", variete: "spaghetti", correction: { sorte: "unites", n: 2 } });
    // Trois rentrés, un du relevé d'amorce ; les penne ne comptent pas.
    expect(l!.avant).toBe("4 paquets · ≈ 500 g");
    expect(lignesDArticles(catalogue, [{ a: { nom: "spaghetti", quantite: 1 }, r }], "stock")[0]!.auStock.variete).toBe("spaghetti");
  });

  test("« deux paquets de pâtes » devant deux sortes les compte ensemble", () => {
    const m = monde({ evts: [spaghetti("pates", 3, "spaghetti"), spaghetti("pates", 1, "penne")] });
    const [l] = planDuStock(catalogue, m.rejeu, [
      { a: { nom: "pâtes", quantite: 2, unite: "paquets" }, r: { ingredient: "pates", nom: "pâtes", nouveau: false } },
    ]);
    expect(l!.variete).toBeUndefined();
  });
});

describe("le menu proposé", () => {
  const poser = (jour: string, repas: "dejeuner" | "diner", recette: string): CaseProposee => ({ jour, repas, geste: "poser", recette });

  test("dit ce qu'il remplace, et ce qu'il ne touchera pas", () => {
    const m = monde({ evts: [cuisson(HACHIS)], poses: [[1, "diner", HACHIS]] });
    const l = planDuMenu(m.jeu, m.cuisines, [
      poser("2026-10-19", "diner", DAHL),
      poser("2026-10-20", "diner", DAHL),
      poser("2026-10-20", "dejeuner", "une-recette-inventee"),
      poser("2027-01-01", "diner", DAHL),
      { jour: "2026-10-21", repas: "diner", geste: "dehors" },
    ], "2026-10-19", m.rejeu);
    expect(l.map((x) => x.refus)).toEqual(["déjà cuisiné", null, "recette inconnue ici", "hors de la semaine", null]);
    expect(l[1]).toMatchObject({ quand: "demain soir", remplace: catalogue.plats.find((p) => p.id === HACHIS)!.titre });
    expect(l[4]!.quoi).toBe("personne à la maison");
  });

  describe("un plat prêt", () => {
    const pret = (jour: string, repas: "dejeuner" | "diner", ref: string, plat: string): CaseProposee => ({ jour, repas, geste: "poser", pret: ref, plat });
    const nom = nomDuType("dahl");
    const bolo = (o: Partial<LotStock> = {}) => lot({ id: 9, type: "sauce-bolognaise", kind: "base", espace: "congelo", location: "congelo", ...o });

    test("sans plat dédié, « Reste réchauffé » le prend, au midi comme au soir", () => {
      const m = monde({ stock: [lot()] });
      const [midi, soir] = planDuMenu(m.jeu, m.cuisines, [pret("2026-10-20", "dejeuner", "lot-7", nom), pret("2026-10-20", "diner", "lot-7", nom)], "2026-10-19", m.rejeu);
      for (const l of [midi!, soir!]) {
        expect(l).toMatchObject({ refus: null, quoi: `${nom}, le reste du frigo`, cas: { recette: RESTE_DE_LA_VEILLE, pret: "lot-7" } });
      }
      expect(midi!.quand).toBe("demain midi");
    });

    test("le plat qui le prend expressément passe devant, et la boîte du congélo se dit", () => {
      const m = monde({ stock: [bolo()], poses: [[1, "diner", HACHIS]] });
      const [l] = planDuMenu(m.jeu, m.cuisines, [pret("2026-10-20", "diner", "lot-9", nomDuType("sauce-bolognaise"))], "2026-10-19", m.rejeu);
      expect(l).toMatchObject({ refus: null, quoi: expect.stringContaining("la boîte du congélo"), cas: { recette: "pates-bolognaise" } });
      expect(l!.remplace).toBe(catalogue.plats.find((p) => p.id === HACHIS)!.titre);
    });

    test("une base qu'aucun plat ne nomme ne se réchauffe pas : la ligne le dit", () => {
      const m = monde({ stock: [lot({ kind: "base", type: "base-sans-preneur" })] });
      const [l] = planDuMenu(m.jeu, m.cuisines, [pret("2026-10-20", "diner", "lot-7", nomDuType("base-sans-preneur"))], "2026-10-19", m.rejeu);
      expect(l!.refus).toBe("aucun plat de l'app ne le prend");
    });

    test("un lot mangé, ou devenu un autre, ne s'écrit pas ; les autres lignes oui", () => {
      const m = monde({ stock: [lot()] });
      const l = planDuMenu(m.jeu, m.cuisines, [
        pret("2026-10-20", "diner", "lot-8", nom),
        pret("2026-10-20", "dejeuner", "lot-7", "autre chose"),
        { jour: "2026-10-21", repas: "diner", geste: "poser", recette: DAHL },
      ], "2026-10-19", m.rejeu);
      expect(l.map((x) => x.refus)).toEqual(["ce plat n'est plus au stock (mangé ou fini depuis)", "ce plat n'est plus au stock (mangé ou fini depuis)", null]);
      expect(l[0]!.quoi).toBe(nom);
    });

    test("le plan compte le lot pour ce repas, et le cockpit demande de le sortir la veille", () => {
      const m = monde({ stock: [bolo({ id: 42 })] });
      const [l] = planDuMenu(m.jeu, m.cuisines, [pret("2026-10-20", "diner", "lot-42", nomDuType("sauce-bolognaise"))], "2026-10-19", m.rejeu);
      m.jeu.choix[m.jeu.creneaux.findIndex((c) => c.jour === 1 && c.repas === "diner")] = l!.cas.recette!;
      expect(gesteDuJour(m.jeu, calculer(m.jeu))).toMatchObject({ type: "sauce-bolognaise", ref: "42" });

      const r = monde({ stock: [lot({ id: 5, espace: "congelo", location: "congelo" })] });
      const [rr] = planDuMenu(r.jeu, r.cuisines, [pret("2026-10-20", "dejeuner", "lot-5", nom)], "2026-10-19", r.rejeu);
      r.jeu.choix[r.jeu.creneaux.findIndex((c) => c.jour === 1 && c.repas === "dejeuner")] = rr!.cas.recette!;
      expect(gesteDuJour(r.jeu, calculer(r.jeu))).toMatchObject({ type: "dahl", ref: "5" });
    });
  });

  test("pas ce midi : le plat posé s'enlève, un midi déjà cuisiné ne bouge pas", () => {
    const pose = monde({ poses: [[0, "dejeuner", HACHIS]] });
    expect(planDuMidiSaute(pose.jeu, pose.cuisines, "2026-10-19")).toMatchObject({ deja: false, remplace: expect.stringContaining("achis") });
    const cuit = monde({ evts: [cuisson(HACHIS, "dejeuner")] });
    expect(planDuMidiSaute(cuit.jeu, cuit.cuisines, "2026-10-19").deja).toBe(true);
  });
});

test("un reste fini se retrouve par sa ref ET son nom", () => {
  const nom = instantane(monde({ stock: [lot()] })).prets[0]!.nom;
  expect(lotsFinis([lot()], [{ ref: "lot-7", nom }])).toEqual([{ nom, id: 7 }]);
  expect(lotsFinis([lot({ type: "bolognaise" })], [{ ref: "lot-7", nom }])).toEqual([{ nom, id: null }]);
  expect(lotsFinis([], [{ ref: "lot-7", nom }])).toEqual([{ nom, id: null }]);
});

describe("une cuisson dite", () => {
  type Dite = Extract<Proposition, { type: "cuisson" }>;
  const dite = (o: Partial<Dite> = {}): Dite => ({
    id: "p", type: "cuisson", plat: "dahl", recette: DAHL, jour: "2026-10-19", par: "Claude",
    creeeLe: new Date(2026, 9, 19, 20, 0).getTime(), ...o,
  });

  test("le repas : celui qui est dit, celui où le plat est posé, sinon l'heure", () => {
    const repas = (p: Dite, m = monde()) => planDeCuisson(p, m)!.repas;
    expect(repas(dite({ repas: "dejeuner" }))).toBe("dejeuner");
    expect(repas(dite(), monde({ poses: [[0, "dejeuner", DAHL]] }))).toBe("dejeuner");
    expect(repas(dite({ creeeLe: new Date(2026, 9, 19, 13, 0).getTime() }))).toBe("dejeuner");
    expect(repas(dite())).toBe("diner");
    // Dit lundi à 13 h, d'hier : sans repas, c'était le dîner.
    expect(repas(dite({ jour: "2026-10-18", creeeLe: new Date(2026, 9, 19, 13, 0).getTime() }))).toBe("diner");
  });

  test("sur son créneau, les parts et le midi mis de côté sont ceux du menu", () => {
    const m = monde({ poses: [[0, "diner", DAHL]] });
    const i = m.jeu.choix.indexOf(DAHL);
    m.jeu.parts[i] = 6;
    m.jeu.midi![i] = 3;
    expect(planDeCuisson(dite(), m)!.pour("propose")).toMatchObject({ parts: 6, midi: 3, horsCreneau: false, sortie: "suivie" });
    // Des parts dites remplacent le calcul, midi compris.
    expect(planDeCuisson(dite({ parts: 2 }), m)!.pour("propose")).toMatchObject({ parts: 2, midi: 0 });
  });

  test("un autre plat est prévu : la cuisson se note à côté, et le prévu reste", () => {
    const p = planDeCuisson(dite(), monde({ poses: [[0, "diner", HACHIS]] }))!;
    expect(p.horsCreneau).toBe(true);
    expect(p.resteAuMenu).toBe(catalogue.plats.find((x) => x.id === HACHIS)!.titre);
    expect(planDeCuisson(dite({ repas: "gouter" }), monde())!.horsCreneau).toBe(true);
  });

  test("déjà notée, elle ne se note pas deux fois ; la ration d'office ne compte pas", () => {
    expect(planDeCuisson(dite(), monde({ evts: [cuisson(DAHL)] }))!.deja).toBe(true);
    expect(planDeCuisson(dite({ repas: "dejeuner" }), monde({ evts: [cuisson(DAHL)] }))!.deja).toBe(false);
    expect(planDeCuisson(dite({ repas: "dejeuner" }), monde({ evts: [cuisson(DAHL, "dejeuner", { routine: true })] }))!.deja).toBe(false);
  });

  test("une recette que l'app n'a pas ne donne pas de plan", () => {
    expect(planDeCuisson(dite({ recette: "inventee" }), monde())).toBeNull();
    const { recette: _, ...sansRecette } = dite();
    expect(planDeCuisson(sansRecette, monde())).toBeNull();
  });

  test("le reste : proposé, au frigo, au congélo, ou rien", () => {
    const p = planDeCuisson(dite({ parts: 2 }), monde())!;
    expect(p.lots.length).toBeGreaterThan(0);
    expect(p.pour("frigo").rangement!.every((r) => r.location === "frigo")).toBe(true);
    expect(p.pour("congelo").rangement!.every((r) => r.location === "congelo")).toBe(true);
    expect(p.pour("rien")).toMatchObject({ rienGarde: true, rangement: [], sortie: "autre" });
    expect(phraseDesRestes(p, "frigo")).toMatch(/^Le reste : \d+ \S+ au frigo\.$/);
    expect(phraseDesRestes(p, "rien")).toBe("Rien de gardé.");
  });

  test("les remplacements : ceux de la recette comptent, les autres se disent", () => {
    const plat = catalogue.plats.find((x) => x.role === "plat" && x.ingredients.some((i) => i.remplacants?.length))!;
    const ing = plat.ingredients.find((i) => i.remplacants?.length)!;
    const par = ing.remplacants![0]!;
    const p = planDeCuisson(
      dite({ recette: plat.id, remplacements: [{ de: ing.nom, par: par.nom }, { de: ing.nom, par: "du kryptonite" }] }),
      monde(),
    )!;
    expect(p.remplacements).toEqual({ [ing.ref]: par.id });
    expect(p.ignores).toEqual([`du kryptonite au lieu de ${ing.nom}`]);
  });
});

describe("un repas dit, hors catalogue", () => {
  type Dite = Extract<Proposition, { type: "cuisson" }>;
  const dite = (o: Partial<Dite> = {}): Dite => ({
    id: "p", type: "cuisson", plat: "pâtes au pesto", jour: "2026-10-19", par: "Claude",
    creeeLe: new Date(2026, 9, 19, 20, 0).getTime(), ...o,
  });
  const m = monde({ evts: [entree("pates", 1), entree("pesto", 1), entree("oeufs", 6)] });
  const stock = () => denreesDuStock(catalogue, m.evts, m.rejeu, "2026-10-19");

  test("les mots du plat proposent les denrées du stock, et le stock se cherche comme au stock", () => {
    // La recherche du stock : « pâtes » trouve aussi la pâte à tartiner, qui reste à décocher.
    expect(denreesDuPlatDit(stock(), "pâtes au pesto").map((d) => d.id)).toEqual(expect.arrayContaining(["pates", "pesto"]));
    expect(denreesDuPlatDit(stock(), "gratin dauphinois")).toEqual([]);
    expect(chercherAuStock(stock(), "oeuf").map((d) => d.id)).toEqual(["oeufs"]);
    expect(chercherAuStock(stock(), "")).toEqual([]);
  });

  test("les denrées dites : trouvées comme les remplacements, les inconnues dites à part", () => {
    const { trouvees, absentes } = denreesDites(catalogue, stock(), ["œufs", "pates", "caviar", "Pesto"].map((nom) => ({ nom })), m.rejeu);
    expect(trouvees.map((d) => d.id).sort()).toEqual(["oeufs", "pates", "pesto"]);
    expect(absentes).toEqual(["caviar"]);
    expect(denreesDites(catalogue, stock(), [], m.rejeu)).toEqual({ trouvees: [], aPreciser: [], absentes: [] });
  });

  describe("les mots dits, et ce que la carte en fait", () => {
    // Le relevé du catalogue porte déjà : riz entamé, deux boîtes de thon, pommes de terre, compote.
    const evts = [
      "oeufs", "lait-coco", "haricots-rouges", "haricots-blancs", "courgettes", "courgettes-surgelees",
      "epinards-surgeles", "poulet-filets-congeles", "jambon-cru", "yaourt-nature", "pates",
    ].map((id) => entree(id, 1));
    const n = monde({ evts });
    const auStock = denreesDuStock(catalogue, evts, n.rejeu, "2026-10-19");
    /** Ce que la carte montre : « [x] » coché, « [ ] » proposé, « ∅ » pas au stock. */
    const carte = (...avec: (string | DenreeDite)[]): string => {
      const r = denreesDites(catalogue, auStock, avec.map((x) => (typeof x === "string" ? { nom: x } : x)), n.rejeu);
      return [
        ...r.trouvees.map((d) => `[x] ${nomEtDose(d.nom, d.dose)}`),
        ...r.aPreciser.flatMap((x) => x.denrees.map((d) => `[ ] ${nomEtDose(d.nom, d.dose)}`)),
        ...r.absentes.map((x) => `∅ ${x}`),
      ].join(", ");
    };

    test.each([
      ["deux œufs", "[x] œufs × 2"],
      ["œufs (3)", "[x] œufs × 3"],
      ["œufs x2", "[x] œufs × 2"],
      ["une demi-douzaine d'œufs", "[x] œufs × 6"],
      ["thon", "[x] thon en boîte"],
      ["thon (1 boîte)", "[x] thon en boîte × 1"],
      ["deux boîtes de thon", "[x] thon en boîte × 2"],
      ["thon à l'huile d'olive", "[x] thon en boîte"],
      ["200 g de riz", "[x] riz · 200 g"],
      ["riz", "[x] riz"],
      ["épinards", "[x] épinards surgelés"],
      ["trois tranches de jambon cru", "[x] jambon cru · 45 g"],
    ])("« %s » : coché, avec la quantité dite", (dit, attendu) => expect(carte(dit)).toBe(attendu));

    test.each([
      ["reste de riz", "∅ reste de riz"],
      ["un reste de riz", "∅ un reste de riz"],
      ["riz (reste)", "∅ riz (reste)"],
      ["riz cuit", "∅ riz cuit"],
      ["pomme", "∅ pomme"],
      ["deux pommes", "∅ deux pommes"],
      ["lait", "∅ lait"],
      ["caviar", "∅ caviar"],
    ])("« %s » : un faux ami n'est ni coché ni proposé", (dit, attendu) => expect(carte(dit)).toBe(attendu));

    test.each([
      ["courgettes", "[ ] courgettes, [ ] courgettes (surgelées)"],
      ["haricots", "[ ] haricots blancs, [ ] haricots rouges, [ ] pousses de haricot mungo"],
      ["spaghetti", "[ ] pâtes"],
      ["jambon", "[ ] jambon cru"],
      ["poulet", "[ ] filets de poulet (congelés)"],
      ["deux yaourts", "[ ] yaourt nature × 2"],
    ])("« %s » : plusieurs possibles, ou de loin, proposé sans être coché", (dit, attendu) => expect(carte(dit)).toBe(attendu));

    test("la quantité à part, comme le serveur la transmet", () => {
      expect(carte({ nom: "riz" }, { nom: "œufs", quantite: 2 }, { nom: "thon", quantite: 1, unite: "boîte" })).toBe(
        "[x] riz, [x] œufs × 2, [x] thon en boîte × 1",
      );
      // Dite deux fois, elle ne compte qu'une.
      expect(carte({ nom: "deux œufs", quantite: 2 }, { nom: "boîte de thon", quantite: 1 })).toBe("[x] œufs × 2, [x] thon en boîte × 1");
      // Deux sortes de la même denrée s'ajoutent.
      expect(carte("une boîte de thon au naturel", "une boîte de thon à l'huile d'olive")).toBe("[x] thon en boîte × 2");
      // Le reste peut se cacher dans l'unité : ce n'est toujours pas le paquet.
      expect(carte({ nom: "riz", quantite: 1, unite: "reste" })).toBe("∅ reste de riz");
    });

    test("ce qui ne se convertit pas garde la prise d'office ; jamais plus que le stock", () => {
      expect(carte({ nom: "riz", quantite: 2, unite: "bols" })).toBe("[x] riz");
      expect(carte({ nom: "œufs", quantite: 200, unite: "g" })).toBe("[x] œufs");
      // Un nombre nu ne vaut pas un paquet d'un kilo.
      expect(carte("un riz")).toBe("[x] riz");
      expect(carte("une portion de riz")).toBe("[x] riz");
      expect(carte("3 pommes de terre")).toBe("[x] pomme de terre");
      expect(carte({ nom: "œufs", quantite: 60 })).toBe("[x] œufs × 6");
      expect(carte("cinq boîtes de thon")).toBe("[x] thon en boîte × 2");
    });
  });

  test("le repas : celui qui est dit, sinon l'heure ; les parts dites, sinon celles du foyer", () => {
    const q = (p: Dite) => repasHorsCatalogue(p, { catalogue, evts: m.evts, maintenant: LUNDI });
    expect(q(dite())).toMatchObject({ jour: "2026-10-19", repas: "diner", parts: catalogue.foyer.parts, deja: false });
    expect(q(dite({ creeeLe: new Date(2026, 9, 19, 13, 0).getTime() })).repas).toBe("dejeuner");
    expect(q(dite({ repas: "dejeuner", parts: 3 }))).toMatchObject({ repas: "dejeuner", parts: 3 });
    expect(q(dite({ jour: "2026-10-25" })).jour).toBe("2026-10-19");
  });

  test("déjà noté (cuisson ou sans recette), il ne se note pas deux fois", () => {
    const sans: Evenement = { sorte: "sansRecette", jour: "2026-10-19", saisi: "2026-10-19", repas: "diner", parts: 2, prises: [], maj: 3 };
    const q = (evts: Evenement[], p = dite()) => repasHorsCatalogue(p, { catalogue, evts, maintenant: LUNDI }).deja;
    expect(q([cuisson(DAHL)])).toBe(true);
    expect(q([sans])).toBe(true);
    expect(q([sans], dite({ repas: "dejeuner" }))).toBe(false);
    expect(q([cuisson(DAHL, "diner", { routine: true })])).toBe(false);
  });

  test("les prises : une unité par denrée touchée, et la phrase le dit", () => {
    const prises = prisesDuRepas(catalogue, { denrees: [{ id: "pates", nom: "pâtes" }, { id: "pesto", nom: "pesto" }] }, m.rejeu);
    expect(prises.map((x) => x.ingredient)).toEqual(["pates", "pesto"]);
    expect(phraseDesPrises([{ ingredient: "pesto" }], (id) => id)).toBe("1 pesto");
    expect(phraseDesPrises([{ ingredient: "pates", grammes: 120 }], () => "pâtes")).toBe("120 g de pâtes");
    expect(phraseDesPrises([{ ingredient: "oeufs", pieces: 2 }, { ingredient: "creme", grammes: 200, ml: true }], (id) => id)).toBe("oeufs × 2, creme · 20 cl");
    expect(phraseDesPrises([], (id) => id)).toBe("rien du stock");
  });
});
