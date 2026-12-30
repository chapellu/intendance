// La base locale — Dexie sur IndexedDB.
//
// CE QUI EST PERSISTÉ, ET POURQUOI SEULEMENT ÇA
// Survit au rechargement ce qu'un DOIGT a décidé : le plat posé sur un créneau,
// le repas sauté, les parts réglées, la course cochée puis rentrée, le stock
// réel, les réglages du foyer. Est recalculé tout ce que `calculer()` dérive —
// panier, chaînage, manques, offres, bilan de rangement. Persister un résultat
// de calcul, c'est se garantir qu'il divergera un jour de ses entrées, et que
// personne ne saura laquelle des deux valeurs est la vraie.
//
// ────────────────────────────────────────────────────────────────────────────
// LA CLÉ D'UN CRÉNEAU EST (JOUR, REPAS), JAMAIS SON INDEX.
//
// Le modèle manipule `choix[4]` : l'index d'un créneau dans une semaine
// construite à partir d'aujourd'hui. Persister cet index serait le bug le plus
// coûteux qu'on puisse écrire ici — il ne se voit pas le jour où on l'écrit.
// Ouvrez l'app mardi, posez un gratin sur le dîner de mercredi (index 8) ;
// rouvrez-la jeudi, et la semaine recommence à jeudi : l'index 8 désigne
// maintenant le dîner de samedi. Le gratin a déménagé de trois jours, sans que
// rien n'échoue, sans qu'aucun test ne rougisse.
//
// Une décision appartient à « mercredi 19 août, dîner ». C'est ce couple qui
// est stocké, et c'est au chargement qu'on le remet en face du bon index.
//
// CE QUI A CHANGÉ LE 20/09, ET QUE CE COMMENTAIRE NE DISAIT PAS ENCORE. La
// phrase ci-dessus repose entièrement sur un fait : quelqu'un a CHOISI
// mercredi. T88 a éteint l'agenda (`nav/jours.ts`), et depuis, personne ne
// choisit plus de jour — poser un plat le pose sur le pas où le fil en est. La
// clé reste juste, et pour la même raison qu'avant : l'index déménage, la date
// non. Mais la date est devenue une COORDONNÉE INTERNE, et une coordonnée
// interne n'a pas le droit de faire tomber une décision hors de la fenêtre
// pendant la nuit. C'est ce que `db/report.ts` répare, et c'est là qu'il faut
// lire la suite de cette histoire.
// ────────────────────────────────────────────────────────────────────────────

import type { Appris } from "../model/ticketCorrespondance";
import type { Echeance, Enveloppe } from "../model/budget";
import type { Classement, OperationEnBase } from "../model/reel";

/** Un compte vu dans un relevé. L'IBAN n'y est PAS : seulement son empreinte
 *  (l'identifiant) et quatre chiffres pour que l'écran le reconnaisse. */
export interface Compte {
  id: string;
  nom: string;
  /** Les quatre derniers chiffres du numéro de compte, pour l'œil. */
  fin: string;
  /** Le dernier jour couvert par un relevé importé. */
  jusquau: string;
}

export interface RegleClassement {
  motif: string;
  classement: Classement;
}

/** Le classement d'UNE opération, plus fort que la règle de son motif. */
export interface ExceptionClassement {
  cle: string;
  classement: Classement;
}
import Dexie, { type EntityTable } from "dexie";
import type { LotVise } from "../model/jeu";
import type { Evenement } from "../model/journal";
import type { EmitKind, Espace, RepasId } from "../model/types";

/** Un créneau décidé. Absent de la table = pas encore décidé, ce qui n'est pas
 *  la même chose que décidé vide (voir `plat: SAUTE`). */
