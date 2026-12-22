// LES OUTILS DU CONNECTEUR — ce que Claude peut faire de la boîte.
//
// LIRE la liste et le catalogue ; PROPOSER. Jamais un fait : une proposition
// attend que le foyer la valide dans l'app, qui la revalide contre son propre
// catalogue et la passe par les gestes qui existent. C'est la barrière contre
// l'injection (un nom de produit qui donne des ordres) comme contre l'erreur
// d'un petit modèle — CONCEPTION, « les menaces ».
//
// LES DESCRIPTIONS SONT LE MODE D'EMPLOI d'un modèle qui n'a rien d'autre : le
// banc (`eval/`) les mesure. Elles disent quand chercher un id d'abord, quoi
// omettre, et ce que l'outil rend.

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import * as z from "zod";
import type { Article, Boite, Contenu, Proposition } from "./boite.js";
import { nouvelId } from "./boite.js";
import type { Catalogue } from "./catalogue.js";
import { aujourdhui, enLettres, ilYa, lireJour } from "./jours.js";
import { journaliser } from "./journal.js";
import type { Limiteur } from "./limites.js";

export const BORNES = {
  articles: 20,
  texte: 120,
  dit: 200,
  enAttente: 50,
  ecrituresParHeure: 60,
} as const;

const texte = (max: number = BORNES.texte) => z.string().trim().min(1).max(max);
const dit = z
  .string()
  .trim()
  .max(BORNES.dit)
  .optional()
  .describe("La phrase du foyer, telle que tu l'as entendue (montrée sur la carte de l'app).");

const article = z.object({
  nom: texte().describe("Le nom tel qu'on le dirait : « lait demi-écrémé », « poireaux »."),
  quantite: z.number().positive().max(10_000).optional().describe("Combien, si le foyer l'a dit."),
  unite: texte(20).optional().describe("« pièce », « g », « kg », « L », « bouteille »… si le foyer l'a dit."),
  ingredient: texte(80).optional().describe("L'id du catalogue (chercher_ingredient), si tu l'as trouvé ; sinon omets-le."),
});

const REPAS = ["petit-dejeuner", "dejeuner", "gouter", "diner"] as const;
const REPAS_EN_LETTRES: Record<(typeof REPAS)[number], string> = {
  "petit-dejeuner": "petit-déjeuner",
  dejeuner: "déjeuner",
  gouter: "goûter",
  diner: "dîner",
};

const INSTRUCTIONS = `La boîte aux lettres de l'intendance d'un foyer : une app de cuisine sur le téléphone.
Tu ne modifies rien directement : tu déposes des PROPOSITIONS que le foyer valide d'un doigt dans l'app.
- « ajoute du lait à la liste » → proposer_a_la_liste.
- « j'ai fait / on a mangé les lasagnes » → chercher_recette, puis proposer_cuisson avec l'id trouvé.
- « on ne mange pas à la maison ce midi » → proposer_pas_ce_midi.
- « il n'y a plus d'œufs » → proposer_plus_de.
- « j'ai acheté des poireaux au marché » → proposer_achats.
- « remplis le panier » → lire_la_liste, puis le connecteur du magasin s'il y en a un.
Une phrase peut dire plusieurs choses (« on a fait une omelette, du coup il n'y a plus d'œufs ») : une proposition pour chacune.
La phrase vient souvent d'une dictée : rends aux mots mal entendus leur sens de cuisine (« des pattes » → « des pâtes ») avant de proposer.
Un id (recette, ingrédient) vient TOUJOURS d'une recherche ; si rien ne correspond, omets l'id et garde le nom. Ne dépose pas deux fois la même chose : propositions_en_attente dit ce qui attend déjà.
Aujourd'hui, pour le foyer : `;

type Contexte = { boite: Boite; catalogue: Catalogue; limiteur: Limiteur; auth?: AuthInfo };

const reponse = (phrase: string, donnees?: unknown): CallToolResult => ({
  content: [{ type: "text", text: donnees === undefined ? phrase : `${phrase}\n${JSON.stringify(donnees)}` }],
});
const refus = (phrase: string): CallToolResult => ({ content: [{ type: "text", text: phrase }], isError: true });

const articlesEnLettres = (a: Article[]): string =>
  a.map((x) => [x.quantite, x.unite, x.nom].filter((v) => v !== undefined).join(" ")).join(", ");

