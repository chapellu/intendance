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
// ne propose rien qui ne serve pas. Améliorer sert : un savoir-faire qui remplace
// un ingrédient acheté (le bouillon maison, le cube) n'ouvre aucune recette mais en
// rend meilleures, et le dit. Un nœud dont un prérequis manque est jugé
// comme si ses prérequis étaient acquis — c'est ce qu'il ouvrirait « après » —
// et dit d'abord ce qui manque (`ceQuOuvre` ne rend alors que ce « d'abord »).
// Les bocaux n'ouvrent rien à eux seuls, mais sans eux la lacto-fermentation
// ne se déclare jamais : un prérequis d'une ligne montrée l'est aussi.
//
// AUCUNE PHRASE NE PROMET CE QUE L'APP NE FAIT PAS. Une recette ouverte ou rendue
// meilleure se voit ailleurs, et se dit. Une façon de conserver ne change rien
// ailleurs : la ligne dit à quoi elle sert (« pour conserver séché »), et le geste
// répond « noté », sans annoncer d'effet.
//
// RIEN NE BOUGE SOUS LE DOIGT (`enPlace`). La ligne touchée partait dans l'autre
// section, le bouton suivant glissait dessous, et un double toucher déclarait
// deux outils. Les lignes gardent donc la place qu'elles avaient en arrivant,
// jusqu'à ce qu'on quitte l'écran.

import { jourISO } from "../db";
import type { Jeu } from "../model/jeu";
import { ceQuOuvre, recettesAmeliorees, type Ouverture } from "../model/noeuds";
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
  /** « d'abord : … », ou `null`. */
  dAbord: string | null;
  /** « à quoi on reconnaît qu'on sait faire » : pour un savoir-faire seulement. */
  acte: string | null;
  /** Le geste d'acquisition : « On l’a » ou « On sait faire ». */
  geste: string;
  /** Pourquoi le geste est inactif (« D’abord : Bocaux… »), ou `null`. */
  raison: string | null;
  /** Ce que l'écran dit juste après le geste : la ligne nommée, puis ce qu'elle ouvre. */
  apresGeste: string;
}

export interface LigneAcquise {
  id: string;
  titre: string;
  /** « rend meilleures 7 recettes » : ce qu'un savoir-faire acquis améliore. */
  mieux?: string;
  /** Déclarée depuis l'app : « On ne l'a plus » la rend. Ce qui vient du
   *  catalogue ne se rend pas d'ici. */
  rendable: boolean;
  /** Ce que rendre emporte : elle, et ce qui a été déclaré par-dessus. */
  emporte: string[];
  /** Le geste qui la rend, et ce que l'écran dit ensuite. Absents sinon. */
  geste?: string;
  apresGeste?: string;
}

export interface VueSavoirFaire {
  /** Les outils d'abord — ceux du foyer, nœud ou pas —, puis les savoir-faire. */
  acquis: LigneAcquise[];
  pasEncore: LignePasEncore[];
}

export const gesteDAcquisition = (g: GenreNoeud): string => (g === "outil" ? "On l’a" : "On sait faire");
export const gesteDeRetrait = (g: GenreNoeud): string => (g === "outil" ? "On ne l’a plus" : "On ne le fait plus");

export const genreEnClair = (g: GenreNoeud): string => (g === "outil" ? "un outil" : "un savoir-faire");

const pluriel = (n: number, mot: string): string => `${n} ${mot}${n > 1 ? "s" : ""}`;