export interface DecisionCreneau {
  /** `${jour}|${repas}` — voir `cleCreneau`. */
  cle: string;
  /** Date locale en `AAAA-MM-JJ`. */
  jour: string;
  repas: RepasId;
  /** Un identifiant de plat, `SAUTE`, ou `null` pour effacer sans oublier les
   *  parts qu'on avait réglées. */
  plat: string | null;
  /** `null` = les parts du foyer, quelles qu'elles soient au moment du calcul.
   *  Stocker la valeur du foyer figerait un chiffre qui doit suivre le foyer. */
  parts: number | null;
  /**
   * CE QUE LA CARTE DE 15 H A DIT « ICI » quand ce plat a été posé depuis
   * « Ce soir » — les ids d'achat, alias résolus. Absent partout ailleurs.
   *
   * LA LISTE NE DOIT DEMANDER QUE CE QUE LA CARTE A DIT MANQUER. « Il manque :
   * crème » au-dessus d'une liste qui réclame aussi le lait de coco rentré
   * samedi, c'est la carte et la liste qui se contredisent (19/10). La liste
   * lit `Jeu.gardeManger`, l'intersection de #32, qui ne voit pas les achats
   * rentrés — et c'est voulu : la faire lire le rejeu effacerait une ligne
   * sous le doigt de qui range ses courses.
   *
   * UN INSTANTANÉ, ÉCRIT UNE FOIS, AU GESTE. C'est ce qui le rend sûr : rentrer
   * un article APRÈS avoir posé le plat ne touche pas à cette liste, donc ne
   * retire rien de « Courses ». L'intersection reste intacte et garde sa
   * propriété (elle ne fait qu'ajouter des lignes) ; l'instantané ne retire que
   * ce que la carte affichait comme là au moment du tap, pour CE plat sur CE
   * créneau, et rien d'autre.
   *
   * OPTIONNEL, SANS MIGRATION : un champ non indexé s'ajoute sans version
   * (même geste que `LotStock.dluo`). Reposer un plat sans lui l'efface.
   */
  ici?: string[];
  /**
   * T142 — SUR UN DÎNER : les parts mises de côté pour le déjeuner de demain.
   * `parts` les COMPREND (c'est ce qu'on cuisine) ; la table en mange
   * `parts − midi`, et le reste part en boîtes. Absent partout ailleurs.
   */
  midi?: number;
  /**
   * T142 — SUR UN DÉJEUNER « reste réchauffé » : le plat de la veille qu'il
   * finit, pour que le midi dise « le reste de dahl » et pas « reste ».
   */
  de?: string;
  /**
   * LE LOT NOMMÉ POUR CE REPAS : « le chili du congélo, jeudi soir ». « Reste
   * réchauffé » accepte n'importe quel reste ; sans ce champ, il prenait le
   * premier du dépôt. `ref` est la clé du lot dans `stock`, `type` vérifie que
   * c'est toujours lui. Il suit le plat (parts réglées, report) et tombe avec
   * lui. Absent : le plat prend ce que le dépôt lui sert. Optionnel et non
   * indexé, donc sans migration, comme `ici`.
   */
  lot?: LotVise;
  /**
   * LES LIGNES QUE CE REPAS FAIT MAISON : des ids d'achat (alias résolus), un
   * doigt par ligne sur la fiche — « bouillon : fait maison ». Elles ne valent
   * que si un savoir-faire acquis remplace encore l'ingrédient (`Noeud.remplace`) :
   * sans lui, le champ dort et rien ne change. Suit le plat comme `lot`, et tombe
   * avec lui. Optionnel et non indexé, donc sans migration.
   */
  maison?: string[];
  /**
   * T235 — combien de parts en CUISINER, réglé sur la fiche. `parts` dit combien
   * on est à table ; ceci, la taille de la casserole. Suit le plat, tombe avec
   * lui. Absent : la taille habituelle. Non indexé, donc sans migration.
   */
  cuisine?: number;
  maj: number;
}

/** Une ligne de la liste de courses, et où elle en est.
 *
 *  DEUX ÉTATS, PAS UN : cocher, c'est dans le magasin ; rentrer, c'est à la
 *  maison. Seul le second change ce qu'on a. Les confondre ferait entrer au
 *  stock un article encore dans le caddie. */
export interface EtatCourse {
  /** `${id}|${unit}` — l'article agrégé du panier. */
  cle: string;
  coche: boolean;
  rentre: boolean;
  maj: number;
}

