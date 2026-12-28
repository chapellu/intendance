// La boîte aux lettres, côté téléphone — T216. Le pourquoi est dans
// `model/boite.ts` et `serveur/CONCEPTION.md`.
//
// LA MÊME CLÉ QUE LES RÉFÉRENCES DU MAGASIN. `/api/boite` est derrière la même
// passerelle que `/prive/` et la même clé d'appareil (`x-intendance-cle`) ; le
// serveur la revérifie lui-même. Rien de plus à saisir : l'interrupteur
// « Claude » suffit.
//
// TOUT CE QUI VIENT DE LA BOÎTE EST COPIÉ ICI, comme les références : l'écran
// des propositions s'ouvre hors ligne sur la dernière relève, et dit son heure.
//
// UNE PROPOSITION NE SE JOUE QU'UNE FOIS. Le geste (la ligne de liste, l'entrée
// au stock) et la marque « traitée » s'écrivent dans la MÊME transaction ;
// l'accusé au serveur part ensuite, et se renvoie à la relève suivante tant
// qu'il n'est pas passé. Une boîte injoignable laisse donc la proposition « en
// attente » là-bas, jamais rejouée ici.

import { useLiveQuery } from "dexie-react-hooks";
import { lirePropositions, refDuLot, type CaseProposee, type CuisineEnvoyee, type ListeEnvoyee, type Proposition } from "../model/boite";
import { creerJeu, joue, SAUTE } from "../model/jeu";
import type { LigneEntree, PriseSansRecette } from "../model/journal";
import type { Correction } from "../model/mesure";
import { RESTE_DE_LA_VEILLE } from "../model/repas";
import { nomDuType } from "../model/typesLisibles";
import type { Depannage } from "../model/depannage";
import type { Catalogue, RepasId } from "../model/types";
import { ajouterALaListe } from "./aAcheter";
import {
  corrigerLigne,
  dejaCuisine,
  jeNenAiPlus,
  journaliserCuisson,
  journaliserEntree,
  mangerSansRecette,
  observerReste,
  type Cuisson,
} from "./journal";
import { CLE_CLE, ENTETE } from "./references";
import { clePasCeMidi, pasCeMidi, remettreLeMidi } from "./routines";
import { base as baseApp, cleCreneau, jourISO, type Base } from "./schema";
import { indexDuCreneau, oublier, poser as poserLeCreneau, reglerParts } from "./semaine";
import { retirerLots } from "./stock";

export const URL_BOITE = "/api/boite";
export const CLE_ACTIF = "claude|actif";
export const CLE_ENVOI = "claude|envoi";
/** T228 — l'envoi du stock, du menu et de ce qui se cuisine. */
export const CLE_ENVOI_CUISINE = "claude|envoi-cuisine";
export const CLE_RELEVE = "claude|releve";
export const CLE_TRAITEES = "claude|traitees";

/** Une marque « traitée » se garde un mois : bien plus que la vie d'une
 *  proposition en attente sur le serveur (purgée à 30 jours). */
const GARDE_MS = 31 * 86_400_000;

export type IssueBoite =
  | { sorte: "ok"; le: number }
  | { sorte: "inchangee" }
  | { sorte: "eteint" }
  | { sorte: "sans-cle" }
  | { sorte: "refusee" }
  | { sorte: "absente" }
  | { sorte: "hors-ligne" }
  | { sorte: "illisible"; raison: string };

export interface Envoi {
  version: string;
  le: number;
}

export interface Releve {
  le: number;
  /** Quand la requête est PARTIE : deux relèves croisées (deux onglets) ne
   *  laissent pas la plus ancienne écraser la plus récente. */
  demandeLe?: number;
  propositions: Proposition[];
  ecartees: number;
}

export interface Traitee {
  statut: "acceptee" | "refusee";
  le: number;
  /** Le serveur l'a su. Tant que non, la relève renvoie l'accusé. */
  accuse: boolean;
}

export interface EtatClaude {
  actif: boolean;
  aUneCle: boolean;
  envoi: Envoi | null;
  envoiCuisine: Envoi | null;
  releve: Releve | null;
  /** La dernière issue, pour la phrase sous l'interrupteur. */
  derniere: IssueBoite | null;
  traitees: Record<string, Traitee>;
  /** Les propositions à montrer : relevées, et pas encore traitées ici. */
  enAttente: Proposition[];
}

