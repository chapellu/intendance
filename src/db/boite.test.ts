// T216 — la boîte aux lettres, côté téléphone : ce qui se lit, ce qui part,
// ce qui ne se rejoue jamais.

import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import {
  cuisinePourLaBoite,
  ditLe,
  empreinte,
  jourDit,
  lireProposition,
  lirePropositions,
  refDuLot,
  listePourLaBoite,
  resoudre,
  titreDe,
  type CaseProposee,
  type CuisineBrute,
  type Proposition,
} from "../model/boite";
import { lireCatalogue } from "../model/catalogue";
import { SAUTE } from "../model/jeu";
import { contexte, rejouer, type Evenement, type LigneEntree } from "../model/journal";
import { RESTE_DE_LA_VEILLE } from "../model/repas";
import { nomDuType } from "../model/typesLisibles";
import type { Catalogue } from "../model/types";
import { lireAAcheter } from "./aAcheter";
import {
  accepterAchats,
  accepterALaListe,
  accepterCuisson,
  accepterMenu,
  accepterPasCeMidi,
  accepterPlusDe,
  accepterRestesFinis,
  accepterStock,
  activerClaude,
  allumerAvecCle,
  CLE_TRAITEES,
  envoyerLaCuisine,
  eteindreClaude,
  envoyerLaListe,
  lireEtatClaude,
  refuser,
  relever,
  URL_BOITE,
  type Traitee,
} from "./boite";
import { lireJournal } from "./journal";
import { CLE_CLE } from "./references";
import { clePasCeMidi } from "./routines";
import { base, cleCreneau, type LotStock } from "./schema";
import { poserCeSoir } from "./semaine";

const CLE = "cle-de-test-assez-longue";

const lireArticleDe = (a: object) =>
  (lireProposition({ id: "x", creeeLe: 0, statut: "en-attente", type: "a-la-liste", articles: [a] }) as { articles: unknown[] } | null)?.articles[0];

const brute = (p: Record<string, unknown>) => ({ id: "p1", creeeLe: 1_000, par: "Claude", statut: "en-attente", ...p });

