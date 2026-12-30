// Le journal, et le niveau qui s'en déduit — T25, T28 à T31.
//
// ────────────────────────────────────────────────────────────────────────────
// CE FICHIER NE STOCKE AUCUN NIVEAU, ET C'EST TOUT SON PROPOS.
//
// `db/schema.ts` s'était écrit la règle : survit ce qu'un DOIGT a décidé, se
// recalcule ce qu'un calcul déduit — « persister un résultat de calcul, c'est
// se garantir qu'il divergera un jour de ses entrées, et que personne ne saura
// laquelle des deux valeurs est la vraie ». Le garde-manger était le seul
// endroit où cette règle n'était pas appliquée, faute d'entrées à dériver.
//
// Les entrées, ce sont TROIS SORTES D'ÉVÉNEMENTS — cuisiné, observation,
// entrée. Le niveau du placard n'est plus une donnée : c'est le rejeu.
//
// Ça répond à l'objection que `garde-manger.yaml` s'était faite à lui-même —
// « un chiffre qu'on croirait tenu à jour alors que rien ne le tient est
// exactement la faute que ce dépôt passe son temps à réparer » — non pas en
// rendant le chiffre plus juste, mais en le DATANT. Trois choses tombent alors
// gratuitement : contredire l'estimation devient un événement ordinaire,
// annuler un « fait » touché par erreur devient possible, et « je n'ai rien vu
// depuis » devient calculable.
//
// ────────────────────────────────────────────────────────────────────────────
// CE QUI SE REJOUE ICI, ET CE QUI NE S'Y REJOUE PAS.
//
// Le GARDE-MANGER se rejoue : personne n'observe une boîte de maïs qui descend,
// donc son niveau est une déduction, et une déduction se date.
//
// Le DÉPÔT ne se rejoue pas, il se constate. Un bocal au congélateur est un
// FAIT — on l'a vu, on l'a posé là — et la table `stock` est déjà le magasin de
// ce que des doigts ont constaté. L'événement cuisiné y écrit ses effets dans
// la même transaction qu'il s'écrit lui-même (voir `db/journal.ts`), pour que
// le journal reste l'histoire complète sans que le dépôt devienne une dérivée
// de plus. Confondre les deux ferait rejouer six mois de cuisine pour savoir
// s'il reste de la bolognaise, alors qu'il suffit d'ouvrir le tiroir.

import { repartir, retenir } from "./remplacants";
import { facteurRegle } from "./calcul";
import { enUniteDeCompte, POIDS_PIECE } from "./unites";
import type {
  Catalogue, Denree, Espace, Etat, Plat, Quantite, RepasId,
  Remplacant,
} from "./types";
import { boitesDeLaLigne, boitesDuCatalogue, contenuDUnite, type Boite } from "./paquet";
import type { LotStock } from "../db/schema";

/* ══════════════════════════════════════════════════════ les trois événements */

export type SorteEvenement = "cuisine" | "observation" | "entree" | "deplacement" | "precision" | "devenir";

interface Commun {
  id?: number;
  /**
   * Le jour du FAIT, en local `AAAA-MM-JJ`.
   *
   * Il vient gratuitement de `DecisionCreneau.jour` pour une cuisson : aucune
   * saisie, et c'est ce qui rend l'événement gratuit à produire.
   */
  jour: string;
  /**
   * Le jour de la SAISIE.
   *
   * DEUX DATES, PARCE QU'ELLES RÉPONDENT À DEUX QUESTIONS. `jour` dit quand
   * c'est arrivé — c'est lui qui ordonne le rejeu. `saisi` est le seul qui
   * puisse dire « je n'ai rien vu depuis » : relever le placard un dimanche
   * pour un mardi oublié restaure la confiance au dimanche, pas au mardi.
   */
  saisi: string;
  maj: number;
}

/**
 * Une cuisson. NE SE DÉCLENCHE QUE SUR UN CRÉNEAU POSÉ — voir T26 et le
 * commentaire de `effetsCuisine`.
 */
export interface EvtCuisine extends Commun {
  sorte: "cuisine";
  repas: RepasId;
  plat: string;
  /**
   * UNE CUISSON SANS CRÉNEAU. Un plat lu dans « Recettes » s'ouvre sur un
   * créneau vide qui ne le porte pas, parfois demain (`creneauDeLecture`) ; le
   * cuisiner quand même le journalisait sur CE créneau — l'apéro du vendredi
   * devenait le dîner du samedi, et le vrai dîner du samedi, « déjà noté »,
   * n'était jamais décompté (année simulée des cinq repas). Elle se date du
   * jour où elle se fait, et n'occupe aucun créneau.
   */
  horsCreneau?: true;
  /**
   * T198 — LES SACS DE CONGÉLATION QUE LE RANGEMENT A PRIS. Un sac sert une
   * fois et part à la poubelle avec son contenu vidé : il sort du stock comme
   * un ingrédient (`SACS`), et la boîte se rachète par la liste.
   */
  sacs?: number;
  /**
   * Les parts FIGÉES au moment de cuisiner.
   *
   * `DecisionCreneau.parts: null` veut dire « les parts du foyer, quelles
   * qu'elles soient au moment du calcul » — ce qui est juste pour une semaine à
   * venir et faux pour une semaine passée. Un foyer qui grandit ne doit pas
   * changer rétroactivement ce qui a été mangé.
   */
  parts: number;
  /** T235 — les parts cuisinées, quand la fiche les a réglées ; `parts` reste ce
   *  que la table et demain midi mangent. Absent : la taille habituelle. */
  cuisinees?: number;
  /**
   * La proposition de rangement a-t-elle été suivie — T99.
   *
   * TROIS ÉTATS, ET L'ABSENCE EN EST UN. `undefined` = la question n'a pas été
   * posée : c'est le cas de toutes les cuissons d'avant la sortie, et ce serait
   * mentir que de les compter comme « autre ». `suivie` veut dire que les lots
   * de cet événement portent des `location` qu'un doigt a confirmées ; `autre`
   * qu'on a rangé sans le dire, donc que le dépôt retombe sur sa prudence.
   *
   * CE CHAMP NE SE REJOUE PAS ET NE CHANGE RIEN AU PLACARD. Il ne sert qu'à
   * mesurer l'app : une proposition qu'on ne suit jamais est une proposition à
   * refaire, et sans ce champ personne ne le saurait.
   */
  sortie?: "suivie" | "autre";
  /**
   * T142 — une ration de routine (petit-déjeuner, goûter), fabriquée par le
   * rejeu et jamais écrite en base. T206 — SAUF le midi sans reste : il dépend
   * du frigo de CE jour-là, que le rejeu ne connaît pas ; il est donc écrit
   * une fois, après le déjeuner (`db/routines.ts`), et ne marque pas le
   * créneau comme cuisiné (`dejaCuisine`, `useCuisines`, le report). Elle retire du placard sans compter comme
   * un doute : une ration connue n'est pas une incertitude.
   */
  routine?: true;
  /**
   * T167 — ce qu'un doigt a pris à la place, par `ref` de ligne : « farine
   * T110 » → `farine-epeautre`. Absent, le rejeu prend ce qui est là (voir
   * `retenir`) : l'original s'il a un lot, sinon le premier remplaçant qui en a.
   */
  remplacements?: Record<string, string>;
  /**
   * Les lignes FAITES MAISON ce jour-là : des ids d'achat, alias résolus. Le
   * rouleau du commerce n'a pas servi, le rejeu ne le retire pas. Absent de tout
   * ce qui a été écrit avant, et d'une cuisson qui n'a rien fait maison.
   */
  maison?: string[];
  /**
   * Ce que ces lignes ont pris aux boîtes du dépôt, pour que défaire la cuisson
   * le leur rende (`annulerCuisson`). Le rejeu ne le lit pas : le dépôt se
   * constate, il ne se rejoue pas.
   */
  pris?: LotEntame[];
}

/** Un lot que la cuisson a entamé : tel qu'il était, et ce qu'elle en a pris. */
export interface LotEntame {
  avant: LotStock;
  /** `null` : un lot qu'on n'avait pas mesuré, parti en entier. */
  qty: number | null;
}

/**
 * Ce qu'un œil a constaté sur UN ingrédient.
 *
 * `unites: null` est une information et pas un trou : « il y en a, je n'ai pas
 * compté » restaure la confiance sur l'existence sans prétendre à un chiffre.
 */
export interface Constat {
  ingredient: string;
  unites: number | null;
  /** Le signalement à trois états : « des lentilles : oui / il en reste peu /
   *  non ». Une quantité par défaut obligerait à peser pour répondre, donc on
   *  ne répondrait pas, donc l'app cesserait de demander. */
  reste?: "oui" | "peu" | "non";
  /**
   * T167 — « il en reste ~200 g, en tout ». Un fond de sac se pèse à l'œil, il
   * ne se compte pas : sans ce champ, la farine entamée restait « un fond » sans
   * poids, et rien ne pouvait dire qu'elle ne suffirait pas pour 375 g. Remplace
   * tous les lots de l'ingrédient (ou de la zone) par UN entamé de ce poids.
   */
  grammes?: number;
  /**
   * T224 — LA SORTE COMPTÉE : « deux paquets de spaghetti », sans toucher aux
   * étoiles. `""` : les lots dont la sorte n'est pas dite. Absent (tout ce qui a
   * été écrit avant T224), le constat porte sur toutes les sortes à la fois.
   */
  variete?: string;
  /** T228 — l'unité de `grammes`, quand la phrase l'a dite (« 3 œufs »,
   *  « 50 cl »). Absente : celle du lot en place, comme avant. Sans elle, trois
   *  œufs dits devant une ligne vide se lisaient trois grammes. */
  unite?: string;
}

/**
 * Une observation — le seul événement qui RESTAURE la confiance.
 *
 * DEUX PORTÉES, ET LA SECONDE EST CELLE QUI PAIE. Une correction porte sur un
 * ingrédient : c'est ce qu'un doigt fait en passant. Un relevé porte sur une
 * ZONE ENTIÈRE et il est **exhaustif** : ce qui n'y est pas n'y est plus —
 * zéro, pas silence. C'est le seul geste capable de dire « il n'y en a plus »
 * sans énumérer les absents, et c'est ce qui empêche les fantômes de pourrir
 * indéfiniment dans le modèle, c'est-à-dire exactement la façon dont le relevé
 * du 26/08 vieillit.
 *
 * LA ZONE EST LA CLÔTURE — le garde-manger en porte déjà six — donc aucun
 * bouton « terminé » n'est nécessaire : choisir la zone, c'est déclarer la
 * frontière. Et un relevé restaure la confiance sur TOUTE la zone, pas
 * seulement sur les lignes qu'il mentionne : un quart d'heure achète des
 * semaines de silence.
 */
export interface EvtObservation extends Commun {
  sorte: "observation";
  portee: "ingredient" | "zone";
  /**
   * L'id de zone quand `portee === "zone"`.
   *
   * T139 — SUR UNE CORRECTION (`portee === "ingredient"`), la zone RESTREINT le
   * constat aux lots de l'ingrédient rangés là : corriger les concentrés de
   * l'étagère ne touche pas ceux de la demi-lune. `null` : l'ingrédient entier,
   * toutes zones — ce que « Des œufs ? » et la carte « À manger en premier »
   * veulent dire.
   */
  zone: string | null;
  constats: Constat[];
}

/** Une ligne rentrée. Le poids est celui que LE CANAL a donné — voir T27. */
export interface LigneEntree {
  ingredient: string;
  unites: number;
  /** `null` quand le canal ne pèse pas : trois des quatre canaux du foyer
   *  livrent du non choisi et non pesé. */
  parUnite: Quantite | null;
  zone: string | null;
  etat: Etat;
  /** Ce que la ligne a coûté, en euros TTC nets (tare et remise déduites),
   *  quand un ticket l'a dit — T138. Absent partout ailleurs. */
  prixTTC?: number;
  /** T224 — laquelle, quand la main l'a dit. */
  variete?: string;
  /** T224 — voir `LotPlacard.mot`. */
  mot?: string;
}

