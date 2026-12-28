// Ce soir, à la pause de 15 h — T128 (Workspace#66).
//
// ────────────────────────────────────────────────────────────────────────────
// UNE QUESTION, PAS UNE SEMAINE.
//
// Le foyer ne planifie pas et ne planifiera pas : « l'app doit s'adapter à moi,
// pas l'inverse » (16/10). Les petits mangent à 18 h, donc le dîner ne se décide
// pas à 18 h ; il se décide ET SE LANCE à la pause de l'après-midi, en
// télétravail, une casserole sur le feu ou un plat au four. La seule question
// qui compte à ce moment-là est « qu'est-ce que je lance, avec ce qui est là ? »
// — et le fil (« Combien de repas ? ») y répondait par une passe de
// planification.
//
// Ce fichier rend trois ou quatre plats pour CE SOIR, sans passe, sans créneau
// à choisir, sans question préalable. Le créneau existe toujours sous le capot
// — c'est l'index du modèle (`nav/jours.ts`) — et choisir un plat le pose en
// silence sur le dîner de ce soir, exactement comme le fil le fait.
//
// ────────────────────────────────────────────────────────────────────────────
// LE CLASSEMENT EST UN ORDRE, PAS UNE SOMME — et c'est la décision qui commande
// les autres.
//
//   1. CE QUI DOIT ÊTRE MANGÉ : un reste au frigo, un lot qui a passé la moitié
//      de sa vie (`axe.ts`), un paquet du placard qui se perd ;
//   2. RIEN À ACHETER ;
//   3. UN SEUL ARTICLE à acheter — et on le nomme : « il manque : crème » ;
//   4. CE QUI TIENT CE SOIR : prêt à 18 h si on le lance maintenant ;
//   5. PUIS, À ÉGALITÉ SEULEMENT : la variété (pas mangé ces trois derniers
//      jours), les légumineuses et les légumes, la saison, le format familier,
//      le peu de temps devant le feu.
//
// UNE SOMME POUVAIT TOUT RACHETER, ET C'EST CE QUI A NOURRI LES PÂTES. Le score
// de `comptoir()` additionne protéine manquante, familles de légumes, chaînage,
// écoulement et `article_marginal` : un plat à six articles s'y rachète par
// trois bons termes. L'année simulée l'a payé 210 soirs de pâtes sur 323 —
// chaque carte proposée réclamait des courses un jour sans courses, le foyer la
// refusait, et il ne restait que le paquet du placard. Un ordre ne se rachète
// pas : un plat à zéro article passe devant un plat à un article, quels que
// soient leurs mérites respectifs, parce que l'autre ne se fait pas ce soir.
//
// CE QUI DEMANDE PLUSIEURS ACHATS NE SORT QU'UN JOUR DE COURSES (mercredi et
// samedi pour ce foyer), ou derrière « voir plus ». On ne le retire pas — la
// règle du dépôt : on n'enlève pas une proposition pour une lacune, on
// l'annonce —, on le range là où il ne coûte pas un refus.

import { complement, estLeger, platDuReste } from "./complement";
import { fourneeAProposer, fruitsAuDelaDuGouter, fruitsMurs, partsAuFrigoDemain, midiDeDemain, type DejeunerDuStock, type Fournee, type MidiDeDemain } from "./repas";
import { marque, SEUIL_A_MANGER } from "./axe";
import { depannages, type Depannage, type Prise } from "./depannage";
import { bandRepas, Depot, horlogesDu, type LigneDepot, type LotInitial } from "./depot";
import { ceQuiEstIci, ceQuiManque, ceQueLaCarteDitIci, ceSurQuoiCompte, suffitAuStock, type Article, type Suffit } from "./ici";
import { HEURE, heureDe } from "./heures";
import { joue, type Jeu } from "./jeu";
import { nomDuType } from "./typesLisibles";
import { deSaison, saisonDuPlat } from "./saisons";
import { contexte } from "./journal";
import { comptoir, type Carte, type Savoir } from "./scoring";
import type { Catalogue, Etape, Ingredient, Plat } from "./types";

/* ═══════════════════════════════════════════════════════════ les réglages */

/**
 * Les jours où le foyer fait les courses — 18/10, « mercredi et samedi ».
 *
 * UNE CONSTANTE, PAS UN CHAMP DU FOYER : `household.yaml` ne le porte pas et ce
 * ticket ne touche pas au catalogue (une autre branche y travaille). Même
 * statut que `heures.ts` : une hypothèse assumée, à un seul endroit.
 */
export const JOURS_DE_COURSES: readonly string[] = ["mercredi", "samedi"];

/** Les goûters d'ici le prochain jour de courses, celui d'aujourd'hui compris
 *  (la fournée se propose à 15 h, le goûter est à 16 h) — T149. Le samedi,
 *  quatre : samedi, dimanche, lundi, mardi ; mercredi, on rachète. */
export function goutersAvantCourses(jours: readonly string[], joursDeCourses: readonly string[]): number {
  const SEMAINE = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
  const i0 = SEMAINE.indexOf(jours[0] ?? "");
  if (i0 < 0) return 1;
  for (let n = 1; n <= 7; n += 1) if (joursDeCourses.includes(SEMAINE[(i0 + n) % 7]!)) return n;
  return 7;
}

/** Combien de cartes la proposition montre d'emblée. La quatrième place est
 *  réservée — voir `proposerCeSoir`. */
export const TAILLE = 3;

/** « Pas mangé ces derniers jours » — Workspace#71 : le foyer simulé refusait un
 *  plat mangé dans les trois jours. Ce n'est PAS le cooldown de la main (dix
 *  jours, `equilibre.main`) : ce foyer mange souvent la même chose, et c'est la
 *  routine sur laquelle bâtir (16/10). */
export const JOURS_DE_VARIETE = 3;

/**
 * Ce que pèse chaque préférence À ÉGALITÉ DE RANG — et seulement là.
 *
 * DES POIDS DOUX, PARCE QUE CE SONT DES PRÉFÉRENCES. Aucun ne fait passer un
 * plat devant un autre d'un rang meilleur ; ils départagent deux plats qui
 * coûtent la même chose ce soir.
 */
