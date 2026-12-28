// Ce que « Ce qu'on sait faire » montre, et ce qu'un doigt y déclare.
//
// DEUX PARTIES, ET RIEN QUI SE COMPTE. « On a, on sait faire » nomme ; « Pas
// encore » dit ce que chaque nœud ouvrirait. Aucun total, aucun pourcentage,
// aucun niveau : un outil de plus n'est pas un point de plus, c'est des
// recettes qui se rendent faisables.
//
// UN GESTE D'ACQUISITION PAR LIGNE « PAS ENCORE » : « On l'a » pour un outil,
// « On sait faire » pour un savoir-faire. Il est inactif tant qu'un prérequis
// manque, et la raison s'écrit à côté (`raison`). Ce qui s'enregistre est la
// déclaration (`db/acquisitions.ts`) ; tout le reste se recalcule
// (`model/acquisitions.ts`), donc le catalogue reçu ici la porte déjà.
//
// UN NŒUD QUI N'OUVRE RIEN N'EST PAS MONTRÉ — SAUF S'IL VIENT D'ABORD. L'écran
// ne propose rien qui ne serve pas. Un nœud dont un prérequis manque est jugé
// comme si ses prérequis étaient acquis — c'est ce qu'il ouvrirait « après » —
// et dit d'abord ce qui manque (`ceQuOuvre` ne rend alors que ce « d'abord »).
// Les bocaux n'ouvrent rien à eux seuls, mais sans eux la lacto-fermentation
// ne se déclare jamais : un prérequis d'une ligne montrée l'est aussi.

import { jourISO } from "../db";
import type { Jeu } from "../model/jeu";
import { ceQuOuvre, type Ouverture } from "../model/noeuds";
import type { Catalogue, GenreNoeud, Noeud } from "../model/types";
import type { CleCreneau } from "../nav/routes";
import { creneauDeLecture } from "./repertoire.vue";

export interface LignePasEncore {
  id: string;
  titre: string;
  /** Le genre en clair : « un outil » / « un savoir-faire ». */
  genre: string;
  /** Ce que le nœud ouvre, en une phrase. */
  ouvre: string;
  /** « environ 20–30 € », ou `null` quand c'est gratuit. */
  cout: string | null;
  recettes: { id: string; titre: string }[];
  conservations: string[];
  /** « d'abord : … », ou `null`. */
  dAbord: string | null;
  /** « à quoi on reconnaît qu'on sait faire » : pour un savoir-faire seulement. */
  acte: string | null;
  /** Le geste d'acquisition : « On l’a » ou « On sait faire ». */
  geste: string;
  /** Pourquoi le geste est inactif (« D’abord : Bocaux… »), ou `null`. */
  raison: string | null;
  /** Ce que l'écran dit juste après le geste, en une ligne. */
  apresGeste: string;
}

export interface LigneAcquise {
  id: string;
  titre: string;
  /** Déclarée depuis l'app : « On ne l'a plus » la rend. Ce qui vient du
   *  catalogue ne se rend pas d'ici. */
  rendable: boolean;
  /** Ce que rendre emporte : elle, et ce qui a été déclaré par-dessus. */
  emporte: string[];
}

export interface VueSavoirFaire {
  /** Les outils d'abord — ceux du foyer, nœud ou pas —, puis les savoir-faire. */
  acquis: LigneAcquise[];
  pasEncore: LignePasEncore[];
}

export const gesteDAcquisition = (g: GenreNoeud): string => (g === "outil" ? "On l’a" : "On sait faire");
export const GESTE_RENDRE = "On ne l’a plus";

export const genreEnClair = (g: GenreNoeud): string => (g === "outil" ? "un outil" : "un savoir-faire");

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** « ouvre 4 recettes, garde au congélateur ». */
export function phraseOuvre(recettes: number, conservations: string[]): string {
  const morceaux: string[] = [];
  if (recettes) morceaux.push(`ouvre ${pluriel(recettes, "recette")}`);
  if (conservations.length) morceaux.push(`garde ${conservations.join(", ")}`);
  return morceaux.join(", ");
}