export interface EvtEntree extends Commun {
  sorte: "entree";
  lignes: LigneEntree[];
}

/**
 * Ranger, ou déplacer — T180.
 *
 * CE N'EST PAS UNE OBSERVATION. Changer des boîtes d'étagère ne dit rien de
 * combien il y en a : la confiance ne bouge pas, la dérive non plus, et rien
 * n'est compté. Seule la PLACE des lots change.
 *
 * `de` est la place telle que l'écran la montre (voir `placeDuLot`) : une zone,
 * ou `null` pour « rentré, pas encore rangé ». C'est ce que le doigt a vu, et
 * c'est donc ce que le rejeu doit retrouver.
 */
export interface EvtDeplacement extends Commun {
  sorte: "deplacement";
  ingredient: string;
  de: string | null;
  vers: string;
  /** Combien d'unités, l'entamée comptant pour une. `null` : tout ce qui est là. */
  unites: number | null;
  /** T224 — la sorte qui bouge ; même règle que `Constat.variete`. */
  variete?: string;
}

/**
 * Dire mieux ce qu'on a — T224 : la sorte, l'emballage, ce qu'il contient.
 *
 * RIEN N'ENTRE NI NE SORT, et la confiance ne bouge pas : ce sont les mêmes
 * paquets, mieux nommés. Deux lignes auxquelles on donne la même sorte n'en
 * font plus qu'une.
 */
export interface EvtPrecision extends Commun {
  sorte: "precision";
  ingredient: string;
  /** La place, comme `EvtDeplacement.de`. */
  de: string | null;
  /** La sorte qu'avaient ces lots (`""` : non dite). */
  variete: string;
  devient: {
    variete: string;
    /** `""` : au poids — `parUnite` est alors tout ce qu'il y a. Absent :
     *  l'emballage habituel, rien ne change. */
    mot?: string;
    parUnite?: Quantite | null;
    /** Recompté dans la nouvelle unité : « un pack » devient « seize pots ».
     *  Présent, ces lots n'en font plus qu'un ; toujours là au poids. */
    unites?: number;
  };
}

/**
 * Ce qu'est devenu le lot que l'âge a sorti du stock : jeté, ou mangé.
 *
 * UNE RÉPONSE, PAS UNE MESURE. Le rejeu sortait ces lots en « sans doute fini »
 * et ne savait jamais qu'ils avaient pourri ; la question du cockpit le lui dit
 * une fois. Elle ne touche à AUCUN lot, AUCUN niveau, AUCUNE confiance : le lot
 * est déjà sorti, et « mangé » n'est pas une cuisson. Le rejeu la lit pour ne
 * pas reposer la question (`Rejeu.devenus`), et c'est tout.
 */
export interface EvtDevenir extends Commun {
  sorte: "devenir";
  ingredient: string;
  devenu: "jete" | "mange";
}

/**
 * Ce qu'un repas sans recette a pris à une denrée — T229. Sans rien d'autre,
 * UNE UNITÉ (un bocal, une boîte, un sachet, une pièce).
 */
export interface PriseSansRecette {
  ingredient: string;
  /** Un féculent pesé : la portion du foyer, en grammes ; ou le poids dit. */
  grammes?: number;
  /** `grammes` compte des millilitres (une brique de crème). */
  ml?: true;
  /** « Deux boîtes de thon » : plus d'une unité, quand le foyer l'a dit. */
  unites?: number;
  /** « Deux œufs » : des pièces, pas des boîtes de six. */
  pieces?: number;
  /** Un compte non chiffré : le lot part en entier. */
  tout?: true;
  /** Un fromage ou un surgelé non pesé : le lot s'ouvre, le repas suivant le finit. */
  entame?: true;
}

/**
 * « On mange ça » — un repas sans recette, T229.
 *
 * NI UNE CUISSON, NI UN PLAT. Aucun id de plat n'est inventé : la variété, les
 * statistiques et les propositions ne le voient pas (`sorte !== "cuisine"`).
 * Il occupe pourtant son créneau (`dejaCuisine`, `useCuisines`), et le rejeu
 * en retire les `prises`, écrites au geste — rejouées plus tard, elles ne
 * dépendent pas de ce que le foyer pèse alors. Le défaire, c'est l'effacer.
 */
export interface EvtSansRecette extends Commun {
  sorte: "sansRecette";
  repas: RepasId;
  parts: number;
  prises: PriseSansRecette[];
}

export type Evenement = EvtCuisine | EvtObservation | EvtEntree | EvtDeplacement | EvtPrecision | EvtDevenir | EvtSansRecette;

/* ═══════════════════════════════════════════════════════════ l'état dérivé */

/**
 * Les cinq classes de #34, plus celle qui manquait.
 *
 * ELLES SE DÉRIVENT, ELLES NE SE SAISISSENT PAS — la discipline que
 * `garde_manger.py` employait déjà pour `urgence`, et pour la même raison : ce
 * qu'un relevé sait vraiment, c'est le CONDITIONNEMENT et l'ENDROIT, et tous
 * deux se vérifient de l'œil. Une classe saisie serait un jugement de plus à
 * tenir à jour.
 *
 * `non-suivi` est la classe honnête : 23 des 175 ids des recettes n'ont aucun
 * rayon. Leur inventer une classe serait se tromper là où ça coûte le plus,
 * puisque la classe commande la précision.
 */
export type Classe =
  | "fond-de-placard"
  | "congelateur"
  | "fruits-legumes"
  | "frais-court"
  | "epicerie"
  | "de-garde"
  | "non-suivi";

/**
 * Trois états, jamais un score.
 *
 * Un score numérique serait précisément le chiffre qu'on croirait parce qu'il a
 * été calculé. Trois états se lisent, et le chiffre avec sa date restent
 * lisibles dessous.
 */
export type Confiance = "sur" | "probable" | "inconnu";

/** Un lot du placard, tel que le rejeu le voit. */
export interface LotPlacard {
  ingredient: string;
  zone: string;
  /** Unités d'achat entières encore scellées. */
  unites: number;
  /** Le poids d'une unité. `null` = constaté sans être pesé. */
  parUnite: Quantite | null;
  etat: Etat;
  /**
   * Grammes restants dans l'unité EN SERVICE. `null` quand rien n'est chiffré.
   *
   * C'est ce qui distingue le distributeur de la réserve : `farine` porte les
   * deux, un bocal entamé et un paquet de 4 kg scellé, et le bocal se sert en
   * premier (voir `ordreDeService`).
   */
  entame: number | null;
  /** T143 — rentré des courses sans rangement (`zone: null`, posé en
   *  `placard-haut`). Un relevé plus récent ne l'efface que s'il compte cet
   *  ingrédient quelque part : les surgelés rentrés samedi ne sont pas au
   *  placard haut, et un relevé du placard haut ne dit rien d'eux. */
  sansPlace?: true;
  /** Né d'un reste d'unité scellée (T29) : il court, donc il presse. */
  court: boolean;
  /** Le jour où CE lot est rentré des courses. L'âge se compte par lot : une
   *  boîte d'œufs neuve ne ressuscite pas celle d'il y a un mois. Absent : un
   *  lot relevé, qui vieillit avec le dernier achat de sa denrée (T137). */
  rentreLe?: string;
  /** T224 — « spaghetti ». Les recettes ne la lisent pas ; l'étagère, si. */
  variete?: string;
  /** T224 — l'emballage choisi à la main (« bocal »), `""` quand on compte au
   *  poids. Absent : celui du fond ou du relevé (`motDuPaquet`). */
  mot?: string;
  /** T229 — `parUnite` vient du fond (`ctx.contenu`), pas de la ligne : le lot
   *  est rentré sans poids. Le rejeu des recettes s'en sert comme d'un poids ;
   *  « On mange ça », non — il ne retire pas une portion pesée d'un lot que
   *  personne n'a pesé. */
  poidsDuFond?: true;
}

/** La sorte d'un lot, `""` quand personne ne l'a dite — T224. */
export const varieteDe = (l: Pick<LotPlacard, "variete">): string => l.variete ?? "";
const deLaSorte = (v: string | undefined) => (l: LotPlacard): boolean => v === undefined || varieteDe(l) === v;

export interface EtatIngredient {
  ingredient: string;
  lots: LotPlacard[];
  classe: Classe;
  confiance: Confiance;
  /** Le jour de la dernière observation. `null` = jamais vu. */
  vuLe: string | null;
  /** Décréments encaissés depuis cette observation. */
  depuisVu: number;
  /**
   * La dérive APPRISE, en unités par jour. Zéro au démarrage à froid.
   *
   * Elle n'entre nulle part dans le niveau — voir `doute`. Elle ne fait que
   * dépenser la confiance plus vite.
   */
  derive: number;
  /** Total en grammes quand tout est chiffré, `null` dès qu'un lot ne l'est pas. */
  grammes: number | null;
  unites: number;
  /**
   * UN ARTICLE RENTRÉ VAUT « OUI » TANT QUE SA VIE LE PERMET — T111.
   *
   * Vrai quand un lot rentré des courses est encore là au rejeu ET qu'il n'a
   * pas dépassé sa vie : `foyer.fenetreFrigo` pour ce qui ne se parie jamais
   * sans l'avoir vu (frais court), aucune borne pour l'épicerie et le
   * congélateur, que rien ne fait tourner en une semaine.
   *
   * CE N'EST PAS UNE OBSERVATION, ET LA CONFIANCE NE BOUGE PAS. Rentrer dit
   * qu'il Y EN A — la seule chose que demande « Des œufs ? » — et ne dit rien de
   * ce qui s'y trouvait déjà, ni de combien il en reste : la règle de l'entrée
   * plus bas tient toujours, pour le chiffre. Ce drapeau ne sert qu'à la
   * question.
   */
  rentreEnVie: boolean;
  /** T233 — à zéro parce que la ration l'a compté mangé : une estimation, que
   *  la liste ne doit pas donner pour sûre. */
  finiParRation?: true;
}

/** Ce qu'un décrément a réellement fait — pour que l'app puisse le DIRE. */
export interface Retrait {
  ingredient: string;
  /**
   * `grammes` : des grammes sont partis d'un lot chiffré.
   * `unite`   : une unité scellée est partie en entier (T29).
   * `etat`    : un lot non chiffré a avancé son `etat`, sans un gramme inventé.
   * `aucun`   : rien ne correspondait. **Un no-op DIT, pas silencieux.**
   */
  effet: "grammes" | "unite" | "etat" | "aucun";
  grammes: number | null;
  /** Le reste d'unité scellée devenu un lot court, quand il y en a un. */
  restePose: number | null;
}

