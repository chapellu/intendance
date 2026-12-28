// Le mode guidé, sans son écran : la chauffe, le minuteur, la provenance.
//
// Trois choses vivent ici parce que ce sont des RÈGLES, et qu'une règle se
// vérifie sans monter un DOM : ce que `needs` dit du feu, ce qu'un minuteur
// doit faire quand le téléphone se verrouille, et d'où sort un ingrédient.
//
// Port de `apps/proto-shell/comptoir.js` (`CHAUFFE`, `ecranCuisine`).

import { POIDS_PIECE } from "../model/unites";
import { retenir } from "../model/remplacants";
import { commeIngredient, echelleTexte, facteurAffiche, facteurRegle, quantiteACuire, type Calcul } from "../model/calcul";
import { dejaLaPour, maisonPour, ROLES, type Choix, type Jeu } from "../model/jeu";
import { enBase, maisons } from "../model/noeuds";
import type { Catalogue, Espace, Etape, Foyer, Ingredient, Outil, Plat, Quantite } from "../model/types";
import { fmt } from "../ui/format";
import { phraseDesBoites, quantiteDuLot, vueDeLaSortie } from "./sortie.vue";

/* ───────────────────────────────────────────────────────────────── la chauffe */

export interface Chauffe {
  nom: string;
  /** 0 à 4 — les quatre barres de l'écran. Zéro veut dire « pas de feu », et
   *  c'est une information : on peut faire cette étape n'importe quand. */
  niveau: number;
}

// Le vocabulaire de `needs` appartient au compilateur de recettes ; cette table
// est la seule chose qui le traduise en quelque chose qu'une main comprenne.
const TABLE: { quand: string[]; chauffe: Chauffe }[] = [
  { quand: ["bake", "gratin"], chauffe: { nom: "Four", niveau: 3 } },
  // Le gril est une résistance de voûte, pas la chaleur tournante — `rules.yaml`
  // en fait une capacité distincte et l'écran doit suivre. Il tombait ici en
  // « Sans feu », ce qui est faux devant un plat qui colore sous 240 °C.
  { quand: ["grill"], chauffe: { nom: "Gril", niveau: 4 } },
  { quand: ["boil", "simmer-large"], chauffe: { nom: "Feu vif", niveau: 4 } },
  { quand: ["pan-fry"], chauffe: { nom: "Feu moyen", niveau: 3 } },
  { quand: ["simmer"], chauffe: { nom: "Feu doux", niveau: 2 } },
  { quand: ["steam"], chauffe: { nom: "Vapeur", niveau: 2 } },
  { quand: ["reheat"], chauffe: { nom: "Réchauffe", niveau: 1 } },
  // Un gaufrier chauffe, même si ce foyer n'en a pas : l'étape reste une
  // cuisson, et c'est à `outilDe` de dire qu'aucun outil ne la porte.
  { quand: ["gaufrier"], chauffe: { nom: "Gaufrier", niveau: 3 } },
];

export const SANS_FEU: Chauffe = { nom: "Sans feu", niveau: 0 };

/** La chauffe d'une étape. Le PREMIER besoin reconnu gagne : une étape qui
 *  mijote ET remue est une étape qui mijote. */
export function chauffeDe(e: Etape): Chauffe {
  return TABLE.find((t) => e.needs.some((n) => t.quand.includes(n)))?.chauffe ?? SANS_FEU;
}

/* ──────────────────────────────────────────────────────────────── le minuteur */

/**
 * L'état d'un minuteur, tel qu'il se range.
 *
 * UNE ÉCHÉANCE, PAS UN COMPTEUR. Le proto décrémentait une seconde par
 * `setInterval` ; c'est faux dès que l'onglet passe en arrière-plan, où les
 * navigateurs mobiles ralentissent les timers à un battement par minute — le
 * minuteur d'une cuisine, précisément quand on repose le téléphone. Une date de
 * fin ne se trompe jamais : elle ne compte rien, elle se compare.
 */
export type EtatMinuteur = { fin: number } | { reste: number } | null;

export interface Minuteur {
  /** En secondes. */
  reste: number;
  actif: boolean;
  sonne: boolean;
}

export function minuteur(etat: EtatMinuteur, minutes: number, maintenant: number): Minuteur {
  if (etat && "fin" in etat) {
    const reste = Math.max(0, Math.ceil((etat.fin - maintenant) / 1000));
    return { reste, actif: reste > 0, sonne: reste === 0 };
  }
  if (etat) return { reste: etat.reste, actif: false, sonne: false };
  return { reste: minutes * 60, actif: false, sonne: false };
}

/** Ce que fait le doigt : lancer, mettre en pause, reprendre, relancer. Un
 *  minuteur qui a sonné se relance depuis le début — c'est la seule chose
 *  qu'on puisse vouloir d'un minuteur terminé. */
export function basculerMinuteur(
  etat: EtatMinuteur,
  minutes: number,
  maintenant: number,
): EtatMinuteur {
  const m = minuteur(etat, minutes, maintenant);
  if (m.actif) return { reste: m.reste };
  if (etat && "reste" in etat) return { fin: maintenant + etat.reste * 1000 };
  return { fin: maintenant + minutes * 60 * 1000 };
}

/**
 * L'échéance à laquelle une alarme doit être armée — ou rien.
 *
 * LA RÈGLE EST ICI ET LE BRUIT EST DANS `pwa/alarme.ts`. Ce qui décide qu'il y
 * a quelque chose à annoncer appartient au minuteur ; ce qui sait comment un
 * téléphone fait du bruit appartient à la plateforme. Séparées, la première se
 * teste sans haut-parleur — et c'est elle qui se trompe.
 *
 * UNE ÉCHÉANCE DÉJÀ PASSÉE N'ARME RIEN, et ce n'est pas une garde défensive :
 * c'est le cas de tous les jours. On revient sur une fiche dont le minuteur a
 * sonné pendant qu'on était ailleurs ; le rouvrir ne doit pas faire sonner la
 * cuisine pour un événement d'il y a une heure.
 *
 * UN MINUTEUR EN PAUSE NON PLUS. Une pause n'a pas d'échéance du tout — c'est
 * exactement ce que dit la forme `{ reste }` — et lui en inventer une
 * réintroduirait le compteur que T12 a refusé.
 */