export const POIDS = {
  /** T198 — le plat range au congélateur ce qui y est déjà (un bouillon, le même
   *  reste) : le refaire remplit un sac de plus au lieu d'en vider un. */
  dejaAuCongelo: -4,
  /** T198 — viande ou poisson, quand les `JOURS_SANS_ANIMAL` derniers soirs n'en
   *  ont pas eu. L'année simulée du 24/11 : 13 dîners de viande et 16 de
   *  poisson pour 137 de légumineuses — « la viande et le poisson ne sont
   *  jamais proposés ». Pas une conversion : un retour dans la rotation. */
  viandePoisson: 3,
  /** Mangé il y a moins de trois jours. Un malus, pas un filtre : le foyer
   *  répète ses plats, et un plat d'avant-hier vaut mieux que pas de dîner. */
  recent: -6,
  /** Mange un lot qui attend sans presser — le congélo, un bocal jeune. */
  attend: 3,
  /** Légumineuses (#70) : un pas doux, pas une conversion. */
  legumineuse: 2,
  /** Par famille de légumes, plafonné à trois. */
  legume: 0.5,
  /** Peu de temps devant le feu : la pause dure dix à quinze minutes. */
  actifCourt: 2,
  actifMoyen: 1,
  actifLong: -1,
  /** Un jour de courses, chaque article redevient un simple coût. */
  articleUnJourDeCourses: -1.5,
  /** Par légume de saison (deux au plus) et par légume hors saison. */
  saison: 1,
  horsSaison: 0.5,
  /** Quiche, soupe, gratin. */
  format: 2,
  /** T135 — PAR FOIS mangé ces `JOURS_DE_ROTATION` jours. S'ajoute à `recent` :
   *  le foyer répète ses plats préférés, mais pas 41 fois l'an. Trois fois en
   *  deux semaines coûtent autant qu'avant-hier. */
  repetition: -2,
  /** T135 — par soir des `JOURS_DE_FORMAT` derniers où ce FORMAT a été mangé :
   *  pas trois soupes de suite. Plus doux que la répétition d'un plat. */
  memeFormat: -1.5,
  /** T135 — pas mangé depuis plus de `JOURS_D_OUBLI` jours, et faisable ce
   *  soir : un petit rappel, pas une conversion. */
  oublie: 1.5,
  /** T232 — AU MIDI, LE TEMPS PASSE D'ABORD. Le classement du dîner proposait
   *  pour 12 h 30 une tarte d'une heure et un mijoté de cinquante minutes,
   *  quand dix plats se faisaient en une demi-heure. */
  midiRapide: 6,
  midiLong: -4,
  /** T232 — un velouté sans rien qui tienne n'est pas un déjeuner. */
  midiLeger: -4,
  /** T232 — un houmous seul non plus. */
  midiSansLegume: -3,
} as const;

/** T232 — la tolérance sur la demi-heure du midi, et ce qui est trop long. */
const MARGE_DU_MIDI = 5;
const TROP_LONG_AU_MIDI = 20;

/** T135 — la mémoire longue de la rotation. */
export const JOURS_DE_ROTATION = 21;
/** T198 — sans viande ni poisson depuis ce nombre de soirs, ils remontent. */
export const JOURS_SANS_ANIMAL = 3;
const ANIMALES = new Set(["viande-blanche", "viande-rouge", "poisson"]);
export const JOURS_DE_FORMAT = 2;
export const JOURS_D_OUBLI = 30;

/* ═══════════════════════════════════════════════════════════════ l'horaire */

export interface Horaire {
  /** Du premier geste au plat servi, attentes comprises, sans les étapes qui
   *  se font PENDANT une autre (`enParallele`). */
  total: number;
  /** Ce qui demande quelqu'un devant le feu (`surveille`). */
  actif: number;
  /** Le même total quand chaque attente qui a un repli le prend (`rattrapage`). */
  rattrape: number;
}

/**
 * Combien de temps ce plat prend, lu dans SES ÉTAPES.
 *
 * PAS `plat.minutes`, ET C'EST LA RÈGLE DU RÉPERTOIRE (T81). Le temps de la
 * carte diffère de la somme des étapes sur 110 plats sur 138 ; la proposition
 * dit le temps de la fiche qu'elle ouvre, sinon on lirait « prêt à 17 h 40 » et
 * la mise en place annoncerait vingt minutes de plus.
 *
 * L'EXPORT PORTE `avanceMin` ET `minutesSurPlace`, que le chargeur jette. Les
 * charger aurait voulu dire toucher `model/catalogue.ts`, que la branche de
 * catalogue est en train de modifier ; les étapes disent la même chose pour
 * l'usage qu'on en fait ici. Un plat sans étapes (15 plats du foyer) retombe
 * sur ses champs : `minutes`, et `actifMin` quand il est saisi.
 */
export function horaire(plat: Plat): Horaire {
  const steps: Etape[] = plat.steps;
  if (!steps.length) {
    const total = plat.minutes;
    return { total, actif: plat.actifMin ?? total, rattrape: total };
  }
  let total = 0;
  let actif = 0;
  let gain = 0;
  for (const s of steps) {
    if (!s.enParallele) total += s.minutes;
    if (s.surveille) actif += s.minutes;
    if (s.attente) {
      total += s.attente;
      if (s.rattrapage) gain += Math.max(0, s.attente - s.rattrapage.coutMin);
    }
  }
  return { total, actif, rattrape: total - gain };
}

/** Minutes depuis minuit. */
export const minuteDuJour = (d: Date): number => d.getHours() * 60 + d.getMinutes();

/** L'heure du dîner de ce foyer, en minutes depuis minuit — `heures.ts`. */
export const heureDuDiner = (): number => HEURE["diner"] ?? 18 * 60;

/* ══════════════════════════════════════════════════ la décongélation */

/**
 * Les formats dont une portion congelée va DIRECTEMENT dans la casserole.
 *
 * TROIS HEURES NE DÉCONGÈLENT PAS UN BLOC. La proposition comptait toute
 * portion du congélateur comme cuisinable le soir même (« à sortir
 * maintenant ») — vrai pour une soupe, une sauce, un mijoté, qui se
 * réchauffent à feu doux depuis le bloc ; faux pour un gratin, une quiche, un
 * poulet cuit, qu'on ne sert pas à 18 h s'ils sortent à 15 h.
 *
 * AUCUNE DONNÉE PAR PLAT NE LE DIT. Le catalogue porte une chaîne de repli du
 * FOYER (`rules.yaml`, `decongeler` : micro-ondes une demi-heure, sinon une
 * nuit au frigo), que l'export ne transporte pas et qui ne distingue pas un
 * velouté d'un gratin ; les sorties (`emits`) ne portent ni geste de
 * réchauffage ni durée de décongélation. D'où la règle par défaut, dite par
 * l'utilisateur le 19/10 : sauces, soupes et mijotés vont du congélo au feu ;
 * le reste demande la veille.
 */
export const FORMATS_DIRECT_AU_FEU: ReadonlySet<string> = new Set(["soupe", "mijote"]);

/** Ce que le NOM d'une sortie suffit à dire — une sauce, un bouillon, un
 *  velouté se réchauffent depuis le bloc, quel que soit le plat qui les a
 *  faits (la carcasse, elle, est une base de bouillon et pas un bouillon) ; des
 *  légumineuses ou une céréale cuites passent du sachet à la poêle. */
const NOMS_DIRECT_AU_FEU = /^(?:sauce|bouillon|soupe|veloute|potage|jus|bolognaise)-|^(?:lentilles|pois-chiches|haricots|cereale)-.*cuite?s?$/;