export interface Rejeu {
  parIngredient: Map<string, EtatIngredient>;
  /**
   * CE QU'UN ŒIL A VU SANS QUE ÇA LAISSE UN LOT — la moitié qui manquait.
   *
   * `parIngredient` dit ce qui EST LÀ, et cette promesse est épinglée : un
   * relevé de zone qui ne mentionne pas les pâtes les en retire. Mais « j'ai
   * regardé, il n'y a pas de bœuf haché » est une CONNAISSANCE, et elle tombait
   * jusqu'ici par la trappe : aucun lot, donc aucune entrée, donc l'app
   * redemandait indéfiniment ce à quoi on venait de répondre.
   *
   * Ça n'est devenu visible qu'avec T33, parce qu'avant lui rien ne posait la
   * question — et c'est la MESURE qui l'a trouvé, pas la lecture : le volume de
   * questions ne décroissait pas d'une passe à l'autre, ce que T33 s'était
   * engagé à tenir pour réfutable.
   *
   * Deux cartes plutôt qu'une, parce que ce sont deux questions : « qu'y a-t-il
   * dans ce placard » et « de quoi ai-je des nouvelles ». La viande et le
   * poisson ne sont dans aucun relevé de placard et vivent entièrement ici.
   */
  vus: Map<string, EtatIngredient>;
  /** Tous les retraits, dans l'ordre — la matière du « je suis 3 des 11 ». */
  retraits: Retrait[];
  /**
   * T137 — CE QUE SON ÂGE A FINI, SANS QU'UN ŒIL L'AIT VU PARTIR.
   *
   * Une boîte d'œufs rentrée le 17/10 est jetée par le foyer à 28 jours ; le
   * rejeu, qui ne voit que les cuissons, la gardait pour toujours, et la liste
   * ne redemandait jamais d'œufs. Passé la fenêtre de sa famille de garde
   * (`conservation.yaml:familles`, 8 semaines au plus), un article du fond
   * sort de `parIngredient` et vient ici : id → jours depuis l'achat.
   *
   * « SANS DOUTE FINI », JAMAIS « À JETER » : ces fenêtres sont des ordres de
   * grandeur (seuls les œufs sont réglementaires). L'écran le dit au
   * conditionnel ; une observation (« Des œufs ? oui ») relance l'horloge.
   */
  finis: Map<string, number>;
  /**
   * La réponse à « jetés, ou mangés ? » qui vaut pour le dernier lot, par id :
   * le jour et ce que c'était. Une entrée rejouée après elle l'efface — elle ne
   * vaut que pour le lot qui l'a suscitée (voir `aDemander`).
   * `?` : les rejeux fabriqués à la main des tests.
   */
  devenus?: Map<string, { jour: string; devenu: "jete" | "mange" }>;
  /** Le dernier jour d'entrée par les courses, par id — même quand le lot a
   *  été mangé depuis. Ce qui distingue « rentré le 17/10 » de « jamais vu ». */
  rentres: Map<string, string>;
  /** T187 — le jour où un ingrédient est entré au congélateur, rangé là en
   *  rentrant ou déplacé du frigo : l'horloge de la congélation part de là.
   *  `?` : les rejeux fabriqués à la main des tests. */
  congeleLe?: Map<string, string>;
  /**
   * T139 — CE QU'UN ŒIL A RANGÉ QUE LE RELEVÉ NE CONNAISSAIT PAS : id → zone.
   *
   * Le relevé du 26/08 dit ce que le placard EST, et l'intersection de #32 ne
   * laisse passer que ses ids. Un sachet de noix posé dans la demi-lune n'y
   * figurerait donc jamais, compté ou pas. Ce qui l'y fait entrer ici, c'est
   * l'ENDROIT : une observation qui le constate DANS une zone du garde-manger
   * (un relevé, ou la correction d'une ligne de zone). Une course rentrée n'en
   * fait pas partie — elle n'a pas été vue au placard, c'est le saumon que
   * `hydraterGardeManger` écarte. Seuls ceux dont un lot reste y figurent.
   */
  ajoutes: Map<string, string>;
}

/* ══════════════════════════════════════════════════════════ les constantes */

/**
 * Au-delà de cette fraction de l'unité, le reste vaut d'être gardé.
 *
 * UNE FRACTION, PAS UN PLANCHER ABSOLU : 100 g de crème et 100 g de concentré
 * de tomate ne sont pas la même quantité de cuisine. 85 g de maïs sur 285, non ;
 * 600 g de crème sur 800, oui.
 *
 * Et ça se tranche TOUT SEUL, jamais en demandant : #34 interdit la
 * confirmation par repas — « ce serait de la comptabilité déguisée ».
 */
export const SEUIL_RESTE = 1 / 3;

/**
 * Combien de décréments une classe encaisse avant que la confiance tombe.
 *
 * Ce sont les tolérances d'erreur par classe de #34, inchangées. Elles disent
 * la même chose que le fichier : le fond de placard est quasi-infini, l'épicerie
 * se compte à ±1 unité d'achat, le frais court ne se parie jamais sans l'avoir
 * vu, et les fruits & légumes ne s'estiment pas du tout.
 *
 * ZÉRO N'EST PAS UNE ERREUR. Pour le primeur et le non-suivi, toute déduction
 * non observée est déjà de trop : dès qu'un décrément passe, on ne sait plus.
 */
const TOLERANCE: Record<Classe, number> = {
  "fond-de-placard": Number.POSITIVE_INFINITY,
  congelateur: 6,
  epicerie: 4,
  // LE FRAIS QUI SE GARDE DES SEMAINES — un filet d'oignons, une boîte d'œufs.
  // Il se compte d'un œil comme l'épicerie, mais il s'entame à la pièce sans
  // qu'on le note : deux décréments, et on retourne voir.
  "de-garde": 2,
  "frais-court": 1,
  "fruits-legumes": 0,
  "non-suivi": 0,
};

/** Les classes dont la vie se compte en jours de frigo — T111. */
const RAYONS_FRAIS_CLASSES: ReadonlySet<Classe> = new Set<Classe>(["frais-court", "fruits-legumes"]);

/** Les rayons dont rien ne se parie sans l'avoir vu. */
const RAYONS_FRAIS = new Set(["crèmerie", "boucherie", "poissonnerie", "frais"]);

/* ═════════════════════════════════════════════════════════════ le contexte */

/**
 * Ce que le rejeu doit savoir du catalogue, résolu une fois.
 *
 * Traverser 45 denrées et 175 ids pour chaque ligne de chaque plat referait les
 * mêmes tables des centaines de fois. Elles sont construites ici, à l'entrée.
 */
export interface Contexte {
  alias: (id: string) => string;
  rayonDe: (id: string) => string | null;
  espaceDe: (zone: string) => Espace;
  placard: ReadonlySet<string>;
  /** Les ids qu'une famille de garde `fond: true` déclare tenir des semaines
   *  au moins (`conservation.yaml:familles`). */
  deGarde: ReadonlySet<string>;
  /** T137 : la fenêtre en jours d'une famille de garde `fond: true` qui tient
   *  8 semaines au plus — `null` pour le sec, les conserves, le surgelé, qui
   *  ne disparaissent pas en silence. */
  fenetreCourte: (id: string) => number | null;
  /** Le jour du relevé d'amorce — la première observation du journal. */
  releve: string | null;
  /** T143 — le jour du relevé d'UNE zone (`Zone.releve`), à défaut celui du
   *  fichier. `?` : les contextes fabriqués à la main des tests. */
  releveDe?: (zone: string) => string | null;
  /** T180 — les zones où le relevé range cet ingrédient, dans l'ordre du
   *  relevé. `?` : les contextes fabriqués à la main des tests. */
  placesDe?: (id: string) => readonly string[];
  /** T135 : ce que contient une unité d'achat du fond (`fond.yaml:unite`),
   *  quand elle le dit — « sachet de 500 g », « boîte de 6 ». */
  contenu: (id: string) => Quantite | null;
  /** T140 : la boîte d'un ingrédient dont une boîte entamée se finit
   *  (`entame_se_finit`), quand le fond dit son poids — voir `paquet.ts`. */
  boite: (id: string) => Boite | null;
  /** T224 — ce que pèse un pot, une tranche. `?` : les contextes des tests. */
  poidsPiece?: (id: string) => number | null;
}

export function contexte(catalogue: Catalogue): Contexte {
  const aliases = catalogue.rayons.aliases;
  const parIngredient = new Map<string, string>();
  for (const [rayon, ids] of Object.entries(catalogue.rayons.rayons))
    for (const id of ids) parIngredient.set(id, rayon);
  const zones = new Map(catalogue.gardeManger.zones.map((z) => [z.id, z.espace]));
  const alias = (id: string): string => aliases[id] ?? id;
  return {
    alias,
    rayonDe: (id) => parIngredient.get(alias(id)) ?? null,
    // T187 — le frigo et le congélateur sont des zones de lot, hors relevé.
    espaceDe: (zone) => (zone === "frigo" || zone === "congelo" ? zone : (zones.get(zone) ?? "placard")),
    placard: new Set(catalogue.rayons.placard),
    // `?? []` POUR LES CATALOGUES FABRIQUÉS À LA MAIN DES TESTS, qui datent
    // d'avant la garde : le chargeur, lui, résout toujours le champ.
    deGarde: new Set(
      (catalogue.garde ?? [])
        .filter((f) => f.fond && f.fenetreJours >= SEMAINES_DE_GARDE * 7)
        .flatMap((f) => f.ids),
    ),
    fenetreCourte: (() => {
      // LE FRAIS DE LA SEMAINE VIEILLIT AUSSI. Une famille `fond: false` (fruits
      // frais, légumes fragiles) n'entre au fond que par `hebdo` ; sans horloge,
      // les bananes et les poireaux rachetés une fois restaient au grand livre
      // pour toujours — on ne les décrémente pas, ils « ne s'estiment pas » —,
      // la ligne « pour la semaine » ne revenait jamais et « Ce soir » disait
      // « rien à acheter » sur des poireaux mangés depuis dix jours.
      const hebdo = new Set((catalogue.fond?.denrees ?? []).filter((d) => d.hebdo).map((d) => alias(d.ingredient)));
      const par = new Map<string, number>();
      for (const f of catalogue.garde ?? [])
        if (f.fenetreJours <= SEMAINES_FENETRE_COURTE * 7)
          for (const id of f.ids) if (f.fond || hebdo.has(alias(id))) par.set(alias(id), f.fenetreJours);
      return (id: string) => par.get(alias(id)) ?? null;
    })(),
    releve: catalogue.gardeManger.releve,
    releveDe: (() => {
      const par = new Map(catalogue.gardeManger.zones.map((z) => [z.id, z.releve ?? catalogue.gardeManger.releve]));
      return (zone: string) => par.get(zone) ?? catalogue.gardeManger.releve;
    })(),
    placesDe: (() => {
      const par = placesDuReleve(catalogue);
      return (id: string) => par.get(alias(id)) ?? [];
    })(),
    contenu: (() => {
      const par = new Map<string, Quantite>();
      // T183 — et les conditionnements, qui ne disent que la taille du paquet.
      // `?? []` : les catalogues fabriqués à la main des tests.
      for (const d of [...(catalogue.fond?.denrees ?? []), ...(catalogue.fond?.conditionnements ?? [])]) {
        const q = contenuDUnite(d.unite);
        if (q) par.set(alias(d.ingredient), q);
      }
      return (id: string) => par.get(alias(id)) ?? null;
    })(),
    boite: boitesDuCatalogue(catalogue, alias),
    poidsPiece: (id) => catalogue.rayons.pieces?.[alias(id)]?.grammes ?? null,
  };
}

/**
 * Les zones où le relevé range chaque ingrédient (par id résolu), dans l'ordre
 * du relevé — T180. La première est sa place par défaut.
 */
export function placesDuReleve(catalogue: Catalogue): Map<string, string[]> {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const gm = catalogue.gardeManger;
  const places = new Map<string, string[]>();
  for (const z of gm.zones)
    for (const d of gm.denrees) {
      if (d.zone !== z.id) continue;
      const l = places.get(alias(d.ingredient)) ?? [];
      if (!l.includes(z.id)) l.push(z.id);
      places.set(alias(d.ingredient), l);
    }
  return places;
}

/**
 * Où l'écran montre un lot — T180. `null` : nulle part dans les zones, il
 * attend sous « Rentrés, à ranger ».
 *
 * UN LOT RANGÉ EST LÀ OÙ IL A ÉTÉ RANGÉ. Avant T180, un lot hors des zones que
 * le relevé nomme pour son ingrédient retombait sur la première d'entre elles :
 * des tomates déplacées sous l'évier se seraient relues sur l'étagère.
 *
 * UN LOT SANS PLACE (`sansPlace`, une course rentrée sans rangement) va là où
 * le relevé range son ingrédient — T107 — et nulle part s'il n'en dit rien.
 *
 * LA MÊME FONCTION POUR L'ÉCRAN ET LE REJEU : un déplacement ou une correction
 * de ligne visent la place que le doigt a vue. Deux règles divergeraient au
 * premier lot sans place.
 */
