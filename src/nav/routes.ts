// Les routes — une quinzaine d'écrans, et de quoi les nommer dans une URL.
//
// UN ROUTEUR ÉCRIT ICI PLUTÔT QU'IMPORTÉ, et ce n'est pas de la fierté mal
// placée. La navigation de cette app est un ENSEMBLE FINI et plat : dix écrans,
// aucun imbriqué, un seul paramètre. React Router apporterait des `Outlet`, des
// `loader`, un `Provider` et vingt kilo-octets pour une chose qu'un
// `hashchange` et une union discriminée font mieux — parce qu'ici le
// compilateur vérifie qu'on n'a pas oublié un écran, ce qu'aucune chaîne
// « /cuisine/:vue » ne fera jamais.
//
// Le jour où une route s'imbrique vraiment, l'échange est contenu : tout passe
// par `useRoute()` et `chemin()`, et rien d'autre ne lit le hash.
//
// POURQUOI LE HASH ET PAS LE CHEMIN. Une PWA servie en statique doit renvoyer
// index.html sur n'importe quelle profondeur d'URL, sinon un lien profond
// rouvert depuis l'écran d'accueil tombe sur un 404 du serveur. Le hash
// n'atteint jamais le serveur : le lien marche avant que nginx en sache rien,
// et il marchera encore le jour où l'app est ouverte hors ligne.
//
// ────────────────────────────────────────────────────────────────────────────
// UN CRÉNEAU SE NOMME (JOUR, REPAS) DANS L'URL AUSSI.
//
// Même raison qu'en base (voir `db/schema.ts`) : `#/cuisine/poser/8` désigne le
// dîner de mercredi aujourd'hui, et celui de samedi après-demain. Une URL qu'on
// s'envoie à soi-même pour la rouvrir sur le téléphone est exactement le cas
// où le décalage se produit — et exactement celui où on ne le remarquerait pas.
// ────────────────────────────────────────────────────────────────────────────

import type { RepasId } from "../model/types";
import { JOURS_VISIBLES } from "./jours";

/** Un créneau, tel qu'une URL et une base savent le nommer. */
export interface CleCreneau {
  /** `AAAA-MM-JJ`, local. */
  jour: string;
  repas: RepasId;
}

export type Route =
  | { ecran: "cockpit" }
  | { ecran: "jardin" }
  // LE MOIS — le bilan du jeté et des restes, sans paramètre : il se recalcule
  // depuis aujourd'hui.
  | { ecran: "bilan" }
  // LE BUDGET — des vues courtes, sans paramètre : le mois type, les
  // provisions, les enveloppes, l'épargne, les relevés. Aucune ne vise une
  // date : tout ce qu'elles affichent se recalcule depuis aujourd'hui.
  | { ecran: "budget" }
  | { ecran: "provisions" }
  | { ecran: "enveloppes" }
  | { ecran: "epargne" }
  // UN PROJET DÉTAILLÉ EN POSTES — le seul écran du budget qui vise quelque
  // chose : un projet, par son id.
  | { ecran: "projet"; id: string }
  | { ecran: "releves" }
  | { ecran: "aujourdhui" }
  | { ecran: "semaine" }
  | { ecran: "poses" }
  | { ecran: "prevoir" }
  | { ecran: "courses" }
  | { ecran: "stock" }
  // LE RÉPERTOIRE — T81. Sans paramètre, comme les autres vues courtes : il ne
  // vise aucun créneau, c'est même tout ce qui le distingue. La fiche qu'il
  // ouvre, elle, en a un — voir `creneauDeLecture`.
  | { ecran: "repertoire" }
  // CE QU'ON SAIT FAIRE — outils et savoir-faire du foyer, ce que chacun ouvre.
  // Sans paramètre ; il s'ouvre depuis le répertoire.
  | { ecran: "savoir-faire" }
  // CE SOIR, À LA PAUSE — T128. Sans paramètre : il ne vise pas un créneau
  // qu'on choisit, il vise LE dîner de ce soir, que le modèle retrouve seul
  // (premier jour de la fenêtre glissante). Un jour dans l'URL serait une date
  // qui vieillit sous la fenêtre — le piège de #31.
  | { ecran: "ce-soir" }
  // CE QUE CLAUDE PROPOSE — T216. Sans paramètre : la boîte aux lettres, ses
  // cartes, son interrupteur. Rangé sous les courses, d'où il s'ouvre.
  | { ecran: "claude" }
  // LE FIL A DEUX FORMES, ET C'EST LA MÊME ROUTE — T49. Sans créneau, c'est
  // l'ouverture : on choisit l'horizon, ou on reprend une passe commencée.
  // Avec, c'est un pas. Deux écrans auraient obligé chaque lien à savoir
  // laquelle des deux il vise, alors que c'est la passe en base qui le sait.
  | { ecran: "fil"; creneau?: CleCreneau }
  | { ecran: "poser"; creneau: CleCreneau }
  | { ecran: "parts"; creneau: CleCreneau }
  // « En cuisine » peut viser un plat qui n'est pas (encore) celui du créneau :
  // la fiche s'ouvre depuis une carte qu'on n'a pas posée, pour la lire avant
  // de choisir. Sans `plat`, c'est le plat du créneau qui s'affiche.
  | { ecran: "cuisiner"; creneau: CleCreneau; plat?: string };