/**
 * Une portion congelée de ce type peut-elle aller du congélo à la casserole
 * ce soir ? Sinon, elle demande une nuit au frigo.
 *
 * LU SUR LES PLATS QUI LA PRODUISENT : un type émis par une soupe ou un mijoté
 * (`format`) se réchauffe depuis le bloc ; un type que seuls des gratins, des
 * quiches ou des pièces produisent, non. Un type que rien ne produit au
 * catalogue retombe sur la prudence — la veille.
 */
export function directAuFeu(catalogue: Catalogue, type: string): boolean {
  if (NOMS_DIRECT_AU_FEU.test(type)) return true;
  return catalogue.plats.some(
    (p) => p.format !== null && FORMATS_DIRECT_AU_FEU.has(p.format) && p.emits.some((e) => e.type === type),
  );
}

/** Un lot du congélateur qui ne se cuisine pas ce soir : il se sort ce soir,
 *  au frigo, pour demain. */
export const aDecongelerLaVeille = (catalogue: Catalogue, l: Pick<LotInitial, "type" | "location">): boolean =>
  l.location === "congelo" && !directAuFeu(catalogue, l.type);

/* ═══════════════════════════════════════════ la saison et le format */

/**
 * Ce que la saison vaut pour un plat ce mois-ci — à rang égal seulement.
 *
 * DEMANDÉ LE 18/10 ET REDEMANDÉ LE 19 : « encourager les légumes de saison ».
 * `saisonDuPlat` (branche de catalogue) dit lesquels de ses légumes sont de
 * saison et lesquels ne le sont pas ; on paie les premiers, on fait payer un
 * peu les seconds, et un plat sans légume à vraie saison — les dîners du fond,
 * l'oignon et la carotte qui sont de garde — vaut zéro. Plafonné : deux légumes
 * de saison disent déjà tout ce que la saison a à dire.
 *
 * `Source.saison` RESTE UN NO-OP DÉCLARÉ (voir `types.ts`) : c'est la saison du
 * LIVRE, pas celle du marché.
 */
export function scoreSaison(catalogue: Catalogue, plat: Plat, mois: number): number {
  const s = saisonDuPlat(catalogue, plat, mois);
  return (
    Math.min(2, s.deSaison.length) * POIDS.saison -
    Math.min(2, s.horsSaison.length) * POIDS.horsSaison
  );
}

/** Les formats que le foyer cuisine déjà sans y penser — 18/10. */
export const FORMATS_FAMILIERS: ReadonlySet<string> = new Set(["quiche", "soupe", "gratin"]);

/**
 * Ce que le format vaut — « passer par ce qu'on sait déjà cuisiner : quiche,
 * soupe, gratin ». Le chemin vers les légumes passe par des gestes connus ; une
 * soupe de pois cassés n'est pas un plat exotique, c'est une soupe.
 */
export const scoreFormat = (plat: Plat): number =>
  plat.format && FORMATS_FAMILIERS.has(plat.format) ? POIDS.format : 0;

/* ═══════════════════════════════════════════════════════ la proposition */

/** Un lot du dépôt que la carte mangerait, dit avec ce qu'il faut pour le
 *  nommer — la phrase est l'affaire de l'écran (`ceSoir.vue.ts`). */
export interface LotMange {
  type: string;
  kind: LigneDepot["kind"];
  location: LigneDepot["location"];
  band: string;
  /** Jours avant la fin de sa fenêtre ; 0 = aujourd'hui. */
  joursRestants: number;
  /** La clé de base du lot (`LigneDepot.ref`) — ce que « Sortir du congélo »
   *  déplace (A3). `null` pour un lot que la semaine projette. */
  ref: string | null;
}

export interface CarteDuSoir {
  plat: Plat;
  /** La carte du comptoir, pour ce qu'elle sait déjà dire (chaînage, récit,
   *  paris). Son `score` n'est PAS celui du classement ici. */
  carte: Carte;
  /** Ce qu'il faut acheter pour la lancer. */
  manque: Article[];
  /**
   * Ceux de `manque` qui sont HORS SAISON ce mois-ci — des orties en octobre.
   *
   * ILS NE S'ACHÈTENT PAS, ET LA CARTE NE SE FAIT DONC PAS CE SOIR. Vu le 19/10 :
   * « Velouté d'ortie » sortait deuxième, « il manque : pointes d'orties »,
   * compté comme un seul article à prendre en passant. Un article qu'on ne
   * trouvera nulle part n'est pas un article à acheter : la carte passe sous
   * tout ce qui se fait (`ordre`) et sort de la main (`proposerCeSoir`).
   */
  horsSaison: Article[];
  /**
   * T165 — CE QUI MANQUE EST-IL CE DONT LE PLAT NE SE FAIT PAS ? Le poulet d'un
   * poulet rôti, les œufs d'une omelette — la centralité de T33
   * (`centralite`). Un seul article, mais tout le plat : un jour sans courses,
   * la carte sort de la main comme si elle en demandait deux.
   */
  manqueCentral: boolean;
  /** L'accompagnement absent — dit, pas compté (voir `fond.ceQuiManque`). */
  aCote: Article[];
  /** T186 — le facultatif absent : le plat se fait sans, la carte le dit. */
  sans: Article[];
  /** Ce que la carte tient pour là — l'instantané que « Je lance ça » écrit
   *  sur le créneau (`DecisionCreneau.ici`), pour que la liste de courses ne
   *  demande que `manque` (et `aCote`, qu'elle dit). */
  ici: string[];
  /** T207 — ce que la carte tient pour là, nommé comme la ligne le prend
   *  (`ceSurQuoiCompte`) : un doigt y dit « je n'en ai plus ». */
  compteSur: Article[];
  /** T232 — ce qui est là et compléterait un plat trop léger. */
  avec?: Prise[];
  /** Ce que ce plat sauve, quand il sauve quelque chose : rang 1. */
  presse: LotMange | { placard: string } | null;
  /** Le lot qui attend sans presser et que ce plat mangerait. */
  attend: LotMange | null;
  horaire: Horaire;
  /** Prêt à 18 h si on le lance maintenant. */
  tient: boolean;
  /** …à condition de prendre le repli d'une attente (trempage rattrapé). */
  parRattrapage: boolean;
  /** À quelle minute du jour il est prêt si on le lance maintenant. */
  pret: number;
  /** Mangé ces trois derniers jours. */
  recent: boolean;
  /** Le départage, à rang égal. */
  score: number;
  /** T142 — ce que demain midi peut prendre à ce plat, boîtes comprises. */
  midi: MidiDeDemain;
  /** L'heure du repas visé, en minutes — 18 h pour le dîner, 12 h 30 au
   *  midi. Absente : le dîner. */
  table?: number;
}