export function placeDuLot(lot: LotPlacard, places: readonly string[] | undefined): string | null {
  if (!lot.sansPlace) return lot.zone;
  if (!places?.length) return null;
  return places.includes(lot.zone) ? lot.zone : places[0]!;
}

// `contenuDUnite` vit dans `paquet.ts` depuis T140 : la boîte entière en a
// besoin, et le rejeu en dépend aussi.
export { contenuDUnite };

/** L'unité de compte des recettes : `pièce`, et `pot` pour un yaourt. */
const PIECE = "pièce";

/**
 * T198 — l'id des sacs de congélation, À LA FOIS contenant du foyer
 * (`household.yaml`) et denrée du fond. Un sac n'est pas une boîte qu'on lave :
 * il se compte au stock, se dépense au rangement et se rachète par la liste.
 */
export const SACS = "sacs-congelation";

/** Le contenu d'une unité d'achat, dit par `fond.yaml` (« boîte de 20 »). */
function contenuDuFond(catalogue: Catalogue, id: string): Quantite | null {
  const d = catalogue.fond?.denrees.find((x) => x.ingredient === id);
  return d ? contenuDUnite(d.unite) : null;
}

/** Les sacs qui restent au stock selon le rejeu — `null` : jamais rentrés ni
 *  relevés, l'app n'en sait rien (le foyer en a, sans les avoir comptés). */
export function sacsEnReserve(rejeu: Pick<Rejeu, "parIngredient">, catalogue?: Catalogue): number | null {
  const e = rejeu.parIngredient.get(SACS);
  if (!e) return null;
  const parBoite = catalogue ? contenuDuFond(catalogue, SACS) : null;
  // En pièces : une boîte de 20 est vingt sacs, l'entamée compte ce qui lui reste.
  return e.lots.reduce((n, l) => {
    const par = contenuUnite(l.parUnite || !parBoite ? l : { ...l, parUnite: parBoite }, "pièce");
    return n + (par == null ? l.unites : l.unites * par + (l.entame ?? 0));
  }, 0);
}
const enPieces = (unit: string): boolean => unit === PIECE || unit === "piece" || unit === "pot" || unit === "tranche";

/**
 * À partir de combien de semaines un frais cesse d'être « frais court ».
 *
 * DEUX, ET C'EST LE MOT DE L'UTILISATEUR (2026-10-18) : pommes de terre,
 * oignons, ail, carottes et œufs « se gardent des semaines ». Ce n'est pas une
 * liste d'ids : c'est la famille de garde qui dit combien ça tient, et la
 * classe qui s'en déduit — le jour où le céleri-rave entre dans une famille à
 * trois semaines, il devient comptable sans une ligne de code.
 */
export const SEMAINES_DE_GARDE = 2;

/**
 * T137 — au-delà, une famille ne « se finit » pas par son âge au rejeu. Le sec
 * (12 mois), les conserves (2 ans), le surgelé (8 mois) ne doivent pas
 * disparaître en silence d'un placard où ils sont sans doute encore.
 */
export const SEMAINES_FENETRE_COURTE = 8;

/* ═══════════════════════════════════════════════════════════ les classes */

/**
 * La classe d'un ingrédient, dérivée de son rayon, de ses lots et de leur zone.
 *
 * L'ORDRE DES TESTS EST LA RÈGLE. Ce qu'on a TOUJOURS (`placard`) l'emporte sur
 * ce qu'on a EN CE MOMENT : le jour où un paquet de sel entre au relevé,
 * « fond de placard » reste la bonne réponse, parce que « combien m'en
 * reste-t-il » ne se pose pas pour lui. C'est déjà l'arbitrage que
 * `calcul.provenance()` rend entre `placard` et `garde-manger`.
 */
export function classeDe(ctx: Contexte, ingredient: string, lots: readonly LotPlacard[]): Classe {
  const id = ctx.alias(ingredient);
  if (ctx.placard.has(id)) return "fond-de-placard";
  const rayon = ctx.rayonDe(id);
  // AUCUN RAYON, AUCUNE PRÉTENTION. Ces ids ne décrémentent rien et l'app le
  // dit ; ils remontent d'eux-mêmes dans le « je suis 3 des 11 » des cartes.
  if (rayon === null) return "non-suivi";
  if (lots.some((l) => ctx.espaceDe(l.zone) === "congelo")) return "congelateur";
  // LES SURGELÉS DU COMMERCE VIVENT AU CONGÉLATEUR AVANT MÊME D'Y AVOIR UN
  // LOT. Sans cette ligne, un sachet d'épinards jamais relevé serait de
  // l'« épicerie » — comptable aussi, mais avec la mauvaise horloge.
  if (rayon === "surgelés") return "congelateur";
  // LE FRAIS QUI SE GARDE N'EST PAS DU FRAIS COURT (2026-10-18). Avant cette
  // ligne, l'oignon tombait dans « les fruits et légumes ne s'estiment pas »,
  // et l'app refusait le plancher sur ce que le foyer a TOUJOURS — c'était
  // T46, une position de départ « à revoir à l'usage ». L'usage a parlé. Seul
  // le frais vraiment fragile (salade, courgettes, viande) reste refusé.
  if ((rayon === "primeur" || RAYONS_FRAIS.has(rayon)) && ctx.deGarde.has(id)) return "de-garde";
  if (rayon === "primeur") return "fruits-legumes";
  if (lots.some((l) => l.court || l.etat === "frais")) return "frais-court";
  if (RAYONS_FRAIS.has(rayon)) return "frais-court";
  return "epicerie";
}

/* ══════════════════════════════════════════════════════════ la confiance */

const joursEntre = (a: string, b: string): number =>
  Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));

/**
 * Les plats cuisinés dans les N derniers jours — la source du cooldown (T52).
 *
 * `equilibre.main.cooldown_jours: 10` n'avait AUCUNE SOURCE EXPORTÉE :
 * `catalogue/historique.yaml` existe mais `export_json.py` ne le verse pas dans
 * `cuisine-data.json`, si bien que le réglage était lu, typé, et inapplicable.
 * Le journal des cuissons est la source honnête — il est déjà en base, il est
 * déjà l'entrée du rejeu du placard, et il dit ce que ce foyer a mangé plutôt
 * que ce qu'un fichier de démonstration racontait.
 *
 * Rendu comme un ensemble d'ids : le cooldown ne classe pas, il écarte.
 */
export function cuissonsRecentes(
  evenements: readonly Evenement[],
  aujourdhui: string,
  jours: number,
): Set<string> {
  const recents = new Set<string>();
  for (const e of evenements)
    if (e.sorte === "cuisine" && joursEntre(e.jour, aujourdhui) < jours) recents.add(e.plat);
  return recents;
}

/**
 * Le doute accumulé depuis la dernière observation.
 *
 * L'ASYMÉTRIE QUI COMMANDE TOUT : une observation POSE l'estimation et RESTAURE
 * la confiance ; un décrément DÉPLACE l'estimation et la DÉPENSE. Cuisiner
 * n'est pas une observation — ça éloigne le chiffre de la dernière chose vue de
 * ses propres yeux.
 *
 * LA DÉRIVE ÉLARGIT LE DOUTE, ELLE NE BOUGE PAS LE CHIFFRE. Un niveau qui
 * descend sans que rien de constaté ait été mangé est de la consommation
 * inventée. Elle entre donc ici, dans le doute, et nulle part ailleurs.
 */
export function doute(depuisVu: number, derive: number, jours: number): number {
  return depuisVu + derive * jours;
}

export function confiance(classe: Classe, d: number): Confiance {
  if (d <= 1e-9) return "sur";
  return d < TOLERANCE[classe] ? "probable" : "inconnu";
}

/* ══════════════════════════════════════════════════ l'ordre de service */

/**
 * Dans quel ordre les lots d'un même ingrédient se servent.
 *
 * L'ENTAMÉ AVANT LE SCELLÉ — tranché par `garde-manger.yaml` lui-même : « LE
 * BOCAL EST UN DISTRIBUTEUR, pas une réserve ». Donc le distributeur avant la
 * réserve. `farine` et `concentre-tomate` portent déjà les deux, et servir la
 * réserve d'abord laisserait un fond de bocal traîner indéfiniment.
 *
 * Les restes courts (T29) passent devant tout : ils ont une horloge.
 */
const rangEtat = (l: LotPlacard): number => {
  if (l.court) return 0;
  if (l.entame != null || l.etat === "entame") return 1;
  if (l.etat === "frais") return 2;
  return 3;
};

export const ordreDeService = (lots: readonly LotPlacard[]): LotPlacard[] =>
  [...lots].sort((a, b) => rangEtat(a) - rangEtat(b));

/* ═════════════════════════════════════════════════════════ le décrément */

const EN_GRAMMES = new Set(["g", "ml"]);

/** Le poids d'une unité, quand il est exploitable comme une masse. */
const poidsUnite = (l: LotPlacard): number | null =>
  l.parUnite && EN_GRAMMES.has(l.parUnite.unit) ? l.parUnite.amount : null;

/** Ce que contient une unité DANS L'UNITÉ DE LA DEMANDE — des grammes, ou des
 *  pièces pour une boîte d'œufs (T135). Une autre unité : non chiffré. */
const contenuUnite = (l: LotPlacard, unite: "g" | "pièce"): number | null => {
  if (unite === "g") {
    // T198 — UN LOT COMPTÉ À LA PIÈCE SE PÈSE quand la pièce a un poids :
    // « 4 poireaux » rentrés, une recette en demande 300 g, deux partent.
    const piece = POIDS_PIECE[l.ingredient];
    if (piece != null && l.parUnite && enPieces(l.parUnite.unit)) return l.parUnite.amount * piece;
    return poidsUnite(l);
  }
  return l.parUnite && enPieces(l.parUnite.unit) ? l.parUnite.amount : null;
};

/**
 * Retire `besoin` grammes d'un ingrédient, en mutant ses lots.
 *
 * DEUX MODES, CHOISIS PAR LE LOT — et le second n'est pas un pis-aller.
 *
 *  — un lot CHIFFRÉ perd des grammes ;
 *  — un lot NON CHIFFRÉ avance son `etat` (`sec` → `entame`), sans qu'un seul
 *    gramme soit inventé. `etat: entame` porte déjà l'information utile dans
 *    les mots du modèle — « la barrière est rompue, l'horloge tourne » — et
 *    `garde_manger.py` la lit DÉJÀ pour faire monter `urgence` à `moyenne`.
 *    Cuisiner des pâtes rend donc le paquet plus pressant, ce qui remonte au
 *    score par `placardDuPlat`, sans un chiffre faux.
 *
 * Le mode non chiffré est PERMANENT, pas transitoire : trois des quatre canaux
 * du foyer livrent du non pesé, et le vrac (« le bocal EST le stock ») ne le
 * sera jamais.
 *
 * JAMAIS SOUS ZÉRO, JAMAIS UN LOT QU'ON N'A PAS CONSTATÉ. Une ligne qui ne
 * trouve rien rend `aucun` — un no-op DIT, que la carte du plat compte et
 * montre. C'est ce qui empêche de croire le placard au-delà de ce qu'il couvre,
 * et ce qui rend visible que le relever davantage sert à quelque chose.
 */
