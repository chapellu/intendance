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
import { lirePropositions, type ListeEnvoyee, type Proposition } from "../model/boite";
import type { LigneEntree } from "../model/journal";
import { ajouterALaListe } from "./aAcheter";
import { journaliserEntree } from "./journal";
import { CLE_CLE, ENTETE } from "./references";
import { base as baseApp, type Base } from "./schema";

export const URL_BOITE = "/api/boite";
export const CLE_ACTIF = "claude|actif";
export const CLE_ENVOI = "claude|envoi";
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
  const [actif, cle, envoi, releve, derniere, traitees] = await Promise.all([
    lire<boolean>(b, CLE_ACTIF),
    lire<string>(b, CLE_CLE),
    lire<Envoi>(b, CLE_ENVOI),
    lire<Releve>(b, CLE_RELEVE),
    lire<IssueBoite>(b, CLE_DERNIERE),
    lire<Record<string, Traitee>>(b, CLE_TRAITEES),
  ]);
  const t = traitees ?? {};
  return {
    actif: actif === true,
    aUneCle: typeof cle === "string" && !!cle,
    envoi,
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
 * Envoyer la liste — à l'ouverture, au retour au premier plan, quand elle
 * change. La même version n'est jamais renvoyée : le serveur la garde déjà.
 */
export function envoyerLaListe(liste: ListeEnvoyee, b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  // Le minuteur et le retour au premier plan peuvent tomber ensemble : le
  // même envoi en vol ne repart pas. (Entre deux onglets, le serveur répond
  // « inchangée » à la même version : rien ne s'écrit deux fois.)
  const enVol = envoisEnVol.get(liste.version);
  if (enVol) return enVol;
  const p = (async () => {
    const avant = await lire<Envoi>(b, CLE_ENVOI);
    if (avant?.version === liste.version) return { sorte: "inchangee" } as const;
    const r = await appeler(b, f, "PUT", "/liste", liste);
    if (r.issue.sorte === "ok") await poser(b, CLE_ENVOI, { version: liste.version, le: r.issue.le } satisfies Envoi);
    return noter(b, r.issue);
  })().finally(() => envoisEnVol.delete(liste.version));
  envoisEnVol.set(liste.version, p);
  return p;
}
const envoisEnVol = new Map<string, Promise<IssueBoite>>();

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
 * Éteindre pour de bon : la boîte se vide sur le serveur (liste, propositions,
 * connexions), puis l'interrupteur et les copies s'effacent ici. Si le serveur
 * ne répond pas, rien ne s'efface : on ne prétend pas avoir vidé.
 */
export async function eteindreClaude(b: Base = baseApp, f: typeof fetch = fetch): Promise<IssueBoite> {
  const r = await appeler(b, f, "DELETE", "", undefined, true);
  if (r.issue.sorte !== "ok") return noter(b, r.issue);
  await b.reglages.bulkDelete([CLE_ACTIF, CLE_ENVOI, CLE_RELEVE, CLE_TRAITEES, CLE_DERNIERE]);
  return r.issue;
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
 * marque. Rend `false` si la proposition était déjà traitée ici.
 */
async function traiter(
  b: Base,
  id: string,
  statut: Traitee["statut"],
  faire: () => Promise<unknown>,
  maintenant = Date.now(),
): Promise<boolean> {
  const fait = await b.transaction("rw", b.reglages, b.evenements, async () => {
    const t = (await lire<Record<string, Traitee>>(b, CLE_TRAITEES)) ?? {};
    if (t[id]) return false;
    await faire();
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

/** « Noter » : des achats hors liste — le marché, la boulangerie — entrent au
 *  stock, comme un ticket. */
export const accepterAchats = (id: string, articles: readonly ArticleResolu[], b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "acceptee", () =>
    journaliserEntree(
      b,
      articles.map(
        (a): LigneEntree => ({ ingredient: a.ingredient, unites: a.unites, parUnite: null, zone: null, etat: "sec" }),
      ),
    ),
  );

/** « C'est noté » : le geste a été fait à la main, dans l'app. */
export const noterFait = (id: string, b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "acceptee", async () => undefined);

/** « Non ». */
export const refuser = (id: string, b: Base = baseApp, f: typeof fetch = fetch) =>
  decider(b, f, id, "refusee", async () => undefined);