const CLE_DERNIERE = "claude|derniere";

async function lire<T>(b: Base, cle: string): Promise<T | null> {
  return ((await b.reglages.get(cle))?.valeur as T | undefined) ?? null;
}

const poser = (b: Base, cle: string, valeur: unknown, maj = Date.now()) => b.reglages.put({ cle, valeur, maj });

export async function lireEtatClaude(b: Base = baseApp): Promise<EtatClaude> {
  const [actif, cle, envoi, envoiCuisine, releve, derniere, traitees] = await Promise.all([
    lire<boolean>(b, CLE_ACTIF),
    lire<string>(b, CLE_CLE),
    lire<Envoi>(b, CLE_ENVOI),
    lire<Envoi>(b, CLE_ENVOI_CUISINE),
    lire<Releve>(b, CLE_RELEVE),
    lire<IssueBoite>(b, CLE_DERNIERE),
    lire<Record<string, Traitee>>(b, CLE_TRAITEES),
  ]);
  const t = traitees ?? {};
  return {
    actif: actif === true,
    aUneCle: typeof cle === "string" && !!cle,
    envoi,
    envoiCuisine,
    releve,
    derniere,
    traitees: t,
    enAttente: actif === true ? (releve?.propositions ?? []).filter((p) => !t[p.id]) : [],
  };
}

export const useClaude = () => useLiveQuery(() => lireEtatClaude(), []);

/**
 * Allumer ou éteindre « Claude ». Éteindre ici ne touche qu'au téléphone :
 * vider la boîte et couper les conversations, c'est `eteindreClaude`.
 */
export async function activerClaude(actif: boolean, b: Base = baseApp): Promise<void> {
  await poser(b, CLE_ACTIF, actif);
}

/**
 * Essayer une clé, et ne la garder que si la boîte l'accepte — T227. Elle
 * s'écrit alors avec l'interrupteur, ensemble : une clé refusée ne remplace pas
 * celle qui marchait, et un téléphone n'est jamais « allumé » sans clé.
 */
export async function allumerAvecCle(saisie: string, b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  const cle = saisie.trim();
  if (!cle) return { sorte: "sans-cle" };
  // Un en-tête ne porte que de l'ASCII : `fetch` lèverait, et l'écran dirait
  // « ne répond pas » d'un texte collé par erreur.
  if (!/^[\x21-\x7e]+$/.test(cle)) return { sorte: "refusee" };
  const { issue } = await joindre(cle, f, "GET", "/etat");
  if (issue.sorte !== "ok") return issue;
  await b.transaction("rw", b.reglages, async () => {
    await poser(b, CLE_CLE, cle);
    await poser(b, CLE_ACTIF, true);
    await b.reglages.delete(CLE_DERNIERE);
  });
  return issue;
}

/* ─────────────────────────────────────────────────────── le réseau */

type Methode = "GET" | "PUT" | "POST" | "DELETE";
type Reponse = { issue: IssueBoite; json?: unknown };

async function appeler(
  b: Base,
  f: typeof fetch,
  methode: Methode,
  chemin: string,
  corps?: unknown,
  sansActif = false,
): Promise<Reponse> {
  if (!sansActif && (await lire<boolean>(b, CLE_ACTIF)) !== true) return { issue: { sorte: "eteint" } };
  const cle = await lire<string>(b, CLE_CLE);
  if (typeof cle !== "string" || !cle) return { issue: { sorte: "sans-cle" } };
  return joindre(cle, f, methode, chemin, corps);
}