/** « environ 20–30 € » (« environ 20 € » si la fourchette est un point). */
export function phraseCout(cout: Noeud["cout"]): string | null {
  if (!cout) return null;
  const { min, max } = cout;
  return min === max ? `environ ${min} €` : `environ ${min}–${max} €`;
}

/** « 4 recettes de plus, dont A, B ». Deux titres au plus : une ligne. */
export function phraseOuverte(
  recettes: readonly { titre: string }[],
  conservations: readonly string[],
  permet: readonly string[],
): string {
  const morceaux: string[] = [];
  const n = recettes.length;
  const titres = recettes.slice(0, 2).map((r) => r.titre).join(", ");
  if (n) morceaux.push(n > 2 ? `${n} recettes de plus, dont ${titres}` : `${pluriel(n, "recette")} de plus : ${titres}`);
  if (conservations.length) morceaux.push(`se garde aussi ${conservations.join(", ")}`);
  if (permet.length) morceaux.push(`se déclare maintenant : ${permet.join(", ")}`);
  return morceaux.length ? majuscule(morceaux.join(" ; ")) : "Rien de plus ne s’ouvre pour l’instant.";
}

export function vueSavoirFaire(catalogue: Catalogue): VueSavoirFaire {
  const acquis = new Set(catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id));
  const ouvrants: LignePasEncore[] = [];
  const prealables: Noeud[] = [];
  const vus = new Set<string>();
  const ici = new Map(catalogue.noeuds.filter((n) => !acquis.has(n.id)).map((n) => [n.id, ceQuOuvre(n, catalogue, acquis)]));

  const ligne = (n: Noeud, ouvre: string, recettes: Ouverture["recettes"], conservations: string[]): LignePasEncore => {
    const o = ici.get(n.id)!;
    // CE QUE LE GESTE OUVRE, LUI : maintenant, pas « après ». Et les nœuds dont
    // il était le seul prérequis manquant, qui deviennent déclarables.
    const permet = catalogue.noeuds
      .filter((x) => ici.get(x.id)?.dAbord.length === 1 && ici.get(x.id)!.dAbord[0]!.id === n.id)
      .map((x) => x.titre);
    return {
      id: n.id,
      titre: n.titre,
      genre: genreEnClair(n.genre),
      ouvre,
      cout: phraseCout(n.cout),
      recettes,
      conservations,
      dAbord: o.dit,
      acte: n.genre === "savoir-faire" ? n.acte : null,
      geste: gesteDAcquisition(n.genre),
      raison: o.dit ? `${majuscule(o.dit)}.` : null,
      apresGeste: phraseOuverte(o.recettes, o.conservations.map((c) => c.label), permet),
    };
  };

  for (const n of catalogue.noeuds) {
    const o = ici.get(n.id);
    if (!o) continue;
    const apres = o.dAbord.length ? ceQuOuvre(n, catalogue, new Set([...acquis, ...o.dAbord.map((p) => p.id)])) : o;
    if (!apres.recettes.length && !apres.conservations.length) continue;
    const conservations = apres.conservations.map((c) => c.label);
    ouvrants.push(ligne(n, phraseOuvre(apres.recettes.length, conservations), apres.recettes, conservations));
    vus.add(n.id);
    for (const p of o.dAbord) if (!prealables.includes(p)) prealables.push(p);
  }
  // LES PRÉALABLES, APRÈS CE QUI OUVRE : on lit d'abord ce qu'on gagnerait.
  const suite = catalogue.noeuds
    .filter((n) => !vus.has(n.id) && prealables.includes(n))
    .map((n) => {
      const pour = ouvrants.filter((l) => ici.get(l.id)!.dAbord.some((p) => p.id === n.id)).map((l) => l.titre);
      return ligne(n, `sert d’abord à : ${pour.join(", ")}`, [], []);
    });
  return { acquis: ceQuOnA(catalogue, acquis), pasEncore: [...ouvrants, ...suite] };
}