/** Un lot à sortir ce soir pour demain, et le plat qui le mangerait. */
export interface ASortir {
  lot: LotMange;
  /** Le plat qui le finit le mieux demain — `null` quand aucun ne le prend
   *  expressément (un reste se réchauffe alors tel quel). */
  plat: Plat | null;
  /** A3 — déjà sorti ce soir : il dégèle au frigo, le geste est fait. */
  sorti: boolean;
}

export interface PropositionDuSoir {
  /** L'index du repas visé (le dîner de ce soir, ou le déjeuner d'aujourd'hui)
   *  dans `jeu.creneaux`, -1 s'il n'existe pas. */
  soir: number;
  /** Le repas visé — `diner` sauf quand on propose le midi. */
  repas?: RepasVise;
  jourDeCourses: boolean;
  /** T232 — ce qui est là, pour dire de quoi compléter un reste léger. */
  ici?: ReadonlySet<string>;
  /** Trois ou quatre plats, dans l'ordre. */
  cartes: CarteDuSoir[];
  /**
   * T229 — RIEN NE SE FAIT ENTIÈREMENT, MAIS PRESQUE : les plats à qui il ne
   * manque qu'UN article secondaire, prêts à l'heure. Vide dès qu'une carte se
   * fait : la règle de T185 (pas de course un jour sans courses) tient, elle ne
   * rend simplement plus l'écran muet devant un placard plein.
   */
  presque: CarteDuSoir[];
  /** T229 — de quoi manger sans recette, quand la main n'est pas pleine. */
  depannages: Depannage[];
  /** Le reste, dans le même ordre — « voir plus ». */
  plus: CarteDuSoir[];
  /** Ce qui attend dans le dépôt, du plus pressé au moins — pour le cockpit. */
  attend: LotMange[];
  /**
   * Ce qui ne se décongèle pas d'ici 18 h et se sort donc CE SOIR, au frigo,
   * pour demain — le plus pressé d'abord. Ces lots ne font aucune carte du
   * soir ; ils font le geste du jour quand aucun plat posé n'en appelle un.
   */
  aSortir: ASortir[];
  /**
   * T142 — la fournée du goûter, quand le congélateur s'en vide ou que des
   * fruits passent. Une seule recette, et seulement à la pause : c'est le
   * moment où l'on décide de ce qui cuit. `null` sinon.
   */
  fournee: Fournee | null;
  /**
   * T142 — le déjeuner de Chioca pour aujourd'hui, au cas où le dîner d'hier
   * n'a rien laissé (« Même au boulot » d'abord, le moins d'achats). `null`
   * quand le catalogue n'en a aucun.
   */
  dejeuner?: DejeunerDuStock | null;
}

/** Les deux repas qu'on cuisine : le midi d'aujourd'hui, ou le dîner. */
export type RepasVise = "dejeuner" | "diner";

export interface EntreeDuSoir {
  jeu: Jeu;
  /**
   * LE MIDI AUSSI, QUAND IL FAUT LE FAIRE. Le matin, si le dîner d'hier n'a rien
   * laissé, la question est la même qu'à 15 h — « qu'est-ce que je lance avec
   * ce qui est là ? » — pour 12 h 30. Le classement ne change pas ; seuls le
   * créneau et l'heure de table changent. Par défaut, le dîner.
   */
  repas?: RepasVise;
  savoir: Savoir;
  /** Les plats cuisinés ces `JOURS_DE_VARIETE` derniers jours. */
  recents: ReadonlySet<string>;
  maintenant: Date;
  /** Pour les tests ; par défaut, `JOURS_DE_COURSES`. */
  joursDeCourses?: readonly string[];
  /**
   * Les types SORTIS DU CONGÉLATEUR HIER SOIR — le « Fait » du geste du jour
   * de la veille (`cleGeste`). Ils ont passé la nuit au frigo : ce soir, ils
   * se cuisinent comme un lot du frigo. Sans eux, le geste ne fermerait
   * jamais la boucle — le gratin sorti hier resterait « à sortir » demain.
   */
  sortis?: ReadonlySet<string>;
  /**
   * T135 — CE QUI A ÉTÉ MANGÉ, DATÉ : les cuissons du journal. La mémoire
   * longue de la rotation (`POIDS.repetition`, `memeFormat`, `oublie`) ; sans
   * elle, seul `recents` départage, et le rang 2-3 tourne sur quatre plats.
   */
  mange?: readonly { plat: string; jour: string }[];
  /**
   * T142 — les boîtes propres, après ce que le dépôt occupe
   * (`sortie.vue.contenantsLibres`). Absent : toutes celles du foyer.
   */
  libres?: ReadonlyMap<string, number>;
  /** T217 — les plats à ne pas proposer : au midi, celui du dîner du jour. */
  ecartes?: ReadonlySet<string>;
}

/** Jours entiers de `de` à `a`, deux `AAAA-MM-JJ`. */
const ecart = (de: string, a: string): number =>
  Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000);

/**
 * La rotation d'un plat ce soir — T135. Trois termes, tous dans le départage :
 * aucun ne franchit un rang de `ordre`.
 */
export function scoreRotation(
  catalogue: Catalogue,
  plat: Plat,
  mange: readonly { plat: string; jour: string }[],
  aujourdhui: string,
  faisable: boolean,
): number {
  let fois = 0;
  let dernier = Number.POSITIVE_INFINITY;
  const soirsDuFormat = new Set<string>();
  for (const m of mange) {
    const d = ecart(m.jour, aujourdhui);
    if (d <= 0) continue;
    if (m.plat === plat.id) {
      dernier = Math.min(dernier, d);
      if (d <= JOURS_DE_ROTATION) fois += 1;
    }
    if (plat.format && d <= JOURS_DE_FORMAT) {
      const f = catalogue.plats.find((p) => p.id === m.plat)?.format;
      if (f === plat.format) soirsDuFormat.add(m.jour);
    }
  }
  return (
    fois * POIDS.repetition +
    soirsDuFormat.size * POIDS.memeFormat +
    (faisable && mange.length > 0 && dernier > JOURS_D_OUBLI ? POIDS.oublie : 0)
  );
}

/**
 * T165 — l'ingrédient sans lequel ce plat-ci ne se fait pas.
 *
 * PAS TOUTE LA CENTRALITÉ DE T33 : elle tient la crèmerie entière pour
 * centrale, et le parmesan d'une bolognaise n'empêche personne de dîner. Ici
 * comptent la viande et le poisson, les féculents qui portent le plat
 * (`centraux.ids`), la surcharge de ligne — et la crèmerie seulement quand elle
 * EST la protéine du plat : les œufs d'une omelette, le fromage d'un croque.
 */