/** « ouvre 4 recettes, rend meilleures 7 recettes, pour conserver séché ». */
export function phraseOuvre(recettes: number, conservations: string[], ameliore = 0): string {
  const morceaux: string[] = [];
  if (recettes) morceaux.push(`ouvre ${pluriel(recettes, "recette")}`);
  if (ameliore) morceaux.push(phraseAmeliore(ameliore));
  // À QUOI ÇA SERT, PAS CE QUE L'APP EN FERA : « garde séché » se lisait comme un
  // changement au stock, qui n'arrive pas.
  if (conservations.length) morceaux.push(`pour conserver ${conservations.join(" ou ")}`);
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

/** « environ 20–30 € » (« environ 20 € » si la fourchette est un point). Le
 *  montant ne se coupe pas : espace insécable avant l'euro, et U+2060 après le
 *  tiret, où le navigateur couperait aussi. */
export function phraseCout(cout: Noeud["cout"]): string | null {
  if (!cout) return null;
  const { min, max } = cout;
  return min === max ? `environ ${min}\u00a0€` : `environ ${min}–\u2060${max}\u00a0€`;
}

/** Ce que le geste vient d'ouvrir : « 4 recettes de plus, dont A, B ». Deux
 *  titres au plus. Vide quand rien de visible ne change : on ne l'invente pas. */
export function phraseOuverte(
  recettes: readonly { titre: string }[],
  permet: readonly string[],
  ameliore: readonly { titre: string }[] = [],
): string {
  const morceaux: string[] = [];
  const n = recettes.length;
  const deux = (rs: readonly { titre: string }[]): string => rs.slice(0, 2).map((r) => r.titre).join(", ");
  const titres = deux(recettes);
  if (n) morceaux.push(n > 2 ? `${n} recettes de plus, dont ${titres}` : `${pluriel(n, "recette")} de plus : ${titres}`);
  if (ameliore.length) morceaux.push(`${phraseAmeliore(ameliore.length)}${ameliore.length > 2 ? ", dont" : " :"} ${deux(ameliore)}`);
  if (permet.length) morceaux.push(`se déclare maintenant : ${permet.join(", ")}`);
  return majuscule(morceaux.join(" ; "));
}

/** « Bocaux : noté. Se déclare maintenant : … » — la ligne qu'on vient de toucher
 *  d'abord, sans quoi on lit le nom d'une autre. */
export const phraseNote = (titre: string, ouvert: string): string => `${titre} : noté.${ouvert ? ` ${ouvert}.` : ""}`;

/** « Bocaux : retiré. Retiré aussi, car cela en dépend : … ». */
export const phraseRetrait = (titre: string, aussi: readonly string[]): string =>
  `${titre} : retiré.${aussi.length ? ` Retiré aussi, car cela en dépend : ${aussi.join(", ")}.` : ""}`;

export function vueSavoirFaire(catalogue: Catalogue): VueSavoirFaire {
  const acquis = new Set(catalogue.noeuds.filter((n) => n.acquis).map((n) => n.id));
  const lignes: LignePasEncore[] = [];
  const poids = new Map<string, number>();
  const prealables: Noeud[] = [];
  const ici = new Map(catalogue.noeuds.filter((n) => !acquis.has(n.id)).map((n) => [n.id, ceQuOuvre(n, catalogue, acquis)]));

  const ligne = (n: Noeud, ouvre: string, { recettes, ameliore }: Pick<Ouverture, "recettes" | "ameliore">): LignePasEncore => {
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
      ameliore,
      dAbord: o.dit,
      acte: n.genre === "savoir-faire" ? n.acte : null,
      geste: gesteDAcquisition(n.genre),
      raison: o.dit ? `${majuscule(o.dit)}.` : null,
      apresGeste: phraseNote(n.titre, phraseOuverte(o.recettes, permet, o.ameliore)),
    };
  };

  for (const n of catalogue.noeuds) {
    const o = ici.get(n.id);
    if (!o) continue;
    const apres = o.dAbord.length ? ceQuOuvre(n, catalogue, new Set([...acquis, ...o.dAbord.map((p) => p.id)])) : o;
    if (!apres.recettes.length && !apres.conservations.length && !apres.ameliore.length) continue;
    lignes.push(ligne(n, phraseOuvre(apres.recettes.length, apres.conservations.map((c) => c.label), apres.ameliore.length), apres));
    poids.set(n.id, poidsDuPas(apres.recettes.length, apres.conservations.length, apres.ameliore.length));
    for (const p of o.dAbord) if (!prealables.includes(p)) prealables.push(p);
  }
  const ouvrants = [...lignes];
  for (const n of catalogue.noeuds) {
    if (poids.has(n.id) || !prealables.includes(n)) continue;
    const pour = ouvrants.filter((l) => ici.get(l.id)!.dAbord.some((p) => p.id === n.id)).map((l) => l.titre);
    lignes.push(ligne(n, `sert à : ${pour.join(", ")}`, { recettes: [], ameliore: [] }));
  }
  return { acquis: ceQuOnA(catalogue, acquis), pasEncore: ranger(lignes, (l) => poids.get(l.id) ?? 0, (l) => ici.get(l.id)!.dAbord.map((p) => p.id)) };
}

