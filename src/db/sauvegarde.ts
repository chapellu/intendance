// La sauvegarde — toute la base dans un fichier, et retour.
//
// TOUT CE QUE L'APP SAIT VIT DANS CE TÉLÉPHONE : le journal de la cuisine, le
// stock, les relevés importés, le budget. Rien n'est sur le serveur (le dépôt
// est public, et les données du foyer n'y vont pas). Un téléphone perdu,
// remplacé ou réinitialisé emportait donc tout. Le fichier, lui, va où le
// foyer le range (Fichiers, iCloud, un ordinateur) — jamais dans git.
//
// LE MÊME FICHIER SERT À MESURER L'USAGE RÉEL. Le journal date chaque geste :
// combien par semaine, combien de corrections, combien de jours sans rien.
//
// LES ACQUISITIONS DÉCLARÉES (« On l'a », v7) Y SONT COMME LE RESTE : toute
// table de la base part dans le fichier. Une sauvegarde d'avant la v7 n'en a
// pas, et la restaurer laisse la table vide — rien de déclaré.
//
// Une seule chose n'en sort pas : la clé de l'appareil qui ouvre les
// références du magasin (`magasin|cle`). C'est un secret par appareil ; elle se
// recolle sur le nouveau téléphone. Une restauration garde celle qui est là.

import { CLE_CLE } from "./references";
import { base as baseApp, VERSION, type Base } from "./schema";

/** Le format du fichier. Il change quand la FORME du fichier change, pas quand
 *  le schéma de la base change (ça, c'est `schema`). */
export const FORMAT = 1;

/** Quand la dernière sauvegarde est partie de ce téléphone (ms). */
export const CLE_DERNIERE = "sauvegarde|derniere";

export interface Sauvegarde {
  app: "intendance";
  format: number;
  /** La version du schéma Dexie de la base qui l'a écrite. */
  schema: number;
  /** Quand elle a été faite, en ms. */
  le: number;
  tables: Record<string, unknown[]>;
}

export type Lecture = { sorte: "ok"; sauvegarde: Sauvegarde } | { sorte: "refus"; raison: string };

const exclue = (table: string, ligne: unknown): boolean =>
  table === "reglages" && (ligne as { cle?: unknown }).cle === CLE_CLE;

export async function exporterBase(b: Base = baseApp, maintenant = Date.now()): Promise<Sauvegarde> {
  const tables: Record<string, unknown[]> = {};
  await b.transaction("r", b.tables, async () => {
    for (const t of b.tables) tables[t.name] = (await t.toArray()).filter((l) => !exclue(t.name, l));
  });
  return { app: "intendance", format: FORMAT, schema: VERSION, le: maintenant, tables };
}

/** Lit un fichier de sauvegarde. Refuse plutôt que d'écrire à moitié. */
export function lireSauvegarde(texte: string, connues: readonly string[]): Lecture {
  let s: unknown;
  try {
    s = JSON.parse(texte);
  } catch {
    return { sorte: "refus", raison: "Ce fichier n’est pas une sauvegarde (illisible)." };
  }
  const o = s as Partial<Sauvegarde> | null;
  if (!o || typeof o !== "object" || o.app !== "intendance" || typeof o.tables !== "object" || o.tables === null)
    return { sorte: "refus", raison: "Ce fichier n’est pas une sauvegarde d’intendance." };
  if (o.format !== FORMAT) return { sorte: "refus", raison: `Format de sauvegarde inconnu (${String(o.format)}).` };
  if (typeof o.schema !== "number" || o.schema > VERSION)
    return { sorte: "refus", raison: "Sauvegarde faite par une version plus récente de l’app : mettez l’app à jour d’abord." };
  if (typeof o.le !== "number") return { sorte: "refus", raison: "Sauvegarde sans date." };
  for (const [nom, lignes] of Object.entries(o.tables)) {
    if (!connues.includes(nom)) return { sorte: "refus", raison: `Table inconnue dans la sauvegarde : ${nom}.` };
    if (!Array.isArray(lignes)) return { sorte: "refus", raison: `Table illisible dans la sauvegarde : ${nom}.` };
  }
  return { sorte: "ok", sauvegarde: o as Sauvegarde };
}

/** Ce qu'une sauvegarde contient, en mots — pour confirmer avant d'écraser. */
export function resumer(s: Pick<Sauvegarde, "tables">): string[] {
  const n = (t: string) => s.tables[t]?.length ?? 0;
  const lignes: [number, string, string][] = [
    [n("evenements"), "geste du journal", "gestes du journal"],
    [n("stock"), "lot au stock", "lots au stock"],
    [n("creneaux"), "plat prévu", "plats prévus"],
    [n("operations"), "opération bancaire", "opérations bancaires"],
    [n("echeances") + n("enveloppes"), "ligne de budget", "lignes de budget"],
    [n("acquisitions"), "outil ou savoir-faire déclaré", "outils ou savoir-faire déclarés"],
  ];
  return lignes.filter(([k]) => k > 0).map(([k, un, plusieurs]) => `${k} ${k > 1 ? plusieurs : un}`);
}

/**
 * Remplace TOUTE la base par la sauvegarde, d'un bloc : une transaction, donc
 * tout ou rien. La clé de l'appareil, elle, reste celle de ce téléphone.
 */
export async function restaurer(s: Sauvegarde, b: Base = baseApp): Promise<void> {
  await b.transaction("rw", b.tables, async () => {
    const cle = await b.reglages.get(CLE_CLE);
    for (const t of b.tables) {
      await t.clear();
      const lignes = (s.tables[t.name] ?? []).filter((l) => !exclue(t.name, l));
      if (lignes.length) await t.bulkPut(lignes as never[]);
    }
    if (cle) await b.reglages.put(cle);
    await b.reglages.put({ cle: CLE_DERNIERE, valeur: s.le, maj: Date.now() });
  });
}

/** `intendance-2026-12-19.json`, au jour local. */
export function nomDuFichier(le: number): string {
  const d = new Date(le);
  const p = (x: number) => String(x).padStart(2, "0");
  return `intendance-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
}

export async function noterSauvegarde(le: number, b: Base = baseApp): Promise<void> {
  await b.reglages.put({ cle: CLE_DERNIERE, valeur: le, maj: Date.now() });
}

/**
 * Demande au navigateur de ne pas évincer la base quand l'espace manque.
 * Sans elle, IndexedDB est « au mieux » : le navigateur peut la vider. Rien à
 * faire si la réponse est non — la sauvegarde reste le filet.
 */
export async function demanderLaPersistance(nav: Pick<Navigator, "storage"> | undefined = globalThis.navigator): Promise<boolean> {
  try {
    if (!nav?.storage?.persist) return false;
    if (await nav.storage.persisted?.()) return true;
    return await nav.storage.persist();
  } catch {
    return false;
  }
}