export function sansLuiPasDePlat(catalogue: Catalogue) {
  const ctx = contexte(catalogue);
  const ids = new Set(catalogue.rayons.centraux.ids);
  return (p: Plat, ligne: Pick<Ingredient, "id" | "central">): boolean => {
    if (ligne.central) return true;
    const id = ctx.alias(ligne.id);
    if (ids.has(id)) return true;
    const rayon = ctx.rayonDe(id);
    if (rayon === "boucherie" || rayon === "poissonnerie") return true;
    if (rayon !== "crèmerie") return false;
    if (p.apports.proteine === "oeuf") return id === "oeufs";
    return p.apports.proteine === "fromage" && id !== "oeufs";
  };
}

/** Le dîner de ce soir — le premier jour de la fenêtre glissante. */
export const soirDe = (jeu: Jeu, repas: RepasVise = "diner"): number =>
  jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === repas);

/**
 * Un plat qui ne fait que finir un reste — « Reste réchauffé ».
 *
 * IL EST DÉCLARÉ POUR LE DÉJEUNER SEUL (`creneaux: [dejeuner]`), ET LE SOIR EN
 * A BESOIN. Le chaînage de la semaine le gardait au midi parce qu'il y
 * fabriquait la gamelle ; mais « le reste de lentilles est à finir demain » est
 * une réponse au dîner de ce soir aussi, et c'est même la meilleure quand il
 * presse. L'écart de créneau est donc levé pour lui, ici seulement — la
 * recherche et le fil gardent leur règle.
 */
export const finitUnReste = (p: Plat): boolean =>
  p.accepts.length > 0 && p.accepts.every((a) => a.kind === "reste-plat" && a.type === null);

/**
 * Le plat qui prend EXPRESSÉMENT un lot de ce type à ce repas — celui qui
 * demande le moins d'achats, puis l'ordre alphabétique. `null` : aucun ne le
 * nomme, et le reste se réchauffe tel quel (« Reste réchauffé », que
 * `finitUnReste` reconnaît). Une seule règle pour la carte du soir et pour le
 * menu que Claude propose.
 */
export function platQuiPrend(
  catalogue: Catalogue,
  type: string,
  repas: "dejeuner" | "diner",
  ici: ReadonlySet<string>,
  suffit?: Suffit,
): Plat | null {
  const preneurs = catalogue.plats
    .filter((p) => p.creneaux.includes(repas) && p.accepts.some((a) => a.type === type))
    .map((p) => ({ p, n: ceQuiManque(catalogue, p, ici, false, suffit).ingredients.length }))
    .sort((a, b) => a.n - b.n || a.p.titre.localeCompare(b.p.titre, "fr"));
  return preneurs[0]?.p ?? null;
}

function lotMange(depot: Depot, l: LigneDepot, date: Date): LotMange {
  const v = depot.vie(l, date);
  return {
    type: l.type,
    kind: l.kind,
    location: l.location,
    band: l.band,
    joursRestants: v ? Math.max(0, Math.floor(v.fenetre - v.age)) : 0,
    ref: l.ref,
  };
}

/**
 * Au-delà de ces repas de restes au congélateur, le plus ancien presse — T198.
 *
 * L'ANNÉE SIMULÉE (24/11) : un reste congelé ne pressait qu'à mi-vie, 45 jours.
 * Chaque dîner en rangeait un ou deux, et le congélateur montait à 65 repas
 * au printemps — les vingt sacs pris, « Boîtes pleines » un soir sur deux, et
 * 78 restes jetés à 90 jours. Une cuisine au par tient un congélateur qui
 * TOURNE : passé une semaine de dîners d'avance, le plus ancien sort d'abord.
 */
export const CONGELO_CHARGE = 6;

interface PressionDuCongelo {
  /** Sortis hier soir (le geste du cockpit) : au frigo depuis, à finir ce soir. */
  sortis: ReadonlySet<string>;
  /** Le plus ancien reste du congélateur quand il dépasse `CONGELO_CHARGE`. */
  plusAncien: LigneDepot | null;
}
const PAS_DE_PRESSION: PressionDuCongelo = { sortis: new Set(), plusAncien: null };

/** Le reste le plus ancien du congélateur, s'il y en a plus de `CONGELO_CHARGE`
 *  repas. Les goûters et le pain des routines n'en sont pas : ils ont leur
 *  propre compte (`gouterAuCongelo`, `PLAFOND_GOUTERS`). */
function plusAncienSiCharge(lignes: readonly LigneDepot[], routine: ReadonlySet<string>): LigneDepot | null {
  const restes = lignes
    .filter((l) => l.location === "congelo" && l.kind === "reste-plat" && !routine.has(l.type))
    .sort((a, b) => (a.born?.getTime() ?? 0) - (b.born?.getTime() ?? 0));
  const repas = restes.reduce((n, l) => n + bandRepas(l.band), 0);
  return repas > CONGELO_CHARGE ? restes[0] ?? null : null;
}

/**
 * Ce qui presse dans le dépôt, et ce qui attend : un reste au frigo presse
 * toujours (il a une horloge de quelques jours et il est déjà cuisiné) ; un lot
 * qui a franchi la moitié de sa vie presse ; le reste attend.
 */
function presseLeLot(depot: Depot, l: LigneDepot, date: Date, congelo: PressionDuCongelo = PAS_DE_PRESSION): boolean {
  if (l.location === "congelo") {
    // T198 — SORTI HIER SOIR, IL A DÉGELÉ : il ne retourne pas au congélateur.
    if (congelo.sortis.has(l.type)) return true;
    // T198 — LE CONGÉLATEUR SE CHARGE : le plus ancien reste passe devant.
    if (congelo.plusAncien?.type === l.type) return true;
    return marque(depot.vie(l, date)?.fraction ?? null) !== "";
  }
  if (l.kind === "reste-plat") return true;
  return (depot.vie(l, date)?.fraction ?? 0) >= SEUIL_A_MANGER;
}

/**
 * La proposition de ce soir.
 *
 * `comptoir()` NOTE ET ÉCARTE, ET ON NE REFAIT NI L'UN NI L'AUTRE. Les écarts
 * (déjà posé, rôle, central dit absent) sont ceux de toute l'app ; la carte
 * porte déjà le chaînage, le récit et les paris. Ce qui est neuf ici, c'est le
 * RANG : ce qu'il manque contre ce qui est là, ce qui presse, l'heure.
 *
 * LE DÎNER DE CE SOIR EST VIDÉ POUR LE CALCUL. S'il porte déjà un plat, on
 * propose quand même — c'est « Changer » — et le plat posé ne doit ni se
 * déclarer « déjà posé » ni avoir mangé le reste que les autres cartes
 * convoitent.
 */