export function aArmer(etat: EtatMinuteur, maintenant: number): number | null {
  return etat && "fin" in etat && etat.fin > maintenant ? etat.fin : null;
}

/** Un minuteur lancé à une autre étape que celle qu'on lit. */
export interface MinuteurAilleurs {
  /** L'index de son étape. */
  etape: number;
  reste: number;
  sonne: boolean;
}

/** Au-delà, un minuteur fini n'est plus une nouvelle : c'est la fiche d'hier. */
const OUBLIE = 60 * 60 * 1000;

/**
 * Les minuteurs des AUTRES étapes qui ont encore quelque chose à dire — T223.
 *
 * AVANCER PENDANT QUE L'EAU CHAUFFE EST LE CAS NORMAL, et le minuteur
 * disparaissait avec son étape : il fallait revenir pour lire ce qu'il restait,
 * et revenir encore pour le faire taire. Celui qui finit le premier d'abord. Un
 * minuteur en pause se tait : il n'attend personne.
 */
export function minuteursAilleurs(
  etats: readonly EtatMinuteur[],
  etape: number,
  maintenant: number,
): MinuteurAilleurs[] {
  return etats
    .flatMap((e, n) => (n !== etape && e && "fin" in e && maintenant - e.fin < OUBLIE ? [{ n, fin: e.fin }] : []))
    .sort((a, b) => a.fin - b.fin)
    .map(({ n, fin }) => {
      const m = minuteur({ fin }, 0, maintenant);
      return { etape: n, reste: m.reste, sonne: m.sonne };
    });
}

/**
 * Est-ce que CETTE étape mérite un minuteur ?
 *
 * DEMANDÉ LE 15/09/2026, DEVANT LA BOLOGNAISE : « tu mets en permanence un
 * timer alors que je n'ai pas besoin de timer pour couper des légumes ». Le
 * guide en posait un dès que `minutes > 0`, c'est-à-dire sur 692 étapes sur
 * 692 — et le rendait donc invisible là où il compte.
 *
 * LA RÈGLE EST « LE TEMPS AGIT-IL SUR LE PLAT ? », PAS « Y A-T-IL DES MINUTES ? »
 * Les 8 minutes d'un émincé sont une ESTIMATION, celle qui sert à dire à quelle
 * heure s'y mettre ; les 40 minutes d'un mijotage sont une CUISSON, et la
 * dépasser change le plat. Un minuteur ne sait mesurer que la seconde. Les
 * minutes restent écrites sous le geste dans les deux cas : on ne cache pas la
 * durée, on cache le chronomètre.
 *
 * Trois façons pour le temps d'agir, et elles se lisent toutes dans le modèle :
 *
 * - **la chauffe** — quelque chose est sur le feu ou au four ;
 * - **l'attente** — la seconde horloge, un trempage, une pousse, une prise au
 *   frais. Le plat travaille tout seul, et `attenteSouple: false` dit même que
 *   le dépassement l'abîme ;
 * - **`surveille: false`** — on s'en va. C'est précisément le cas où il faut
 *   être rappelé, et le seul champ qui le déclare.
 *
 * Mesuré sur le corpus : 317 étapes sur 692 gardent un minuteur, 375 le
 * perdent. Aucune des 375 n'est une cuisson — ce sont des tailles, des
 * façonnages, des montages, des assaisonnements de fin.
 */
export function minuteurUtile(e: Etape): boolean {
  return chauffeDe(e).niveau > 0 || e.attente !== null || !e.surveille;
}

/* ────────────────────────────────────────────────────────── l'outil de l'étape */

export interface OutilEtape {
  /** Ce qui s'affiche. */
  texte: string;
  /** Vrai quand `texte` est une MANIÈRE DE FAIRE et non un nom d'ustensile —
   *  l'écran ne met en gras que les noms. */
  methode: boolean;
}

/**
 * Quel ustensile, pour cette étape-ci.
 *
 * DEMANDÉ LE MÊME JOUR, SUR L'ÉTAPE 2 DE LA BOLOGNAISE : « il me manquerait la
 * casserole à utiliser ». T74 avait posé la vaisselle DU PLAT en tête de fiche,
 * en laissant ouvert l'outil par étape (Workspace#59) faute d'une règle de
 * résolution. La règle existait déjà — elle vivait juste du mauvais côté du
 * mur : `compile.py` l'applique depuis toujours et l'imprime sur le plan texte
 * (« Chauffer l'huile — cocotte 7,5 L »), `export_json.py` en publie la table
 * dans `foyer.outils`, et le chargeur la jetait.
 *
 * LE RÉCIPIENT L'EMPORTE SUR L'APPAREIL quand l'étape déclare deux capacités.
 * `bake` + `gratin-vessel` résout sur le four ET sur les plats à gratin ; le
 * four est le moins utile des deux, parce que la ligne d'à côté dit déjà
 * « Chauffe : Four ». Les deux lignes sont complémentaires — l'une dit la
 * source de chaleur, l'autre dit dans quoi on met. Sans cette préférence le
 * premier besoin gagnerait, comme pour la chauffe, et nommerait deux fois la
 * même chose. Quatre étapes du corpus déclarent plusieurs besoins ; c'est peu,
 * mais la règle qui les départage doit se dire, pas se subir.
 *
 * LA RÉÉCRITURE L'EMPORTE SUR LE LIBELLÉ, parce qu'un repli ne se résume pas à
 * son nom : « au petit blender, en 2–3 fois, par impulsions courtes » est
 * l'instruction, « petit blender du mixeur plongeur » n'en est que le sujet.
 * 44 étapes sont dans ce cas.
 *
 * SILENCE SUR 374 ÉTAPES, ET C'EST LE MÊME SILENCE DÉLIBÉRÉ QUE T74 : 370
 * n'ont aucun `needs` — un montage, un assaisonnement —, et 4 en ont un que ce
 * foyer ne porte pas (le gaufrier, la machine à pain). Nommer un ustensile
 * qu'on n'a pas serait pire que se taire, et `compile.py` marque déjà ces
 * étapes « aucune solution avec l'équipement du foyer ».
 */