export function retirer(
  lots: LotPlacard[],
  ingredient: string,
  besoin: number | null,
  /** T135 : `pièce` quand `besoin` compte des œufs, des pots — pas des grammes. */
  unite: "g" | "pièce" = "g",
): Retrait {
  const servis = ordreDeService(lots);
  let reste = besoin;
  let pris = 0;
  let effet: Retrait["effet"] | null = null;
  let restePose: number | null = null;

  for (const lot of servis) {
    if (reste != null && reste <= 1e-9) break;
    // T140 — UN LOT PEUT DONNER PLUSIEURS UNITÉS. Deux boîtes de maïs pour un
    // plat qui en prend deux entières : avant, chaque lot ne servait qu'une
    // unité par plat, et la seconde boîte restait au placard. Le tour reprend
    // le même lot tant que la demande chiffrée n'est pas servie ; une demande
    // inconnue (`null`) n'y fait qu'un passage, comme avant.
    do {
      const pu = contenuUnite(lot, unite);

      // ── mode non chiffré : on avance l'état, on n'invente rien ──────────────
      if (pu == null) {
        if (lot.unites <= 0) break;
        // T134 — MAIS UNE UNITÉ FINIT PAR SE VIDER. Avant, le mode non chiffré ne
        // retirait JAMAIS rien : un sachet de lentilles rentré par la liste
        // (`unité`, sans poids) survivait à 75 hachis, le plancher ne voyait
        // aucune baisse et la liste du fond restait vide toute l'année. Toujours
        // sans un gramme : on compte des UNITÉS, ce qu'un œil vérifie.
        //   — `sec` : le paquet s'ouvre, rien ne part (il sert encore) ;
        //   — `entame` : le paquet ouvert se finit — une unité part, la suivante
        //     est scellée ;
        //   — `conserve`, `bocal` : la boîte se vide d'un coup (même règle que
        //     T29) ; `frais` n'attend pas un second plat…
        //   — T136 : … SAUF UN FRAIS CONSTATÉ À L'UNITÉ (`unites: 1`, sans
        //     poids). Le relevé y dit « il y en a », pas « une pièce » : le sac
        //     de pommes de terre du sous-évier disparaissait sous une omelette de
        //     trois pommes de terre, et le parcours `stock-descend` ne trouvait
        //     plus une seule ligne « estimé ». Il s'entame, comme un paquet sec,
        //     et c'est le plat suivant qui le finit.
        if (lot.etat === "sec" || (lot.etat === "frais" && lot.unites === 1)) {
          lot.etat = "entame";
          effet ??= "etat";
        } else {
          lot.unites -= 1;
          if (lot.etat === "entame" && lot.unites > 0) lot.etat = "sec";
          effet ??= "unite";
        }
        // Un lot non chiffré ne peut pas dire combien il a donné : la demande est
        // considérée servie, et le doute qui en résulte est exactement ce que la
        // confiance est là pour porter.
        reste = 0;
        break;
      }

      // ── mode chiffré ───────────────────────────────────────────────────────
      if (lot.entame != null && lot.entame > 1e-9) {
        const pu2 = Math.min(reste ?? lot.entame, lot.entame);
        lot.entame -= pu2;
        pris += pu2;
        if (reste != null) reste -= pu2;
        effet ??= "grammes";
        if (lot.entame <= 1e-9) {
          lot.entame = null;
          // T183 — LE PAQUET OUVERT EST FINI, LES SUIVANTS SONT FERMÉS. Le lot
          // gardait `etat: "entame"` sans reste : deux packs de yaourts encore
          // scellés se lisaient « 2 packs entamés », sans un pot de compté, et
          // la seconde boîte d'œufs « entamée » avant d'être ouverte. Même
          // règle que l'ouverture d'un paquet, plus bas.
          if (lot.unites > 0 && lot.etat === "entame") lot.etat = "sec";
        }
        continue;
      }

      if (lot.unites <= 0) break;

      // T29 — OUVRIR UNE UNITÉ SCELLÉE LA CONSOMME EN ENTIER.
      //
      // C'est le comportement réel : on vide la boîte pour ne pas garder 85 g
      // impossibles à passer. Ça ne vaut QUE pour ce qui est scellé et se vide
      // d'un coup — une conserve, un bocal. Un paquet de pâtes s'entame.
      const scelle = lot.etat === "conserve" || lot.etat === "bocal";
      lot.unites -= 1;

      if (scelle) {
        const consomme = Math.min(reste ?? pu, pu);
        pris += consomme;
        if (reste != null) reste -= consomme;
        effet ??= "unite";
        const laisse = pu - consomme;
        if (laisse > pu * SEUIL_RESTE) {
          // Le reste vaut d'être gardé : il devient un lot COURT, donc pressé,
          // donc le score va chercher un plat qui le mange.
          lots.push({
            ingredient,
            zone: lot.zone,
            unites: 1,
            parUnite: { amount: laisse, unit: lot.parUnite!.unit },
            etat: "frais",
            entame: laisse,
            court: true,
            ...(lot.variete ? { variete: lot.variete } : {}),
          });
          restePose = laisse;
        }
        continue;
      }

      // Paquet sec : il s'entame, et son reste se compte.
      const consomme = Math.min(reste ?? pu, pu);
      pris += consomme;
      if (reste != null) reste -= consomme;
      effet ??= "grammes";
      const laisse = pu - consomme;
      lot.etat = "entame";
      lot.entame = laisse > 1e-9 ? laisse : null;
      if (laisse <= 1e-9) lot.etat = "sec";
    } while (reste != null && reste > 1e-9);
  }

  // Les lots vidés s'en vont : un lot à zéro unité et sans entame n'existe plus.
  for (let i = lots.length - 1; i >= 0; i -= 1) {
    const l = lots[i]!;
    if (l.unites <= 0 && (l.entame == null || l.entame <= 1e-9)) lots.splice(i, 1);
  }

  return {
    ingredient,
    effet: effet ?? "aucun",
    grammes: pris > 0 ? pris : null,
    restePose,
  };
}

/**
 * T229 — « ON MANGE ÇA » SUR UN LOT QUE PERSONNE N'A PESÉ : la règle d'une ligne
 * de cuisson non chiffrée (`retirer(…, null)`), même quand le fond prête un
 * poids au paquet. Le premier repas ouvre le lot, le suivant le finit ; aucun
 * gramme n'est inventé. Un reste chiffré par le fond (une recette en a pris)
 * compte pour le paquet ouvert : c'est lui que le repas finit.
 */
function entamerSansPoids(lots: LotPlacard[], ingredient: string): void {
  const prete = lots.filter((x) => x.poidsDuFond && x.parUnite);
  const poids = new Map(prete.map((x) => [x, x.parUnite]));
  for (const x of prete) {
    if (x.entame != null) {
      x.unites += 1;
      x.entame = null;
      x.etat = "entame";
    }
    x.parUnite = null;
  }
  retirer(lots, ingredient, null);
  for (const [x, q] of poids) x.parUnite = q;
}

/* ═══════════════════════════════════════════════════ les effets d'une cuisson */

/** Ce qu'une ligne de recette réclame du placard, mise à l'échelle. */
export interface Demande {
  ingredient: string;
  /** T167 — la ligne d'où vient la demande, et ce qui la remplace. */
  ref: string;
  remplacants?: readonly Remplacant[];
  /** `null` quand l'unité n'est pas une masse — « 2 gousses » ne se soustrait
   *  pas d'un poids, et prétendre le contraire fabriquerait un faux chiffre. */
  grammes: number | null;
  /** T135 : les œufs, les pots de yaourt — comptés, arrondis à la pièce
   *  au-dessus (on ne casse pas 1,9 œuf). `null` pour une masse. */
  pieces: number | null;
  /** T140 : l'unité de la recette (`g`, `ml`…), pour la comparer à la boîte. */
  unite: string;
}

/**
 * Les lignes d'un plat qui touchent le PLACARD, à l'échelle des parts.
 *
 * Deux familles sont écartées, chacune pour sa raison :
 *  — `assaisonnement` ne compte jamais. `rayons.yaml` dit déjà pourquoi : « une
 *    liste qui dit "acheter du sel" toutes les semaines se fait ignorer ».
 *  — `base` va au DÉPÔT, pas au placard : « 250 g de lentilles cuites » n'est
 *    pas une matière première, et le chaînage a déjà ses propres poids.
 */
export function demandes(plat: Plat, facteur: number): Demande[] {
  const out: Demande[] = [];
  for (const ing of plat.ingredients) {
    if (ing.base || ing.assaisonnement) continue;
    // T145 — le kilo et la pomme de terre à la pièce se retirent en grammes.
    const u = enUniteDeCompte(ing.id, ing.qty, ing.unit);
    out.push({
      ingredient: ing.id,
      ref: ing.ref,
      ...(ing.remplacants ? { remplacants: ing.remplacants } : {}),
      grammes: EN_GRAMMES.has(u.unit) ? u.qty * facteur : null,
      pieces: enPieces(u.unit) ? Math.ceil(u.qty * facteur - 1e-9) : null,
      unite: u.unit,
    });
  }
  return out;
}

/* ════════════════════════════════════════════════ les routines — T142 */

const JOUR_MS_ROUTINE = 86_400_000;
const jourSuivant = (iso: string): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + JOUR_MS_ROUTINE).toISOString().slice(0, 10);

/** Les jours de `de` à `a`, bornes comprises, en `AAAA-MM-JJ`. */
export function joursDe(de: string, a: string): string[] {
  const out: string[] = [];
  for (let j = de; j <= a && out.length < 3660; j = jourSuivant(j)) out.push(j);
  return out;
}

/**
 * Ce que les routines ont retiré du placard, en cuissons du jour.
 *
 * UNE RATION EST UNE RECETTE DU FOYER, ET SA CONSOMMATION UNE CUISSON. Le
 * rejeu sait déjà retirer une recette du placard à la quantité, boîte entière
 * comprise (T135, T140) ; la routine lui passe une cuisson par jour et par
 * repas, depuis `routines.depuis` jusqu'à aujourd'hui inclus — le petit-
 * déjeuner de 8 h est pris quand on ouvre l'app.
 *
 * `routine: true` : le rejeu ne compte pas ces retraits comme un doute
 * (`depuisVu`). Une ration connue n'est pas une incertitude ; sans ça, l'app
 * redemanderait « des yaourts ? » chaque matin.
 */
/** Les rations passent APRÈS les gestes du jour : les courses rentrées à
 *  10 h nourrissent le goûter de 16 h. */
const FIN_DU_JOUR = Number.MAX_SAFE_INTEGER;

export function evenementsDesRoutines(catalogue: Catalogue, aujourdhui: string): EvtCuisine[] {
  // `?.` : des fixtures de test construisent un catalogue sans créneaux.
  const r = catalogue.creneaux?.routines;
  if (!r || r.depuis > aujourdhui) return [];
  const out: EvtCuisine[] = [];
  for (const jour of joursDe(r.depuis, aujourdhui))
    for (const x of r.liste) {
      const p = catalogue.plats.find((q) => q.id === x.recette);
      if (!p) continue;
      out.push({ sorte: "cuisine", repas: x.repas, plat: p.id, parts: p.portions, jour, saisi: jour, maj: FIN_DU_JOUR, routine: true });
    }
  return out;
}

/* ═══════════════════════════════════════════════════════════════ le rejeu */

const cloner = (l: LotPlacard): LotPlacard => ({ ...l, parUnite: l.parUnite ? { ...l.parUnite } : null });