/** Un lot réellement présent chez soi. Le catalogue en fournit l'amorce ; à
 *  partir de là c'est la base qui fait foi, parce que c'est elle qu'un doigt
 *  corrige. */
export interface LotStock {
  id?: number;
  type: string;
  kind: EmitKind;
  qty: number | null;
  unite: string | null;
  /** En repas — l'unité du budget de rangement. */
  band: string;
  /** Où ça SE RANGE — la destination que la recette déclare. Le budget de
   *  rangement le compte, et c'est tout ce qu'il fait. */
  espace: Espace;
  /**
   * Où ça SE TROUVE, maintenant. Décide de laquelle des deux horloges compte.
   *
   * LA TABLE CONFONDAIT LES DEUX, ET C'EST CE QUI FAISAIT MENTIR LES CARTES.
   * `model/depot.ts` distingue `espace` et `location` depuis toujours ; la base,
   * elle, n'avait qu'un champ, et `journaliserCuisson` y écrivait la
   * DESTINATION. Mesuré sur le corpus : **81 emits sur 126 déclarent
   * `espace: congelo`**, donc près des deux tiers de ce qu'on cuisine entrait en
   * base comme étant déjà au congélateur — alors qu'on venait de le poser sur le
   * plan de travail. Deux conséquences, et la seconde est la pire : la carte
   * annonçait « 250 g du congélo » d'un bocal qui n'y est pas, et le lot courait
   * sur les 90 jours du congélateur au lieu de sa vraie fenêtre (médiane de ces
   * 81 emits : **3 jours**), donc ne vieillissait jamais et ne remontait jamais
   * comme urgent.
   *
   * OPTIONNEL, ET SANS MIGRATION. Même geste que `dluo` : Dexie n'indexe que ce
   * que `SCHEMAS` déclare, un champ non indexé s'ajoute sans version. Les lots
   * écrits avant retombent sur `espace` — ce qui est JUSTE pour l'amorce du
   * catalogue (elle porte un `location` réel) et faux pour ce qu'une cuisson a
   * produit avant ce correctif. On ne réécrit pas ces lots-là : personne ne sait
   * si le bocal de mardi a fini au congélateur ou non, et le deviner à leur
   * place fabriquerait la même certitude fausse dans l'autre sens.
   */
  location?: Espace;
  /** Date locale `AAAA-MM-JJ` : le jour où le lot est né. */
  born: string;
  /**
   * La date imprimée sur la boîte, `AAAA-MM-JJ`. Absente presque partout.
   *
   * PAS D'INDEX, PAS DE MIGRATION. Dexie n'indexe que ce que `SCHEMAS` déclare
   * et stocke l'objet tel quel : un champ optionnel non indexé s'ajoute sans
   * version, et les lots déjà écrits restent lisibles — ils n'en ont pas, ce qui
   * est exactement leur état.
   *
   * Elle n'arrive que GRATUITEMENT (scan, événement `entree`) : aucun écran ne
   * la demande. Voir `LotInitial.dluo`.
   */
  dluo?: string;
  /**
   * A3 — LE SOIR OÙ LE LOT A QUITTÉ LE CONGÉLATEUR, `AAAA-MM-JJ`. Posé par
   * « Sortir du congélo » avec `location: "frigo"`, dans la même écriture que
   * le drapeau du geste (`db/congelo.ts`). Il change d'horloge : voir
   * `DECONGELE_JOURS`. Même règle que `dluo` : optionnel, non indexé, sans
   * migration.
   */
  sortiLe?: string;
  /** Le plat qui l'a produit, si c'est nous. */
  origine: string | null;
  /**
   * T144 — LE DÉJEUNER MIS DE CÔTÉ DANS CE LOT : la date du midi qui le mange
   * (`AAAA-MM-JJ`) et ses parts, en repas. Une fois ce midi passé, le lot perd
   * ces parts (`repas.midisPasses`) — personne ne tape « je n'en ai plus » sur
   * des boîtes vidées à table, et les quatre boîtes restaient « pleines ».
   */
  midiLe?: string;
  midi?: number;
  maj: number;
}

