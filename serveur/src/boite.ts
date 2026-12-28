// LA BOÎTE — l'état du serveur, un fichier JSON de quelques kilo-octets.
//
// UNE FILE, PAS SEULEMENT UN RENOMMAGE (revue Codex, CONCEPTION). Le renommage
// rend l'écriture atomique, il ne la rend pas sans perte : deux propositions
// déposées à la même seconde liraient le même état et la seconde effacerait la
// première. Toutes les mutations passent donc par `muter`, une à la fois ;
// chacune travaille sur une copie, l'écrit (temporaire, fsync, renommage, fsync
// du dossier) et ne la rend visible qu'une fois sur le disque. Une écriture
// ratée laisse l'état d'avant et remonte l'erreur à l'appelant.

import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { open, readFile, rename } from "node:fs/promises";
import { join } from "node:path";
import type { OAuthClientInformationFull } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { CuisineRecue } from "./cuisine.js";

export const JOUR_MS = 86_400_000;

/** Une ligne de la liste, telle que l'app la calcule. */
export type LigneDeListe = { id?: string; nom: string; quantite?: string; rayon?: string };

export type Liste = {
  /** L'empreinte du contenu, posée par l'app : deux envois égaux n'écrivent rien. */
  version: string;
  envoyeeLe: number;
  /** Le jour de courses que la liste prépare, s'il y en a un. */
  jour?: string;
  /** Le texte « Copier pour Carrefour ». */
  texte: string;
  lignes: LigneDeListe[];
};

export type Article = { nom: string; quantite?: number; unite?: string; ingredient?: string };
/** Une denrée d'un repas sans recette ; la quantité à part, seulement si elle a été dite. */
export type DenreeDite = Omit<Article, "ingredient">;
export type Remplacement = { de: string; par: string };
export type Repas = "petit-dejeuner" | "dejeuner" | "gouter" | "diner";
/** Ce que le foyer dit du reste d'un plat : où il va, ou qu'il n'y en a pas. */
export type Reste = "frigo" | "congelo" | "rien";
/** « Il reste 3 œufs » : ce qu'on a vu dans le placard, pas ce qu'on en a pris. */
export type Constat = { nom: string; quantite: number; unite?: string; ingredient?: string };
export type CaseDuMenu = {
  jour: string;
  repas: "dejeuner" | "diner";
  geste: "poser" | "retirer" | "dehors";
  recette?: string;
  /** Un plat déjà prêt : la ref donnée par `lire_le_stock`. */
  pret?: string;
  plat?: string;
  parts?: number;
};

export type Contenu =
  | { type: "a-la-liste"; articles: Article[] }
  | {
      type: "cuisson";
      plat: string;
      recette?: string;
      parts?: number;
      repas?: Repas;
      jour: string;
      remplacements?: Remplacement[];
      /** Hors catalogue : les denrées que le foyer a nommées. Exclusif avec `recette`.
       *  Une proposition déposée avant les quantités ne porte que des noms. */
      avec?: (DenreeDite | string)[];
      reste?: Reste;
      note?: string;
    }
  | { type: "pas-ce-midi"; jour: string }
  | { type: "plus-de"; ingredients: { nom: string; ingredient?: string }[] }
  | { type: "achats"; articles: Article[]; ou?: string }
  | { type: "stock"; constats: Constat[] }
  | { type: "menu"; repas: CaseDuMenu[] }
  | { type: "restes-finis"; restes: { ref: string; nom: string }[] };

export type Statut = "en-attente" | "acceptee" | "refusee" | "annulee";

export type Proposition = Contenu & {
  id: string;
  creeeLe: number;
  /** Le nom de la connexion qui l'a déposée (le `client_name` OAuth). */
  par: string;
  /** La phrase entendue, telle que Claude la rapporte. */
  dit?: string;
  statut: Statut;
  traiteeLe?: number;
};

export type Client = OAuthClientInformationFull & { creeLe: number; vuLe: number };