/** L'amorce : le relevé du catalogue, lu comme la première observation. */
function amorce(ctx: Contexte, denrees: readonly Denree[]): Map<string, LotPlacard[]> {
  const par = new Map<string, LotPlacard[]>();
  for (const d of denrees) {
    const id = ctx.alias(d.ingredient);
    const lots = par.get(id) ?? [];
    // T146 — LE DEMI-PAQUET DU RELEVÉ EST UN DEMI-PAQUET. « Spaghetti, un
    // demi-paquet », sans poids : non chiffré, il servait un plat ENTIER
    // (« la demande est considérée servie »), puis un second — deux demi-paquets
    // valaient deux gratins, et l'année simulée tombait à zéro pâtes quand la
    // carte disait « rien à acheter » (run 9, décembre). Quand le fond dit ce
    // que pèse le paquet, le paquet ouvert en garde la moitié, chiffrée.
    const paquet = d.parUnite == null && d.etat === "entame" && d.unites >= 1 ? ctx.contenu(id) : null;
    const demi = paquet && EN_GRAMMES.has(paquet.unit) ? paquet : null;
    lots.push({
      ingredient: id,
      zone: d.zone,
      unites: demi ? d.unites - 1 : d.unites,
      parUnite: demi ? { ...demi } : d.parUnite,
      etat: d.etat,
      // Un lot déjà entamé au relevé n'a pas de reste chiffré : on a vu qu'il
      // était ouvert, on n'a pas pesé ce qu'il restait dedans — sauf le
      // demi-paquet d'un paquet connu (ci-dessus).
      entame: demi ? demi.amount / 2 : null,
      court: false,
      ...(d.variete ? { variete: d.variete } : {}),
    });
    par.set(id, lots);
  }
  return par;
}

interface Suivi {
  vuLe: string | null;
  depuisVu: number;
  /** Les dérives mesurées, une par intervalle entre deux observations. */
  derives: number[];
  /** Les unités prédites au moment de la dernière observation. */
  predit: number | null;
  /** Le jour de la dernière entrée par les courses — T111. */
  rentreLe?: string;
  /** T233 — le dernier lot est parti par une ration estimée, pas sous un œil. */
  finiParRation?: boolean;
}

/**
 * Les denrées du frais de la semaine que l'âge a sorties du stock sans qu'on
 * ait dit ce qu'elles sont devenues — la matière de « Les … d'avant : jetés, ou
 * mangés ? ».
 *
 * `finis` ne contient que ce qu'aucune cuisson ni aucun « Fini » n'a vidé : un
 * lot vidé n'est plus là pour vieillir. Le lot se reconnaît à l'ordre du
 * rejeu, pas au jour : un nouvel achat efface la réponse d'avant (`devenus`)
 * et remet la denrée en stock (elle quitte `finis`, la question tombe sans
 * rien écrire) ; si ce lot-là sort à son tour par l'âge, il n'a pas de réponse
 * et la question revient — même racheté le jour où l'on avait répondu.
 */
export function aDemander(
  catalogue: Catalogue,
  rejeu: Rejeu,
  ctx: Contexte = contexte(catalogue),
): { ingredient: string; jours: number }[] {
  const hebdo = new Set((catalogue.fond?.denrees ?? []).filter((d) => d.hebdo).map((d) => ctx.alias(d.ingredient)));
  return [...rejeu.finis]
    .filter(([id]) => hebdo.has(id))
    .filter(([id]) => !rejeu.devenus?.has(id))
    .map(([ingredient, jours]) => ({ ingredient, jours }));
}

/**
 * Rejoue le journal et rend l'état du placard.
 *
 * L'ORDRE EST CELUI DES FAITS (`jour`), PAS CELUI DES SAISIES. Relever un
 * placard dimanche pour un mardi oublié doit corriger le mardi, pas s'empiler
 * derrière lui. Deux événements du même jour se départagent par `maj`, qui est
 * un ordre d'écriture et donc stable.
 */
