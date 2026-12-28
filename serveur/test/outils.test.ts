// LES OUTILS, par le vrai client MCP du SDK — celui que parle un connecteur.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { direLeMenu, type CuisineRecue } from "../src/cuisine.js";
import { BORNES, resumer } from "../src/outils.js";
import { aujourdhui, decaler, lireJour } from "../src/jours.js";
import { cuisine, ecouter, JETON_DEV, type Montee, monter } from "./aide.js";

let fermer: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const f of fermer) await f();
  fermer = [];
});

async function client(m: Montee): Promise<Client> {
  const { url, fermer: f } = await ecouter(m.app);
  const c = new Client({ name: "test", version: "0" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${JETON_DEV}` } } }),
  );
  fermer.push(async () => {
    await c.close();
    await f();
  });
  return c;
}

const texte = (r: unknown): string => ((r as CallToolResult).content[0] as { text: string }).text;
const appeler = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = (await c.callTool({ name, arguments: args })) as CallToolResult;
  return { erreur: r.isError === true, texte: texte(r) };
};

describe("les outils", () => {
  it("se présentent, avec les instructions et le jour du foyer", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    const { tools } = await c.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "annuler_proposition", "chercher_ingredient", "chercher_recette", "lire_la_liste",
      "lire_le_menu", "lire_le_stock", "lire_une_recette",
      "proposer_a_la_liste", "proposer_achats", "proposer_cuisson", "proposer_menu", "proposer_pas_ce_midi",
      "proposer_plus_de", "proposer_reste_fini", "proposer_stock",
      "propositions_en_attente", "que_cuisiner",
    ]);
    expect(c.getInstructions()).toContain(aujourdhui(m.horloge.t));
    for (const t of tools.filter((t) => t.name.startsWith("chercher") || t.name.startsWith("lire"))) {
      expect(t.annotations?.readOnlyHint, t.name).toBe(true);
    }
  });

  it("chercher_recette trouve les lasagnes, et sans accents", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    expect((await appeler(c, "chercher_recette", { texte: "les lasagnes" })).texte).toContain('"id":"lasagnes"');
    const oeufs = await appeler(c, "chercher_ingredient", { texte: "oeufs" });
    expect(oeufs.texte).toMatch(/"id":"oeufs?"/);
    const courgettes = await appeler(c, "chercher_ingredient", { texte: "courgettes surgelées" });
    expect(courgettes.texte).toContain('"id":"courgettes-surgelees"');
  });

  it("chercher_ingredient connaît les sortes, sans qu'elles noient le reste", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    const premier = async (texte: string) => (await appeler(c, "chercher_ingredient", { texte })).texte.match(/\{[^}]*\}/)?.[0];
    expect(await premier("des spaghettis")).toBe('{"id":"pates","nom":"pâtes (spaghetti)"}');
    expect(await premier("riz basmati")).toContain('"id":"riz"');
    expect(await premier("pommes")).toContain('"id":"pommes"');
    expect(await premier("pommes de terre")).toMatch(/"id":"pommes?-de-terre"/);
    expect(await premier("huile d'olive")).toMatch(/"id":"huile-olive/);
    const pates = (await appeler(c, "chercher_ingredient", { texte: "pâtes" })).texte;
    expect(pates).toContain('"id":"pates"');
    expect(pates).not.toContain("(spaghetti)");
  });

  it("lire_la_liste dit quand l'app n'a rien envoyé", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    expect((await appeler(c, "lire_la_liste")).texte).toContain("pas encore envoyé");
    await m.boite.muter((e, t) => {
      e.liste = { version: "v1", envoyeeLe: t - 2 * 86_400_000, texte: "lait x2", lignes: [{ nom: "lait", quantite: "2" }] };
    });
    const l = await appeler(c, "lire_la_liste");
    expect(l.texte).toContain("plus d'un jour");
    expect(l.texte).toContain("lait x2");
  });

  it("proposer_cuisson range une proposition — et refuse un id inventé", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    const faux = await appeler(c, "proposer_cuisson", { plat: "lasagnes", recette: "lasagne-maison-inventee" });
    expect(faux.erreur).toBe(true);
    expect(faux.texte).toContain("chercher_recette");

    const r = await appeler(c, "proposer_cuisson", {
      plat: "les lasagnes", recette: "lasagnes", parts: 4, repas: "diner",
      remplacements: [{ de: "courgettes", par: "courgettes-surgelees" }],
      dit: "ce soir j'ai fait les lasagnes avec des courgettes surgelées, pour quatre",
    });
    expect(r.erreur).toBe(false);
    expect(r.texte).toMatch(/Proposition p_\S+ déposée — cuisson : les lasagnes \(lasagnes\), 4 parts, dîner du /);
    const [p] = m.boite.lu.propositions;
    expect(p).toMatchObject({ type: "cuisson", recette: "lasagnes", parts: 4, jour: aujourdhui(m.horloge.t), par: "développement", statut: "en-attente" });
  });

  it("le 31 février n'est pas le 3 mars", () => {
    const le20 = Date.parse("2026-02-20T12:00:00Z");
    expect(lireJour("2026-02-28", le20)).toEqual({ jour: "2026-02-28" });
    expect(lireJour("2026-02-31", le20)).toHaveProperty("erreur");
  });

  it("le jour : « hier » se lit, trop loin ou illisible se refuse", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    expect((await appeler(c, "proposer_pas_ce_midi", { jour: "demain" })).erreur).toBe(false);
    expect((await appeler(c, "proposer_cuisson", { plat: "soupe", jour: "hier" })).erreur).toBe(false);
    expect((await appeler(c, "proposer_cuisson", { plat: "soupe", jour: "2020-01-01" })).texte).toContain("trop loin");
    expect((await appeler(c, "proposer_cuisson", { plat: "soupe", jour: "mardi dernier" })).texte).toContain("illisible");
    const jours = m.boite.lu.propositions.map((p) => ("jour" in p ? p.jour : null));
    expect(jours).toHaveLength(2);
  });

  it("plus_de et achats refusent un ingrédient inventé ; acceptent un nom sans id", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    expect((await appeler(c, "proposer_plus_de", { ingredients: [{ nom: "œufs", ingredient: "oeufs-de-poule-bio" }] })).erreur).toBe(true);
    expect((await appeler(c, "proposer_plus_de", { ingredients: [{ nom: "œufs" }] })).erreur).toBe(false);
    expect((await appeler(c, "proposer_achats", { articles: [{ nom: "poireaux", quantite: 3 }], ou: "au marché" })).texte).toContain("acheté (au marché) : 3 poireaux");
  });

  describe("la cuisine", () => {
    const avecCuisine = async () => {
      const m = await monter({ dev: true });
      const jour = aujourdhui(m.horloge.t);
      await m.boite.muter((e, t) => void (e.cuisine = { ...(cuisine(jour) as never as Omit<CuisineRecue, "envoyeeLe">), envoyeeLe: t }));
      return { m, c: await client(m), jour };
    };

    it("sans instantané, chaque lecture dit quoi faire", async () => {
      const c = await client(await monter({ dev: true }));
      for (const o of ["lire_le_stock", "lire_le_menu", "que_cuisiner"]) {
        const r = await appeler(c, o);
        expect(r.erreur).toBe(false);
        expect(r.texte).toContain("allumer « Claude »");
      }
    });

    it("lire_le_stock : tout, un ingrédient, un endroit, ce qui n'y est pas", async () => {
      const { c, m } = await avecCuisine();
      const tout = (await appeler(c, "lire_le_stock")).texte;
      expect(tout).toContain("- soupe de courge [lot-7] : 4 portions, au congélo");
      expect(tout).toContain("- œufs [oeufs] : 4 pièces, au frigo");
      expect(tout).not.toContain("Attention");
      // Au singulier, sans ligature : la dictée n'écrit pas comme le placard.
      const oeuf = (await appeler(c, "lire_le_stock", { cherche: "oeuf" })).texte;
      expect(oeuf).toContain("[oeufs]");
      expect(oeuf).not.toContain("poireau");
      const congelo = (await appeler(c, "lire_le_stock", { ou: "congelo" })).texte;
      expect(congelo).toContain("[lot-7]");
      expect(congelo).not.toContain("[oeufs]");
      expect((await appeler(c, "lire_le_stock", { cherche: "champagne" })).texte).toContain("rien qui s'appelle « champagne »");
      m.avancer(86_400_000);
      expect((await appeler(c, "lire_le_stock")).texte).toContain("pas été ouverte aujourd'hui");
    });

    it("lire_le_menu et que_cuisiner", async () => {
      const { c } = await avecCuisine();
      const menu = (await appeler(c, "lire_le_menu")).texte;
      expect(menu).toMatch(/midi : libre/);
      expect(menu).toMatch(/soir : Lasagnes \[lasagnes\], 4 parts — déjà cuisiné/);
      const idees = (await appeler(c, "que_cuisiner")).texte;
      expect(idees).toContain("- Lasagnes [lasagnes], 50 min : tout est là");
      expect(idees).toContain("il manque lait");
      const avec = (await appeler(c, "que_cuisiner", { avec: "plaques à lasagne" })).texte;
      expect(avec).toContain("[lasagnes]");
      expect(avec).not.toContain("Omelette");
      expect((await appeler(c, "que_cuisiner", { avec: "champagne" })).texte).toContain("Aucun plat faisable");
    });

    it("lire_une_recette : les quantités, pour combien, les étapes", async () => {
      const { c } = await avecCuisine();
      const r = (await appeler(c, "lire_une_recette", { recette: "lasagnes" })).texte;
      expect(r).toContain("quantités pour 6 parts");
      expect(r).toMatch(/plaques à lasagne \[pates-lasagne\] : 250 g/);
      expect(r).toContain("1. Préchauffer le four");
      expect((await appeler(c, "lire_une_recette", { recette: "inventee" })).erreur).toBe(true);
    });

    it("proposer_stock : ce qu'il reste ; zéro est « plus de »", async () => {
      const { c, m } = await avecCuisine();
      const r = await appeler(c, "proposer_stock", { constats: [{ nom: "œufs", ingredient: "oeufs", quantite: 3 }, { nom: "farine", quantite: 500, unite: "g" }] });
      expect(r.texte).toContain("il reste : 3 œufs, 500 g farine");
      const zero = await appeler(c, "proposer_stock", { constats: [{ nom: "œufs", quantite: 0 }] });
      expect(zero.erreur).toBe(true);
      expect(zero.texte).toContain("proposer_plus_de");
      expect(m.boite.lu.propositions).toHaveLength(1);
    });

    it("proposer_menu : une semaine en une proposition, et ce qui ne tient pas se refuse", async () => {
      const { c, m, jour } = await avecCuisine();
      const r = await appeler(c, "proposer_menu", {
        cases: [
          { jour: "demain", repas: "diner", geste: "poser", recette: "lasagnes", parts: 4 },
          { jour: decaler(jour, 2), repas: "diner", geste: "retirer" },
          { jour: decaler(jour, 3), repas: "dejeuner", geste: "dehors" },
        ],
        dit: "lasagnes demain, rien mercredi, jeudi midi on n'est pas là",
      });
      expect(r.erreur).toBe(false);
      expect(r.texte).toMatch(/soir, Lasagnes pour 4 parts ; .* soir, rien de prévu ; .* midi, personne à la maison/);
      expect(m.boite.lu.propositions[0]).toMatchObject({
        type: "menu",
        repas: [
          { jour: decaler(jour, 1), repas: "diner", geste: "poser", recette: "lasagnes", plat: "Lasagnes", parts: 4 },
          { jour: decaler(jour, 2), repas: "diner", geste: "retirer" },
          { jour: decaler(jour, 3), repas: "dejeuner", geste: "dehors" },
        ],
      });
      const poser = (x: object) => appeler(c, "proposer_menu", { cases: [{ jour: "demain", repas: "diner", geste: "poser", ...x }] });
      expect((await poser({})).texte).toContain("il manque « recette »");
      expect((await poser({ recette: "inventee" })).texte).toContain("inconnue");
      expect((await poser({ recette: "lasagnes", jour: decaler(jour, 7) })).texte).toContain("hors de la semaine");
      expect((await poser({ recette: "lasagnes", jour: "hier" })).texte).toContain("hors de la semaine");
      expect((await poser({ recette: "lasagnes", jour })).texte).toContain("déjà cuisiné");
      const base = [...m.catalogue.recettes.values()].find((x) => x.role === "base")!;
      expect((await poser({ recette: base.id })).texte).toContain("pas un plat de repas");
      const deuxFois = { jour: "demain", repas: "diner", geste: "retirer" };
      expect((await appeler(c, "proposer_menu", { cases: [deuxFois, deuxFois] })).texte).toContain("deux fois");
      expect(m.boite.lu.propositions).toHaveLength(1);
    });

    it("proposer_menu : un plat prêt se pose par sa ref, un des deux seulement", async () => {
      const { c, m } = await avecCuisine();
      const r = await appeler(c, "proposer_menu", {
        cases: [{ jour: "demain", repas: "diner", geste: "poser", pret: "lot-7" }],
        dit: "la soupe du congélo demain soir",
      });
      expect(r.erreur).toBe(false);
      expect(r.texte).toMatch(/soir, soupe de courge \(plat prêt, tel quel\)/);
      expect(m.boite.lu.propositions).toHaveLength(1);
      expect(m.boite.lu.propositions[0]).toMatchObject({
        type: "menu",
        repas: [{ geste: "poser", pret: "lot-7", plat: "soupe de courge" }],
      });
      expect(m.boite.lu.propositions[0]!.repas[0]).not.toHaveProperty("recette");
      const poser = (x: object) => appeler(c, "proposer_menu", { cases: [{ jour: "demain", repas: "diner", geste: "poser", ...x }] });
      const deux = await poser({ pret: "lot-7", recette: "lasagnes" });
      expect(deux.erreur).toBe(true);
      expect(deux.texte).toContain("tous les deux");
      const inconnu = await poser({ pret: "lot-99" });
      expect(inconnu.erreur).toBe(true);
      expect(inconnu.texte).toContain("lire_le_stock");
      expect((await poser({})).erreur).toBe(true);
      expect(m.boite.lu.propositions).toHaveLength(1);
    });

    it("proposer_reste_fini : une ref lue, jamais inventée", async () => {
      const { c, m } = await avecCuisine();
      expect((await appeler(c, "proposer_reste_fini", { refs: ["lot-99"] })).texte).toContain("Ref inconnue");
      expect((await appeler(c, "proposer_reste_fini", { refs: ["lot-7", "lot-7"] })).texte).toContain("fini : soupe de courge");
      expect(m.boite.lu.propositions).toMatchObject([{ type: "restes-finis", restes: [{ ref: "lot-7", nom: "soupe de courge" }] }]);
    });

    it("proposer_cuisson garde les denrées dites, et refuse « avec » à côté d'une recette", async () => {
      const { c, m } = await avecCuisine();
      const r = await appeler(c, "proposer_cuisson", { plat: "riz aux œufs", avec: [{ nom: "riz" }, { nom: "œufs" }] });
      expect(r.erreur).toBe(false);
      expect(r.texte).toContain("denrées dites : riz, œufs");
      expect(m.boite.lu.propositions[0]).toMatchObject({ type: "cuisson", avec: [{ nom: "riz" }, { nom: "œufs" }] });
      expect(m.boite.lu.propositions[0]).not.toHaveProperty("recette");
      const les2 = await appeler(c, "proposer_cuisson", { plat: "lasagnes", recette: "lasagnes", avec: [{ nom: "riz" }] });
      expect(les2.erreur).toBe(true);
      expect(les2.texte).toContain("« recette » et « avec »");
      expect(m.boite.lu.propositions).toHaveLength(1);
      const trop = await appeler(c, "proposer_cuisson", { plat: "x", avec: Array.from({ length: BORNES.articles + 1 }, (_, i) => ({ nom: `d${i}` })) });
      expect(trop.erreur).toBe(true);
      expect(m.boite.lu.propositions).toHaveLength(1);
    });

    it("proposer_cuisson transmet la quantité dite, à part du nom, et n'en ajoute pas", async () => {
      const { c, m } = await avecCuisine();
      const r = await appeler(c, "proposer_cuisson", {
        plat: "riz, œufs et thon",
        avec: [{ nom: "riz" }, { nom: "œufs", quantite: 2 }, { nom: "thon", quantite: 1, unite: "boîte" }],
      });
      expect(r.erreur).toBe(false);
      expect(r.texte).toContain("denrées dites : riz, 2 œufs, 1 boîte thon");
      const p = m.boite.lu.propositions[0] as { avec?: unknown };
      expect(p.avec).toEqual([{ nom: "riz" }, { nom: "œufs", quantite: 2 }, { nom: "thon", quantite: 1, unite: "boîte" }]);
      for (const x of [{ nom: "œufs", quantite: 0 }, { nom: "œufs", quantite: 10_001 }, { nom: "x".repeat(BORNES.texte + 1) }, { quantite: 2 }])
        expect((await appeler(c, "proposer_cuisson", { plat: "x", avec: [x] })).erreur, JSON.stringify(x)).toBe(true);
      expect(m.boite.lu.propositions).toHaveLength(1);
    });

    it("une proposition d'avant les quantités, de simples noms, se relit", () => {
      const p = { type: "cuisson" as const, plat: "riz aux œufs", jour: "2026-12-27", avec: ["riz", "œufs"] };
      expect(resumer(p)).toContain("denrées dites : riz, œufs");
    });

    it("proposer_cuisson garde ce qui a été dit du reste", async () => {
      const { c, m } = await avecCuisine();
      const r = await appeler(c, "proposer_cuisson", { plat: "lasagnes", recette: "lasagnes", reste: "congelo" });
      expect(r.texte).toContain("le reste au congélo");
      expect(m.boite.lu.propositions[0]).toMatchObject({ reste: "congelo" });
    });
  });

  it("les bornes : un champ trop long, 50 en attente au plus, annuler", async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    const long = await appeler(c, "proposer_a_la_liste", { articles: [{ nom: "x".repeat(BORNES.texte + 1) }] });
    expect(long.erreur).toBe(true);
    for (let i = 0; i < BORNES.enAttente; i++) {
      expect((await appeler(c, "proposer_a_la_liste", { articles: [{ nom: `article ${i}` }] })).erreur).toBe(false);
    }
    const plein = await appeler(c, "proposer_a_la_liste", { articles: [{ nom: "un de trop" }] });
    expect(plein.texte).toContain("relever dans l'app");
    const id = m.boite.lu.propositions[0]!.id;
    expect((await appeler(c, "annuler_proposition", { id })).texte).toContain("annulée");
    expect((await appeler(c, "propositions_en_attente")).texte).toContain(`${BORNES.enAttente - 1} proposition(s)`);
  });

  it(`au-delà de ${BORNES.ecrituresParHeure} écritures par heure, la connexion attend`, async () => {
    const m = await monter({ dev: true });
    const c = await client(m);
    for (let i = 0; i < BORNES.ecrituresParHeure; i++) {
      const r = await appeler(c, "proposer_pas_ce_midi", {});
      expect(r.erreur).toBe(false);
      if (i % 10 === 9) await m.boite.muter((e) => void (e.propositions = []));
    }
    expect((await appeler(c, "proposer_pas_ce_midi", {})).texte).toContain("Trop de propositions");
    m.avancer(3_600_000);
    expect((await appeler(c, "proposer_pas_ce_midi", {})).erreur).toBe(false);
  });
});

it("un reste nommé pour un repas se lit avec son nom, les autres comme les restes de la veille", () => {
  const menu = direLeMenu({
    jour: "2026-12-28", stock: [], prets: [], plats: [],
    menu: [
      { jour: "2026-12-28", repas: "diner", etat: "reste", titre: "Reste réchauffé : dahl" },
      { jour: "2026-12-29", repas: "dejeuner", etat: "reste" },
    ],
  });
  expect(menu).toContain("soir : Reste réchauffé : dahl");
  expect(menu).toContain("midi : les restes de la veille");
});