/**
 * CE QUE LE GUIDE DIT QUAND AUCUN OUTIL DU FOYER NE PORTE L'ÉTAPE — les mots
 * de `compile.py`. `outilDe` continue de se taire (il ne nomme pas un ustensile
 * qu'on n'a pas) ; c'est le guide qui, voyant l'étape sans outil
 * (`outilsQuiManquentALEtape`), le dit. Une manière, pas un nom : pas de gras.
 */
export const AUCUN_OUTIL: OutilEtape = { texte: "aucune solution avec l’équipement du foyer", methode: true };

export function outilDe(foyer: Foyer, e: Etape): OutilEtape | null {
  const dits = e.needs
    .map((n) => foyer.outils[n])
    .filter((o): o is Outil => o !== undefined && (o.label !== null || o.reecrit !== null));
  const recipient = dits.find((o) => foyer.vaisselle.some((v) => v.id === o.id));
  const o = recipient ?? dits[0];
  if (!o) return null;
  if (o.reecrit) return { texte: o.reecrit, methode: true };
  return { texte: sansModeContraire(o.label as string, e.action), methode: false };
}

/**
 * L'ÉTAPE DIT LE MODE DU FOUR, L'OUTIL NE LE CONTREDIT PAS. Le foyer déclare
 * « four chaleur tournante » ; l'étape du pain de mie dit « 180 °C en chaleur
 * statique ». Les deux lignes l'une sous l'autre se contredisaient : quand
 * l'étape nomme un mode, l'outil se contente de dire « four ».
 */
const MODES_DU_FOUR = /\s*(?:à |en )?(?:chaleur tournante|tournante|chaleur statique|statique|grill?|gril|chaleur brassée)\b/i;
export function sansModeContraire(label: string, action: string): string {
  if (!/four/i.test(label) || !MODES_DU_FOUR.test(label) || !MODES_DU_FOUR.test(action)) return label;
  return label.replace(MODES_DU_FOUR, "").trim();
}

/* ─────────────────────────────────────────────────────────── les ingrédients */

export interface Provenance {
  label: string;
  /** Vrai quand la ligne finit sur la liste de courses. */
  acheter: boolean;
  /** T167 — l'ingrédient que la ligne prend vraiment, quand c'est un
   *  remplaçant : « farine de grand épeautre » sous « farine T110 ». */
  avec?: { id: string; nom: string; ratio: number };
}

/**
 * D'où sort un ingrédient, vu de la fiche.
 *
 * Version courte de `calcul.provenance` : ici on n'a pas le dépôt sous la main,
 * et on ne prétend pas savoir si le lot existe. « base » veut dire « ça vient
 * d'un autre plat » — la fiche dit quoi acheter, la semaine dit si c'est là.
 *
 * ELLE PREND LE JEU, ET PLUS LE CATALOGUE. Le garde-manger de la fiche était le
 * JUMEAU du bug de `calcul.provenance` : les deux interrogeaient la liste figée
 * de l'export, donc la fiche écrivait « au garde-manger » en face d'un
 * ingrédient dont l'utilisateur venait de constater qu'il n'en restait rien.
 * Réparer la liste de courses sans réparer la fiche aurait laissé les deux
 * écrans se contredire — et c'est la fiche qu'on lit au moment de cuisiner.
 */
export function provenanceIngredient(
  jeu: Jeu,
  ing: Ingredient,
  /** Le créneau et le plat de la fiche, pour lire ce que la carte de 15 h
   *  disait là (`Jeu.dejaLa`) — la liste le lit, la fiche doit dire pareil. */
  ou?: { i: number; plat: string },
  /** Ce que le rejeu du journal porte en ce moment, achats rangés compris.
   *  « J'en ai », touché sur la fiche, y entre : sans lui la ligne restait
   *  « à acheter » sous le doigt qui venait de dire le contraire. */
  enStock?: ReadonlySet<string>,
  /** T167 — ce qu'un doigt a choisi sur la fiche, parmi l'original et ses
   *  remplaçants. Absent, la ligne prend ce qui est là. */
  choisi?: string | null,
): Provenance {
  const { catalogue } = jeu;
  if (ing.base) return { label: "base", acheter: true };
  const alias = (id: string) => catalogue.rayons.aliases[id] ?? id;
  const deja = ou ? dejaLaPour(jeu, ou.i, ou.plat) : [];
  const ou1 = (cid: string): Provenance | null => {
    if (catalogue.rayons.placard.includes(cid)) return { label: "placard", acheter: false };
    if (enStock?.has(cid)) return { label: "en stock", acheter: false };
    // Le relevé dit qu'il en reste. La fiche ne promet pas la quantité — elle ne
    // la connaît pas —, elle dit seulement d'aller voir avant de partir acheter.
    if (jeu.gardeManger.includes(cid)) return { label: "au garde-manger", acheter: false };
    if (deja.includes(cid)) return { label: "déjà là", acheter: false };
    return null;
  };
  const r = retenir(ing, (cid) => ou1(cid) !== null, alias, choisi);
  const p = ou1(alias(r.id)) ?? { label: "à acheter", acheter: true };
  return r.remplacant ? { ...p, avec: { id: r.id, nom: r.remplacant.nom, ratio: r.ratio } } : p;
}

/**
 * « FAIT MAISON » À CÔTÉ D'UNE LIGNE ACHETÉE : ce que la fiche propose, ou rien.
 *
 * Rien tant qu'aucun savoir-faire acquis ne remplace l'ingrédient (`maisons`) :
 * sans lui, la fiche est celle d'avant. Rien non plus pour une fiche qu'on LIT
 * sans que le créneau porte ce plat — le choix se range sur un repas, pas sur
 * une recette feuilletée pour décider.
 */
export interface MaisonDeLaLigne {
  /** L'id d'achat, alias résolu : ce que `DecisionCreneau.maison` range. */
  id: string;
  /** Le titre de la base qui le remplace : « Bouillon de légumes maison ». */
  base: string;
  /** Ce que la ligne devient en base, à l'échelle du plat. */
  quantite: Quantite;
  choisi: boolean;
}