/** Les réglages, en clé-valeur. Un tableau typé par réglage obligerait une
 *  migration à chaque nouveau bouton ; ici la forme vit dans le code qui lit. */
export interface Reglage {
  cle: string;
  valeur: unknown;
  maj: number;
}

/**
 * Un outil acquis ou un savoir-faire maîtrisé, DÉCLARÉ d'un doigt sur « Ce
 * qu'on sait faire ». Le catalogue dit ce que le foyer possède d'après son
 * équipement (`Noeud.acquis`) ; cette table dit ce que le foyer a ajouté
 * depuis. Les deux s'additionnent (`model/acquisitions.ts`) — une ligne ici
 * n'enlève jamais rien au catalogue.
 */
export interface Acquisition {
  /** L'id du nœud (`Noeud.id`). */
  noeud: string;
  /** Le jour local du geste, `AAAA-MM-JJ`. */
  le: string;
  maj: number;
}

/* ──────────────────────────────────────────────────────────── les versions */

// LA DISCIPLINE DES VERSIONS, écrite avant d'en avoir besoin.
//
// Dexie applique les versions dans l'ordre, une seule fois par base. Pour
// changer le schéma :
//
//   1. ajouter une entrée à `SCHEMAS` avec le numéro suivant, jamais modifier
//      une entrée existante — une base déjà migrée ne rejouera pas la v1 ;
//   2. si les données doivent être transformées, chaîner un `.upgrade()` sur
//      la nouvelle version dans `Base` ci-dessous ;
//   3. le test `schema.test.ts` épingle la version et les tables. Il rougira,
//      et c'est là qu'on se souviendra de l'étape 2.
//
// La v1 n'a pas d'`upgrade` : il ne s'exécuterait sur aucune base existante,
// puisqu'il n'en existe aucune. Une migration vide écrite « pour la forme »
// est une migration qu'on croit avoir testée.
export const VERSION = 7;

const SCHEMAS: Record<number, Record<string, string>> = {
  1: {
    // `jour` est indexé : la semaine se lit par plage de dates, pas par clé.
    creneaux: "cle, jour",
    courses: "cle",
    stock: "++id, type, espace",
    reglages: "cle",
  },
  // v2 — LE JOURNAL (T25). Dexie n'exige de redéclarer que ce qui change ;
  // les quatre tables de la v1 restent telles quelles.
  //
  // PAS D'`upgrade` ICI, ET C'EST JUSTE. Le journal démarre vide, et un
  // journal vide rejoue exactement l'amorce du catalogue — c'est-à-dire l'état
  // que l'app montrait avant cette version. Il n'y a donc aucune donnée
  // existante à transformer : écrire une migration « pour la forme » serait
  // écrire une migration qu'on croit avoir testée.
  //
  // `jour` est indexé parce que le rejeu lit par plage de dates, et `sorte`
  // parce que « la dernière observation de cet ingrédient » est la requête la
  // plus chaude du modèle.
  2: {
    evenements: "++id, jour, sorte",
  },
  // v3 — LA TABLE APPRISE DES TICKETS (T138). (enseigne, vendeur, libellé) →
  // ingrédient, ou `null` pour « pas pour la cuisine ». Elle démarre vide :
  // aucune donnée à transformer, donc pas d'`upgrade`, même raison que la v2.
  3: {
    libelles: "cle",
  },
  // v4 — LE BUDGET. Les échéances (charges fixes et provisions) et les
  // enveloppes mensuelles. Deux tables neuves qui démarrent vides : pas
  // d'`upgrade`, même raison que la v2. Les revenus et le solde du compte des
  // provisions vivent dans `reglages` (voir `db/budget.ts`) : un relevé et une
  // courte liste, pas de quoi justifier une table.
  //
  // RIEN N'EST INDEXÉ AU-DELÀ DE LA CLÉ : on lit toujours les tables entières,
  // une ou deux douzaines de lignes, et tout le reste se recalcule.
  4: {
    echeances: "id",
    enveloppes: "id",
  },
  // v5 — LES RELEVÉS. Les comptes (par EMPREINTE d'IBAN, jamais l'IBAN), les
  // opérations importées, et les règles de classement par motif. Trois tables
  // neuves, vides : pas d'`upgrade`. `jour` est indexé parce que le mois réel
  // se lit par plage de dates ; `compte` parce qu'on oublie un compte entier.
  5: {
    comptes: "id",
    operations: "cle, compte, jour",
    classements: "motif",
  },
  // v6 — LES EXCEPTIONS : un classement posé sur UNE opération, par sa clé,
  // qui l'emporte sur la règle de son motif et sur l'appariement. Table neuve,
  // vide : pas d'`upgrade`.
  6: {
    exceptions: "cle",
  },
  // v7 — LES ACQUISITIONS DÉCLARÉES : « On l'a », « On sait faire ». Table
  // neuve, vide : pas d'`upgrade`. Une base v6 s'ouvre et la trouve vide, ce
  // qui est exactement son état — rien de déclaré.
  7: {
    acquisitions: "noeud",
  },
};