export type Ecran = Route["ecran"];

/** L'écran d'ouverture. Le cockpit montre la journée, pas la facette : c'est la
 *  promesse de la coquille, et donc ce qu'on voit en lançant l'app. */
export const ROUTE_DEFAUT: Route = { ecran: "cockpit" };

/**
 * Par où l'on entre dans la cuisine — `#/cuisine`, et le bouton de la barre du
 * bas.
 *
 * SANS LES JOURS, C'EST LE FIL ET NON « AUJOURD'HUI ». L'écran d'ouverture
 * d'une facette est sa thèse : « Aujourd'hui » ouvrait sur ce soir, demain et
 * le geste du jour, c'est-à-dire sur trois façons de dire la date. Le fil ouvre
 * sur « combien de repas », qui ne demande pas un jour mais un nombre.
 * Voir `nav/jours.ts`.
 */
export const ENTREE_CUISINE: Route = JOURS_VISIBLES ? { ecran: "aujourdhui" } : { ecran: "fil" };

/**
 * Les écrans que `JOURS_VISIBLES` éteint — T110.
 *
 * ILS RESTENT MONTÉS ET LEURS URL VALIDES (voir `nav/jours.ts`) ; ce qu'on
 * interdit, c'est d'y ENVOYER. Quatre fois un interrupteur a laissé derrière
 * lui un chemin vers ce qu'il venait d'éteindre (#33, T90, T94, puis la tâche
 * « Une offre attend une réponse », tâche de tête 65 jours sur 365 de l'année
 * simulée), et chaque fois c'est l'usage qui l'a vu. `nav/chemins.test.ts`
 * compte désormais les chemins à la place de l'usage.
 */
export const ECRANS_DES_JOURS: ReadonlySet<Ecran> = new Set<Ecran>(["aujourdhui", "semaine", "prevoir"]);

/** Cette route mène-t-elle à un écran éteint, l'interrupteur tel qu'il est ? */
export const eteint = (r: Route): boolean => !JOURS_VISIBLES && ECRANS_DES_JOURS.has(r.ecran);

/** Les écrans qui appartiennent à la facette cuisine — ceux qui portent
 *  l'en-tête et la sous-navigation. */
const DANS_CUISINE: ReadonlySet<Ecran> = new Set<Ecran>([
  "aujourdhui", "semaine", "poses", "prevoir", "courses", "stock", "poser", "parts", "fil", "repertoire",
  "savoir-faire", "ce-soir", "claude",
]);

export const dansCuisine = (r: Route): boolean => DANS_CUISINE.has(r.ecran);

/** Les écrans de la facette budget — ceux qui portent SON en-tête et SA
 *  sous-navigation. */
const DANS_BUDGET: ReadonlySet<Ecran> = new Set<Ecran>(["budget", "provisions", "enveloppes", "epargne", "projet", "releves"]);

export const dansBudget = (r: Route): boolean => DANS_BUDGET.has(r.ecran);

/** « En cuisine » sort de la coquille : le mode guidé prend l'écran entier,
 *  parce qu'on le lit à bout de bras avec les mains sales. */
export const pleinEcran = (r: Route): boolean => r.ecran === "cuisiner";

const JOUR = /^\d{4}-\d{2}-\d{2}$/;