export function maisonDeLaLigne(jeu: Jeu, i: number, p: Plat, x: Ingredient, f: number): MaisonDeLaLigne | null {
  if (i < 0 || jeu.choix[i] !== p.id || x.base) return null;
  const id = jeu.catalogue.rayons.aliases[x.id] ?? x.id;
  const m = maisons(jeu.catalogue).get(id);
  const quantite = m && enBase(m, x.qty * f, x.unit);
  if (!m || !quantite) return null;
  return { id, base: m.base.titre, quantite, choisi: maisonPour(jeu, i, p.id).includes(id) };
}

/**
 * La ligne telle qu'on la cuisine AVEC SON REMPLAÇANT — T198.
 *
 * « 2 courgettes » prises au sachet surgelé ne se comptent pas : elles se
 * pèsent. Quand la recette compte à la pièce un légume qui a un poids
 * (`POIDS_PIECE`) et que c'est un remplaçant qui sert, la fiche dit les
 * grammes à sortir du sachet, et rappelle la pièce : « 400 g (2 courgettes) ».
 * Sinon, la quantité du remplaçant dans l'unité de la ligne, comme avant.
 */
export function ligneAvecRemplacant(
  x: Ingredient,
  avec: { id: string; ratio: number } | undefined,
  alias: (id: string) => string = (id) => id,
): { ing: Ingredient; pieces: number | null } {
  if (!avec) return { ing: x, pieces: null };
  const poids = POIDS_PIECE[alias(x.id)];
  if (poids != null && (x.unit === "pièce" || x.unit === "piece") && alias(avec.id) !== alias(x.id))
    return { ing: { ...x, id: avec.id, qty: x.qty * avec.ratio * poids, unit: "g" }, pieces: x.qty };
  return { ing: { ...x, id: avec.id, qty: x.qty * avec.ratio }, pieces: null };
}

/* ────────────────────────────────────────────────────────────────── le rôle */

/**
 * Ce que la fiche dit du rôle, ou rien.
 *
 * `portions_eq` EST UN NOMBRE DONT LE SENS DÉPEND DU RÔLE, et c'était déjà
 * écrit six fois dans le corpus avant que le champ existe : « 4 en plat
 * principal, 6 à 8 en entrée » (p. 29), « 6 samoussas par personne en plat, 3
 * en entrée », « en entrée d'après le livre ; doubler pour un plat » (p. 45).
 * La fiche affiche « on en cuisine 6 » : sans cette phrase, ces six parts se
 * lisent comme six dîners.
 *
 * MUETTE SUR UN `plat`, qui est 121 recettes sur 138 : répéter « c'est un
 * plat » sous chaque fiche apprendrait à ne plus lire la ligne, et c'est
 * justement le jour où elle dit autre chose qu'elle doit se voir.
 */
export function phraseDuRole(p: Plat): string | null {
  if (p.role === "plat") return null;
  if (p.role === "base") return "C’est une base : elle entre dans un autre plat.";
  if (p.role === "boisson") return "C’est une boisson, pas un repas.";
  return `Ces parts se comptent en ${ROLES[p.role].nom}.`;
}

/* ──────────────────────────────────────────────────────────────── à table */

export interface LigneATable {
  id: string;
  nom: string;
  /** Déjà mis à l'échelle, prêt à afficher — « 125 g ». */
  quantite: string;
  prov: Provenance;
}

/**
 * Ce qui se sert À CÔTÉ, pour que le plat fasse un repas.
 *
 * DEMANDÉ LE 22/09/2026 : « il manque toujours les accompagnements, je n'ai pas
 * un repas complet ». La fiche s'arrêtait à la dernière étape — pour les
 * escalopes, « enfourner 10 min » — alors que le livre, lui, finit par
 * « servir avec une salade verte et du riz ».
 *
 * L'ÉCHELLE N'EST PAS CELLE DU PLAT, et c'est la même règle qu'au panier. Un
 * plat qui se garde se cuisine en LOT ENTIER (`facteur`), six escalopes pour un
 * foyer de deux et demi ; le riz, lui, se fait pour ceux qui sont à table ce
 * soir. Passer `f` ici afficherait « 300 g de riz » sous une assiette qui en
 * demande 125.
 */
export function aTable(
  jeu: Jeu,
  p: Plat,
  parts: number,
  i = -1,
  enStock?: ReadonlySet<string>,
): LigneATable[] {
  const f = parts / p.portions;
  return p.avec.map((a) => {
    const ing = commeIngredient(a);
    return { id: a.id, nom: a.nom, quantite: echelleTexte(ing, f), prov: provenanceIngredient(jeu, ing, { i, plat: p.id }, enStock) };
  });
}

/* ─────────────────────────────────────────────────────────────────── le crédit */

export interface Credit {
  texte: string;
  /** L'adresse où la prose est restée, quand il y en a une. 5 sources sur 117. */
  url: string | null;
}

/**
 * D'où vient la recette, en une phrase.
 *
 * LE MOT « PROVENANCE » ÉTAIT DÉJÀ PRIS par `provenanceIngredient`, qui répond à
 * une tout autre question — d'où sort un ingrédient, du placard ou des courses.
 * L'utilisateur dit « provenance » pour l'auteur et l'ouvrage ; le code dit
 * `credit`, parce que deux sens du même mot dans un même fichier finissent
 * toujours par se confondre à la relecture.
 *
 * PAS DE GABARIT À COMPOSER : `ouvrage` est déjà une phrase affichable, page
 * comprise — « La cuisine bio du quotidien, Terre vivante, p. 116 ». `page`
 * existe en structuré dans le corpus et reste hors de l'export, parce que deux
 * orthographes du même nombre finissent par diverger.
 *
 * LES 21 PLATS DU FOYER DISENT QUELQUE CHOSE, ILS NE SE TAISENT PAS. Le silence
 * se lirait comme une donnée manquante alors que c'est une réponse : ces plats
 * n'ont pas de source parce qu'ils sont à nous. (Retenu contre l'autre option —
 * ne rien afficher — parce qu'un champ vide sur un quart du catalogue ressemble
 * à un bug.)
 */