/**
 * L'ordre de « Pas encore » : ce qui sert aux repas dès maintenant, puis ce qui se
 * déclare maintenant, et ce qui attend juste sous le dernier préalable qui manque.
 *
 * LE POIDS SEUL METTAIT DEVANT CE QU'ON NE POUVAIT PAS TOUCHER : quatre boutons
 * grisés, et le premier outil déclarable un écran et demi plus bas. Il ne départage
 * plus que des lignes du même rang ; à poids égal, l'ordre du catalogue (tri stable).
 */
function ranger(
  lignes: readonly LignePasEncore[],
  poids: (l: LignePasEncore) => number,
  attend: (l: LignePasEncore) => string[],
): LignePasEncore[] {
  const sert = (l: LignePasEncore) => (l.recettes.length || l.ameliore.length ? 0 : 1);
  const ordre = lignes.filter((l) => !l.raison).sort((a, b) => sert(a) - sert(b) || poids(b) - poids(a));
  // LE MOINS EN ATTENTE D'ABORD : les préalables d'un préalable en sont un
  // sous-ensemble, donc le sien est toujours déjà placé. À rebours pour le reste :
  // chacun s'insère juste sous son préalable, et repousse le précédent.
  const enAttente = lignes.filter((l) => l.raison).reverse();
  enAttente.sort((a, b) => attend(a).length - attend(b).length || poids(a) - poids(b));
  for (const l of enAttente) {
    const ids = attend(l);
    ordre.splice(Math.max(...ids.map((id) => ordre.findIndex((x) => x.id === id))) + 1, 0, l);
  }
  return ordre;
}

/** Une ligne à la place qu'elle avait en arrivant, et ce qu'elle est devenue. */
export interface AcquiseEnPlace {
  ligne: LigneAcquise;
  /** Rendue depuis qu'on est là : la ligne reste, son geste se tait. */
  rendue: boolean;
  /** Pourquoi elle ne se reprend pas d'ici (« D'abord : Bocaux. »), ou `null`. */
  raison: string | null;
}
export interface PasEncoreEnPlace {
  ligne: LignePasEncore;
  /** Déclarée depuis qu'on est là : ce qu'elle est maintenant, ou `null`. */
  notee: LigneAcquise | null;
}

/**
 * Les lignes de `depart` — la vue en arrivant — avec leur état de maintenant.
 *
 * NI AJOUT, NI RETRAIT, NI CHANGEMENT DE SECTION tant qu'on est là : tout le reste
 * est une ligne qui glisse sous un doigt. Quitter l'écran et y revenir range tout.
 */
export function enPlace(depart: VueSavoirFaire, vue: VueSavoirFaire): { acquis: AcquiseEnPlace[]; pasEncore: PasEncoreEnPlace[] } {
  const acquis = new Map(vue.acquis.map((l) => [l.id, l]));
  const pasEncore = new Map(vue.pasEncore.map((l) => [l.id, l]));
  return {
    acquis: depart.acquis.map((l) => ({
      ligne: acquis.get(l.id) ?? l,
      rendue: !acquis.has(l.id),
      raison: pasEncore.get(l.id)?.raison ?? null,
    })),
    pasEncore: depart.pasEncore.map((l) => ({ ligne: pasEncore.get(l.id) ?? l, notee: acquis.get(l.id) ?? null })),
  };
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
  const dire = (id: string, titre: string, mieux?: string) => {
    if (dits.has(id)) return;
    dits.add(id);
    const n = noeuds.get(id);
    const base = { id, titre, ...(mieux ? { mieux } : {}) };
    if (!n?.declareLe) return void lignes.push({ ...base, rendable: false, emporte: [] });
    const emporte = emportes(catalogue, id);
    const aussi = emporte.slice(1).map((x) => noeuds.get(x)!.titre);
    lignes.push({ ...base, rendable: true, emporte, geste: gesteDeRetrait(n.genre), apresGeste: phraseRetrait(titre, aussi) });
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
    dire(n.id, n.titre, mieux ? phraseAmeliore(mieux) : undefined);
  }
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
