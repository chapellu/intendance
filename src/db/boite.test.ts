// T216 — la boîte aux lettres, côté téléphone : ce qui se lit, ce qui part,
// ce qui ne se rejoue jamais.

import { beforeEach, describe, expect, test } from "vitest";
import {
  compteAutrement,
  empreinte,
  jourDit,
  lireProposition,
  lirePropositions,
  listePourLaBoite,
  resoudre,
  titreDe,
  unitesDe,
  type Proposition,
} from "../model/boite";
import { lireAAcheter } from "./aAcheter";
import {
  accepterAchats,
  accepterALaListe,
  activerClaude,
  allumerAvecCle,
  CLE_TRAITEES,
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
import { base } from "./schema";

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

  test("les unités d'achat : des paquets se comptent, des grammes non", () => {
    expect(unitesDe({ nom: "lait", quantite: 3 })).toBe(3);
    expect(unitesDe({ nom: "lait", quantite: 2, unite: "bouteilles" })).toBe(2);
    expect(unitesDe({ nom: "farine", quantite: 500, unite: "g" })).toBe(1);
    expect(unitesDe({ nom: "œufs", quantite: 500 })).toBe(50);
    expect(compteAutrement({ nom: "farine", quantite: 1, unite: "g" })).toBe(true);
    expect(compteAutrement({ nom: "œufs", quantite: 500 })).toBe(true);
    expect(compteAutrement({ nom: "lait", quantite: 2 })).toBe(false);
    expect(compteAutrement({ nom: "lait" })).toBe(false);
    // Une quantité que le serveur accepte (≤ 10 000) n'est pas perdue à la lecture.
    expect(lireArticleDe({ nom: "farine", quantite: 2000, unite: "g" })).toEqual({ nom: "farine", quantite: 2000, unite: "g" });
  });

  test("le titre d'une carte se lit d'un coup d'œil", () => {
    const p = (x: object) => ({ id: "p", creeeLe: 0, par: "Claude", ...x }) as Proposition;
    expect(titreDe(p({ type: "cuisson", plat: "omelette", jour: "2026-12-20", repas: "dejeuner" }), "2026-12-21")).toBe(
      "Cuisiné : omelette, hier à midi",
    );
    expect(jourDit("2026-12-24", "2026-12-21")).toBe("jeudi 24/12");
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
  await Promise.all([base.reglages.clear(), base.evenements.clear()]);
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
    await accepterAchats("p2", articles, base, f);
    await accepterAchats("p2", articles, base, f);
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
});