export function rejouer(
  catalogue: Catalogue,
  evenements: readonly Evenement[],
  ctx: Contexte = contexte(catalogue),
  aujourdhui: string,
): Rejeu {
  const lots = amorce(ctx, catalogue.gardeManger.denrees);
  // Ce que le relevé connaît — pour reconnaître ce qu'un œil y ajoute (T139).
  const connus = new Set(lots.keys());
  const ajoutes = new Map<string, string>();
  const congeleLe = new Map<string, string>();
  // `?? 4` : des fixtures de test construisent un catalogue sans foyer.
  const fenetreFrigo = catalogue.foyer?.fenetreFrigo ?? 4;
  const suivi = new Map<string, Suivi>();
  const retraits: Retrait[] = [];

  // L'amorce est une observation, datée du relevé. Sans date, elle ne restaure
  // rien : un stock d'origine inconnue ne vaut pas mieux qu'une estimation.
  // T143 — CHAQUE ZONE À LA DATE DE SON RELEVÉ : la pomme de terre du
  // sous-évier date du 26/08, les conserves de l'étagère du 21/10.
  const releveDe = (zone: string): string | null => ctx.releveDe?.(zone) ?? ctx.releve;
  for (const [id, l] of lots) {
    const dates = l.map((x) => releveDe(x.zone)).filter((d): d is string => !!d).sort();
    suivi.set(id, { vuLe: dates.at(-1) ?? ctx.releve, depuisVu: 0, derives: [], predit: null });
  }

  // T143 — LE RELEVÉ DU CATALOGUE GAGNE, ZONE PAR ZONE, SUR CE QUI EST PLUS
  // VIEUX QUE LUI. L'amorce n'était lue qu'en tête du rejeu : un relevé de zone
  // fait sur le téléphone en septembre passait APRÈS elle et effaçait le relevé
  // dicté le 21/10, et les cuissons d'avant le 21/10 décomptaient une seconde
  // fois ce qu'il avait déjà vu. Chaque zone est donc RE-RELEVÉE à sa date, au
  // milieu du journal : ce qui précède ne la touche plus, ce qui suit la
  // corrige comme d'habitude. En tête de journée — une correction faite le
  // même jour sur le téléphone passe après.
  const amorceDe = new Map<string, LotPlacard[]>();
  for (const l of lots.values())
    for (const x of l) amorceDe.set(x.zone, [...(amorceDe.get(x.zone) ?? []), cloner(x)]);
  const releves = [...new Set(catalogue.gardeManger.zones.map((z) => z.id))]
    .map((zone) => ({ zone, jour: releveDe(zone) }))
    .filter((r): r is { zone: string; jour: string } => !!r.jour)
    .sort((a, b) => a.jour.localeCompare(b.jour));
  const vusLe = new Map<string, Set<string>>();
  for (const [zone, l] of amorceDe) {
    const j = releveDe(zone);
    if (!j) continue;
    const ids = vusLe.get(j) ?? new Set<string>();
    for (const x of l) ids.add(x.ingredient);
    vusLe.set(j, ids);
  }
  let prochain = 0;
  const releverJusquA = (jour: string): void => {
    for (; prochain < releves.length && releves[prochain]!.jour <= jour; prochain++) {
      const { zone, jour: j } = releves[prochain]!;
      const comptes = vusLe.get(j) ?? new Set<string>();
      for (const [id, l] of lots) {
        const reste = l.filter((x) => (x.sansPlace ? !comptes.has(id) : x.zone !== zone));
        if (reste.length) lots.set(id, reste);
        else lots.delete(id);
      }
      for (const x of amorceDe.get(zone) ?? []) {
        lots.set(x.ingredient, [...(lots.get(x.ingredient) ?? []), cloner(x)]);
        connus.add(x.ingredient);
        const s = suiviDe(x.ingredient);
        s.vuLe = j;
        s.depuisVu = 0;
      }
      for (const [id, z] of ajoutes) if (z === zone) ajoutes.delete(id);
    }
  };

  const suiviDe = (id: string): Suivi => {
    const s = suivi.get(id) ?? { vuLe: null, depuisVu: 0, derives: [], predit: null };
    suivi.set(id, s);
    return s;
  };
  const unitesDe = (id: string): number =>
    (lots.get(id) ?? []).reduce((n, l) => n + l.unites + (l.entame != null ? 1 : 0), 0);
  // T180 — la place d'un lot telle que l'écran la montre : c'est elle que
  // visent un déplacement et une correction de ligne.
  const placesDe = (id: string): readonly string[] => {
    const p = ctx.placesDe?.(id) ?? [];
    const a = ajoutes.get(id);
    return p.length ? p : a ? [a] : [];
  };
  const placeDe = (id: string, x: LotPlacard): string | null => placeDuLot(x, placesDe(id));

  // T142 — LES ROUTINES SE REJOUENT COMME DES CUISSONS, une par jour et par
  // repas, depuis `creneaux.routines.depuis`. Rien n'est écrit en base : le
  // jour où la ration change, le passé se recalcule avec elle.
  const ordonnes = [...evenements, ...evenementsDesRoutines(catalogue, aujourdhui)].sort(
    (a, b) => a.jour.localeCompare(b.jour) || a.maj - b.maj,
  );

  /** T198 — un sac de congélation sert une fois : il sort du stock. */
  const sacsParBoite = contenuDuFond(catalogue, SACS);
  const prendreDesSacs = (n: number) => {
    const l = lots.get(SACS);
    if (!l || l.length === 0) return;
    // « En garder 1 » ne dit pas la taille de la boîte : c'est celle du fond.
    for (const x of l) if (!x.parUnite && sacsParBoite) x.parUnite = sacsParBoite;
    retirer(l, SACS, n, PIECE);
    if (l.length === 0) lots.delete(SACS);
  };

  // T224 — LE COMPTE FAIT AUJOURD'HUI GAGNE SUR LA RATION D'AUJOURD'HUI. Elle se
  // retire en fin de journée, mais se lit dès le matin : seize pots comptés à
  // 18 h en affichaient douze, et les corriger n'y changeait rien. Seuls les
  // gestes qui comptent une sorte ou une unité le disent ; l'histoire d'avant
  // T224 se rejoue à l'identique.
  const comptesLe = new Set<string>();
  const compter = (id: string, jour: string) => comptesLe.add(`${id}|${jour}`);

  const devenus = new Map<string, { jour: string; devenu: "jete" | "mange" }>();
  for (const e of ordonnes) {
    releverJusquA(e.jour);
    // UNE RÉPONSE NE TOUCHE À RIEN : ni lot, ni confiance, ni dérive. Sans ce
    // `continue`, elle tomberait dans le bras « observation » plus bas.
    if (e.sorte === "devenir") {
      devenus.set(ctx.alias(e.ingredient), { jour: e.jour, devenu: e.devenu });
      continue;
    }
    if (e.sorte === "cuisine") {
      const plat = catalogue.plats.find((p) => p.id === e.plat);
      if (!plat) continue;
      // T152 — CE QUI EST CUISINÉ, PAS CE QUI EST MANGÉ. La fiche, la sortie et
      // les restes (`restesApresTable`) cuisinent au facteur de `calculer()` :
      // un plat qui se garde se fait en lot entier, même pour 2,5 parts. Le
      // rejeu retirait `parts / portions` — 42 % du pain pour une recette de
      // six, la moitié des cookies, 62 % d'un dîner pour quatre —, et la farine
      // dérivait d'un sac par mois (année simulée n° 9), le beurre des
      // fournées aussi. Une ration de routine (`parts = portions`) n'y change rien.
      const f = plat.portions > 0 ? facteurRegle(plat, e.parts, e.cuisinees) : 1;
      // T167 — LA FARINE QU'ON A PRISE, PAS CELLE QUE LA RECETTE NOMME : le
      // choix de la fiche s'il y en a un, sinon ce qui a un lot. Et un fond
      // pesé qui ne suffit pas se complète avec l'option suivante (`repartir`).
      const faites = new Set(e.maison ?? []);
      const aRetirer = demandes(plat, f).flatMap((brute) => {
        // Faite maison, la ligne n'a rien pris au placard : sa base est au dépôt.
        if (faites.has(ctx.alias(brute.ingredient))) return [];
        if (!brute.remplacants?.length) return [brute];
        const choisi = e.remplacements?.[brute.ref];
        const stock = (x: string) => {
          const l = lots.get(x);
          return l && l.length ? mesurer(l).grammes : 0;
        };
        const ligne = { id: brute.ingredient, remplacants: brute.remplacants, unit: brute.grammes != null ? "g" : brute.unite };
        if (brute.grammes != null) {
          return repartir(ligne, brute.grammes, stock, ctx.alias, choisi).map((p) => ({
            ...brute, ingredient: p.id, grammes: p.qty,
          }));
        }
        const r = retenir(ligne, (x) => stock(x) !== 0, ctx.alias, choisi);
        return [{
          ...brute,
          ingredient: r.id,
          pieces: brute.pieces == null ? null : Math.ceil(brute.pieces * r.ratio - 1e-9),
        }];
      });
      if (e.sacs) prendreDesSacs(e.sacs);
      for (const d of aRetirer) {
        const id = ctx.alias(d.ingredient);
        if (e.routine && comptesLe.has(`${id}|${e.jour}`)) continue;
        const l = lots.get(id);
        // Une ration sans lot ne dit rien : le lait n'a jamais été rentré, le
        // petit-déjeuner s'est fait sans l'app. Aucune croyance à dépenser.
        if (e.routine && (!l || l.length === 0)) continue;
        if (!l || l.length === 0) {
          retraits.push({ ingredient: id, effet: "aucun", grammes: null, restePose: null });
          // AUCUN LOT À RETIRER NE VEUT PAS DIRE RIEN À DÉPENSER. Il n'y a pas
          // d'estimation à déplacer, mais il y a une CROYANCE — « oui, il y a du
          // bœuf », répondue hier — et la cuisson vient de la manger. Sans cette
          // ligne, une réponse valait pour toujours et l'app cessait de demander
          // sur exactement les ingrédients pour lesquels T33 existe.
          suiviDe(id).depuisVu += 1;
          continue;
        }
        // T140 — LA BOÎTE ENTIÈRE. 200 g de maïs sur une boîte de 285 g vident
        // la boîte : le foyer ne garde pas 85 g au frigo. Le besoin s'arrondit
        // aux boîtes avant de servir, et `retirer` ne laisse donc aucun reste
        // ouvert ; un vrai usage partiel (50 g) reste, lui, à la quantité.
        const entieres = d.grammes != null ? boitesDeLaLigne(ctx.boite(id), d.grammes, d.unite) : null;
        const grammes = entieres ? entieres.quantite : d.grammes;
        // T224 — « 100 g DE JAMBON » SUR DES TRANCHES : la recette pèse, l'étagère
        // compte. Le poids d'une tranche fait le pont, arrondi à la tranche.
        const un = ctx.poidsPiece?.(id) ?? null;
        const enUn = d.pieces == null && grammes != null && un && l.every((x) => x.parUnite && enPieces(x.parUnite.unit));
        const pieces = enUn ? Math.max(1, Math.round(grammes / un)) : d.pieces;
        retraits.push(pieces != null ? retirer(l, id, pieces, PIECE) : retirer(l, id, grammes));
        if (!e.routine) suiviDe(id).depuisVu += 1;
        // T134 — UN INGRÉDIENT ÉPUISÉ SORT DE `parIngredient`, comme après un
        // relevé ou une correction à zéro. Sinon sa clé vide y restait, et
        // `hydraterGardeManger` (qui teste `has`) le gardait « ici » : « Ce
        // soir » disait « rien à acheter » sur des lentilles finies. S'il a
        // été vu, il passe dans `vus` (connu, à zéro).
        if (l.length === 0) {
          lots.delete(id);
          if (e.routine) suiviDe(id).finiParRation = true;
        }
      }
      continue;
    }

    // T229 — UN REPAS SANS RECETTE retire ses prises, rien d'autre : pas de
    // croyance à dépenser ailleurs, pas de lot produit.
    if (e.sorte === "sansRecette") {
      for (const p of e.prises) {
        const id = ctx.alias(p.ingredient);
        const l = lots.get(id);
        if (!l || l.length === 0) {
          suiviDe(id).depuisVu += 1;
          continue;
        }
        if (p.tout) lots.delete(id);
        else if (p.grammes != null) retirer(l, id, p.grammes);
        else if (p.pieces != null) retirer(l, id, p.pieces, PIECE);
        else if (p.entame) entamerSansPoids(l, id);
        else ajusterUnites(l, id, Math.max(0, unitesDe(id) - (p.unites ?? 1)), null);
        suiviDe(id).depuisVu += 1;
        if (l.length === 0) lots.delete(id);
      }
      continue;
    }

    if (e.sorte === "deplacement") {
      // T198 — CONGELER UNE DENRÉE, c'est la mettre dans un sac.
      if (e.vers === "congelo") prendreDesSacs(1);
      const id = ctx.alias(e.ingredient);
      const l = lots.get(id);
      if (!l) continue;
      const vise = (x: LotPlacard) => placeDe(id, x) === e.de && deLaSorte(e.variete)(x);
      const ici = l.filter(vise);
      const ailleurs = l.filter((x) => !vise(x));
      const partis = prelever(ici, e.unites);
      for (const x of partis) {
        x.zone = e.vers;
        delete x.sansPlace;
      }
      if (partis.length && e.vers === "congelo") congeleLe.set(id, e.jour);
      lots.set(id, [...ailleurs, ...ici, ...partis]);
      continue;
    }

    if (e.sorte === "precision") {
      const id = ctx.alias(e.ingredient);
      const l = lots.get(id);
      if (!l) continue;
      const vise = (x: LotPlacard) => placeDe(id, x) === e.de && varieteDe(x) === e.variete;
      const ici = l.filter(vise);
      if (!ici.length) continue;
      if (e.devient.unites !== undefined) compter(id, e.jour);
      const { variete, mot, parUnite, unites } = e.devient;
      const nomme = ici.map((x) => {
        const { variete: _, poidsDuFond, ...reste } = x;
        // Un emballage choisi à la main dit son propre contenu : celui du fond ne tient plus.
        return { ...reste, ...(variete ? { variete } : {}), ...(poidsDuFond && mot === undefined ? { poidsDuFond } : {}) } as LotPlacard;
      });
      const precis =
        mot !== undefined && unites !== undefined
          ? [{ ...nomme[0]!, unites, entame: null, etat: "sec" as const, mot, parUnite: parUnite ?? null }]
          : nomme.map((x) => {
              if (mot === undefined) return x;
              const contenu = parUnite ?? null;
              const memeUnite = contenu && x.parUnite?.unit === contenu.unit;
              // Un paquet ouvert ne contient pas plus que le paquet ; sans
              // contenu comparable, il reste ouvert, sans chiffre.
              if (x.entame == null) return { ...x, mot, parUnite: contenu };
              // LE RESTE CONNU NE SE PERD PAS : dire « bocal » sans dire combien il
              // contient n'efface pas les 500 g qu'il y a dedans.
              if (!contenu) return { ...x, mot };
              if (memeUnite) return { ...x, mot, parUnite: contenu, entame: Math.min(x.entame, contenu.amount) };
              return { ...x, mot, parUnite: contenu, entame: null, unites: x.unites + 1, etat: "entame" as const };
            });
      lots.set(id, [...l.filter((x) => !vise(x)), ...precis]);
      continue;
    }

    if (e.sorte === "entree") {
      for (const ligne of e.lignes) {
        const id = ctx.alias(ligne.ingredient);
        if (ligne.zone === "congelo") congeleLe.set(id, e.jour);
        // T225 — DEVANT L'ÉTAGÈRE SEULEMENT. Les pots de la liste ou du ticket
        // rentrent sans zone : ce sont des courses, pas un compte. Les prendre
        // pour tel sautait la ration de chaque jour de courses, et l'app
        // croyait des yaourts déjà mangés (année simulée du 27/12).
        if (ligne.mot !== undefined && ligne.zone) compter(id, e.jour);
        const l = lots.get(id) ?? [];
        l.push({
          ingredient: id,
          zone: ligne.zone ?? "placard-haut",
          unites: ligne.unites,
          // T135 — UN SACHET DU FOND A UNE TAILLE, MÊME RENTRÉ SANS POIDS. La
          // ligne de liste dit « 2 sachets » ; `fond.yaml` dit qu'un sachet
          // fait 500 g. Sans ça, le mode non chiffré finissait un sac de 1 kg
          // en deux dahls, et l'année simulée n° 4 terminait sur 12 kg de
          // lentilles corail au placard — ou, à l'inverse, une boîte d'œufs
          // survivait à n'importe quel nombre de quiches.
          // T224 — sauf quand la main a choisi un autre emballage : un bocal de
          // pâtes ne fait pas un paquet d'un kilo.
          parUnite: ligne.parUnite ?? (ligne.mot === undefined ? ctx.contenu(id) : null),
          ...(!ligne.parUnite && ligne.mot === undefined && ctx.contenu(id) ? { poidsDuFond: true as const } : {}),
          etat: ligne.etat,
          entame: null,
          court: false,
          rentreLe: e.jour,
          ...(ligne.zone ? {} : { sansPlace: true as const }),
          ...(ligne.variete ? { variete: ligne.variete } : {}),
          ...(ligne.mot !== undefined ? { mot: ligne.mot } : {}),
        });
        lots.set(id, l);
        suiviDe(id).rentreLe = e.jour;
        suiviDe(id).finiParRation = false;
        // UN NOUVEAU LOT, UNE NOUVELLE QUESTION. La réponse d'avant valait pour
        // le lot d'avant ; on la retire ici, dans l'ordre du rejeu, et pas en
        // comparant des jours : répondre puis racheter le même jour, c'est
        // déjà un autre lot.
        devenus.delete(id);
        // RENTRER N'EST PAS OBSERVER LE PLACARD. On sait ce qu'on vient d'y
        // poser ; on ne sait pas mieux ce qui s'y trouvait déjà. La confiance
        // ne se restaure donc pas ici — seule une observation le fait.
      }
      continue;
    }

    // ── observation ────────────────────────────────────────────────────────
    const vus = new Set(e.constats.map((c) => ctx.alias(c.ingredient)));

    if (e.portee === "zone" && e.zone) {
      // EXHAUSTIF SUR SA ZONE : ce qui n'y est pas n'y est plus. C'est le seul
      // geste qui puisse dire « il n'y en a plus » sans énumérer les absents.
      for (const [id, l] of lots) {
        // T224 — un relevé qui compte par sorte est exhaustif sur les sortes aussi.
        const sortes = e.constats.filter((c) => ctx.alias(c.ingredient) === id && c.variete !== undefined).map((c) => c.variete);
        const restants = l.filter(
          (x) => x.zone !== e.zone || (vus.has(id) && (!sortes.length || sortes.includes(varieteDe(x)))),
        );
        if (restants.length === 0) lots.delete(id);
        else lots.set(id, restants);
      }
    }

    // T139 — UNE CORRECTION DE LIGNE DE ZONE ne voit que les lots rangés là.
    // Les autres zones gardent les leurs, et c'est tout l'objet : corriger une
    // ligne ne doit pas faire ce que fait un relevé.
    // T224 — ET UN CONSTAT QUI DIT SA SORTE non plus, même dans un relevé : il
    // compte ce que l'étagère en montre, pas les spaghetti d'une autre zone.
    for (const c of e.constats) {
      const cadre = e.portee === "ingredient" || c.variete !== undefined ? e.zone : null;
      const id = ctx.alias(c.ingredient);
      const vise = (x: LotPlacard) => (!cadre || placeDe(id, x) === cadre) && deLaSorte(c.variete)(x);
      const partiel = !!cadre || c.variete !== undefined;
      if (c.variete !== undefined || c.unite !== undefined) compter(id, e.jour);
      const s = suiviDe(id);
      const avant = partiel
        ? mesurer((lots.get(id) ?? []).filter(vise)).unites
        : unitesDe(id);
      if (e.zone && !connus.has(id) && c.unites !== 0) ajoutes.set(id, e.zone);

      // LA DÉRIVE SE MESURE ICI, ET NULLE PART AILLEURS : entre deux
      // observations, ce que les décréments connus n'expliquent pas.
      // DÉMARRAGE À FROID À ZÉRO — le terme n'existe qu'à partir de la seconde
      // observation, donc le premier jour se comporte comme s'il n'y avait pas
      // de dérive du tout. Rien n'est jamais saisi.
      if (s.vuLe && c.unites != null) {
        const jours = joursEntre(s.vuLe, e.jour);
        const inexplique = avant - c.unites;
        if (jours > 0 && inexplique > 0) s.derives.push(inexplique / jours);
      }

      if (c.unites != null) {
        const l = lots.get(id) ?? [];
        // La réconciliation suit l'ordre de service : l'ENTAMÉ absorbe l'écart
        // avant le scellé. Une correction porte sur un INGRÉDIENT, jamais sur
        // un lot — c'est ce qu'un œil voit en ouvrant un placard : on compte
        // des boîtes de maïs, pas « le lot n°17 ».
        const ici = partiel ? l.filter(vise) : l;
        const autres = partiel ? l.filter((x) => !vise(x)) : [];
        ajusterUnites(ici, id, c.unites, e.zone, c.variete);
        const apres = [...autres, ...ici];
        if (apres.length === 0) lots.delete(id);
        else lots.set(id, apres);
      }

      if (c.grammes != null) {
        const l = lots.get(id) ?? [];
        const ici = partiel ? l.filter(vise) : l;
        const autres = partiel ? l.filter((x) => !vise(x)) : [];
        const modele = ici.find((x) => x.entame != null || x.etat === "entame") ?? ici[0];
        const memeUnite = (q: Quantite | null | undefined): boolean =>
          !c.unite || (!!q && (q.unit === c.unite || (enPieces(q.unit) && enPieces(c.unite))));
        const sorte = c.variete ?? modele?.variete;
        const pese: LotPlacard = {
          ingredient: id,
          zone: modele?.zone ?? e.zone ?? "placard-haut",
          unites: 0,
          // Le poids d'une unité, s'il est connu ; sinon ce fond EST l'unité.
          parUnite:
            (c.unite ? [modele?.parUnite, ctx.contenu(id)].find((q) => q && memeUnite(q)) : modele?.parUnite) ??
            { amount: c.grammes, unit: c.unite ?? "g" },
          etat: "entame",
          entame: c.grammes,
          court: false,
          ...(sorte ? { variete: sorte } : {}),
          ...(modele?.mot !== undefined && memeUnite(modele.parUnite) ? { mot: modele.mot } : {}),
          // T180 — sans zone dite, un fond pesé reste où était son modèle :
          // « pas encore rangé » ne devient pas « au placard haut ».
          ...(!e.zone && (!modele || modele.sansPlace) ? { sansPlace: true as const } : {}),
        };
        const apres = c.grammes > 0 ? [...autres, pese] : autres;
        if (apres.length === 0) lots.delete(id);
        else lots.set(id, apres);
      }

      s.vuLe = e.jour;
      s.depuisVu = 0;
      s.finiParRation = false;
      s.predit = avant;
    }

    // Un relevé restaure la confiance sur TOUTE la zone, pas seulement sur les
    // lignes qu'il mentionne : un quart d'heure achète des semaines de silence.
    if (e.portee === "zone" && e.zone)
      for (const [id, l] of lots)
        if (l.some((x) => x.zone === e.zone)) {
          const s = suiviDe(id);
          s.vuLe = e.jour;
          s.depuisVu = 0;
        }
  }

  // Les relevés d'ici aujourd'hui que le journal n'a pas encore croisés.
  releverJusquA(aujourdhui);

  const etatDe = (id: string, l: LotPlacard[]): EtatIngredient => {
    const s = suiviDe(id);
    const classe = classeDe(ctx, id, l);
    const derive = s.derives.length
      ? s.derives.reduce((a, b) => a + b, 0) / s.derives.length
      : 0;
    const jours = s.vuLe ? joursEntre(s.vuLe, aujourdhui) : 0;
    // LA DÉRIVE NE MANGE PAS UN PLACARD VIDE — T111. Elle dit « il disparaît
    // plus que ce que les cuissons expliquent » ; sur un ingrédient sans lot,
    // il n'y a rien à faire disparaître. Mesuré sur une année rejouée au modèle
    // (passes hebdomadaires de sept repas) : 566 des 967 questions portaient sur
    // un ingrédient répondu « non », sans lot, sans cuisson depuis, que la seule
    // dérive faisait retomber à « probable » dès le lendemain — `sur` exige un
    // doute nul, donc un ingrédient qui a appris une dérive se redemandait À
    // CHAQUE PASSE, pour toujours. C'est ce qui faisait remonter le volume.
    const d = s.vuLe === null ? Number.POSITIVE_INFINITY : doute(s.depuisVu, l.length ? derive : 0, jours);
    const vie = s.rentreLe && RAYONS_FRAIS_CLASSES.has(classe) ? fenetreFrigo : Number.POSITIVE_INFINITY;
    const rentreEnVie = l.length > 0 && !!s.rentreLe && joursEntre(s.rentreLe, aujourdhui) <= vie;
    return {
      ingredient: id,
      lots: l.map(cloner),
      classe,
      confiance: confiance(classe, d),
      vuLe: s.vuLe,
      depuisVu: s.depuisVu,
      derive,
      ...mesurer(l),
      rentreEnVie,
      ...(s.finiParRation && !l.length ? { finiParRation: true as const } : {}),
    };
  };

  // T137 — L'ÂGE FINIT CE QUE LES CUISSONS NE FINISSENT PAS. L'horloge part de
  // l'achat, ou de la dernière observation qui l'a suivi : répondre « oui » à
  // « Des œufs ? » est le geste de confirmation, et il existe déjà.
  const finis = new Map<string, number>();
  for (const [id, l] of [...lots]) {
    const s = suivi.get(id);
    const fenetre = ctx.fenetreCourte(id);
    if (!s?.rentreLe || fenetre === null || l.length === 0) continue;
    // L'ÂGE SE COMPTE PAR LOT. Un lot rentré a sa date ; un lot relevé prend
    // celle du dernier achat, comme avant. Une observation postérieure (« Des
    // œufs ? oui ») confirme tout ce qui est là et relance l'horloge.
    const age = (x: LotPlacard): number => {
      const ne = x.rentreLe ?? s.rentreLe!;
      return joursEntre(s.vuLe && s.vuLe > ne ? s.vuLe : ne, aujourdhui);
    };
    const vivants = l.filter((x) => age(x) <= fenetre);
    if (vivants.length === l.length) continue;
    if (vivants.length) { lots.set(id, vivants); continue; }
    finis.set(id, joursEntre(s.rentreLe, aujourdhui));
    lots.delete(id);
  }

  const parIngredient = new Map<string, EtatIngredient>();
  for (const [id, l] of lots) parIngredient.set(id, etatDe(id, l));

  // CE QU'ON A VU SANS QUE ÇA LAISSE UN LOT. Un `vuLe` non nul est la seule
  // condition : sans lui il n'y a pas eu d'œil, seulement des cuissons qui ont
  // traversé un id dont l'app n'a jamais rien su.
  const vus = new Map<string, EtatIngredient>();
  for (const [id, s] of suivi)
    if (s.vuLe !== null && !parIngredient.has(id)) vus.set(id, etatDe(id, []));

  const rentres = new Map<string, string>();
  for (const [id, s] of suivi) if (s.rentreLe) rentres.set(id, s.rentreLe);

  for (const id of [...ajoutes.keys()]) if (!parIngredient.has(id)) ajoutes.delete(id);

  return { parIngredient, vus, retraits, finis, devenus, rentres, ajoutes, congeleLe };
}