describe("lire ce que la boîte rend", () => {
  test("chaque sorte se lit, les champs en trop ou mal formés tombent", () => {
    expect(lireProposition(brute({ type: "a-la-liste", articles: [{ nom: "lait", quantite: 2, x: 1 }], dit: "ajoute du lait" }))).toEqual({
      id: "p1",
      creeeLe: 1_000,
      par: "Claude",
      dit: "ajoute du lait",
      type: "a-la-liste",
      articles: [{ nom: "lait", quantite: 2 }],
    });
    expect(lireProposition(brute({ type: "pas-ce-midi", jour: "2026-12-22" }))).toMatchObject({ type: "pas-ce-midi" });
    expect(lireProposition(brute({ type: "plus-de", ingredients: [{ nom: "œufs", ingredient: "oeuf" }] }))).toMatchObject({
      ingredients: [{ nom: "œufs", ingredient: "oeuf" }],
    });
    const c = lireProposition(
      brute({ type: "cuisson", plat: "omelette", jour: "2026-12-21", repas: "brunch", parts: 3, remplacements: [{ de: "lait" }] }),
    );
    expect(c).toEqual({ id: "p1", creeeLe: 1_000, par: "Claude", type: "cuisson", plat: "omelette", jour: "2026-12-21", parts: 3 });
  });

  test("les denrées dites : de simples noms, ou la quantité à part", () => {
    const avec = (l: unknown) => (lireProposition(brute({ type: "cuisson", plat: "riz", jour: "2026-12-21", avec: l })) as { avec?: unknown } | null)?.avec;
    expect(avec(["riz", "deux œufs"])).toEqual([{ nom: "riz" }, { nom: "deux œufs" }]);
    expect(avec([{ nom: "riz" }, { nom: "œufs", quantite: 2 }, { nom: "thon", quantite: 1, unite: "boîte", ingredient: "x" }])).toEqual([
      { nom: "riz" },
      { nom: "œufs", quantite: 2 },
      { nom: "thon", quantite: 1, unite: "boîte" },
    ]);
    expect(avec(["riz", { nom: "œufs", quantite: -2 }, { quantite: 2 }, 3, null, ""])).toEqual([{ nom: "riz" }, { nom: "œufs" }]);
    expect(avec(Array.from({ length: 30 }, () => "riz"))).toHaveLength(20);
    expect(avec("riz")).toBeUndefined();
  });

  test("le stock, le menu, les restes finis — T228", () => {
    expect(lireProposition(brute({ type: "stock", constats: [{ nom: "œufs", quantite: 3, ingredient: "oeufs" }] }))).toMatchObject({
      constats: [{ nom: "œufs", quantite: 3, ingredient: "oeufs" }],
    });
    // « Il reste des œufs », sans combien : rien à constater.
    expect(lireProposition(brute({ type: "stock", constats: [{ nom: "œufs" }] }))).toBeNull();
    const pose = { jour: "2026-12-22", repas: "diner", geste: "poser", recette: "dahl", parts: 4 };
    expect(lireProposition(brute({ type: "menu", repas: [pose, { jour: "2026-12-23", repas: "dejeuner", geste: "dehors", parts: 2 }] }))).toMatchObject({
      repas: [pose, { jour: "2026-12-23", repas: "dejeuner", geste: "dehors" }],
    });
    // Une case illisible écarte toute la proposition : une semaine à moitié lue n'est pas celle qui a été dite.
    for (const faux of [{ ...pose, recette: undefined }, { ...pose, repas: "gouter" }, { ...pose, geste: "cuisiner" }, { ...pose, jour: "demain" }])
      expect(lireProposition(brute({ type: "menu", repas: [pose, faux] }))).toBeNull();
    // Un plat prêt : la ref et le nom du lot, jamais avec une recette ni sans rien.
    const pret = { jour: "2026-12-22", repas: "diner", geste: "poser", pret: "lot-3", plat: "dahl", parts: 4 };
    const lue = lireProposition(brute({ type: "menu", repas: [pret] })) as { repas: object[] };
    expect(lue.repas).toEqual([{ jour: "2026-12-22", repas: "diner", geste: "poser", pret: "lot-3", plat: "dahl" }]);
    for (const faux of [{ ...pret, recette: "dahl" }, { ...pret, pret: undefined }, { ...pret, pret: "" }])
      expect(lireProposition(brute({ type: "menu", repas: [pose, faux] }))).toBeNull();
    expect(lireProposition(brute({ type: "restes-finis", restes: [{ ref: "lot-3", nom: "dahl" }] }))).toMatchObject({ restes: [{ ref: "lot-3" }] });
    expect(lireProposition(brute({ type: "restes-finis", restes: [{ nom: "dahl" }] }))).toBeNull();
    expect(lireProposition(brute({ type: "cuisson", plat: "dahl", jour: "2026-12-21", reste: "congelo" }))).toMatchObject({ reste: "congelo" });
    expect(lireProposition(brute({ type: "cuisson", plat: "dahl", jour: "2026-12-21", reste: "cave" }))).not.toHaveProperty("reste");
  });

  test("ce qui ne se lit pas est écarté, jamais deviné", () => {
    for (const p of [
      brute({ type: "a-la-liste", articles: [] }),
      brute({ type: "a-la-liste", articles: [{ quantite: 2 }] }),
      brute({ type: "achats", articles: Array.from({ length: 21 }, () => ({ nom: "x" })) }),
      brute({ type: "pas-ce-midi", jour: "demain" }),
      brute({ type: "pas-ce-midi", jour: "2026-02-30" }),
      brute({ type: "pas-ce-midi", jour: "2026-12-22", id: "p1<script>" }),
      brute({ type: "pas-ce-midi", jour: "2026-12-22", id: "x".repeat(65) }),
      brute({ type: "cuisson", jour: "2026-12-21" }),
      brute({ type: "inconnue" }),
      brute({ type: "a-la-liste", articles: [{ nom: "lait" }], statut: "acceptee" }),
      { type: "a-la-liste", articles: [{ nom: "lait" }] },
      null,
    ])
      expect(lireProposition(p)).toBeNull();
    expect(lirePropositions({ propositions: [brute({ type: "pas-ce-midi", jour: "2026-12-22" }), { x: 1 }] }).ecartees).toBe(1);
    // Un id, une proposition : la seconde du même id est écartée.
    const doublon = lirePropositions({
      propositions: [brute({ type: "pas-ce-midi", jour: "2026-12-22" }), brute({ type: "a-la-liste", articles: [{ nom: "lait" }] })],
    });
    expect(doublon.propositions.map((p) => p.type)).toEqual(["pas-ce-midi"]);
    expect(doublon.ecartees).toBe(1);
    expect(() => lirePropositions({})).toThrow();
  });
});

describe("la liste envoyée", () => {
  test("la version ne dépend que du contenu", () => {
    const a = listePourLaBoite([{ id: "lait", nom: "lait", quantite: "1 l" }], "texte");
    expect(listePourLaBoite([{ id: "lait", nom: "lait", quantite: "1 l" }], "texte").version).toBe(a.version);
    expect(listePourLaBoite([{ id: "lait", nom: "lait", quantite: "2 l" }], "texte").version).not.toBe(a.version);
    expect(empreinte("a")).not.toBe(empreinte("b"));
  });

  test("les bornes du serveur sont tenues : 300 lignes, 120 caractères", () => {
    const l = listePourLaBoite(Array.from({ length: 400 }, (_, i) => ({ nom: `${"x".repeat(200)}${i}` })), "t");
    expect(l.lignes.length).toBe(300);
    expect(l.lignes[0]!.nom.length).toBe(120);
  });
});