export function credit(plat: Plat): Credit {
  const s = plat.source;
  // T159 — « RECETTE DU FOYER » LAISSAIT CROIRE À UNE RECETTE DE FAMILLE. Ces
  // fiches ont été écrites pour l'app (2026-10-18 et après) : le dire, pour
  // qu'on ne les cherche pas dans un livre.
  if (!s) return { texte: "Écrite pour l’app — dans aucun livre", url: null };
  return { texte: `${s.auteur} — ${s.ouvrage}`, url: s.url };
}

/* ────────────────────────────────────────────────────────────── la vaisselle */

/**
 * L'ustensile à sortir avant de commencer, taille comprise — ou rien.
 *
 * `plat.vaisselle` est résolu par le compilateur sur 66 des 138 plats, et la
 * taille est DANS le libellé : « sauteuse 28 cm » (49), « cocotte 7,5 L » (15),
 * « casseroles 2,6 L / 1,6 L » (2). On l'affiche, on ne le calcule pas.
 *
 * LES 72 PLATS SANS VAISSELLE NE MONTRENT RIEN. Silence délibéré : le
 * compilateur n'a pas trouvé d'ustensile à nommer, et en inventer un serait
 * pire que se taire.
 *
 * AUCUN AVERTISSEMENT DE DÉBORDEMENT ICI, ET C'EST UNE MESURE, PAS UN OUBLI.
 * Le ticket demandait de chercher qui lit déjà `facteurMax` avant d'ajouter une
 * phrase. Réponse : trois endroits le lisent, et deux l'ÉCRIVENT déjà —
 * `parts.vue.cuisson()` dit « ⚠ Ça ne tient pas dans {label} — ×N au plus » et
 * `offres.reserves()` dit « il faut deux tournées ». Le répéter en tête de fiche
 * serait le troisième libellé du même fait. Ce qui manquait n'était pas
 * l'alerte — elle existe depuis les offres — c'était le nom de l'ustensile
 * quand tout va bien.
 *
 * ⚠ CE RAISONNEMENT TENAIT POUR LA FICHE, ET IL A LAISSÉ UN TROU — T112. Les
 * deux libellés qui existaient vivent sur des écrans qu'on ne traverse plus en
 * cuisinant : l'écran des parts ne se rejoint que par « Changer », les offres
 * par une passe. L'année simulée a passé la mitonnée de la Toussaint, à 8, dans
 * une sauteuse prévue pour ×1, sans qu'aucun écran le dise. Le fait se dit donc
 * désormais une troisième fois, mais à UN endroit choisi — la mise en place,
 * juste avant d'attraper le récipient — et par `recipient()`, pas ici : cette
 * fonction reste un libellé, et la fiche comme le résumé gardent leur ligne
 * neutre.
 *
 * Ça ne préjuge pas de Workspace#57 ni de #59 : l'outil PAR ÉTAPE demande une
 * règle de résolution qui n'est pas tranchée. Le `vaisselle` du plat, lui, est
 * déjà résolu.
 */
export function aSortir(plat: Plat): string | null {
  return plat.vaisselle?.label ?? null;
}

/* ──────────────────────────────────────────────────────────────── l'avancement */

/** Ce qu'il reste à faire, et sur combien. Les minutes des étapes DÉJÀ faites
 *  ne comptent plus : c'est la seule façon que « reste 25 min sur 50 » veuille
 *  dire quelque chose devant une casserole. */
export function avancement(steps: Etape[], etape: number): { reste: number; total: number } {
  return {
    reste: steps.slice(etape).reduce((a, x) => a + x.minutes, 0),
    total: steps.reduce((a, x) => a + x.minutes, 0),
  };
}

/* ────────────────────────────────────────────────── le plat qu'on n'a pas écrit */

export interface SansRecette {
  /** L'étiquette de la carte, courte : elle partage la ligne avec le reste. */
  court: string;
  /** Ce que la fiche en dit, en entier. */
  long: string;
}

/**
 * Ce qu'on dit d'un plat entré « niveau plan » — titre, temps, ingrédients,
 * apports, et pas d'étapes.
 *
 * TROISIÈME CHEMIN, CHOISI PAR L'UTILISATEUR LE 15/09/2026. Il y en avait trois
 * devant un plat sans étapes : lui en écrire (T76, fait pour les quinze du
 * répertoire), ne pas le proposer (T77, qui filtrait), ou **le proposer en le
 * disant**. Le filtre est retiré ; cette fonction est ce qui le remplace.
 *
 * ET C'EST LE RAISONNEMENT DES PARIS DE T33, APPLIQUÉ AUX ÉTAPES. Le dépôt
 * l'avait déjà écrit pour le placard : « retirer ces plats ferait rétrécir les
 * propositions à mesure que la confiance vieillit ; substituer en silence
 * produirait un plat qu'on ne peut pas contredire. On parie donc, et on
 * l'écrit. » Un plat sans recette est le même cas : le retirer rétrécit la
 * semaine pour une lacune de saisie, et le servir muet est ce qui a produit la
 * plainte du 14/09.
 *
 * CE QUI MANQUE EST LA RECETTE, PAS LE PLAT — et la phrase doit le dire dans cet
 * ordre. Le temps, les quantités et les apports sont justes : ils viennent du
 * même catalogue que les autres, ils ont passé le même `verifier.py`. Une
 * formule du genre « plat incomplet » salirait des données qui ne le sont pas.
 * Ce sont d'ailleurs des plats du foyer, que la maison sait déjà faire ; le
 * guide pas-à-pas est un confort, pas une condition.
 *
 * ELLE S'APPUIE SUR `cuisinable` ET PAS SUR `steps.length`, alors que l'export
 * dérive le premier du second. Deux raisons : c'est le champ que le catalogue
 * DÉCLARE — `est_cuisinable()` porte la définition, et la dupliquer ici la
 * ferait diverger le jour où elle bougera —, et le chargeur refuse désormais un
 * export où les deux se contredisent, ce qui fait qu'il n'y a qu'une vérité.
 */
export function sansRecette(plat: Plat): SansRecette | null {
  if (plat.cuisinable) return null;
  return {
    court: "sans recette écrite",
    long:
      "Ce plat n’a pas encore ses étapes. Les ingrédients, les quantités et le " +
      "temps sont justes — c’est le pas-à-pas qui manque.",
  };
}
/* ────────────────────────────────────────────────────────── lire, ou cuisiner */

