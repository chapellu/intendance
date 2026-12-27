// Ce que « Ce qu'on sait faire » montre — lecture seule.
//
// DEUX PARTIES, ET RIEN QUI SE COMPTE. « On a, on sait faire » nomme ; « Pas
// encore » dit ce que chaque nœud ouvrirait. Aucun total, aucun pourcentage,
// aucun niveau : un outil de plus n'est pas un point de plus, c'est des
// recettes qui se rendent faisables.
//
// UN NŒUD QUI N'OUVRE RIEN N'EST PAS MONTRÉ. L'écran ne propose rien qui ne
// serve pas. Améliorer sert : un savoir-faire qui remplace un ingrédient acheté
// (le bouillon maison, le cube) ouvre aucune recette mais en rend meilleures, et
// le dit — sans quoi il ne figurerait nulle part. Un nœud dont un prérequis manque est jugé comme si ses prérequis
// étaient acquis — c'est ce qu'il ouvrirait « après » — et dit d'abord ce qui
// manque (`ceQuOuvre` ne rend alors que ce « d'abord »).

import { jourISO } from "../db";
import type { Jeu } from "../model/jeu";
import { ceQuOuvre, recettesAmeliorees } from "../model/noeuds";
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
  /** Les recettes qu'il rend meilleures sans les ouvrir (cf. `Noeud.remplace`). */
  ameliore: { id: string; titre: string }[];
  conservations: string[];
  /** « d'abord : … », ou `null`. */
  dAbord: string | null;
  /** « à quoi on reconnaît qu'on sait faire » : pour un savoir-faire seulement. */
  acte: string | null;
}

export interface VueSavoirFaire {
  /** Les outils d'abord — ceux du foyer, nœud ou pas —, puis les savoir-faire. */
  acquis: string[];
  pasEncore: LignePasEncore[];
}

export const genreEnClair = (g: GenreNoeud): string => (g === "outil" ? "un outil" : "un savoir-faire");

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** « ouvre 4 recettes, garde au congélateur, rend meilleures 7 recettes ». */
export function phraseOuvre(recettes: number, conservations: string[], ameliore = 0): string {
  const morceaux: string[] = [];
  if (recettes) morceaux.push(`ouvre ${pluriel(recettes, "recette")}`);
  if (conservations.length) morceaux.push(`garde ${conservations.join(", ")}`);
  if (ameliore) morceaux.push(phraseAmeliore(ameliore));
  return morceaux.join(", ");
}

/** « rend meilleure 1 recette » / « rend meilleures 7 recettes » : l'accord suit. */
export function phraseAmeliore(n: number): string {
  return `rend meilleure${n > 1 ? "s" : ""} ${pluriel(n, "recette")}`;
}

/**
 * Le poids d'un nœud dans le classement du prochain pas.
 *
 * UNE RECETTE OUVERTE VAUT PLUS QU'UNE RECETTE AMÉLIORÉE : l'une passe de
 * « impossible » à « faisable », l'autre de « bien » à « mieux ». Une recette
 * améliorée compte donc le quart d'une recette ouverte — quatre pour une —, de
 * sorte qu'un savoir-faire qui en améliore sept ne passe pas devant un outil qui
 * en ouvre trois.
 */
export const POIDS_AMELIORE = 0.25;
export const poidsDuPas = (recettes: number, conservations: number, ameliore: number): number =>
  recettes + conservations + ameliore * POIDS_AMELIORE;

/** « environ 20–30 € » (« environ 20 € » si la fourchette est un point). */
export function phraseCout(cout: Noeud["cout"]): string | null {
  if (!cout) return null;
  const { min, max } = cout;
  return min === max ? `environ ${min} €` : `environ ${min}–${max} €`;
}

export function vueSavoirFaire(catalogue: Catalogue): VueSavoirFaire {
  const acquis = new Set(catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id));
  const pasEncore: LignePasEncore[] = [];
  for (const n of catalogue.noeuds) {
    if (acquis.has(n.id)) continue;
    const ici = ceQuOuvre(n, catalogue, acquis);
    const apres = ici.dAbord.length
      ? ceQuOuvre(n, catalogue, new Set([...acquis, ...ici.dAbord.map((p) => p.id)]))
      : ici;
    if (!apres.recettes.length && !apres.conservations.length && !apres.ameliore.length) continue;
    const conservations = apres.conservations.map((c) => c.label);
    pasEncore.push({
      id: n.id,
      titre: n.titre,
      genre: genreEnClair(n.genre),
      ouvre: phraseOuvre(apres.recettes.length, conservations, apres.ameliore.length),
      cout: phraseCout(n.cout),
      recettes: apres.recettes,
      ameliore: apres.ameliore,
      conservations,
      dAbord: ici.dit,
      acte: n.genre === "savoir-faire" ? n.acte : null,
    });
  }
  // Le plus utile d'abord ; à poids égal, l'ordre du catalogue (le tri est stable).
  const poids = (l: LignePasEncore) => poidsDuPas(l.recettes.length, l.conservations.length, l.ameliore.length);
  pasEncore.sort((a, b) => poids(b) - poids(a));
  return { acquis: ceQuOnA(catalogue, acquis), pasEncore };
}

const majuscule = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * « On a, on sait faire » : ce que le foyer possède, puis ce qu'il sait faire.
 *
 * LES OUTILS DU FOYER EN SONT, PAS SEULEMENT LES NŒUDS. La cocotte et le
 * congélateur n'ont pas de nœud — rien ne s'acquiert, ils sont là —, mais c'est
 * précisément ce que le foyer possède. Un équipement qui porte l'id d'un nœud
 * (le gaufrier) est dit une fois, sous le titre du nœud, et seulement si le
 * nœud est acquis : c'est le nœud qui fait foi.
 */
function ceQuOnA(catalogue: Catalogue, acquis: ReadonlySet<string>): string[] {
  const noeuds = new Map(catalogue.noeuds.map((n) => [n.id, n]));
  const dits = new Set<string>();
  const titres: string[] = [];
  const dire = (id: string, titre: string) => {
    if (dits.has(id)) return;
    dits.add(id);
    titres.push(titre);
  };
  for (const o of Object.values(catalogue.foyer?.outils ?? {})) {
    if (!o.id || !o.label) continue;
    const n = noeuds.get(o.id);
    if (n) {
      if (acquis.has(n.id)) dire(n.id, n.titre);
    } else dire(o.id, majuscule(o.label));
  }
  for (const n of catalogue.noeuds) if (n.genre === "outil" && acquis.has(n.id)) dire(n.id, n.titre);
  for (const n of catalogue.noeuds) {
    if (n.genre !== "savoir-faire" || !acquis.has(n.id)) continue;
    // Un savoir-faire acquis dit aussi ce qu'il améliore, pas seulement ce qu'il ouvre.
    const mieux = recettesAmeliorees(n, catalogue).length;
    dire(n.id, mieux ? `${n.titre} — ${phraseAmeliore(mieux)}` : n.titre);
  }
  return titres;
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