export class Base extends Dexie {
  creneaux!: EntityTable<DecisionCreneau, "cle">;
  courses!: EntityTable<EtatCourse, "cle">;
  stock!: EntityTable<LotStock, "id">;
  reglages!: EntityTable<Reglage, "cle">;
  evenements!: EntityTable<Evenement & { id: number }, "id">;
  libelles!: EntityTable<Appris, "cle">;
  echeances!: EntityTable<Echeance, "id">;
  enveloppes!: EntityTable<Enveloppe, "id">;
  comptes!: EntityTable<Compte, "id">;
  operations!: EntityTable<OperationEnBase, "cle">;
  classements!: EntityTable<RegleClassement, "motif">;
  exceptions!: EntityTable<ExceptionClassement, "cle">;
  acquisitions!: EntityTable<Acquisition, "noeud">;

  constructor(nom = "intendance") {
    super(nom);
    for (const [n, stores] of Object.entries(SCHEMAS)) this.version(Number(n)).stores(stores);
  }
}

/**
 * Le schéma CUMULÉ, toutes versions confondues.
 *
 * Dexie n'exige d'une version que les tables qui CHANGENT : la v2 ne redéclare
 * pas les quatre tables de la v1, et c'est la bonne façon de l'écrire. Mais du
 * coup `SCHEMAS[VERSION]` ne décrit plus la base — seulement le dernier delta.
 * Rendre ce delta ferait dire à un test d'épinglage que la base ne porte qu'une
 * table, ce qui est faux, et le jour où ça compte c'est exactement le genre de
 * demi-vérité qui coûte cher.
 */
export const schemaDeclare = (): Record<string, string> => {
  const cumul: Record<string, string> = {};
  for (const n of Object.keys(SCHEMAS)
    .map(Number)
    .sort((a, b) => a - b))
    Object.assign(cumul, SCHEMAS[n]);
  return cumul;
};

/** L'instance de l'app. Les tests construisent la leur, sous un autre nom, pour
 *  ne pas se marcher dessus. */
export const base = new Base();

/* ───────────────────────────────────────────────────────────────── les clés */

/**
 * Le jour d'une date, en LOCAL.
 *
 * `toISOString()` serait faux ici et le serait discrètement : il convertit en
 * UTC, si bien qu'un mardi minuit à Paris (UTC+2) se raconte « lundi 22 h ».
 * Une décision posée sur le dîner de mardi se retrouverait rangée sous lundi,
 * une nuit sur deux selon l'heure d'été.
 */
export function jourISO(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const jj = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${jj}`;
}

export const cleCreneau = (jour: string, repas: RepasId): string => `${jour}|${repas}`;

export const cleArticle = (id: string, unit: string, variete?: string): string =>
  // T225 — la sorte au milieu : la clé finit toujours par son unité, et commence
  // toujours par son ingrédient.
  variete ? `${id}|${variete}|${unit}` : `${id}|${unit}`;