const majuscule = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/** Les nœuds déclarés qui tiennent sur `id`, lui compris : ce que « On ne l'a
 *  plus » doit emporter pour ne pas laisser un savoir-faire sans son outil. */
function emportes(catalogue: Catalogue, id: string): string[] {
  const par = new Map(catalogue.noeuds.map((n) => [n.id, n]));
  const tient = (n: Noeud, vu = new Set<string>()): boolean =>
    n.prerequis.some((p) => {
      if (p === id) return true;
      if (vu.has(p)) return false;
      vu.add(p);
      const pre = par.get(p);
      return !!pre && tient(pre, vu);
    });
  return [id, ...catalogue.noeuds.filter((n) => n.declareLe && n.id !== id && tient(n)).map((n) => n.id)];
}

/**
 * « On a, on sait faire » : ce que le foyer possède, puis ce qu'il sait faire.
 *
 * LES OUTILS DU FOYER EN SONT, PAS SEULEMENT LES NŒUDS. La cocotte et le
 * congélateur n'ont pas de nœud — rien ne s'acquiert, ils sont là —, mais c'est
 * précisément ce que le foyer possède. Un équipement qui porte l'id d'un nœud
 * (le gaufrier) est dit une fois, sous le titre du nœud, et seulement si le
 * nœud est acquis : c'est le nœud qui fait foi.
 */
function ceQuOnA(catalogue: Catalogue, acquis: ReadonlySet<string>): LigneAcquise[] {
  const noeuds = new Map(catalogue.noeuds.map((n) => [n.id, n]));
  const dits = new Set<string>();
  const lignes: LigneAcquise[] = [];
  const dire = (id: string, titre: string) => {
    if (dits.has(id)) return;
    dits.add(id);
    const n = noeuds.get(id);
    const rendable = !!n?.declareLe;
    lignes.push({ id, titre, rendable, emporte: rendable ? emportes(catalogue, id) : [] });
  };
  for (const o of Object.values(catalogue.foyer?.outils ?? {})) {
    if (!o.id || !o.label) continue;
    const n = noeuds.get(o.id);
    if (n) {
      if (acquis.has(n.id)) dire(n.id, n.titre);
    } else dire(o.id, majuscule(o.label));
  }
  for (const n of catalogue.noeuds) if (n.genre === "outil" && acquis.has(n.id)) dire(n.id, n.titre);
  for (const n of catalogue.noeuds) if (n.genre === "savoir-faire" && acquis.has(n.id)) dire(n.id, n.titre);
  return lignes;
}

/**
 * Le créneau par lequel ouvrir la fiche d'une recette ouverte.
 *
 * CHAQUE RECETTE MÈNE À SA FICHE, SANS EXCEPTION. `creneauDeLecture` vise un
 * créneau qui ne la porte pas, pour la lire sans ouvrir de guide ; il rend
 * `null` quand tous les créneaux la portent déjà. Le répertoire se tait alors ;
 * ici, une recette nommée sans lien serait une promesse qu'on ne tient pas. Le
 * créneau qui la porte ouvre la même fiche, celle du plat qu'on y a posé.
 * `null` seulement pour une fenêtre sans aucun créneau : il n'y a pas de fiche.
 */
export function creneauDeLaFiche(jeu: Jeu, platId: string): CleCreneau | null {
  const lecture = creneauDeLecture(jeu, platId);
  if (lecture) return lecture;
  const c = jeu.creneaux.find((_, i) => jeu.choix[i] === platId) ?? jeu.creneaux[0];
  return c ? { jour: jourISO(jeu.jours[c.jour]!.date), repas: c.repas } : null;
}