export function proposerCeSoir(e: EntreeDuSoir): PropositionDuSoir {
  const { jeu, savoir, recents, maintenant } = e;
  const catalogue = jeu.catalogue;
  const repas = e.repas ?? "diner";
  const auMidi = repas === "dejeuner";
  const soir = soirDe(jeu, repas);
  const jour0 = jeu.jours[0];
  const jourDeCourses = !!jour0 && (e.joursDeCourses ?? JOURS_DE_COURSES).includes(jour0.nom);
  if (soir < 0 || !jour0) return { soir, repas, jourDeCourses, cartes: [], presque: [], depannages: [], plus: [], attend: [], aSortir: [], fournee: null };

  const choix = [...jeu.choix];
  choix[soir] = null;
  // CE SOIR, LE CONGÉLATEUR NE DONNE QUE CE QUI VA DIRECTEMENT AU FEU. Un
  // gratin congelé n'est pas là pour 18 h : le comptoir le voit absent, et le
  // plat qui l'exige s'écarte comme s'il manquait (`carte.manque`). Le dépôt
  // ENTIER sert encore à dire ce qui attend, et ce qu'il faut sortir.
  //
  // A3 — LE GESTE DÉPLACE LE LOT. Sorti hier soir, il est au frigo et dégelé :
  // rien à débloquer. Sorti CE soir, il est au frigo et encore pris dans la
  // glace : il ne fait pas plus le dîner que s'il était resté au congélateur.
  // Le drapeau de la veille (`sortis`) ne vaut plus que pour un geste coché
  // avant ce correctif, qui n'a déplacé aucun lot — un type dont un lot porte
  // `sortiLe` a été déplacé, et son drapeau ne débloque plus les autres boîtes.
  const aujourdhui = isoLocal(maintenant);
  const sortiLeDe = new Map(jeu.stock.flatMap((l) => (l.ref && l.sortiLe ? [[l.ref, l.sortiLe] as const] : [])));
  const deplaces = new Set(jeu.stock.filter((l) => l.sortiLe).map((l) => l.type));
  const sortis = new Set([...(e.sortis ?? [])].filter((t) => !deplaces.has(t)));
  const sortiCeSoir = (l: { ref?: string | null; sortiLe?: string; location: string }): boolean =>
    l.location !== "congelo" && (l.sortiLe ?? (l.ref ? sortiLeDe.get(l.ref) : undefined)) === aujourdhui;
  const bloque = (l: Pick<LotInitial, "type" | "location" | "sortiLe"> & { ref?: string | null }): boolean =>
    (aDecongelerLaVeille(catalogue, l) && !sortis.has(l.type)) ||
    (sortiCeSoir(l) && !directAuFeu(catalogue, l.type));
  const ceSoir: Jeu = { ...jeu, stock: jeu.stock.filter((l) => !bloque(l)) };
  const comp = comptoir(ceSoir, choix, soir, savoir);
  if (!comp) return { soir, repas, jourDeCourses, cartes: [], presque: [], depannages: [], plus: [], attend: [], aSortir: [], fournee: null };

  // T147 — CE QUI ATTEND EST CE QUI EST LÀ : la table `stock` (cuisiné au
  // journal, ou relevé à la main), rien d'autre. `calculer(jeu, choix)` range
  // aussi au dépôt ce que la semaine PROJETTE — la soupe d'orge posée jeudi y
  // naît comme si elle était faite, et le cockpit disait « le reste de soupe
  // orge est à finir d'ici 3 jours » d'une soupe que personne n'avait cuite
  // (capture du 22/10). La projection reste au plan ; jamais au présent.
  const depot = new Depot(horlogesDu(catalogue), jeu.stock);
  const date = jour0.date;
  const iso = isoLocal(maintenant);
  const ici = ceQuiEstIci(catalogue, jeu.gardeManger, savoir.rejeu, iso);
  const suffit = suffitAuStock(catalogue, savoir.rejeu);
  // T155 — ce que le frigo tiendra encore demain midi : le dîner ne s'agrandit
  // que du reste (`midiDeDemain`).
  const auFrigo = partsAuFrigoDemain(catalogue, jeu.stock, maintenant);
  const table = auMidi ? heureDe("dejeuner") : heureDuDiner();
  const fenetre = table - minuteDuJour(maintenant);
  const minutesDuMidi = catalogue.creneaux.repas.dejeuner?.minutes ?? 30;
  const mois = maintenant.getMonth() + 1;

  // CE QUI ATTEND, pour le cockpit : le dépôt tel qu'il est AVANT ce soir,
  // vivant, du plus pressé au moins. Un lot périmé ne s'y dit pas — c'est la
  // tâche « à jeter » de T103 qui le porte.
  const vivants = depot.lignes.filter((l) => !l.epuise && !depot.perime(l, date));
  const routine = new Set(catalogue.creneaux.routines?.liste.flatMap((r) => r.duDepot?.types ?? []) ?? []);
  // T198 — viande ou poisson ces derniers soirs ?
  const animalRecent = (e.mange ?? []).some((m) => {
    const d = ecart(m.jour, isoLocal(maintenant));
    if (d <= 0 || d > JOURS_SANS_ANIMAL) return false;
    return ANIMALES.has(catalogue.plats.find((x) => x.id === m.plat)?.apports.proteine ?? "");
  });
  const auCongelo = new Set(vivants.filter((l) => l.location === "congelo").map((l) => l.type));
  const pression: PressionDuCongelo = { sortis, plusAncien: plusAncienSiCharge(vivants, routine) };
  const attend = vivants
    .filter((l) => l.kind === "reste-plat" || l.kind === "base")
    .map((l) => ({ l, presse: presseLeLot(depot, l, date, pression), f: depot.vie(l, date)?.fraction ?? 0 }))
    .sort((a, b) => Number(b.presse) - Number(a.presse) || b.f - a.f)
    .map((x) => lotMange(depot, x.l, date));

  /** « Reste réchauffé » vaut ce que vaut le reste : un velouté reste un velouté. */
  const platFini = (p: Plat, l: LotMange | { placard: string } | null): Plat | undefined =>
    l && "type" in l && finitUnReste(p) ? platDuReste(catalogue, l.type) : undefined;

  const lotDe = (type: string): LigneDepot | null => vivants.find((l) => l.type === type) ?? null;

  // À SORTIR CE SOIR POUR DEMAIN : chaque bloc du congélateur qui ne se
  // décongèle pas d'ici 18 h, nommé avec le plat qui le prend expressément —
  // celui qui demande le moins d'achats. Un reste sans plat dédié se réchauffe
  // tel quel, et la phrase le dit sans plat.
  const vusASortir = new Set<string>();
  const aSortir: ASortir[] = [];
  // A3 — CE QUI EST DÉJÀ SORTI CE SOIR PASSE DEVANT : c'est le geste du jour,
  // et le cockpit lit le premier (`typeDuGeste`). Sans ça, la boîte sortie —
  // au frigo, sur une horloge neuve — reculait derrière un autre bloc, et le
  // cockpit demandait d'en sortir un second pour le même lendemain.
  //
  // CE QUE LES ROUTINES PRENNENT NE SE SORT PAS LA VEILLE. Le pain du matin, les
  // goûters de la fournée se prennent au congélateur, une part à la fois
  // (`prisesDesRoutines`) ; un plat posé qui en veut passe par `gesteDuJour`.
  // L'année simulée (T204) l'a lu : sortir le pain de mie le soir le mettait
  // ENTIER au frigo sur l'horloge d'un plat décongelé — deux jours —, et le
  // cockpit le faisait jeter le surlendemain (21 pains en un trimestre).
  for (const x of [...attend].sort((a, b) => Number(sortiCeSoir(b)) - Number(sortiCeSoir(a)))) {
    if (!bloque(x) || vusASortir.has(x.type) || routine.has(x.type)) continue;
    vusASortir.add(x.type);
    aSortir.push({ lot: x, plat: platQuiPrend(catalogue, x.type, "diner", ici, suffit), sorti: sortiCeSoir(x) });
  }

  const central = sansLuiPasDePlat(catalogue);
  const cartes: CarteDuSoir[] = [];
  for (const p of catalogue.plats) {
    if (e.ecartes?.has(p.id)) continue;
    const ecarts = comp.ecarts(p);
    const leve = ecarts.every((x) => x.cle === "creneau") && finitUnReste(p);
    if (ecarts.length && !leve) continue;

    const carte = comp.noter(p);
    // UN PLAT QUI EXIGE UN RESTE QU'ON N'A PAS NE SE FAIT PAS CE SOIR. Il
    // faudrait cuisiner la base avant — c'est une journée, pas une pause.
    if (carte.manque) continue;

    const { ingredients: manque, aCote, sans } = ceQuiManque(catalogue, p, ici, carte.plein, suffit);
    const horsSaison = manque.filter((a) => deSaison(catalogue, a.id, mois) === false);
    // Les lignes du « sans reste » comptent aussi : le jarret d'un bouillon
    // fait sans reste est central comme une ligne de la recette (T185).
    const lignesDuPlat = [...p.ingredients, ...(carte.plein && p.sansReste ? p.sansReste.ingredients : [])];
    const manqueCentral = manque.some((a) =>
      lignesDuPlat.some((i) => (catalogue.rayons.aliases[i.id] ?? i.id) === a.id && central(p, i)),
    );

    let presse: CarteDuSoir["presse"] = null;
    let attendIci: LotMange | null = null;
    for (const a of carte.ecoule) {
      if (a.ou === "placard") {
        if (!presse && marque(a.fraction) === "urgent") presse = { placard: a.id };
        continue;
      }
      const l = lotDe(a.id);
      if (!l) continue;
      if (!presse && presseLeLot(depot, l, date, pression)) presse = lotMange(depot, l, date);
      else if (!attendIci) attendIci = lotMange(depot, l, date);
    }

    // T164 — « RESTE RÉCHAUFFÉ » SANS RESTE QU'ON PUISSE NOMMER NE SE PROPOSE
    // PAS. Le calcul peut le croire faisable sur un reste périmé (le frigo
    // l'a jeté depuis longtemps) ou sur le reste PROJETÉ d'un plat posé mais
    // pas cuit : la carte disait alors « Rien à acheter » sans pouvoir dire
    // quel reste, devant un frigo vide.
    if (finitUnReste(p) && !presse && !attendIci) continue;

    const h = horaire(p);
    const tientNet = h.total <= fenetre;
    const parRattrapage = !tientNet && h.rattrape < h.total && h.rattrape <= fenetre;
    const duree = parRattrapage ? h.rattrape : h.total;
    const recent = recents.has(p.id);

    let score = 0;
    if (recent) score += POIDS.recent;
    if (p.emits.some((x) => x.congelo && auCongelo.has(x.type))) score += POIDS.dejaAuCongelo;
    if (ANIMALES.has(p.apports.proteine ?? "") && !animalRecent) score += POIDS.viandePoisson;
    if (attendIci && !presse) score += POIDS.attend;
    if (p.apports.proteine === "legumineuse" || p.apports.feculent === "legumineuse")
      score += POIDS.legumineuse;
    score += Math.min(3, p.apports.legumes.length) * POIDS.legume;
    score += h.actif <= 15 ? POIDS.actifCourt : h.actif <= 25 ? POIDS.actifMoyen : h.actif > 40 ? POIDS.actifLong : 0;
    // UN JOUR DE COURSES, LE LÉGUME DE SAISON À ACHETER NE COÛTE RIEN : c'est
    // précisément ce qu'on est venu chercher au marché (19/10).
    if (jourDeCourses)
      score +=
        POIDS.articleUnJourDeCourses *
        manque.filter((a) => deSaison(catalogue, a.id, mois) !== true).length;
    score += scoreSaison(catalogue, p, mois);
    // La quiche, la soupe, le gratin « comme d'habitude » sont ceux du soir.
    if (auMidi) {
      if (duree <= minutesDuMidi + MARGE_DU_MIDI) score += POIDS.midiRapide;
      else if (duree > minutesDuMidi + TROP_LONG_AU_MIDI) score += POIDS.midiLong;
      if (estLeger(p)) score += POIDS.midiLeger;
      else if (!p.apports.legumes.length) score += POIDS.midiSansLegume;
    } else score += scoreFormat(p);
    if (e.mange)
      score += scoreRotation(
        catalogue, p, e.mange, isoLocal(maintenant),
        horsSaison.length === 0 && (jourDeCourses || manque.length === 0),
      );

    cartes.push({
      plat: p,
      carte,
      manque,
      horsSaison,
      manqueCentral,
      aCote,
      sans,
      ici: ceQueLaCarteDitIci(catalogue, p, { ingredients: manque, aCote, sans }, carte.plein, ici),
      avec: complement(catalogue, attendIci || presse ? (platFini(p, presse ?? attendIci) ?? p) : p, ici),
      compteSur: ceSurQuoiCompte(catalogue, p, ici, { ingredients: manque, aCote, sans }, carte.plein),
      presse,
      attend: attendIci,
      horaire: h,
      tient: tientNet || parRattrapage,
      parRattrapage,
      pret: minuteDuJour(maintenant) + duree,
      recent,
      score: Math.round(score * 10) / 10,
      // Le midi d'aujourd'hui ne s'agrandit pas pour demain midi.
      midi: auMidi ? { etat: "non" } : midiDeDemain(jeu, p, e.libres, auFrigo),
      table,
    });
  }

  // T234 — AU MIDI, LE STOCK D'ABORD, MÊME UN JOUR DE COURSES : le dîner peut
  // attendre le retour du marché, pas le déjeuner. Ce qui s'achète reste permis,
  // derrière.
  cartes.sort(ordre(jourDeCourses && !auMidi));

  // LA MAIN : les trois premiers que l'on peut faire ce soir. Un jour sans
  // courses, « faire ce soir » veut dire AVEC CE QUI EST LÀ, sans rien acheter
  // (T185, 12/11 : « je ne vais pas courir en courses tous les jours ») — la
  // carte à un article passe derrière « Voir plus », où elle le dit. Aucun
  // jour ne fait ce qui attend un légume hors saison.
  const faisable = (c: CarteDuSoir): boolean =>
    c.horsSaison.length === 0 && (jourDeCourses || c.manque.length === 0);
  // T185 — PAS TROIS SOUPES (12/11). Un format par carte d'abord ; s'il n'y a
  // pas trois formats faisables ce soir, on complète avec ce qui se fait
  // plutôt que de laisser une place vide.
  const faisables = cartes.filter(faisable);
  const main: CarteDuSoir[] = [];
  const formats = new Set<string>();
  for (const c of faisables) {
    if (main.length === TAILLE) break;
    if (c.plat.format && formats.has(c.plat.format)) continue;
    main.push(c);
    if (c.plat.format) formats.add(c.plat.format);
  }
  for (const c of faisables) {
    if (main.length === TAILLE) break;
    if (!main.includes(c)) main.push(c);
  }
  main.sort((a, b) => cartes.indexOf(a) - cartes.indexOf(b));

  // LA QUATRIÈME PLACE EST AUX LÉGUMINEUSES, et seulement quand aucune des
  // trois n'en est (#70). Un pas doux : on ne déloge personne, on ajoute une
  // carte, et seulement si elle se fait ce soir aux mêmes conditions.
  const legumineuse = (c: CarteDuSoir): boolean =>
    c.plat.apports.proteine === "legumineuse" || c.plat.apports.feculent === "legumineuse";
  if (main.length === TAILLE && !main.some(legumineuse)) {
    const l = cartes.find((c) => faisable(c) && legumineuse(c) && !main.includes(c));
    if (l) main.push(l);
  }

  // T229 — UN OIGNON NE VIDE PAS L'ÉCRAN (27/12). « Aucun dîner ne se fait »
  // devant un stock plein, quand trois plats n'attendaient que lui.
  const presque = main.length
    ? []
    : cartes
        .filter((c) => c.manque.length === 1 && !c.manqueCentral && !c.horsSaison.length && c.tient)
        .slice(0, TAILLE);

  const dans = new Set([...main, ...presque].map((c) => c.plat.id));
  // T145 — la fournée tourne : celle de la semaine passe après les autres.
  // T149 — la pomme du goûter avant la compote : les goûters d'ici les
  // prochaines courses, celui de cet après-midi compris, sont réservés.
  const gouters = goutersAvantCourses(jeu.jours.map((j) => j.nom), e.joursDeCourses ?? JOURS_DE_COURSES);
  const fournee = fourneeAProposer(catalogue, jeu.stock, fruitsMurs(catalogue, savoir.rejeu, iso), ici,
    new Set([...recents, ...savoir.cuisinesRecemment]), jourDeCourses,
    fruitsAuDelaDuGouter(catalogue, savoir.rejeu, gouters));
  return { soir, repas, jourDeCourses, ici, cartes: main, presque,
    depannages: main.length < TAILLE ? depannages(catalogue, ici, savoir.rejeu) : [],
    plus: cartes.filter((c) => !dans.has(c.plat.id)), attend, aSortir, fournee };
}