/**
 * Ce que pèse et compte une poignée de lots — la mesure d'`EtatIngredient`.
 *
 * EXPORTÉE POUR UNE SEULE RAISON : l'écran d'une ZONE ne montre que les lots
 * rangés dans cette zone (T107), et recompter ces lots-là avec une seconde
 * formule serait le second endroit où « 1 » et « 285 g » pourraient diverger.
 * Les grammes sont `null` dès qu'un lot n'est pas chiffré : un total partiel se
 * lirait comme un total.
 */
export function mesurer(lots: readonly LotPlacard[]): { grammes: number | null; unites: number } {
  const chiffre = lots.every((x) => poidsUnite(x) != null);
  return {
    grammes: chiffre
      ? lots.reduce((g, x) => g + (x.entame ?? 0) + x.unites * (poidsUnite(x) ?? 0), 0)
      : null,
    unites: lots.reduce((n, x) => n + x.unites + (x.entame != null ? 1 : 0), 0),
  };
}

/**
 * Amène les lots d'un ingrédient à un nombre d'unités constaté.
 *
 * En baisse, l'entamé part le premier (ordre de service). En hausse, on ajoute
 * un lot au conditionnement le plus courant de l'ingrédient — parce qu'un œil
 * qui compte quatre boîtes ne dit pas ce qu'elles pèsent, et que le dernier
 * poids vu pour cet id est la meilleure réponse dont on dispose sans rien
 * demander.
 */
function ajusterUnites(lots: LotPlacard[], ingredient: string, cible: number, zone: string | null, variete?: string): void {
  let courant = lots.reduce((n, l) => n + l.unites + (l.entame != null ? 1 : 0), 0);
  if (courant === cible) return;

  if (courant > cible) {
    for (const lot of ordreDeService(lots)) {
      while (courant > cible && (lot.unites > 0 || lot.entame != null)) {
        if (lot.entame != null) lot.entame = null;
        else lot.unites -= 1;
        courant -= 1;
      }
    }
    for (let i = lots.length - 1; i >= 0; i -= 1) {
      const l = lots[i]!;
      if (l.unites <= 0 && l.entame == null) lots.splice(i, 1);
    }
    return;
  }

  const modele = lots.find((l) => l.parUnite != null) ?? lots[0];
  const sorte = variete ?? modele?.variete;
  lots.push({
    ingredient,
    zone: zone ?? modele?.zone ?? "placard-haut",
    unites: cible - courant,
    parUnite: modele?.parUnite ? { ...modele.parUnite } : null,
    ...(modele?.poidsDuFond ? { poidsDuFond: true as const } : {}),
    etat: modele?.etat ?? "sec",
    entame: null,
    court: false,
    ...(sorte ? { variete: sorte } : {}),
    ...(modele?.mot !== undefined ? { mot: modele.mot } : {}),
    // T180 — UNE HAUSSE SANS ZONE NE RANGE RIEN. Elle se posait en
    // `placard-haut` comme un lot rangé : depuis que les lots rangés se lisent
    // où ils sont, des pois chiches « non rangés » corrigés de 1 à 2 auraient
    // vu leur seconde boîte apparaître au placard haut.
    ...(zone == null && (!modele || modele.sansPlace) ? { sansPlace: true as const } : {}),
  });
}

/**
 * Prélève `n` unités d'une poignée de lots, pour un déplacement — T180. MUTE
 * `lots` (ce qui reste) et rend ce qui part, en lots neufs.
 *
 * LE SCELLÉ PART D'ABORD. On déplace des boîtes pleines bien plus souvent
 * qu'un paquet ouvert, qu'on garde là où on se sert. L'entamée ne part que si
 * l'on en demande plus qu'il n'y a de scellées. `null` : tout part.
 */
function prelever(lots: LotPlacard[], n: number | null): LotPlacard[] {
  if (n === null) return lots.splice(0, lots.length);
  const partis: LotPlacard[] = [];
  let reste = n;
  for (const x of lots) {
    if (reste <= 0) break;
    const k = Math.min(x.unites, reste);
    if (k <= 0) continue;
    partis.push({ ...cloner(x), unites: k, entame: null });
    x.unites -= k;
    reste -= k;
  }
  for (const x of lots) {
    if (reste <= 0) break;
    if (x.entame == null) continue;
    partis.push({ ...cloner(x), unites: 0, entame: x.entame });
    x.entame = null;
    reste -= 1;
  }
  for (let i = lots.length - 1; i >= 0; i -= 1) {
    const l = lots[i]!;
    if (l.unites <= 0 && l.entame == null) lots.splice(i, 1);
  }
  return partis;
}