describe("d'un nom à un ingrédient", () => {
  const connus = [
    { id: "pates", nom: "pâtes" },
    { id: "oeuf", nom: "œuf" },
  ];
  const chercher = (q: string) => ({ exacts: connus.filter((c) => c.nom.startsWith(q.slice(0, 3))) });
  const idDuNom = (n: string) => n.replace(/ /g, "-");

  test("l'id de Claude n'est cru que s'il existe ici, alias résolu", () => {
    expect(resoudre({ nom: "x", ingredient: "oeufs" }, connus, chercher, { oeufs: "oeuf" }, idDuNom)).toEqual({ ingredient: "oeuf", nouveau: false });
    expect(resoudre({ nom: "pâtes", ingredient: "invente" }, connus, chercher, {}, idDuNom)).toEqual({ ingredient: "pates", nouveau: false });
    expect(resoudre({ nom: "papier toilette" }, connus, chercher, {}, idDuNom)).toEqual({ ingredient: "papier-toilette", nouveau: true });
  });

  test("une quantité que le serveur accepte (≤ 10 000) n'est pas perdue à la lecture", () => {
    expect(lireArticleDe({ nom: "farine", quantite: 2000, unite: "g" })).toEqual({ nom: "farine", quantite: 2000, unite: "g" });
  });

  test("le titre d'une carte se lit d'un coup d'œil", () => {
    const p = (x: object) => ({ id: "p", creeeLe: 0, par: "Claude", ...x }) as Proposition;
    expect(titreDe(p({ type: "cuisson", plat: "omelette", jour: "2026-12-20", repas: "dejeuner" }), "2026-12-21")).toBe(
      "Cuisiné : omelette, hier à midi",
    );
    expect(jourDit("2026-12-24", "2026-12-21")).toBe("jeudi 24/12");
    expect(titreDe(p({ type: "stock", constats: [{ nom: "œufs", quantite: 3 }] }), "2026-12-21")).toBe("Il reste : œufs");
    // Une carte d'hier dit qu'elle est d'hier.
    const hier = new Date(2026, 11, 20, 18, 2).getTime();
    expect(ditLe(hier, "2026-12-20")).toBe("18 h 02");
    expect(ditLe(hier, "2026-12-21")).toBe("hier, 18 h 02");
  });
});

/* ───────────────────────────────────────────────────── le réseau */

type Appel = { url: string; methode: string; corps: unknown; cle: string | null };

function fauxServeur(reponses: Record<string, (corps: unknown) => { status: number; json?: unknown }>) {
  const appels: Appel[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const methode = init.method ?? "GET";
    const corps = init.body ? JSON.parse(String(init.body)) : undefined;
    appels.push({ url, methode, corps, cle: (init.headers as Record<string, string>)["x-intendance-cle"] ?? null });
    const r = reponses[`${methode} ${url}`];
    if (!r) return new Response("introuvable", { status: 404 });
    const { status, json } = r(corps);
    return new Response(json === undefined ? "<html>" : JSON.stringify(json), { status });
  }) as typeof fetch;
  return { f, appels };
}

beforeEach(async () => {
  await Promise.all([base.reglages.clear(), base.evenements.clear(), base.stock.clear(), base.creneaux.clear()]);
});

const allumer = async () => {
  await base.reglages.put({ cle: CLE_CLE, valeur: CLE, maj: 1 });
  await activerClaude(true);
};