/**
 * Le midi d'aujourd'hui — T234. UN SEUL CLASSEMENT : « Repas » montre cette
 * proposition, le cockpit en nomme la première carte (`dejeunerDe`). Deux
 * classements nommaient deux déjeuners le même matin.
 *
 * T217 — LE MIDI NE REPREND PAS LE DÎNER : le plat prévu ce soir, sinon la
 * première carte du soir, est écarté. `leSoir` évite de la recalculer.
 */
export function proposerCeMidi(e: Omit<EntreeDuSoir, "repas" | "ecartes">, leSoir?: PropositionDuSoir): PropositionDuSoir {
  const i = soirDe(e.jeu, "diner");
  const pose = i >= 0 ? e.jeu.choix[i] : null;
  const plat = joue(pose ?? null) ? pose! : (leSoir ?? proposerCeSoir({ ...e, repas: "diner" })).cartes[0]?.plat.id;
  return proposerCeSoir({ ...e, repas: "dejeuner", ecartes: new Set(plat ? [plat] : []) });
}

/** Le déjeuner que « Repas » montre en premier, pour la ligne du cockpit ; à
 *  défaut, celui à qui il ne manque qu'un article. */
export function dejeunerDe(midi: PropositionDuSoir): DejeunerDuStock {
  const c = midi.cartes[0] ?? midi.presque[0];
  if (!c) return { plat: null };
  const lot = finitUnReste(c.plat) ? (c.presse ?? c.attend) : null;
  return {
    plat: c.plat,
    titre: lot && "type" in lot ? `${c.plat.titre} : ${nomDuType(lot.type)}` : c.plat.titre,
    manque: c.manque.length,
    chioca: /chioca/i.test(c.plat.source?.auteur ?? ""),
  };
}

