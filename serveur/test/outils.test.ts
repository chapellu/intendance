// LES OUTILS, par le vrai client MCP du SDK — celui que parle un connecteur.

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { afterEach, describe, expect, it } from "vitest";
import { BORNES } from "../src/outils.js";
import { aujourdhui } from "../src/jours.js";
import { ecouter, JETON_DEV, type Montee, monter } from "./aide.js";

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
      "proposer_a_la_liste", "proposer_achats", "proposer_cuisson", "proposer_pas_ce_midi", "proposer_plus_de",
      "propositions_en_attente",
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
