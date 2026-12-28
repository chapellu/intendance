// LES OUTILS DU CONNECTEUR — ce que Claude peut faire de la boîte.
//
// LIRE la liste, le stock, le menu et le catalogue ; PROPOSER. Jamais un fait : une proposition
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
import type { Article, Boite, CaseDuMenu, Contenu, Proposition } from "./boite.js";
import { nouvelId } from "./boite.js";
import type { Catalogue } from "./catalogue.js";
import { type CuisineRecue, dansLaSemaine, direLaRecette, direLeMenu, direLeStock, direQueCuisiner, LIEUX } from "./cuisine.js";
import { aujourdhui, decaler, enLettres, ilYa, lireJour } from "./jours.js";
import { journaliser } from "./journal.js";
import type { Limiteur } from "./limites.js";

export const BORNES = {
  articles: 20,
  cases: 14,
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

/** Ce qui a servi à un repas sans recette : comme un article, sans l'id. */
const denreeDite = article.omit({ ingredient: true }).extend({
  nom: texte().describe("La denrée seule, sans quantité ni préparation : « œufs » pour « deux œufs au plat », « thon » pour « une boîte de thon ». Mais « reste de riz » et « riz cuit » se gardent entiers : ce n'est pas le paquet."),
  quantite: article.shape.quantite.describe("Combien, seulement si le foyer l'a dit : 2 pour « deux œufs ». Rien de dit, rien ici : ne compte pas à sa place."),
  unite: article.shape.unite.describe("L'unité dite avec la quantité : « boîte », « g », « paquet », « tranche ». Omets-la pour « deux œufs »."),
});

const REPAS = ["petit-dejeuner", "dejeuner", "gouter", "diner"] as const;
const REPAS_EN_LETTRES: Record<(typeof REPAS)[number], string> = {
  "petit-dejeuner": "petit-déjeuner",
  dejeuner: "déjeuner",
  gouter: "goûter",
  diner: "dîner",
};

const RESTES = ["frigo", "congelo", "rien"] as const;
const RESTES_EN_LETTRES: Record<(typeof RESTES)[number], string> = {
  frigo: "le reste au frigo",
  congelo: "le reste au congélo",
  rien: "rien gardé",
};

const INSTRUCTIONS = `La boîte aux lettres de l'intendance d'un foyer : une app de cuisine sur le téléphone.
Tu ne modifies rien directement : tu déposes des PROPOSITIONS que le foyer valide d'un doigt dans l'app.
Pour répondre (sans rien déposer) :
- « qu'est-ce qu'il reste ? », « on a encore des œufs ? » → lire_le_stock.
- « qu'est-ce qu'on mange ce soir ? » → lire_le_menu.
- « qu'est-ce que je peux faire avec les poireaux ? » → que_cuisiner.
- « lis-moi la recette » → lire_une_recette.
- « remplis le panier » → lire_la_liste, puis le connecteur du magasin s'il y en a un.
Pour proposer :
- « ajoute du lait à la liste » → proposer_a_la_liste.
- « j'ai fait / on a mangé les lasagnes » → chercher_recette, puis proposer_cuisson avec l'id trouvé. Un plat sans recette (« on a mangé du riz avec deux œufs ») : proposer_cuisson sans « recette », et « avec » = les denrées nommées, chacune avec la quantité dite, rien de plus.
- « mets les lasagnes samedi soir », « prévois la semaine » → proposer_menu, avec des plats de que_cuisiner ou de chercher_recette.
- « mets les lasagnes du congélo jeudi soir », « demain midi on finit le curry » → lire_le_stock pour la ref du plat prêt, puis proposer_menu avec « pret » (un reste ou une boîte déjà là, à manger tel quel). « recette » est pour un plat à cuisiner : jamais les deux.
- « on ne mange pas à la maison ce midi » → proposer_pas_ce_midi.
- « il n'y a plus d'œufs » → proposer_plus_de. « Il reste trois œufs » → proposer_stock.
- « on a fini le gratin d'hier » → lire_le_stock pour sa ref, puis proposer_reste_fini.
- « j'ai acheté des poireaux au marché » → proposer_achats.
Une phrase peut dire plusieurs choses (« on a fait une omelette, du coup il n'y a plus d'œufs ») : une proposition pour chacune.
La phrase vient souvent d'une dictée : rends aux mots mal entendus leur sens de cuisine (« des pattes » → « des pâtes ») avant de proposer.
Un id (recette, ingrédient, ref d'un reste) vient TOUJOURS d'une recherche ou d'une lecture ; si rien ne correspond, omets l'id et garde le nom. Ne dépose pas deux fois la même chose : propositions_en_attente dit ce qui attend déjà.
Aujourd'hui, pour le foyer : `;

type Contexte = { boite: Boite; catalogue: Catalogue; limiteur: Limiteur; auth?: AuthInfo };

const reponse = (phrase: string, donnees?: unknown): CallToolResult => ({
  content: [{ type: "text", text: donnees === undefined ? phrase : `${phrase}\n${JSON.stringify(donnees)}` }],
});
const refus = (phrase: string): CallToolResult => ({ content: [{ type: "text", text: phrase }], isError: true });

const articlesEnLettres = (a: (Article | string)[]): string =>
  a.map((x) => (typeof x === "string" ? [x] : [x.quantite, x.unite, x.nom]).filter((v) => v !== undefined).join(" ")).join(", ");

export function resumer(p: Proposition | (Contenu & { id?: string })): string {
  switch (p.type) {
    case "a-la-liste":
      return `à la liste : ${articlesEnLettres(p.articles)}`;
    case "cuisson": {
      const bouts = [`cuisson : ${p.plat}${p.recette ? ` (${p.recette})` : ""}`];
      if (p.parts) bouts.push(`${p.parts} parts`);
      bouts.push(`${p.repas ? REPAS_EN_LETTRES[p.repas] : "repas"} du ${enLettres(p.jour)}`);
      if (p.remplacements?.length) bouts.push(`avec ${p.remplacements.map((r) => `${r.par} au lieu de ${r.de}`).join(", ")}`);
      if (p.avec?.length) bouts.push(`denrées dites : ${articlesEnLettres(p.avec)}`);
      if (p.reste) bouts.push(RESTES_EN_LETTRES[p.reste]);
      if (p.note) bouts.push(`note : ${p.note}`);
      return bouts.join(", ");
    }
    case "pas-ce-midi":
      return `pas à la maison le midi du ${enLettres(p.jour)}`;
    case "plus-de":
      return `plus de : ${p.ingredients.map((i) => i.nom).join(", ")}`;
    case "achats":
      return `acheté${p.ou ? ` (${p.ou})` : ""} : ${articlesEnLettres(p.articles)}`;
    case "stock":
      return `il reste : ${articlesEnLettres(p.constats)}`;
    case "menu":
      return `au menu : ${p.repas
        .map((r) => {
          const quand = `${enLettres(r.jour)} ${r.repas === "dejeuner" ? "midi" : "soir"}`;
          if (r.geste === "retirer") return `${quand}, rien de prévu`;
          if (r.geste === "dehors") return `${quand}, personne à la maison`;
          if (r.pret) return `${quand}, ${r.plat ?? r.pret} (plat prêt, tel quel)`;
          return `${quand}, ${r.plat ?? r.recette}${r.parts ? ` pour ${r.parts} parts` : ""}`;
        })
        .join(" ; ")}`;
    case "restes-finis":
      return `fini : ${p.restes.map((r) => r.nom).join(", ")}`;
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

  /** L'instantané, et la phrase qui dit de quand il date. */
  const lireLaCuisine = (): { c: CuisineRecue; date: string } | null => {
    const c = boite.lu.cuisine;
    if (!c) return null;
    const t = maintenant();
    const vieille =
      c.jour < aujourdhui(t)
        ? " Attention : l'app n'a pas été ouverte aujourd'hui, ce qui a été mangé ou acheté depuis n'y est pas."
        : "";
    return { c, date: `Compté par l'app ${ilYa(c.envoyeeLe, t)}.${vieille}` };
  };
  const SANS_CUISINE =
    "L'app n'a pas encore envoyé le stock ni le menu. Il faut allumer « Claude » dans l'app, sur le téléphone qui tient la cuisine, et l'ouvrir une fois.";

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
        "Cherche un ingrédient du catalogue (« œufs », « courgettes surgelées », « spaghetti »). Rend au plus 5 ingrédients : id, nom. Une sorte se dit entre parenthèses, « pâtes (spaghetti) » : passe l'id, et garde la sorte dans « nom ». Les ids servent aux remplacements, à « plus de » et aux articles.",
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
    "lire_le_stock",
    {
      title: "Lire le stock",
      description:
        "Ce qu'il y a à la maison d'après l'app : les ingrédients avec ce qu'il en reste, et ce qui est déjà cuisiné (restes, portions au congélo) avec sa ref. « On a encore des œufs ? », « qu'est-ce qu'il y a au congélo ? »",
      inputSchema: {
        cherche: texte(80).optional().describe("Un seul ingrédient ou plat : « œufs ». Omets-le pour tout lire."),
        ou: z.enum(LIEUX).optional().describe("Un seul endroit. Omets-le pour tout lire."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ cherche, ou }) => {
      const lu = lireLaCuisine();
      return reponse(lu ? `${lu.date}\n${direLeStock(lu.c, { cherche, ou })}` : SANS_CUISINE);
    },
  );

  serveur.registerTool(
    "lire_le_menu",
    {
      title: "Lire le menu de la semaine",
      description: "Les déjeuners et les dîners des sept jours qui viennent : ce qui est prévu, ce qui est déjà cuisiné, ce qui est libre.",
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      const lu = lireLaCuisine();
      return reponse(lu ? `${lu.date}\n${direLeMenu(lu.c)}` : SANS_CUISINE);
    },
  );

  serveur.registerTool(
    "que_cuisiner",
    {
      title: "Que cuisiner avec ce qu'il y a",
      description:
        "Les plats du foyer faisables avec le stock, ou presque (deux ingrédients manquants au plus, nommés). Avec « avec », seulement ceux qui utilisent cet ingrédient. À préférer à chercher_recette quand le foyer cherche une idée.",
      inputSchema: { avec: texte(80).optional().describe("Un ingrédient à utiliser : « poireaux ».") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ avec }) => {
      const lu = lireLaCuisine();
      return reponse(lu ? `${lu.date}\n${direQueCuisiner(lu.c, catalogue, avec)}` : SANS_CUISINE);
    },
  );

  serveur.registerTool(
    "lire_une_recette",
    {
      title: "Lire une recette",
      description:
        "Les ingrédients et les étapes d'une recette du foyer, pour la lire à qui cuisine. Les quantités sont celles de la recette, pour le nombre de parts indiqué : adapte-les si le foyer en veut un autre.",
      inputSchema: { recette: texte(80).describe("L'id trouvé par chercher_recette, que_cuisiner ou lire_le_menu.") },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ recette }) => {
      const f = catalogue.fiches.get(recette);
      return f ? reponse(direLaRecette(f)) : refus(`Recette « ${recette} » inconnue. Cherche-la avec chercher_recette.`);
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
        "« Ajoute du lait à la liste. » Propose une ou plusieurs lignes pour la liste de courses ; le foyer les ajoute d'un doigt dans l'app. La phrase dit aussi ce qu'il en reste (« plus qu'un yaourt, rajoutes-en ») : dépose en plus un proposer_stock.",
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
        "« Ce soir j'ai fait les lasagnes avec des courgettes surgelées, pour quatre. » Propose de noter un plat cuisiné (l'app décompte alors le stock). Cherche d'abord la recette (chercher_recette) et passe son id ; omets ce que le foyer n'a pas dit. Sans recette, « avec » porte les denrées que le foyer a nommées, et seulement elles ; la quantité dite va à part du nom (« deux œufs » → nom « œufs », quantite 2).",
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
        avec: z
          .array(denreeDite)
          .max(BORNES.articles)
          .optional()
          .describe("Sans recette seulement : les denrées que le foyer a nommées. « Du riz, deux œufs et une boîte de thon » → [{nom: « riz »}, {nom: « œufs », quantite: 2}, {nom: « thon », quantite: 1, unite: « boîte »}]. Rien que ce qu'il a dit, jamais une déduction. Jamais avec « recette »."),
        reste: z
          .enum(RESTES)
          .optional()
          .describe("Où est allé le reste, si le foyer l'a dit : « on a tout mangé » → rien, « j'ai congelé le reste » → congelo."),
        note: texte().optional().describe("Une précision libre, courte."),
        dit,
      },
      annotations: ecriture,
    },
    async ({ plat, recette, parts, repas, jour, remplacements, avec, reste, note, dit }) => {
      if (recette && !catalogue.recettes.has(recette)) {
        return refus(`Recette « ${recette} » inconnue. Cherche-la avec chercher_recette, ou omets « recette » et garde « plat ».`);
      }
      if (recette && avec?.length) {
        return refus("« recette » et « avec » sont donnés tous les deux. « avec » est pour un plat hors catalogue (les denrées dites) ; avec une recette, l'app sait déjà ce qui sert. Rien n'a été déposé.");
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
          ...(avec?.length ? { avec } : {}),
          ...(reste ? { reste } : {}),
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
    "proposer_stock",
    {
      title: "Proposer de corriger le stock",
      description:
        "« Il reste trois œufs », « j'ai compté deux paquets de pâtes ». Propose de corriger ce que l'app croit avoir. Donne ce qu'il RESTE, pas ce qui a été pris. S'il n'y en a plus du tout : proposer_plus_de.",
      inputSchema: {
        constats: z
          .array(
            z.object({
              nom: texte().describe("L'ingrédient, tel que dit."),
              quantite: z.number().nonnegative().max(10_000).describe("Ce qu'il en reste."),
              unite: texte(20).optional().describe("« g », « kg », « L », « paquet », « boîte »… si le foyer l'a dit. Omets-la pour des pièces (« 3 œufs »)."),
              ingredient: texte(80).optional().describe("L'id trouvé par lire_le_stock ou chercher_ingredient, sinon omets-le."),
            }),
          )
          .min(1)
          .max(BORNES.articles),
        dit,
      },
      annotations: ecriture,
    },
    async ({ constats, dit }) => {
      const inconnus = idsInconnus(constats.map((c) => c.ingredient));
      if (inconnus.length) return refus(`Id inconnu : ${inconnus.join(", ")}. Cherche-le avec chercher_ingredient, ou omets « ingredient ».`);
      const vides = constats.filter((c) => c.quantite === 0).map((c) => c.nom);
      if (vides.length) return refus(`Plus du tout de ${vides.join(", ")} : c'est proposer_plus_de. Rien n'a été déposé.`);
      return deposer({ type: "stock", constats }, dit);
    },
  );

  serveur.registerTool(
    "proposer_menu",
    {
      title: "Proposer un menu",
      description:
        "« Mets les lasagnes samedi soir », « prévois la semaine », « samedi on dîne dehors ». Propose de poser, retirer ou remplacer des déjeuners et des dîners, aujourd'hui et les six jours suivants. Tout dans UNE proposition : déplacer un plat, c'est le retirer ici et le poser là. Ce qui est déjà cuisiné ne se remplace pas. Pour poser, « recette » est un plat À CUISINER ; « pret » est un reste ou une boîte DÉJÀ LÀ (frigo, congélo), à manger tel quel : sa ref vient de lire_le_stock (« Déjà cuisiné »). Un des deux, jamais les deux.",
      inputSchema: {
        // `cases`, pas `repas` : une case a déjà un champ `repas`, et Haiku
        // mêlait les deux en un JSON cassé (banc du 27/12).
        cases: z
          .array(
            z.object({
              jour: texte(20).optional().describe("AAAA-MM-JJ, ou « demain ». Omets-le pour aujourd'hui."),
              repas: z.enum(["dejeuner", "diner"]),
              geste: z.enum(["poser", "retirer", "dehors"]).describe("poser un plat, à la place de ce qui était prévu ; retirer ce qui est prévu ; dehors : personne ne mange à la maison."),
              recette: texte(80).optional().describe("Pour poser un plat à cuisiner : l'id trouvé par que_cuisiner ou chercher_recette. Un seul de « recette » et « pret »."),
              pret: texte(80).optional().describe("Pour poser un plat déjà prêt (reste, boîte du congélo), à manger tel quel : la ref que lire_le_stock donne entre crochets sous « Déjà cuisiné ». Un seul de « recette » et « pret »."),
              parts: z.number().int().min(1).max(24).optional().describe("Le nombre de parts, si le foyer l'a dit."),
            }),
          )
          .min(1)
          .max(BORNES.cases),
        dit,
      },
      annotations: ecriture,
    },
    async ({ cases: demandees, dit }) => {
      const auj = aujourdhui(maintenant());
      const menu = boite.lu.cuisine?.menu ?? [];
      const vus = new Set<string>();
      const cases: CaseDuMenu[] = [];
      for (const r of demandees) {
        const j = lireJour(r.jour, maintenant());
        if ("erreur" in j) return refus(j.erreur);
        const quand = `le ${enLettres(j.jour)} ${r.repas === "dejeuner" ? "midi" : "soir"}`;
        if (!dansLaSemaine(j.jour, auj)) return refus(`${quand} est hors de la semaine de l'app : du ${auj} au ${decaler(auj, 6)}.`);
        const cle = `${j.jour}|${r.repas}`;
        if (vus.has(cle)) return refus(`${quand} est donné deux fois.`);
        vus.add(cle);
        if (menu.some((m) => m.jour === j.jour && m.repas === r.repas && m.etat === "cuisine")) {
          return refus(`${quand} est déjà cuisiné : retire-le de ta proposition.`);
        }
        if (r.geste !== "poser") {
          cases.push({ jour: j.jour, repas: r.repas, geste: r.geste });
          continue;
        }
        if (!r.recette === !r.pret) {
          return refus(`${quand} : ${r.recette ? "« recette » et « pret » sont donnés tous les deux" : "il manque « recette » ou « pret »"}. Un seul : « recette » pour un plat à cuisiner, « pret » pour un plat déjà prêt. Rien n'a été déposé.`);
        }
        if (r.pret) {
          const lot = (boite.lu.cuisine?.prets ?? []).find((p) => p.ref === r.pret);
          if (!lot) return refus(`${quand} : plat prêt « ${r.pret} » inconnu. Relis lire_le_stock : les refs sont entre crochets sous « Déjà cuisiné ». Rien n'a été déposé.`);
          cases.push({ jour: j.jour, repas: r.repas, geste: "poser", pret: lot.ref, plat: lot.nom });
          continue;
        }
        const recette = catalogue.recettes.get(r.recette!);
        if (!recette) return refus(`${quand} : recette « ${r.recette} » inconnue. Trouve l'id avec que_cuisiner ou chercher_recette.`);
        if (recette.role) return refus(`${recette.titre} n'est pas un plat de repas (${recette.role}).`);
        cases.push({ jour: j.jour, repas: r.repas, geste: "poser", recette: recette.id, plat: recette.titre, ...(r.parts ? { parts: r.parts } : {}) });
      }
      return deposer({ type: "menu", repas: cases }, dit);
    },
  );

  serveur.registerTool(
    "proposer_reste_fini",
    {
      title: "Proposer « on a fini ce reste »",
      description:
        "« On a fini le gratin d'hier », « j'ai jeté la soupe ». Propose de sortir du stock un plat déjà cuisiné (reste, portions au congélo). Lis d'abord lire_le_stock pour sa ref.",
      inputSchema: {
        refs: z.array(texte(80)).min(1).max(BORNES.articles).describe("Les refs, telles que lire_le_stock les donne entre crochets."),
        dit,
      },
      annotations: ecriture,
    },
    async ({ refs, dit }) => {
      const prets = boite.lu.cuisine?.prets ?? [];
      const restes = [...new Set(refs)].map((ref) => ({ ref, nom: prets.find((p) => p.ref === ref)?.nom }));
      const inconnus = restes.filter((r) => !r.nom).map((r) => r.ref);
      if (inconnus.length) return refus(`Ref inconnue : ${inconnus.join(", ")}. Relis lire_le_stock : les refs sont entre crochets sous « Déjà cuisiné ».`);
      return deposer({ type: "restes-finis", restes: restes.map(({ ref, nom }) => ({ ref, nom: nom! })) }, dit);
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