async function joindre(
  cle: string,
  f: typeof fetch,
  methode: Methode,
  chemin: string,
  corps?: unknown,
): Promise<Reponse> {
  let r: Response;
  try {
    r = await f(`${URL_BOITE}${chemin}`, {
      method: methode,
      headers: { [ENTETE]: cle, ...(corps === undefined ? {} : { "content-type": "application/json" }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
      cache: "no-store",
    });
  } catch {
    return { issue: { sorte: "hors-ligne" } };
  }
  if (r.status === 401 || r.status === 403) return { issue: { sorte: "refusee" } };
  // 404 : la route n'existe pas (boîte pas déployée), ou la proposition non
  // plus (purgée, boîte vidée) — dans les deux cas, rien à attendre.
  if (r.status === 404) return { issue: { sorte: "absente" } };
  if (!r.ok) return { issue: { sorte: "hors-ligne" } };
  let json: unknown;
  try {
    json = await r.json();
  } catch {
    // Le site répond par sa page d'accueil quand rien n'est routé vers la boîte.
    return { issue: { sorte: "illisible", raison: "réponse qui n'est pas du JSON" } };
  }
  return { issue: { sorte: "ok", le: Date.now() }, json };
}

async function noter(b: Base, issue: IssueBoite): Promise<IssueBoite> {
  if (issue.sorte !== "inchangee" && issue.sorte !== "eteint") await poser(b, CLE_DERNIERE, issue);
  return issue;
}

/**
 * Envoyer une copie — à l'ouverture, au retour au premier plan, quand elle
 * change. La même version n'est jamais renvoyée : le serveur la garde déjà.
 */
function envoyer(
  b: Base,
  f: typeof fetch,
  chemin: "/liste" | "/cuisine",
  cle: string,
  corps: { version: string },
): Promise<IssueBoite> {
  if (extinctions > 0) return Promise.resolve({ sorte: "eteint" });
  // Le minuteur et le retour au premier plan peuvent tomber ensemble : le
  // même envoi en vol ne repart pas. (Entre deux onglets, le serveur répond
  // « inchangée » à la même version : rien ne s'écrit deux fois.)
  const id = `${chemin}|${corps.version}`;
  const enVol = envoisEnVol.get(id);
  if (enVol) return enVol;
  const p = (async () => {
    const avant = await lire<Envoi>(b, cle);
    if (avant?.version === corps.version) return { sorte: "inchangee" } as const;
    const r = await appeler(b, f, "PUT", chemin, corps);
    if (r.issue.sorte === "ok") await poser(b, cle, { version: corps.version, le: r.issue.le } satisfies Envoi);
    // UN SERVEUR PLUS ANCIEN QUE L'APP ne connaît pas encore `/cuisine` : la
    // liste et les propositions marchent, il n'y a pas de panne à afficher.
    return chemin === "/cuisine" && r.issue.sorte === "absente" ? r.issue : noter(b, r.issue);
  })().finally(() => envoisEnVol.delete(id));
  envoisEnVol.set(id, p);
  return p;
}
const envoisEnVol = new Map<string, Promise<IssueBoite>>();
let extinctions = 0;

export const envoyerLaListe = (liste: ListeEnvoyee, b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> =>
  envoyer(b, f, "/liste", CLE_ENVOI, liste);

/** Le stock, le menu, ce qui se cuisine — T228. */
export const envoyerLaCuisine = (c: CuisineEnvoyee, b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> =>
  envoyer(b, f, "/cuisine", CLE_ENVOI_CUISINE, c);

/**
 * Relever la boîte. Garde la copie d'avant quand la boîte ne répond pas, et
 * renvoie les accusés qui ne sont pas encore passés.
 */
export function relever(b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  // Une relève à la fois dans l'onglet : la minute et le retour au premier
  // plan qui tombent ensemble n'en font qu'une.
  releveEnVol ??= releverUneFois(b, f).finally(() => (releveEnVol = null));
  return releveEnVol;
}
let releveEnVol: Promise<IssueBoite> | null = null;

async function releverUneFois(b: Base, f: typeof fetch): Promise<IssueBoite> {
  const demandeLe = Date.now();
  const r = await appeler(b, f, "GET", "/propositions");
  if (r.issue.sorte !== "ok") return noter(b, r.issue);
  let lu: { propositions: Proposition[]; ecartees: number };
  try {
    lu = lirePropositions(r.json);
  } catch (e) {
    return noter(b, { sorte: "illisible", raison: e instanceof Error ? e.message : String(e) });
  }
  const le = r.issue.le;
  await b.transaction("rw", b.reglages, async () => {
    const avant = await lire<Releve>(b, CLE_RELEVE);
    if ((avant?.demandeLe ?? 0) > demandeLe) return;
    await poser(b, CLE_RELEVE, { le, demandeLe, ...lu } satisfies Releve, le);
  });
  // Les accusés en souffrance : traitées ici, encore « en attente » là-bas.
  const traitees = (await lire<Record<string, Traitee>>(b, CLE_TRAITEES)) ?? {};
  for (const p of lu.propositions) {
    const t = traitees[p.id];
    if (t) await accuser(p.id, t.statut, b, f);
  }
  return noter(b, r.issue);
}

/** Dire au serveur qu'une proposition est traitée. Idempotent des deux côtés. */
export async function accuser(
  id: string,
  statut: Traitee["statut"],
  b: Base = baseApp,
  f: typeof fetch = fetch,
): Promise<IssueBoite> {
  const r = await appeler(b, f, "POST", `/propositions/${encodeURIComponent(id)}`, { statut });
  // 404 : la boîte a été vidée, ou la proposition purgée — plus rien à dire.
  if (r.issue.sorte === "ok" || r.issue.sorte === "absente") {
    await b.transaction("rw", b.reglages, async () => {
      const t = (await lire<Record<string, Traitee>>(b, CLE_TRAITEES)) ?? {};
      if (t[id]) await poser(b, CLE_TRAITEES, { ...t, [id]: { ...t[id], accuse: true } });
    });
  }
  return r.issue;
}

/** Couper toutes les conversations connectées. La boîte garde son contenu. */
export async function deconnecterClaude(b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  return noter(b, (await appeler(b, f, "POST", "/deconnecter", {})).issue);
}

/**
 * Éteindre pour de bon : la boîte se vide sur le serveur (liste, cuisine,
 * propositions, connexions), puis l'interrupteur et les copies s'effacent ici. Si le serveur
 * ne répond pas, rien ne s'efface : on ne prétend pas avoir vidé.
 *
 * LES ENVOIS EN VOL ATTERRISSENT D'ABORD, et aucun ne part pendant : un stock
 * arrivé juste après remplirait la boîte qu'on vient de vider.
 */
export async function eteindreClaude(b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  extinctions += 1;
  try {
    await Promise.allSettled([...envoisEnVol.values()]);
    const r = await appeler(b, f, "DELETE", "", undefined, true);
    if (r.issue.sorte !== "ok") return await noter(b, r.issue);
    await b.reglages.bulkDelete([CLE_ACTIF, CLE_ENVOI, CLE_ENVOI_CUISINE, CLE_RELEVE, CLE_TRAITEES, CLE_DERNIERE]);
    return r.issue;
  } finally {
    extinctions -= 1;
  }
}

/* ─────────────────────────────────────────────────────── les gestes */

async function marquer(b: Base, id: string, statut: Traitee["statut"], maintenant: number): Promise<void> {
  const t = (await lire<Record<string, Traitee>>(b, CLE_TRAITEES)) ?? {};
  const gardees = Object.fromEntries(Object.entries(t).filter(([, v]) => maintenant - v.le < GARDE_MS));
  await poser(b, CLE_TRAITEES, { ...gardees, [id]: { statut, le: maintenant, accuse: false } satisfies Traitee }, maintenant);
}

/** Ce que l'app a résolu d'un article : l'id d'achat, le nom, combien. */
export interface ArticleResolu {
  ingredient: string;
  nom: string;
  unites: number;
}

/**
 * Accepter. `faire` écrit le geste ; il part dans la même transaction que la
 * marque. Rend `false` si la proposition était déjà traitée ici, ou si `faire`
 * a rendu `false` : rien n'était à écrire, la carte reste et dit pourquoi.
 */
async function traiter(
  b: Base,
  id: string,
  statut: Traitee["statut"],
  faire: () => Promise<unknown>,
  maintenant = Date.now(),
): Promise<boolean> {
  const fait = await b.transaction("rw", [b.reglages, b.evenements, b.stock, b.creneaux], async () => {
    const t = (await lire<Record<string, Traitee>>(b, CLE_TRAITEES)) ?? {};
    if (t[id]) return false;
    if ((await faire()) === false) return false;
    await marquer(b, id, statut, maintenant);
    return true;
  });
  return fait;
}

/**
 * Décider, puis le dire au serveur — SEULEMENT si c'est cette décision-ci qui
 * a été écrite. Deux onglets sur la même carte : le second ne fait rien, et
 * surtout n'envoie pas « refusée » pour une proposition que le premier vient
 * d'accepter. (Son accusé, s'il manque, repart à la relève suivante avec le
 * statut réellement écrit.)
 */
async function decider(
  b: Base,
  f: typeof fetch,
  id: string,
  statut: Traitee["statut"],
  faire: () => Promise<unknown>,
): Promise<boolean> {
  const fait = await traiter(b, id, statut, faire);
  if (fait) await accuser(id, statut, b, f);
  return fait;
}

/** « Ajouter » : les articles sur la liste, signés « Claude ». */
export const accepterALaListe = (id: string, articles: readonly ArticleResolu[], b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "acceptee", async () => {
    for (const a of articles) await ajouterALaListe(b, { ...a, par: "Claude" });
  });

/**
 * CE QUI A ÉTÉ DIT VAUT À L'HEURE OÙ C'ÉTAIT DIT. « Il reste six œufs » mardi
 * matin, accepté mercredi après l'omelette du soir : écrit à l'heure du doigt,
 * le constat effacerait l'omelette. L'événement prend donc la date de la phrase,
 * et son rang (`maj`) dans la journée. L'horloge du serveur ne fait jamais dater
 * du futur.
 */
async function dateDuDit(b: Base, ditLe: number, ecrire: (quand: Date) => Promise<number>): Promise<void> {
  const quand = Math.min(ditLe, Date.now());
  await b.evenements.update(await ecrire(new Date(quand)), { maj: quand });
}

/** « Noter » : des achats hors liste — le marché, la boulangerie — entrent au
 *  stock, comme un ticket. */
export const accepterAchats = (
  p: Pick<Proposition, "id" | "creeeLe">,
  lignes: readonly LigneEntree[],
  b: Base = baseApp,
  f: typeof fetch = fetch,
) => decider(b, f, p.id, "acceptee", () => dateDuDit(b, p.creeeLe, (quand) => journaliserEntree(b, [...lignes], quand, new Date())));

/** « Corriger » : ce qu'il reste, dans tout le garde-manger. Une observation,
 *  comme la correction à la main dans Stock. */
export const accepterStock = (
  p: Pick<Proposition, "id" | "creeeLe">,
  constats: readonly { ingredient: string; variete?: string | undefined; correction: Correction }[],
  b: Base = baseApp,
  f: typeof fetch = fetch,
) =>
  decider(b, f, p.id, "acceptee", async () => {
    if (!constats.length) return false;
    for (const { ingredient, variete, correction: c } of constats)
      await dateDuDit(b, p.creeeLe, (quand) =>
        c.sorte === "unites"
          ? corrigerLigne(b, ingredient, c.n, null, variete, quand)
          : observerReste(b, ingredient, c.reste, variete, quand),
      );
    return true;
  });

/**
 * « Plus de carottes » : le même geste que « Je n'en ai plus » (`jeNenAiPlus`),
 * pour chaque ingrédient. La ligne revient sur la liste par le calcul habituel
 * (plancher ou semaine) : rien n'est ajouté « à la main ».
 *
 * LES CARTES DÉJÀ LANCÉES L'OUBLIENT AUSSI. `DecisionCreneau.ici` fige ce que
 * « Ce soir » disait là (T207) ; dit de loin, « il n'y en a plus » vaut pour
 * tous les repas à venir, pas seulement pour la fiche ouverte.
 */
export const accepterPlusDe = (
  p: Pick<Proposition, "id" | "creeeLe">,
  ingredients: readonly string[],
  b: Base = baseApp,
  f: typeof fetch = fetch,
) =>
  decider(b, f, p.id, "acceptee", async () => {
    const partis = new Set(ingredients);
    if (!partis.size) return false;
    for (const i of partis) await dateDuDit(b, p.creeeLe, (quand) => jeNenAiPlus(b, i, null, quand));
    const aVenir = await b.creneaux.where("jour").aboveOrEqual(jourISO(new Date())).toArray();
    for (const d of aVenir)
      if (d.ici?.some((i) => partis.has(i)))
        await b.creneaux.put({ ...d, ici: d.ici.filter((i) => !partis.has(i)), maj: Date.now() });
    return true;
  });

/** « Pas ce midi » (T206) ; un plat posé là devient un repas sauté. */
export const accepterPasCeMidi = (
  id: string,
  catalogue: Catalogue,
  jour: string,
  b: Base = baseApp,
  f: typeof fetch = fetch,
  maintenant = new Date(),
) =>
  decider(b, f, id, "acceptee", async () => {
    if (await dejaCuisine(b, jour, "dejeuner")) return false;
    await sauterLeMidi(b, catalogue, jour, maintenant);
    return true;
  });

async function sauterLeMidi(b: Base, catalogue: Catalogue, jour: string, maintenant: Date): Promise<void> {
  await pasCeMidi(b, catalogue, jour);
  const jeu = creerJeu(catalogue, 7, maintenant);
  const i = indexDuCreneau(jeu, jour, "dejeuner");
  const avant = await b.creneaux.get(cleCreneau(jour, "dejeuner"));
  if (i < 0 || !joue(avant?.plat ?? null)) return;
  if (avant!.plat === RESTE_DE_LA_VEILLE) await rendreLeMidi(b, catalogue, veilleDe(jour));
  await poserLeCreneau(b, jeu, i, SAUTE);
}

const decalerJour = (jour: string, n: number): string => {
  const [a, m, j] = jour.split("-").map(Number);
  return jourISO(new Date(a!, m! - 1, j! + n));
};
const veilleDe = (jour: string): string => decalerJour(jour, -1);

/**
 * Le dîner de `jour` ne nourrit plus le midi du lendemain (T142) : ses parts
 * redescendent à la table. Déjà cuisiné, le reste est au frigo, et il y reste.
 */
async function rendreLeMidi(b: Base, catalogue: Catalogue, jour: string): Promise<void> {
  const d = await b.creneaux.get(cleCreneau(jour, "diner"));
  if (!d?.midi || (await dejaCuisine(b, jour, "diner"))) return;
  const { midi, ...reste } = d;
  const table = d.parts != null ? d.parts - midi : null;
  const parts = table != null && Math.abs(table - catalogue.foyer.parts) < 1e-9 ? null : table;
  await b.creneaux.put({ ...reste, parts, maj: Date.now() });
}

/**
 * « Mettre au menu » : chaque repas dit, dans l'ordre, sur la semaine LUE AU
 * DOIGT (T134). Un repas cuisiné entre-temps, ou un jour passé, ne s'écrit pas.
 *
 * UN DÎNER QUI CHANGE EMPORTE LE MIDI QU'IL NOURRISSAIT, et l'inverse : « le
 * reste de dahl » demain midi, sous un dîner devenu lasagnes, promettrait un
 * reste qui n'existera pas.
 */
export const accepterMenu = (
  id: string,
  catalogue: Catalogue,
  repas: readonly CaseProposee[],
  b: Base = baseApp,
  f: typeof fetch = fetch,
  maintenant = new Date(),
) =>
  decider(b, f, id, "acceptee", async () => {
    const jeu = creerJeu(catalogue, 7, maintenant);
    let ecrits = 0;
    const stock = repas.some((c) => c.pret) ? await b.stock.toArray() : [];
    for (const c of repas) {
      const i = indexDuCreneau(jeu, c.jour, c.repas);
      if (i < 0 || (await dejaCuisine(b, c.jour, c.repas))) continue;
      if (c.geste === "poser" && (!c.recette || !jeu.plats[c.recette])) continue;
      // UN PLAT PRÊT S'ÉCRIT SI LE LOT EST ENCORE LÀ, dans la base du doigt : la
      // carte l'a lu plus tôt, il a pu être mangé ou fini depuis.
      const lot = c.pret
        ? stock.find((l) => l.id != null && refDuLot(l.id) === c.pret && (!c.plat || nomDuType(l.type) === c.plat))
        : undefined;
      if (c.pret && !lot) continue;
      const vise = lot ? { ref: String(lot.id), type: lot.type } : null;
      ecrits += 1;
      const avant = await b.creneaux.get(cleCreneau(c.jour, c.repas));
      const table = (parts: number): number => parts + (avant?.plat === c.recette ? (avant?.midi ?? 0) : 0);
      // « Reste réchauffé » posé par le dîner de la veille (`de`) n'est pas le
      // même repas que ce lot-ci : il se remplace, comme un autre plat.
      if (c.geste === "poser" && avant?.plat === c.recette && !(vise && avant?.de)) {
        // Le même plat : seules les parts bougent, et le midi de demain tient.
        // Pour un plat prêt, c'est le lot qui change.
        if (vise) await b.creneaux.put({ ...avant!, lot: vise, maj: Date.now() });
        else if (c.parts) await reglerParts(b, jeu, i, table(c.parts));
        if (vise && c.repas === "dejeuner") await b.reglages.delete(clePasCeMidi(c.jour));
        continue;
      }
      if (c.repas === "diner" && avant?.midi) {
        const cleMidi = cleCreneau(decalerJour(c.jour, 1), "dejeuner");
        const lendemain = await b.creneaux.get(cleMidi);
        if (lendemain?.plat === RESTE_DE_LA_VEILLE && lendemain.de === avant.plat) await b.creneaux.delete(cleMidi);
        await rendreLeMidi(b, catalogue, c.jour);
      }
      if (c.repas === "dejeuner" && avant?.plat === RESTE_DE_LA_VEILLE) {
        await rendreLeMidi(b, catalogue, veilleDe(c.jour));
        // Déjà cuisiné, le dîner avait marqué son reste pour ce midi : on y mange
        // maintenant le lot nommé, l'autre redevient un reste du frigo.
        if (vise)
          for (const l of stock)
            if (l.midiLe === c.jour && l.id !== lot!.id) {
              const { midiLe: _m, midi: _p, ...libre } = l;
              await b.stock.put({ ...libre, maj: Date.now() });
            }
      }
      const midiSaute = c.repas === "dejeuner" && !!(await b.reglages.get(clePasCeMidi(c.jour)));
      if (c.geste === "retirer") {
        await oublier(b, jeu, i);
        if (midiSaute) await remettreLeMidi(b, catalogue, c.jour);
      } else if (c.geste === "dehors") {
        if (c.repas === "dejeuner") await pasCeMidi(b, catalogue, c.jour);
        await poserLeCreneau(b, jeu, i, SAUTE);
      } else {
        // Un midi où l'on cuisine n'est plus « dehors ». Rien à recompter : le
        // plat posé dit ce qu'on y mange, et se note quand il est cuisiné.
        if (midiSaute) await b.reglages.delete(clePasCeMidi(c.jour));
        await poserLeCreneau(b, jeu, i, c.recette!, undefined, vise);
        if (c.parts && !c.pret) await reglerParts(b, jeu, i, c.parts);
      }
    }
    return ecrits > 0;
  });

/** « Fini » : les lots sortent du dépôt, comme « Je n'en ai plus ». */
export const accepterRestesFinis = (id: string, lots: readonly number[], b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "acceptee", async () => {
    if (!lots.length) return false;
    await retirerLots(b, lots);
    return true;
  });

/**
 * « Noter la cuisson » : le même événement que la sortie de la recette.
 *
 * REVÉRIFIÉ DANS LA TRANSACTION. Une cuisson notée entre l'affichage et le
 * doigt retirerait deux fois les mêmes ingrédients.
 */
export const accepterCuisson = (
  id: string,
  cuisson: Cuisson,
  b: Base = baseApp,
  f: typeof fetch = fetch,
  maintenant = new Date(),
) =>
  decider(b, f, id, "acceptee", async () => {
    const { jour, repas, plat, horsCreneau } = cuisson;
    if (!horsCreneau && (await dejaCuisine(b, jour, repas))) return false;
    const jumelle = (await b.evenements.where("jour").equals(jour).toArray()).some(
      (e) => e.sorte === "cuisine" && !e.routine && e.plat === plat.id && e.repas === repas,
    );
    if (jumelle) return false;
    await journaliserCuisson(b, cuisson, maintenant);
    return true;
  });

/**
 * « Noter le repas » : une cuisson hors catalogue, comme « On mange ça ».
 * `denrees` peut être vide : le repas occupe son créneau sans rien débiter.
 *
 * Rend l'id de l'événement (pour le défaire) et ses prises, ou `null` quand le créneau est déjà
 * fait : la carte reste et ne débite pas une seconde fois.
 */
export async function accepterSansRecette(
  id: string,
  catalogue: Catalogue,
  denrees: Depannage,
  repas: { jour: string; repas: RepasId; parts: number },
  b: Base = baseApp,
  f: typeof fetch = fetch,
): Promise<{ id: number; prises: PriseSansRecette[] } | null> {
  let evt: number | null = null;
  await decider(b, f, id, "acceptee", async () => {
    evt = await mangerSansRecette(b, catalogue, denrees, repas, new Date());
    return evt == null ? false : undefined;
  });
  if (evt == null) return null;
  const e = (await b.evenements.get(evt)) as { prises?: PriseSansRecette[] } | undefined;
  return { id: evt, prises: e?.prises ?? [] };
}

/** « C'est noté » : le geste a été fait à la main, dans l'app. */
export const noterFait = (id: string, b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "acceptee", async () => undefined);

/** « Non ». */
export const refuser = (id: string, b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "refusee", async () => undefined);