describe("le relais", () => {
  test("éteint, rien ne part ; sans clé non plus", async () => {
    const { f, appels } = fauxServeur({});
    expect(await relever(base, f)).toEqual({ sorte: "eteint" });
    await activerClaude(true);
    expect(await relever(base, f)).toEqual({ sorte: "sans-cle" });
    expect(appels).toEqual([]);
  });

  test("la liste part avec la clé, et la même version ne repart pas", async () => {
    await allumer();
    const { f, appels } = fauxServeur({ [`PUT ${URL_BOITE}/liste`]: () => ({ status: 200, json: { ok: true } }) });
    const l = listePourLaBoite([{ nom: "lait" }], "t");
    expect((await envoyerLaListe(l, base, f)).sorte).toBe("ok");
    expect((await envoyerLaListe(l, base, f)).sorte).toBe("inchangee");
    expect(appels.length).toBe(1);
    expect(appels[0]).toMatchObject({ cle: CLE, corps: { version: l.version } });
  });

  test("la cuisine part aux bornes du serveur ; un serveur d'avant T228 n'est pas une panne", async () => {
    await allumer();
    const brut: CuisineBrute = {
      jour: "2026-12-27",
      stock: Array.from({ length: 450 }, (_, i) => ({ id: `i${i}`, nom: "x".repeat(200), reste: "1" })),
      prets: [],
      menu: [],
      plats: [{ id: "dahl", titre: "Dahl", manque: ["a", "b", "c", "d", "e", "f"] }],
    };
    const c = cuisinePourLaBoite(brut);
    expect([c.stock.length, c.stock[0]!.nom.length, c.plats[0]!.manque.length]).toEqual([400, 120, 5]);
    expect((await envoyerLaCuisine(c, base, fauxServeur({}).f)).sorte).toBe("absente");
    expect((await lireEtatClaude()).derniere).toBeNull();
    const { f, appels } = fauxServeur({ [`PUT ${URL_BOITE}/cuisine`]: () => ({ status: 200, json: { ok: true } }) });
    expect((await envoyerLaCuisine(c, base, f)).sorte).toBe("ok");
    expect((await envoyerLaCuisine(cuisinePourLaBoite(brut), base, f)).sorte).toBe("inchangee");
    expect(appels.length).toBe(1);
    expect((await lireEtatClaude()).envoiCuisine?.version).toBe(c.version);
  });

  test("relever copie les propositions ; une boîte muette garde la copie d'avant", async () => {
    await allumer();
    let enLigne = true;
    const { f } = fauxServeur({
      [`GET ${URL_BOITE}/propositions`]: () =>
        enLigne ? { status: 200, json: { propositions: [brute({ type: "a-la-liste", articles: [{ nom: "lait" }] })] } } : { status: 503, json: {} },
    });
    await relever(base, f);
    expect((await lireEtatClaude()).enAttente.map((p) => p.id)).toEqual(["p1"]);
    enLigne = false;
    expect((await relever(base, f)).sorte).toBe("hors-ligne");
    expect((await lireEtatClaude()).enAttente.map((p) => p.id)).toEqual(["p1"]);
  });

  test("deux relèves croisées : la plus ancienne n'écrase pas la plus récente", async () => {
    await allumer();
    await base.reglages.put({
      cle: "claude|releve",
      valeur: { le: 1, demandeLe: Date.now() + 60_000, propositions: [], ecartees: 0 },
      maj: 1,
    });
    const { f } = fauxServeur({
      [`GET ${URL_BOITE}/propositions`]: () => ({ status: 200, json: { propositions: [brute({ type: "pas-ce-midi", jour: "2026-12-22" })] } }),
    });
    await relever(base, f);
    expect((await lireEtatClaude()).enAttente).toEqual([]);
  });

  test("une clé refusée, une page d'accueil au lieu de JSON : dit, pas deviné", async () => {
    await allumer();
    expect((await relever(base, fauxServeur({ [`GET ${URL_BOITE}/propositions`]: () => ({ status: 401, json: {} }) }).f)).sorte).toBe("refusee");
    expect((await relever(base, fauxServeur({ [`GET ${URL_BOITE}/propositions`]: () => ({ status: 200 }) }).f)).sorte).toBe("illisible");
  });
});

describe("la clé se vérifie avant de se garder", () => {
  const boite = (status: number, json?: unknown) => fauxServeur({ [`GET ${URL_BOITE}/etat`]: () => ({ status, json }) });
  const gardee = async () => (await base.reglages.get(CLE_CLE))?.valeur;

  test("acceptée : gardée sans ses blancs, et Claude allumé d'un coup", async () => {
    const { f, appels } = boite(200, {});
    expect((await allumerAvecCle(`  ${CLE}\n`, base, f)).sorte).toBe("ok");
    expect(appels).toMatchObject([{ url: `${URL_BOITE}/etat`, cle: CLE }]);
    expect(await gardee()).toBe(CLE);
    expect((await lireEtatClaude()).actif).toBe(true);
  });

  test("refusée, injoignable, ou page d'accueil : rien ne s'écrit, l'ancienne clé reste", async () => {
    await base.reglages.put({ cle: CLE_CLE, valeur: "l-ancienne", maj: 1 });
    const coupe = (async () => {
      throw new TypeError("réseau coupé");
    }) as typeof fetch;
    for (const [f, sorte] of [
      [boite(401, {}).f, "refusee"],
      [boite(404).f, "absente"],
      [boite(503, {}).f, "hors-ligne"],
      [boite(200).f, "illisible"],
      [coupe, "hors-ligne"],
    ] as const) {
      expect((await allumerAvecCle("une-autre", base, f)).sorte).toBe(sorte);
      expect(await gardee()).toBe("l-ancienne");
      expect((await lireEtatClaude()).actif).toBe(false);
    }
  });

  test("un texte collé par erreur ne part pas", async () => {
    const { f, appels } = boite(200, {});
    expect((await allumerAvecCle("  ", base, f)).sorte).toBe("sans-cle");
    expect((await allumerAvecCle("ma clé à moi", base, f)).sorte).toBe("refusee");
    expect(appels).toEqual([]);
  });
});