/**
 * La fiche est-elle ouverte pour LIRE une recette, ou pour cuisiner ce que le
 * créneau porte ? — T91.
 *
 * DEUX GESTES QUI N'ONT QUE L'ÉCRAN EN COMMUN. Depuis une carte de « Proposer »
 * ou du fil, on ouvre une recette pour DÉCIDER de la poser : on veut les
 * quantités, le temps et la suite des gestes d'un coup d'œil, et on repart
 * choisir. Depuis « Aujourd'hui », on l'ouvre les mains dans la farine : une
 * étape par écran, un minuteur, et le stock qui descend à la fin. Servir le
 * mode guidé au lecteur lui demandait de feuilleter neuf écrans pour savoir ce
 * qu'il y a dans le plat.
 *
 * C'EST L'URL QUI PORTE LA DIFFÉRENCE, ET ELLE LA PORTAIT DÉJÀ. Le bouton
 * « Fiche » des cartes nomme le plat parce que le créneau porte peut-être
 * encore autre chose (T11) ; « En cuisine », lui, ne nomme rien et laisse le
 * créneau répondre. Un plat nommé qui n'est pas celui du créneau est donc, par
 * construction, un plat qu'on lit sans l'avoir posé — aucun champ nouveau, et
 * rien à garder d'accord entre deux endroits.
 *
 * `pose` VAUT `null` HORS SEMAINE, et c'est le bon défaut : un créneau sorti de
 * la fenêtre glissante ne porte rien qu'on puisse cuisiner, donc tout ce qu'on
 * peut y faire est lire.
 */
export function pourLire(platUrl: string | undefined, pose: Choix): boolean {
  return platUrl !== undefined && platUrl !== pose;
}

/**
 * Pour combien on cuisine, dont demain midi, et le facteur de la recette — T232.
 *
 * LIRE UN AUTRE PLAT NE LUI PRÊTE PAS LES PARTS DU PLAT PRÉVU. « Je lance ça »
 * agrandit le dîner de trois parts pour demain midi ; ouvrir ensuite la fiche
 * d'un velouté disait « pour 5,5 ce soir » à une table de 2,5, au facteur du
 * plat prévu — et le cuisiner notait 5,5 parts mangées. Le midi mis de côté
 * reste à son plat.
 */
export function mesureDeLaFiche(
  jeu: Pick<Jeu, "parts" | "midi" | "catalogue" | "aCuisiner">,
  calc: Pick<Calcul, "facteurs">,
  i: number,
  p: Plat,
  lecture: boolean,
  /** T235 — les parts à cuisiner réglées sur une fiche qu'on lit seulement. */
  lues: number | null = null,
): { parts: number; midi: number; f: number; cuisinees: number | null } {
  const deCote = lecture ? 0 : ((i >= 0 ? jeu.midi?.[i] : null) ?? 0);
  const midiDuPlan = (i >= 0 ? jeu.midi?.[i] : null) ?? 0;
  const parts = (i >= 0 ? jeu.parts[i] : undefined) ?? jeu.catalogue.foyer.parts;
  const table = parts - midiDuPlan;
  const regle = i >= 0 ? jeu.aCuisiner?.[i] : null;
  const cuisinees = lecture ? lues : regle && regle.plat === p.id ? regle.parts : null;
  if (cuisinees) {
    const f = facteurRegle(p, table, cuisinees);
    const total = f * p.portions;
    // CE QUI NE SE GARDE PAS SE MANGE : huit parts d'un plat sans reste, c'est
    // huit à table. Et on ne mange pas plus qu'on ne cuisine.
    const aTable = seGarde(p) ? Math.min(table, total) : Math.max(0, total - deCote) || total;
    const midi = Math.min(deCote, Math.max(0, total - aTable));
    return { parts: aTable + midi, midi, f, cuisinees: total };
  }
  if (lecture) return { parts: table, midi: 0, f: facteurAffiche(p, table), cuisinees: null };
  return { parts, midi: deCote, f: (i >= 0 ? calc.facteurs[i] : undefined) || facteurAffiche(p, parts), cuisinees: null };
}

/** Le reste de ce plat a-t-il une place prévue ? La règle de `facteur`. */
const seGarde = (p: Plat): boolean => p.emits.some((e) => e.congelo || e.kind === "reste-plat");

/** « 2,5 à table, 3 pour demain midi ; le reste se garde. » */
export function phraseDesParts(parts: number, midi: number, garde: boolean): string {
  const table = midi ? `${fmt(parts - midi)} à table, ${fmt(midi)} pour demain midi` : `${fmt(parts)} à table`;
  return `${table}${garde ? " ; le reste se garde" : ""}.`;
}

/**
 * Le temps d'un plat, et la part qui ne demande à personne d'être là.
 *
 * `libre` EST LA MOITIÉ DE LA DÉCISION, pas un ornement. « 1 h 10 » se lit
 * comme un refus un mardi soir ; « 1 h 10, dont 55 min sans surveiller » se lit
 * comme un plat qu'on lance et qu'on oublie. Le guide le dit déjà, mais étape
 * par étape (« Sans surveiller. ») et donc trop tard : au moment de choisir, on
 * n'a pas ouvert les neuf écrans. Le résumé doit le dire d'un coup, sinon il
 * cache exactement ce qui fait poser ou non.
 *
 * `total` PASSE PAR `avancement` plutôt que de refaire la somme : deux
 * additions du même temps finiraient par ne plus dire le même chiffre le jour
 * où l'une des deux apprendrait quelque chose (un repos, une attente).
 */
export function tempsDuPlat(steps: Etape[]): { total: number; libre: number } {
  return {
    total: avancement(steps, 0).total,
    libre: steps.reduce((a, x) => a + (x.surveille ? 0 : x.minutes), 0),
  };
}

/* ──────────────────────────────────────────────────────────── la mise en place */

export interface Recipient {
  /** Le libellé du catalogue, taille comprise — « cocotte 7,5 L ». */
  label: string;
  tient: boolean;
  /** Combien de fois il faut remplir le récipient. 1 quand ça tient. */
  tournees: number;
  /** Ce que la mise en place en dit, prêt à afficher. */
  phrase: string;
}