export type Jeton = {
  genre: "acces" | "rafraichissement";
  clientId: string;
  scopes: string[];
  resource: string;
  /** L'appareil dont la clé a ouvert la connexion, et l'empreinte de cette clé. */
  appareil: string;
  empreinte: string;
  expire: number;
  /** Une lignée : le code d'autorisation et tous les rafraîchissements qui en descendent. */
  famille: string;
  /** Un rafraîchissement déjà échangé : le présenter de nouveau révoque la lignée. */
  remplaceLe?: number;
};

export type Etat = {
  version: 1;
  liste: Liste | null;
  /** Le stock, le menu et les plats faisables, tels que l'app les a comptés (T228). */
  cuisine: CuisineRecue | null;
  propositions: Proposition[];
  clients: Record<string, Client>;
  /** Indexés par l'empreinte SHA-256 du jeton : le jeton lui-même n'est jamais écrit. */
  jetons: Record<string, Jeton>;
};

export const DUREES = {
  liste: 30 * JOUR_MS,
  cuisine: 30 * JOUR_MS,
  traitee: 7 * JOUR_MS,
  enAttente: 30 * JOUR_MS,
} as const;

const vide = (): Etat => ({ version: 1, liste: null, cuisine: null, propositions: [], clients: {}, jetons: {} });

export const nouvelId = (prefixe: string, octets = 9): string => prefixe + randomBytes(octets).toString("base64url");

/** Ce qui a fait son temps : la liste et la cuisine oubliées, les lettres traitées, les jetons échus. */
export function purger(e: Etat, maintenant: number): void {
  if (e.liste && maintenant - e.liste.envoyeeLe > DUREES.liste) e.liste = null;
  if (e.cuisine && maintenant - e.cuisine.envoyeeLe > DUREES.cuisine) e.cuisine = null;
  e.propositions = e.propositions.filter((p) =>
    p.statut === "en-attente"
      ? maintenant - p.creeeLe <= DUREES.enAttente
      : maintenant - (p.traiteeLe ?? p.creeeLe) <= DUREES.traitee,
  );
  for (const [h, j] of Object.entries(e.jetons)) if (j.expire <= maintenant) delete e.jetons[h];
}

export class Boite {
  private file: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly fichier: string,
    private etat: Etat,
    readonly maintenant: () => number,
  ) {}

  static async ouvrir(dossier: string, maintenant: () => number = Date.now): Promise<Boite> {
    mkdirSync(dossier, { recursive: true });
    const fichier = join(dossier, "boite.json");
    let etat = vide();
    try {
      const lu = JSON.parse(await readFile(fichier, "utf8")) as Etat;
      if (lu?.version === 1) etat = { ...vide(), ...lu };
    } catch (err) {
      // Pas de fichier : une boîte neuve. Un fichier illisible, en revanche, ne
      // s'écrase pas en silence — on refuse de démarrer, Velero a la veille.
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
    purger(etat, maintenant());
    return new Boite(fichier, etat, maintenant);
  }

  /** L'état tel qu'il est sur le disque. À lire, pas à modifier. */
  get lu(): Readonly<Etat> {
    return this.etat;
  }

  /** Une mutation, une à la fois, écrite avant d'être visible. */
  muter<T>(fn: (e: Etat, maintenant: number) => T): Promise<T> {
    const suite = this.file.then(async () => {
      const copie = structuredClone(this.etat);
      const maintenant = this.maintenant();
      purger(copie, maintenant);
      const r = fn(copie, maintenant);
      await this.ecrire(copie);
      this.etat = copie;
      return r;
    });
    // La file continue après une erreur ; l'erreur, elle, va à l'appelant.
    this.file = suite.catch(() => undefined);
    return suite;
  }

  private async ecrire(e: Etat): Promise<void> {
    const temporaire = `${this.fichier}.${process.pid}.tmp`;
    const f = await open(temporaire, "w", 0o600);
    try {
      await f.writeFile(JSON.stringify(e));
      await f.sync();
    } finally {
      await f.close();
    }
    await rename(temporaire, this.fichier);
    const d = await open(join(this.fichier, ".."), "r");
    try {
      await d.sync();
    } finally {
      await d.close();
    }
  }
}