describe("accepter ne se joue qu'une fois", () => {
  const articles = [{ ingredient: "papier-toilette", nom: "papier toilette", unites: 2 }];

  const accuses = () =>
    fauxServeur({ [`POST ${URL_BOITE}/propositions/p1`]: (c) => ({ status: 200, json: { id: "p1", ...(c as object) } }) });

  test("« Ajouter à la liste » : les lignes signées Claude, la carte rangée, l'accusé parti", async () => {
    await allumer();
    const { f, appels } = accuses();
    expect(await accepterALaListe("p1", articles, base, f)).toBe(true);
    expect(await accepterALaListe("p1", articles, base, f)).toBe(false);
    expect(await lireAAcheter(base)).toMatchObject([{ ingredient: "papier-toilette", unites: 2, par: "Claude" }]);
    expect(appels.map((a) => a.corps)).toEqual([{ statut: "acceptee" }]);
  });

  test("deux onglets sur la même carte : le second ne fait rien et n'accuse rien", async () => {
    await allumer();
    const { f, appels } = accuses();
    expect(await accepterALaListe("p1", articles, base, f)).toBe(true);
    expect(await refuser("p1", base, f)).toBe(false);
    expect(appels.map((a) => a.corps)).toEqual([{ statut: "acceptee" }]);
    expect(((await base.reglages.get(CLE_TRAITEES))!.valeur as Record<string, Traitee>)["p1"]!.statut).toBe("acceptee");
  });

  test("« Noter au stock » : une entrée, une seule", async () => {
    await allumer();
    const { f } = fauxServeur({});
    const lignes: LigneEntree[] = [{ ingredient: "papier-toilette", unites: 2, parUnite: null, zone: null, etat: "sec" }];
    await accepterAchats({ id: "p2", creeeLe: 1 }, lignes, base, f);
    await accepterAchats({ id: "p2", creeeLe: 1 }, lignes, base, f);
    const entrees = (await lireJournal(base)).filter((e) => e.sorte === "entree");
    expect(entrees.length).toBe(1);
  });

  test("l'accusé qui n'est pas passé repart à la relève suivante", async () => {
    await allumer();
    // La boîte ne répond pas au moment du « Non » : l'accusé reste à faire.
    const muet = (async () => {
      throw new TypeError("réseau coupé");
    }) as typeof fetch;
    await refuser("p1", base, muet);
    const etat = await base.reglages.get(CLE_TRAITEES);
    expect((etat!.valeur as Record<string, Traitee>)["p1"]).toMatchObject({ statut: "refusee", accuse: false });
    const { f, appels } = fauxServeur({
      [`GET ${URL_BOITE}/propositions`]: () => ({ status: 200, json: { propositions: [brute({ type: "pas-ce-midi", jour: "2026-12-22" })] } }),
      [`POST ${URL_BOITE}/propositions/p1`]: () => ({ status: 200, json: { id: "p1", statut: "refusee" } }),
    });
    await relever(base, f);
    expect(appels.map((a) => `${a.methode} ${a.url}`)).toEqual([`GET ${URL_BOITE}/propositions`, `POST ${URL_BOITE}/propositions/p1`]);
    expect(appels[1]!.corps).toEqual({ statut: "refusee" });
    // Traitée ici, elle ne s'affiche plus, même encore en attente là-bas.
    expect((await lireEtatClaude()).enAttente).toEqual([]);
    expect(((await base.reglages.get(CLE_TRAITEES))!.valeur as Record<string, Traitee>)["p1"]!.accuse).toBe(true);
  });

  test("éteindre vide la boîte, puis efface ici — et n'efface rien si la boîte ne répond pas", async () => {
    await allumer();
    expect((await eteindreClaude(base, fauxServeur({ [`DELETE ${URL_BOITE}`]: () => ({ status: 503, json: {} }) }).f)).sorte).toBe("hors-ligne");
    expect((await lireEtatClaude()).actif).toBe(true);
    expect((await eteindreClaude(base, fauxServeur({ [`DELETE ${URL_BOITE}`]: () => ({ status: 200, json: { videe: true } }) }).f)).sorte).toBe("ok");
    expect((await lireEtatClaude()).actif).toBe(false);
  });

  test("un envoi en vol ne remplit pas la boîte qu'on vient de vider", async () => {
    await allumer();
    const arrives: string[] = [];
    let livrer = () => {};
    const parti = new Promise<void>((ok) => (livrer = ok));
    const f = (async (_url: string, init: RequestInit) => {
      if (init.method === "PUT") await parti;
      arrives.push(init.method!);
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const envoi = envoyerLaListe({ version: "v1", texte: "lait", lignes: [] }, base, f);
    await new Promise((ok) => setTimeout(ok, 10));
    const extinction = eteindreClaude(base, f);
    // Pendant l'extinction, rien ne repart.
    expect((await envoyerLaListe({ version: "v2", texte: "pain", lignes: [] }, base, f)).sorte).toBe("eteint");
    livrer();
    await Promise.all([envoi, extinction]);
    expect(arrives).toEqual(["PUT", "DELETE"]);
    expect((await lireEtatClaude()).envoi).toBeNull();
  });
});

/* ─────────────────────────────── le stock, le menu, la cuisson — T228 */

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const LUNDI = new Date(2026, 9, 19, 15, 0, 0);
const DAHL = "dahl-riz-lentilles-corail-carottes";
const VELOUTE = "veloute-pois-casses-poireaux-mache";
const muet = fauxServeur({}).f;
const plat = (id: string) => catalogue.plats.find((p) => p.id === id)!;
const cuite = (repas: "dejeuner" | "diner", jour = "2026-10-19", id = VELOUTE): Evenement => ({
  sorte: "cuisine", jour, saisi: jour, repas, plat: id, parts: 2, maj: 1,
});
const enStock = async (id: string, jour = "2026-10-19") =>
  rejouer(catalogue, await lireJournal(base), contexte(catalogue), jour).parIngredient.get(id);
const creneau = (jour: string, repas: "dejeuner" | "diner") => base.creneaux.get(cleCreneau(jour, repas));

describe("« il reste trois œufs »", () => {
  const dit = (h: number, jour = 19) => new Date(2026, 9, jour, h).getTime();
  const oeufs = async (): Promise<number> => {
    const e = await enStock("oeufs");
    return (e?.lots ?? []).reduce((n, l) => n + (l.entame ?? 0) + l.unites * (l.parUnite?.amount ?? 6), 0);
  };

  test("remplace ce que l'app croyait, en œufs", async () => {
    await base.evenements.add({ sorte: "entree", jour: "2026-10-18", saisi: "2026-10-18", maj: 1, lignes: [{ ingredient: "oeufs", unites: 2, parUnite: null, zone: null, etat: "sec" }] } as never);
    await accepterStock({ id: "s1", creeeLe: dit(10) }, [{ ingredient: "oeufs", correction: { sorte: "reste", reste: { amount: 3, unit: "pièce" } } }], base, muet);
    expect(await oeufs()).toBe(3);
  });

  test("vaut à l'heure où c'était dit : ce qui a été acheté depuis s'y ajoute", async () => {
    await base.evenements.add({ sorte: "entree", jour: "2026-10-19", saisi: "2026-10-19", maj: dit(17), lignes: [{ ingredient: "oeufs", unites: 1, parUnite: null, zone: null, etat: "sec" }] } as never);
    // Dit à 10 h, accepté le soir, après les courses de 17 h.
    await accepterStock({ id: "s1", creeeLe: dit(10) }, [{ ingredient: "oeufs", correction: { sorte: "reste", reste: { amount: 3, unit: "pièce" } } }], base, muet);
    expect(await oeufs()).toBe(3 + contexte(catalogue).contenu("oeufs")!.amount);
  });

  test("rien à écrire : la carte reste", async () => {
    expect(await accepterStock({ id: "s1", creeeLe: 1 }, [], base, muet)).toBe(false);
    expect(await base.reglages.get(CLE_TRAITEES)).toBeUndefined();
  });
});

describe("« plus de carottes »", () => {
  test("le stock tombe à zéro, les cartes lancées l'oublient, rien n'est ajouté à la main à la liste", async () => {
    await poserCeSoir(base, catalogue, DAHL, ["carottes", "riz"], new Date());
    expect(await accepterPlusDe({ id: "z", creeeLe: Date.now() }, ["carottes"], base, muet)).toBe(true);
    expect((await enStock("carottes", "2099-01-01"))?.lots ?? []).toEqual([]);
    expect((await base.creneaux.toArray()).find((c) => c.plat === DAHL)!.ici).toEqual(["riz"]);
    expect(await lireAAcheter(base)).toEqual([]);
    expect(((await base.reglages.get(CLE_TRAITEES))!.valeur as Record<string, Traitee>)["z"]!.statut).toBe("acceptee");
  });

  test("un seul geste, un seul accusé, même touché deux fois", async () => {
    const { f, appels } = fauxServeur({ [`POST ${URL_BOITE}/propositions/z`]: () => ({ status: 200, json: {} }) });
    await allumer();
    const p = { id: "z", creeeLe: Date.now() };
    expect(await accepterPlusDe(p, ["carottes"], base, f)).toBe(true);
    expect(await accepterPlusDe(p, ["carottes"], base, f)).toBe(false);
    expect(await refuser("z", base, f)).toBe(false);
    expect((await lireJournal(base)).filter((e) => e.sorte === "observation").length).toBe(1);
    expect(appels.map((a) => a.corps)).toEqual([{ statut: "acceptee" }]);
  });

  test("rien de connu à retirer : la carte reste", async () => {
    expect(await accepterPlusDe({ id: "z", creeeLe: 1 }, [], base, muet)).toBe(false);
    expect(await base.reglages.get(CLE_TRAITEES)).toBeUndefined();
  });
});

describe("« pas ce midi »", () => {
  test("rien ne se compte, le plat posé devient un repas sauté, et le dîner de la veille rend ses parts", async () => {
    await poserCeSoir(base, catalogue, DAHL, [], LUNDI, 3);
    expect(await accepterPasCeMidi("m", catalogue, "2026-10-20", base, muet, LUNDI)).toBe(true);
    expect((await base.reglages.get(clePasCeMidi("2026-10-20")))?.valeur).toBe(true);
    expect((await creneau("2026-10-20", "dejeuner"))!.plat).toBe(SAUTE);
    const diner = (await creneau("2026-10-19", "diner"))!;
    expect(diner).toMatchObject({ plat: DAHL, parts: null });
    expect(diner).not.toHaveProperty("midi");
  });

  test("touché deux fois : un seul geste, un seul accusé", async () => {
    const { f, appels } = fauxServeur({ [`POST ${URL_BOITE}/propositions/m`]: () => ({ status: 200, json: {} }) });
    await allumer();
    expect(await accepterPasCeMidi("m", catalogue, "2026-10-20", base, f, LUNDI)).toBe(true);
    expect(await accepterPasCeMidi("m", catalogue, "2026-10-20", base, f, LUNDI)).toBe(false);
    expect(await refuser("m", base, f)).toBe(false);
    expect(appels.map((a) => a.corps)).toEqual([{ statut: "acceptee" }]);
    expect(((await base.reglages.get(CLE_TRAITEES))!.valeur as Record<string, Traitee>)["m"]!.statut).toBe("acceptee");
  });

  test("un midi déjà cuisiné ne s'efface pas", async () => {
    await base.evenements.add(cuite("dejeuner") as never);
    expect(await accepterPasCeMidi("m", catalogue, "2026-10-19", base, muet, LUNDI)).toBe(false);
    expect(await base.reglages.get(clePasCeMidi("2026-10-19"))).toBeUndefined();
  });
});

describe("« mets le dahl jeudi »", () => {
  const poser = (jour: string, repas: "dejeuner" | "diner", recette: string, parts?: number): CaseProposee => ({
    jour, repas, geste: "poser", recette, ...(parts ? { parts } : {}),
  });
  const accepter = (repas: CaseProposee[], id = "n") => accepterMenu(id, catalogue, repas, base, muet, LUNDI);

  test("pose, saute, retire ; un jour passé, un repas cuisiné ou une recette inconnue ne bougent pas", async () => {
    await base.evenements.add(cuite("diner") as never);
    await accepter([poser("2026-10-22", "diner", DAHL)], "avant");
    expect(
      await accepter([
        poser("2026-10-19", "diner", DAHL),
        poser("2026-10-18", "diner", DAHL),
        poser("2026-10-21", "diner", "inventee"),
        poser("2026-10-20", "diner", VELOUTE, 6),
        { jour: "2026-10-21", repas: "dejeuner", geste: "dehors" },
        { jour: "2026-10-22", repas: "diner", geste: "retirer" },
      ]),
    ).toBe(true);
    expect((await base.creneaux.toArray()).map((c) => [c.cle, c.plat, c.parts])).toEqual([
      ["2026-10-20|diner", VELOUTE, 6],
      ["2026-10-21|dejeuner", SAUTE, null],
    ]);
    expect(await base.reglages.get(clePasCeMidi("2026-10-21"))).toBeDefined();
    // Finalement on mange là : le midi se recompte comme les autres.
    await accepter([poser("2026-10-21", "dejeuner", DAHL)], "retour");
    expect(await base.reglages.get(clePasCeMidi("2026-10-21"))).toBeUndefined();
  });

  test("rien d'écrivable : la carte reste", async () => {
    await base.evenements.add(cuite("diner") as never);
    expect(await accepter([poser("2026-10-19", "diner", DAHL)])).toBe(false);
  });

  test("un dîner qui change emporte le midi qu'il nourrissait, et revient à la table", async () => {
    await poserCeSoir(base, catalogue, DAHL, [], LUNDI, 3);
    expect((await creneau("2026-10-20", "dejeuner"))!.plat).toBe(RESTE_DE_LA_VEILLE);
    await accepter([poser("2026-10-19", "diner", VELOUTE)]);
    expect(await creneau("2026-10-19", "diner")).toMatchObject({ plat: VELOUTE, parts: null });
    expect(await creneau("2026-10-20", "dejeuner")).toBeUndefined();
  });

  test("le même plat pour plus de monde garde le midi de demain", async () => {
    await poserCeSoir(base, catalogue, DAHL, ["riz"], LUNDI, 3);
    await accepter([poser("2026-10-19", "diner", DAHL, 6)]);
    expect(await creneau("2026-10-19", "diner")).toMatchObject({ plat: DAHL, parts: 9, midi: 3, ici: ["riz"] });
    expect((await creneau("2026-10-20", "dejeuner"))!.plat).toBe(RESTE_DE_LA_VEILLE);
  });
});

describe("« mets le dahl du congélo jeudi »", () => {
  const lotDahl = { type: "dahl", kind: "reste-plat", qty: null, unite: null, band: "2-repas", espace: "congelo", location: "congelo", born: "2026-10-18", maj: 1 } as LotStock;
  const accepter = (repas: CaseProposee[]) => accepterMenu("n", catalogue, repas, base, muet, LUNDI);

  test("le plat de l'app qui prend le lot se pose ; un lot parti ne s'écrit pas, les autres lignes si", async () => {
    const id = (await base.stock.add(lotDahl)) as number;
    const ok: CaseProposee = { jour: "2026-10-20", repas: "dejeuner", geste: "poser", recette: RESTE_DE_LA_VEILLE, pret: refDuLot(id), plat: nomDuType("dahl") };
    const parti: CaseProposee = { ...ok, jour: "2026-10-21", pret: refDuLot(id + 1) };
    expect(await accepter([ok, parti, { jour: "2026-10-22", repas: "diner", geste: "poser", recette: DAHL }])).toBe(true);
    expect((await base.creneaux.toArray()).map((c) => [c.cle, c.plat])).toEqual([
      ["2026-10-20|dejeuner", RESTE_DE_LA_VEILLE],
      ["2026-10-22|diner", DAHL],
    ]);
  });

  test("mangé entre l'affichage et le doigt : rien ne s'écrit, la carte reste", async () => {
    const id = (await base.stock.add(lotDahl)) as number;
    await base.stock.delete(id);
    expect(await accepter([{ jour: "2026-10-20", repas: "dejeuner", geste: "poser", recette: RESTE_DE_LA_VEILLE, pret: refDuLot(id), plat: nomDuType("dahl") }])).toBe(false);
    expect(await base.creneaux.count()).toBe(0);
  });
});

test("« on a fini le dahl » : le lot sort du dépôt", async () => {
  const id = (await base.stock.add({ type: "dahl", kind: "reste-plat", qty: null, unite: null, band: "2-repas", espace: "frigo", born: "2026-10-18", maj: 1 } as LotStock)) as number;
  expect(await accepterRestesFinis("f", [id], base, muet)).toBe(true);
  expect(await base.stock.count()).toBe(0);
});

describe("« on a fait un dahl »", () => {
  const cuisson = { jour: "2026-10-19", repas: "diner" as const, plat: plat(DAHL), parts: 2, foyer: catalogue.foyer };

  test("un événement, le reste rangé, une seule fois", async () => {
    expect(await accepterCuisson("c1", cuisson, base, muet, LUNDI)).toBe(true);
    expect((await lireJournal(base)).filter((e) => e.sorte === "cuisine")).toMatchObject([{ plat: DAHL, repas: "diner", parts: 2 }]);
    // Une deuxième carte pour la même cuisson : elle reste, et rien ne s'écrit.
    expect(await accepterCuisson("c2", { ...cuisson, horsCreneau: true }, base, muet, LUNDI)).toBe(false);
    expect((await lireJournal(base)).length).toBe(1);
  });

  test("notée dans la recette entre-temps : rien ne se retire deux fois", async () => {
    await base.evenements.add(cuite("diner") as never);
    expect(await accepterCuisson("c1", cuisson, base, muet, LUNDI)).toBe(false);
    // À côté du repas déjà noté, elle passe : la carte l'a dit.
    expect(await accepterCuisson("c1", { ...cuisson, horsCreneau: true }, base, muet, LUNDI)).toBe(true);
  });
});