const SANS_PARAM: Record<string, Ecran> = {
  "": "cockpit",
  cockpit: "cockpit",
  jardin: "jardin",
  bilan: "bilan",
  budget: "budget",
  "budget/provisions": "provisions",
  "budget/enveloppes": "enveloppes",
  "budget/epargne": "epargne",
  "budget/releves": "releves",
  // `#/cuisine` EST UN ALIAS DE L'ENTRÉE, PAS UN ÉCRAN, et c'est ce qui a
  // changé : il adressait « Aujourd'hui » en dur, si bien qu'éteindre les jours
  // aurait fait de la porte de la facette une impasse. Il suit désormais
  // `ENTREE_CUISINE`, et « Aujourd'hui » a un chemin à lui — sans quoi `chemin`
  // et `lireRoute` cesseraient d'être réciproques, ce que le test de
  // l'aller-retour dit en une ligne.
  "cuisine": ENTREE_CUISINE.ecran,
  "cuisine/aujourdhui": "aujourdhui",
  "cuisine/semaine": "semaine",
  "cuisine/poses": "poses",
  "cuisine/prevoir": "prevoir",
  "cuisine/courses": "courses",
  "cuisine/stock": "stock",
  "cuisine/fil": "fil",
  "cuisine/repertoire": "repertoire",
  "cuisine/savoir-faire": "savoir-faire",
  "cuisine/ce-soir": "ce-soir",
  "cuisine/claude": "claude",
};

const AVEC_CRENEAU: Record<string, Extract<Ecran, "poser" | "parts" | "cuisiner" | "fil">> = {
  "cuisine/fil": "fil",
  "cuisine/poser": "poser",
  "cuisine/parts": "parts",
  "cuisine/cuisiner": "cuisiner",
};

/** Le chemin d'une route, hash compris — la seule façon d'en fabriquer un. */
export function chemin(r: Route): string {
  switch (r.ecran) {
    case "cockpit": return "#/cockpit";
    case "jardin": return "#/jardin";
    case "bilan": return "#/bilan";
    case "budget": return "#/budget";
    case "provisions": return "#/budget/provisions";
    case "enveloppes": return "#/budget/enveloppes";
    case "epargne": return "#/budget/epargne";
    case "projet": return `#/budget/epargne/${r.id}`;
    case "releves": return "#/budget/releves";
    case "aujourdhui": return "#/cuisine/aujourdhui";
    case "semaine": return "#/cuisine/semaine";
    case "poses": return "#/cuisine/poses";
    case "prevoir": return "#/cuisine/prevoir";
    case "courses": return "#/cuisine/courses";
    case "stock": return "#/cuisine/stock";
    case "repertoire": return "#/cuisine/repertoire";
    case "savoir-faire": return "#/cuisine/savoir-faire";
    case "ce-soir": return "#/cuisine/ce-soir";
    case "claude": return "#/cuisine/claude";
    case "fil":
      return r.creneau ? `#/cuisine/fil/${r.creneau.jour}/${r.creneau.repas}` : "#/cuisine/fil";
    case "poser": return `#/cuisine/poser/${r.creneau.jour}/${r.creneau.repas}`;
    case "parts": return `#/cuisine/parts/${r.creneau.jour}/${r.creneau.repas}`;
    case "cuisiner":
      return `#/cuisine/cuisiner/${r.creneau.jour}/${r.creneau.repas}${r.plat ? `/${r.plat}` : ""}`;
  }
}

/**
 * Lit une route dans un hash. Tout ce qui ne se comprend pas retombe sur
 * l'écran d'ouverture : une URL tapée de travers ne doit pas produire un écran
 * blanc, elle doit produire le cockpit.
 */
export function lireRoute(hash: string): Route {
  const brut = hash.replace(/^#\/?/, "").replace(/\/+$/, "");

  const simple = SANS_PARAM[brut];
  if (simple) return { ecran: simple } as Route;

  const morceaux = brut.split("/");
  if (morceaux.length === 3 && morceaux[0] === "budget" && morceaux[1] === "epargne" && /^[\w-]+$/.test(morceaux[2]!))
    return { ecran: "projet", id: morceaux[2]! };
  // La fiche d'un plat qu'on n'a pas encore posé : un segment de plus.
  if (morceaux.length === 5 && `${morceaux[0]}/${morceaux[1]}` === "cuisine/cuisiner") {
    const [, , jour, repas, plat] = morceaux as [string, string, string, string, string];
    if (JOUR.test(jour) && repas && plat) return { ecran: "cuisiner", creneau: { jour, repas }, plat };
  }
  if (morceaux.length === 4) {
    const [a, b, jour, repas] = morceaux as [string, string, string, string];
    const ecran = AVEC_CRENEAU[`${a}/${b}`];
    // Le jour doit ressembler à un jour, sinon la clé de base qu'on en tirera
    // ne désignera rien et l'écran s'ouvrira sur un créneau fantôme.
    if (ecran && JOUR.test(jour) && repas) return { ecran, creneau: { jour, repas } };
  }
  return ROUTE_DEFAUT;
}

/** Deux routes qui désignent le même écran. Sert à la navigation : la barre du
 *  bas s'allume sur « cuisine » quel que soit l'écran de cuisine ouvert. */
export const memeEcran = (a: Route, b: Route): boolean => a.ecran === b.ecran;