/**
 * L'ordre du classement — l'en-tête du fichier, en code.
 *
 * UN JOUR DE COURSES, LE COMPTE D'ARTICLES CESSE D'ÊTRE UN RANG : on peut les
 * acheter, ils redeviennent un coût (`POIDS.articleUnJourDeCourses`) et la
 * variété, les légumes, la saison peuvent l'emporter. Les autres jours, zéro
 * article passe devant un, un devant plusieurs, sans appel.
 */
export const ordre =
  (jourDeCourses: boolean) =>
  (a: CarteDuSoir, b: CarteDuSoir): number => {
    // AVANT TOUT, CE QUI NE SE FAIT PAS : un article hors saison ne s'achète ni
    // ce soir ni un jour de courses. Même un plat qui sauverait un reste passe
    // sous les autres — il ne le sauvera pas, faute du légume.
    const introuvable = Number(a.horsSaison.length > 0) - Number(b.horsSaison.length > 0);
    if (introuvable) return introuvable;
    const presse = Number(b.presse !== null) - Number(a.presse !== null);
    if (presse) return presse;
    if (!jourDeCourses) {
      // Un article central compte pour deux : sans lui, le plat ne se fait pas.
      const n = (c: CarteDuSoir) => (c.manqueCentral ? 2 : Math.min(c.manque.length, 2));
      const achats = n(a) - n(b);
      if (achats) return achats;
    }
    const tient = Number(b.tient) - Number(a.tient);
    if (tient) return tient;
    return b.score - a.score || a.plat.titre.localeCompare(b.plat.titre, "fr");
  };

/** `AAAA-MM-JJ` local — le même jour que `db/schema.jourISO`, sans dépendre de
 *  la base depuis le modèle. */
function isoLocal(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const jj = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${jj}`;
}