/**
 * L'ustensile du plat ET S'IL TIENT, au facteur qu'on cuisine vraiment — T112.
 *
 * LE DÉBORDEMENT NE SE DISAIT QUE SUR L'ÉCRAN DES PARTS, ET PLUS RIEN NE Y
 * MÈNE SANS « CHANGER ». `parts.vue.cuisson()` et `offres.reserves()` l'écrivent
 * tous les deux, et `aSortir()` refusait d'en faire un troisième libellé — voir
 * son commentaire, qui raisonnait juste pour la FICHE. L'année simulée a montré
 * ce que ce raisonnement laissait passer : la Toussaint à 8 a cuisiné la
 * mitonnée dans une sauteuse prévue pour ×1, et aucun écran de la cuisson ne
 * l'a dit. La mise en place est le dernier moment où sortir un autre récipient
 * ne coûte rien ; c'est donc là que le fait se dit, et seulement là.
 *
 * `f` EST LE FACTEUR QUE LA FICHE AFFICHE — `calc.facteurs[i]`, qui sait qu'une
 * offre a agrandi le lot —, pas celui que `cuisson()` recalcule depuis les
 * parts. La même phrase sur deux facteurs différents dirait deux choses.
 *
 * LE NOMBRE DE TOURNÉES EST CALCULÉ, PAS PROMIS À DEUX. `offres.reserves()`
 * écrit « il faut deux tournées » parce qu'une offre ne dépasse jamais du
 * double ; une table de huit sur un plat à ×1 en demande trois.
 *
 * MESURÉ LE 2026-10-16 : aux 2,5 parts du foyer, aucun des 77 plats à
 * vaisselle ne déborde — la phrase ne parle donc que le jour où l'on reçoit. À
 * 8, 61 sur 77 débordent, tous en deux tournées.
 *
 * `null` SUR LES 61 PLATS SANS VAISSELLE : rien ne les borne, et inventer un
 * récipient serait pire que se taire — même silence que `aSortir()`.
 */
export function recipient(p: Plat, f: number): Recipient | null {
  const v = p.vaisselle;
  if (!v) return null;
  const tient = f <= v.facteurMax + 1e-9;
  const tournees = tient ? 1 : Math.ceil(f / v.facteurMax - 1e-9);
  return {
    label: v.label,
    tient,
    tournees,
    phrase: tient
      ? `Ça tient : ×${fmt(f)} pour ×${fmt(v.facteurMax)} au plus.`
      : `⚠ Ça ne tient pas dans ${v.label} — ×${fmt(v.facteurMax)} au plus, et on en ` +
        `cuisine ×${fmt(f)} : il faut ${tournees} tournées, ou un plus grand récipient.`,
  };
}

/** Une destination de la sortie, vue d'AVANT la cuisson : ce qu'on y mettra, et
 *  dans quoi. */
export interface ARanger {
  location: Espace;
  /** « 500 g » ou « 2 repas » — `quantiteDuLot`, le même mot que la sortie. */
  quantite: string;
  /** « 2 × bocaux Le Parfait 0,75 L », ou `null` quand le foyer n'a déclaré
   *  aucun contenant pour cet espace. */
  boites: string | null;
}

export interface MiseEnPlace {
  /** Les minutes des étapes, comme le résumé de T91 et le bandeau du guide. */
  total: number;
  /** Les minutes où quelqu'un doit être devant : `total − libre`. */
  actif: number;
  libre: number;
  recipient: Recipient | null;
  ranger: ARanger[];
  /** Le plat ne laisse rien : la sortie dira « tout part dans les assiettes ». */
  rien: boolean;
}

/**
 * Tout ce qu'il faut sortir avant l'étape 1 — T112, demandé le 2026-10-16.
 *
 * AUCUN CHIFFRE NOUVEAU : TOUT ÉTAIT CALCULÉ, AILLEURS. Les ingrédients aux
 * parts du créneau sont ceux d'`Ingredients` (l'écran les rend lui-même, avec
 * `echelleTexte` et le même `f`) ; le temps vient de `tempsDuPlat` ; les boîtes
 * viennent de `vueDeLaSortie`, appelée telle quelle — c'est la sortie de T99
 * vue d'avant, et la même fonction garantit que la mise en place annonce les
 * boîtes que la sortie demandera. Si la sortie apprend à compter ses
 * contenants (T109), la mise en place l'apprend avec elle.
 *
 * LE TEMPS ACTIF EST `total − libre`, ET PAS `actifMin`. Le corpus porte un
 * `active_min` déclaré par l'ouvrage sur 122 plats ; mesuré le 2026-10-16, il
 * ne coïncide avec la somme des étapes surveillées que sur 18 d'entre eux — les
 * carrés sablés disent 2 min actives pour 41 min de gestes surveillés. Afficher
 * `actifMin` à côté d'un total tiré des étapes mettrait sur le même écran deux
 * chiffres qui ne s'additionnent pas, ce que `tempsDuPlat` refuse déjà (« deux
 * additions du même temps finiraient par ne plus dire le même chiffre »).
 */
export function miseEnPlace(p: Plat, parts: number, f: number, foyer: Foyer): MiseEnPlace {
  const t = tempsDuPlat(p.steps);
  const v = vueDeLaSortie(p, parts, f, foyer);
  return {
    total: t.total,
    actif: t.total - t.libre,
    libre: t.libre,
    recipient: recipient(p, f),
    ranger: v.lots.map((l) => ({
      location: l.location,
      quantite: quantiteDuLot(l),
      boites: l.boites.length ? phraseDesBoites(l.boites) : null,
    })),
    rien: v.rien,
  };
}

/**
 * La mise en place a-t-elle encore quelque chose à dire ? — T112.
 *
 * ELLE NE S'AFFICHE QU'AVANT LA PREMIÈRE ÉTAPE, ET UNE SEULE FOIS. `passee` est
 * le réglage persisté par « C'est parti » ; `etape` est l'avancement que le
 * guide persiste déjà. Les deux sont lus parce qu'une cuisson commencée AVANT
 * ce ticket n'a jamais posé le premier : quelqu'un rouvrant sa fiche à l'étape
 * 5 sur 9 n'a pas à repasser par la liste de ce qu'il a déjà sorti.
 *
 * UN PLAT SANS ÉTAPES N'A QUE SA MISE EN PLACE, et elle reste donc affichée :
 * c'est l'écran qui porte son « Terminer ».
 */