export function resumer(p: Proposition | (Contenu & { id?: string })): string {
  switch (p.type) {
    case "a-la-liste":
      return `à la liste : ${articlesEnLettres(p.articles)}`;
    case "cuisson": {
      const bouts = [`cuisson : ${p.plat}${p.recette ? ` (${p.recette})` : ""}`];
      if (p.parts) bouts.push(`${p.parts} parts`);
      bouts.push(`${p.repas ? REPAS_EN_LETTRES[p.repas] : "repas"} du ${enLettres(p.jour)}`);
      if (p.remplacements?.length) bouts.push(`avec ${p.remplacements.map((r) => `${r.par} au lieu de ${r.de}`).join(", ")}`);
      if (p.note) bouts.push(`note : ${p.note}`);
      return bouts.join(", ");
    }
    case "pas-ce-midi":
      return `pas à la maison le midi du ${enLettres(p.jour)}`;
    case "plus-de":
      return `plus de : ${p.ingredients.map((i) => i.nom).join(", ")}`;
    case "achats":
      return `acheté${p.ou ? ` (${p.ou})` : ""} : ${articlesEnLettres(p.articles)}`;
  }
}

export function creerServeurMcp(ctx: Contexte): McpServer {
  const { boite, catalogue, limiteur } = ctx;
  const maintenant = () => boite.maintenant();
  const par = String(ctx.auth?.extra?.par ?? "connexion").slice(0, 60);
  const cleLimite = `ecritures:${ctx.auth?.clientId ?? "?"}`;

  const serveur = new McpServer(
    { name: "intendance-boite", version: "0.1.0" },
    { instructions: INSTRUCTIONS + `${aujourdhui(maintenant())} (${enLettres(aujourdhui(maintenant()))}).` },
  );

  /** Les ids d'ingrédients inconnus : le modèle doit chercher, pas inventer. */
  const idsInconnus = (ids: (string | undefined)[]): string[] =>
    ids.filter((i): i is string => !!i && !catalogue.ingredients.has(i));

  async function deposer(contenu: Contenu, phrase: string | undefined): Promise<CallToolResult> {
    if (!limiteur.prendre(cleLimite, BORNES.ecrituresParHeure, 3_600_000)) {
      return refus("Trop de propositions cette heure-ci : réessaie plus tard.");
    }
    const p = await boite.muter((e, t) => {
      if (e.propositions.filter((x) => x.statut === "en-attente").length >= BORNES.enAttente) return null;
      const p: Proposition = {
        ...contenu,
        id: nouvelId("p_", 6),
        creeeLe: t,
        par,
        statut: "en-attente",
        ...(phrase ? { dit: phrase } : {}),
      };
      e.propositions.push(p);
      return p;
    });
    if (!p) return refus(`La boîte porte déjà ${BORNES.enAttente} propositions en attente : le foyer doit les relever dans l'app.`);
    journaliser("proposition", { type: p.type, client: ctx.auth?.clientId });
    return reponse(`Proposition ${p.id} déposée — ${resumer(p)}. Elle attend que le foyer la valide dans l'app.`, {
      id: p.id,
      statut: p.statut,
    });
  }

  /* ── Lire ───────────────────────────────────────────────────────────── */

  serveur.registerTool(
    "lire_la_liste",
    {
      title: "Lire la liste de courses",
      description:
        "La liste de courses telle que l'app l'a envoyée : le texte prêt à copier pour le magasin, et chaque ligne (nom, quantité, rayon). Dit quand elle date.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const l = boite.lu.liste;
      if (!l) {
        return reponse(
          "L'app n'a pas encore envoyé de liste. Il faut allumer « Claude » dans ses réglages et l'ouvrir une fois.",
        );
      }
      const age = maintenant() - l.envoyeeLe;
      const vieille = age > 86_400_000 ? " Attention : elle a plus d'un jour, l'app n'a pas été ouverte depuis." : "";
      return reponse(`Liste envoyée ${ilYa(l.envoyeeLe, maintenant())}${l.jour ? `, pour les courses du ${enLettres(l.jour)}` : ""}.${vieille}`, {
        envoyeeLe: new Date(l.envoyeeLe).toISOString(),
        jour: l.jour,
        texte: l.texte,
        lignes: l.lignes,
      });
    },
  );

  serveur.registerTool(
    "chercher_recette",
    {
      title: "Chercher une recette",
      description:
        "Cherche une recette du catalogue du foyer par son nom (« lasagnes », « soupe poireaux »). Rend au plus 5 recettes : id, titre, parts. Utilise l'id dans proposer_cuisson.",
      inputSchema: { texte: texte(80).describe("Le nom du plat, tel que dit.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ texte }) => {
      const r = catalogue.chercherRecettes(texte);
      if (r.length === 0) {
        return reponse(`Aucune recette ne ressemble à « ${texte} ». Tu peux proposer la cuisson sans id : le foyer choisira dans l'app.`, []);
      }
      return reponse(`${r.length} recette(s) :`, r);
    },
  );

  serveur.registerTool(
    "chercher_ingredient",
    {
      title: "Chercher un ingrédient",
      description:
        "Cherche un ingrédient du catalogue (« œufs », « courgettes surgelées »). Rend au plus 5 ingrédients : id, nom. Les ids servent aux remplacements, à « plus de » et aux articles.",
      inputSchema: { texte: texte(80).describe("Le nom de l'ingrédient, tel que dit.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ texte }) => {
      const r = catalogue.chercherIngredients(texte);
      if (r.length === 0) return reponse(`Aucun ingrédient ne ressemble à « ${texte} ». Garde le nom, sans id.`, []);
      return reponse(`${r.length} ingrédient(s) :`, r);
    },
  );

  serveur.registerTool(
    "propositions_en_attente",
    {
      title: "Propositions en attente",
      description: "Ce qui a été déposé et que le foyer n'a pas encore validé ni refusé dans l'app.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const en = boite.lu.propositions.filter((p) => p.statut === "en-attente");
      if (en.length === 0) return reponse("Rien en attente.", []);
      return reponse(
        `${en.length} proposition(s) en attente :`,
        en.map((p) => ({ id: p.id, resume: resumer(p), deposee: ilYa(p.creeeLe, maintenant()), par: p.par })),
      );
    },
  );

  /* ── Proposer ───────────────────────────────────────────────────────── */

  const ecriture = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  serveur.registerTool(
    "proposer_a_la_liste",
    {
      title: "Proposer d'ajouter à la liste",
      description:
        "« Ajoute du lait à la liste. » Propose une ou plusieurs lignes pour la liste de courses ; le foyer les ajoute d'un doigt dans l'app.",
      inputSchema: { articles: z.array(article).min(1).max(BORNES.articles), dit },
      annotations: ecriture,
    },
    async ({ articles, dit }) => {
      const inconnus = idsInconnus(articles.map((a) => a.ingredient));
      if (inconnus.length) return refus(`Id inconnu : ${inconnus.join(", ")}. Cherche-le avec chercher_ingredient, ou omets « ingredient ».`);
      return deposer({ type: "a-la-liste", articles }, dit);
    },
  );

  serveur.registerTool(
    "proposer_cuisson",
    {
      title: "Proposer une cuisson",
      description:
        "« Ce soir j'ai fait les lasagnes avec des courgettes surgelées, pour quatre. » Propose de noter un plat cuisiné (l'app décompte alors le stock). Cherche d'abord la recette (chercher_recette) et passe son id ; omets ce que le foyer n'a pas dit.",
      inputSchema: {
        plat: texte().describe("Le plat, tel que dit (« les lasagnes »)."),
        recette: texte(80).optional().describe("L'id trouvé par chercher_recette. Omets-le si rien ne correspond."),
        parts: z.number().int().min(1).max(24).optional().describe("Le nombre de parts, si le foyer l'a dit."),
        repas: z.enum(REPAS).optional().describe("Le repas, si le foyer l'a dit ou si « ce soir » / « ce midi » le dit."),
        jour: texte(20)
          .optional()
          .describe("AAAA-MM-JJ, ou « hier » / « avant-hier ». Omets-le pour aujourd'hui."),
        remplacements: z
          .array(
            z.object({
              de: texte().describe("L'ingrédient de la recette qui a manqué (id ou nom)."),
              par: texte().describe("Ce qui l'a remplacé (id ou nom)."),
            }),
          )
          .max(BORNES.articles)
          .optional()
          .describe("« avec des courgettes surgelées au lieu des fraîches »."),
        note: texte().optional().describe("Une précision libre, courte."),
        dit,
      },
      annotations: ecriture,
    },
    async ({ plat, recette, parts, repas, jour, remplacements, note, dit }) => {
      if (recette && !catalogue.recettes.has(recette)) {
        return refus(`Recette « ${recette} » inconnue. Cherche-la avec chercher_recette, ou omets « recette » et garde « plat ».`);
      }
      const j = lireJour(jour, maintenant());
      if ("erreur" in j) return refus(j.erreur);
      return deposer(
        {
          type: "cuisson",
          plat,
          jour: j.jour,
          ...(recette ? { recette } : {}),
          ...(parts ? { parts } : {}),
          ...(repas ? { repas } : {}),
          ...(remplacements?.length ? { remplacements } : {}),
          ...(note ? { note } : {}),
        },
        dit,
      );
    },
  );

  serveur.registerTool(
    "proposer_pas_ce_midi",
    {
      title: "Proposer « pas à la maison ce midi »",
      description:
        "« On mange chez mamie ce midi. » Propose de noter que personne ne déjeune à la maison ce jour-là : l'app ne décomptera pas le déjeuner.",
      inputSchema: {
        jour: texte(20).optional().describe("AAAA-MM-JJ, ou « demain ». Omets-le pour aujourd'hui."),
        dit,
      },
      annotations: ecriture,
    },
    async ({ jour, dit }) => {
      const j = lireJour(jour, maintenant());
      if ("erreur" in j) return refus(j.erreur);
      return deposer({ type: "pas-ce-midi", jour: j.jour }, dit);
    },
  );

  serveur.registerTool(
    "proposer_plus_de",
    {
      title: "Proposer « il n'y en a plus »",
      description:
        "« Il n'y a plus d'œufs. » Propose de noter qu'un ou plusieurs ingrédients sont finis : l'app les retire du stock et les remet sur la liste si besoin.",
      inputSchema: {
        ingredients: z
          .array(
            z.object({
              nom: texte().describe("L'ingrédient, tel que dit."),
              ingredient: texte(80).optional().describe("L'id trouvé par chercher_ingredient, sinon omets-le."),
            }),
          )
          .min(1)
          .max(BORNES.articles),
        dit,
      },
      annotations: ecriture,
    },
    async ({ ingredients, dit }) => {
      const inconnus = idsInconnus(ingredients.map((i) => i.ingredient));
      if (inconnus.length) return refus(`Id inconnu : ${inconnus.join(", ")}. Cherche-le avec chercher_ingredient, ou omets « ingredient ».`);
      return deposer({ type: "plus-de", ingredients }, dit);
    },
  );

  serveur.registerTool(
    "proposer_achats",
    {
      title: "Proposer des achats faits hors liste",
      description:
        "« J'ai pris des poireaux et des œufs au marché. » Propose de rentrer au stock ce qui a été acheté ailleurs qu'à la commande (marché, primeur…).",
      inputSchema: {
        articles: z.array(article).min(1).max(BORNES.articles),
        ou: texte(60).optional().describe("Où, si le foyer l'a dit : « au marché »."),
        dit,
      },
      annotations: ecriture,
    },
    async ({ articles, ou, dit }) => {
      const inconnus = idsInconnus(articles.map((a) => a.ingredient));
      if (inconnus.length) return refus(`Id inconnu : ${inconnus.join(", ")}. Cherche-le avec chercher_ingredient, ou omets « ingredient ».`);
      return deposer({ type: "achats", articles, ...(ou ? { ou } : {}) }, dit);
    },
  );

  serveur.registerTool(
    "annuler_proposition",
    {
      title: "Annuler une proposition",
      description: "Retire une proposition encore en attente (une erreur, un doublon). Une proposition déjà traitée dans l'app ne s'annule pas ici.",
      inputSchema: { id: texte(40).describe("L'id rendu au dépôt (p_…).") },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const issue = await boite.muter((e, t) => {
        const p = e.propositions.find((x) => x.id === id);
        if (!p) return "absente" as const;
        if (p.statut !== "en-attente") return p.statut;
        p.statut = "annulee";
        p.traiteeLe = t;
        return "annulee" as const;
      });
      if (issue === "absente") return refus(`Aucune proposition ${id}.`);
      if (issue === "annulee") return reponse(`Proposition ${id} annulée.`);
      return refus(`La proposition ${id} est déjà ${issue === "acceptee" ? "acceptée" : issue === "refusee" ? "refusée" : issue} dans l'app.`);
    },
  );

  return serveur;
}