export function montrerMiseEnPlace(steps: Etape[], etape: number, passee: boolean): boolean {
  if (!steps.length) return true;
  return !passee && etape === 0;
}

/* ─────────────────────────────────────────────────── la quantité de l'étape */

export interface LigneEtape {
  ref: string;
  nom: string;
  /** Mise à l'échelle comme la liste des ingrédients — « 250 g ». */
  quantite: string;
  /** Les AUTRES étapes (numérotées à partir de 1) qui nomment la même ligne. */
  aussi: number[];
}

/**
 * Ce que l'étape `n` prend, aux parts du créneau — T113.
 *
 * `uses` VOYAGEAIT DEPUIS T72 ET AUCUN ÉCRAN NE LE LISAIT. Le chargeur le
 * garde — l'export le porte sur 213 étapes de 56 plats (198 sur 50 avant T113), et `Ingredient.ref`
 * existe précisément pour qu'il se résolve —, mais le guide n'en faisait rien :
 * on lisait « Ajouter les lentilles » et il fallait ouvrir « Ingrédients » pour
 * savoir combien. C'est Workspace#58, laissé ouvert par T84 dans ces termes :
 * « `uses` × le facteur que l'écran tient déjà ».
 *
 * LA MÊME ÉCHELLE QUE LA LISTE, SANS EXCEPTION. `echelleTexte(x, f)` avec le
 * `f` de la fiche : une quantité d'étape qui ne retomberait pas sur celle de la
 * liste ferait douter des deux.
 *
 * UNE LIGNE NOMMÉE PAR PLUSIEURS ÉTAPES GARDE SA QUANTITÉ ENTIÈRE, ET LE DIT.
 * 26 lignes du corpus sont dans ce cas, et `uses` ne porte aucune fraction. La
 * plupart sont un même ingrédient préparé puis versé — les carottes râpées à
 * l'étape 1 et mélangées à l'étape 3 : c'est bien la quantité entière, deux
 * fois. Quelques-unes sont partagées — l'huile du riz et celle des légumes —,
 * et là, couper en parts égales inventerait un chiffre que la recette ne donne
 * pas. On affiche donc la ligne entière avec « aussi à l'étape N » : vrai dans
 * le premier cas, et dans le second ça dit de ne pas tout verser.
 *
 * T140 : AVEC LE CATALOGUE, LA BOÎTE ENTIÈRE SE DIT ICI AUSSI (`quantiteACuire`) —
 * l'étape qui verse le maïs annonce la boîte, comme la liste.
 *
 * TROIS RÉPONSES, PAS DEUX, comme le champ lui-même (voir `Etape.uses`) :
 * `null` quand la recette n'a pas le lien — l'écran le dit —, `[]` quand l'étape
 * ne verse rien, et la liste sinon. Une référence qui ne se résout pas est
 * sautée plutôt qu'inventée ; `verifier.py` les refuse toutes à l'entrée.
 */
export function quantitesDeLEtape(
  p: Plat,
  n: number,
  f: number,
  catalogue?: Catalogue,
): LigneEtape[] | null {
  const e = p.steps[n];
  if (!e || e.uses === null) return null;
  return e.uses.flatMap((ref) => {
    const x = p.ingredients.find((i) => i.ref === ref);
    if (!x) return [];
    const aussi = p.steps
      .map((s, k) => (k !== n && s.uses?.includes(ref) ? k + 1 : 0))
      .filter((k) => k > 0);
    return [{ ref, nom: x.nom, quantite: catalogue ? quantiteACuire(catalogue, x, f) : echelleTexte(x, f), aussi }];
  });
}

/** « aussi à l'étape 3 », « aussi aux étapes 1 et 4 ». */
export function phraseAussi(aussi: readonly number[]): string {
  if (!aussi.length) return "";
  if (aussi.length === 1) return `aussi à l’étape ${aussi[0]}`;
  return `aussi aux étapes ${aussi.slice(0, -1).join(", ")} et ${aussi[aussi.length - 1]}`;
}

/**
 * Ce que dit une étape dont la recette n'a pas encore le lien — T113.
 *
 * « PROPOSER EN LE DISANT », la règle de T78 appliquée à une étape. 404 étapes
 * sur 744 ont `uses: null` : se taire sous elles laisserait croire, à côté des
 * 213 qui affichent leurs quantités, que celles-ci n'en prennent aucune. La
 * phrase dit où trouver la réponse, sans faire de l'étape une étape cassée.
 *
 * L'ÉTAPE `[]` SE TAIT, ELLE. La recette y déclare qu'on ne verse rien — on
 * remue, on enfourne —, et dire « rien à peser » sous 127 étapes serait le
 * minuteur partout de T83 : une ligne lue trois fois puis jamais plus.
 */
export const SANS_USES = "Les quantités de cette étape ne sont pas notées — elles sont dans « Ingrédients ».";

/**
 * T167 — CE QU'IL EN RESTE, QUAND ÇA NE SUFFIT PAS. « Il me reste plus
 * beaucoup d'épeautre » : la fiche disait « en stock » d'un fond de sac devant
 * 380 g. Elle le dit maintenant, en grammes quand le stock les connaît, et
 * « entamé » quand il ne sait qu'une chose — que le sac est ouvert.
 * `null` quand il n'y a rien à dire : assez, ou rien de connu.
 */
export function resteCourt(
  etat: { grammes: number | null; lots: readonly { etat: string }[] } | undefined,
  besoin: { qty: number; unit: string },
): string | null {
  if (!etat || etat.lots.length === 0) return null;
  if (etat.grammes != null) {
    if (besoin.unit !== "g" || etat.grammes >= besoin.qty - 0.5) return null;
    return `reste ~${Math.round(etat.grammes)} g`;
  }
  return etat.lots.every((l) => l.etat === "entame") ? "entamé · à vérifier" : null;
}
