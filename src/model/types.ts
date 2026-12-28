// Les types du catalogue — ce que `export_json.py` produit, vu depuis l'app.
//
// Le modèle de référence reste le Python (Workspace, recipe-compiler) ; ce
// fichier ne décrit pas un contrat que l'app impose, il décrit une donnée
// qu'elle reçoit. D'où la règle qui gouverne tout ce qui suit :
//
//   UNE UNION EST UNE PROMESSE QUE L'EXPORT NE CHANGERA PAS.
//
// On ne la fait donc que là où le code BRANCHE sur la valeur et où une valeur
// nouvelle doit être remarquée : un `espace` inconnu casse le bilan de
// rangement, un `kind` inconnu casse le chaînage — mieux vaut échouer au
// chargement que ranger dans un quatrième espace silencieux.
//
// Partout où la valeur n'est que portée jusqu'à l'écran — l'unité d'un
// ingrédient, une famille de légumes, un profil de cuisson — c'est `string`.
// Le jour où le catalogue gagne un légume, l'app doit l'afficher, pas planter.

/** Où une sortie se range. Le bilan de rangement a un plafond par valeur. */
export type Espace = "frigo" | "congelo" | "placard";

/** Ce qu'un plat laisse derrière lui. Le chaînage branche sur cette classe. */
export type EmitKind = "base" | "parure" | "portion-bebe" | "reste-plat";

/** Lequel des deux plafonds d'un espace mord. */
export type CauseLimite = "place" | "contenant";

/** TROIS NATURES, ET LA TROISIÈME EST CE QUI MANQUAIT AUX DESSERTS.
 *
 *    choisi     vide = un TROU dont la semaine se plaint · distribué · rempli d'office
 *    routine    vide = rien · jamais distribué · jamais rempli
 *    optionnel  vide = rien · distribué · jamais rempli d'office
 *
 *  On ne dîne pas d'un dessert tous les soirs, et une semaine sans dessert
 *  n'est pas une semaine incomplète : `choisi` en ferait un manque. Mais
 *  `routine` veut dire « compté sans jamais être proposé », ce qui rendait les
 *  desserts du catalogue littéralement injoignables — aucun geste de l'app ne
 *  pouvait en poser un. `optionnel` est le créneau qui EXISTE sans être un
 *  manque quand il est vide. */
export type NatureCreneau = "choisi" | "routine" | "optionnel";

/** D'où sort une ligne d'ingrédient — décidé une fois, lu partout. */
export type Provenance =
  | "placard"
  | "garde-manger"
  | "chaine"
  | "frigo"
  | "courses"
  | "absent";

/** L'identifiant d'un repas dans `creneaux.repas`. Piloté par la donnée : la
 *  liste des repas est configurable, seuls `dejeuner` et `diner` sont exigés
 *  (le chaînage des gamelles cherche « le dîner de la veille »). */
export type RepasId = string;

export interface Quantite {
  amount: number;
  unit: string;
}

export interface Ingredient {
  /** La clé d'ACHAT : `huile-olive`, commune aux deux lignes d'huile d'une même
   *  recette. C'est elle qui va au stock et à la liste. */
  id: string;
  /**
   * La clé de LIGNE, celle que `Etape.uses` vise. Vaut `id` par défaut, et en
   * diffère sur 28 lignes du corpus.
   *
   * DEUX CLÉS PARCE QUE CE SONT DEUX QUESTIONS, et `uses` est inutilisable sans
   * celle-ci. Onze plats portent deux lignes d'un même id — la farine de la
   * pâte et celle de la crème, le sel de la farce et celui de la garniture — et
   * `uses: [farine-pate]` ne tombe alors sur aucun `id`. Mesuré : 29 des 357
   * références de `uses`, sur 9 plats, ne se résolvent QUE par `ref` ; avec
   * elle, 357 sur 357.
   *
   * `export_json.py` la porte depuis toujours ; c'est le chargeur qui la
   * jetait, du même geste qu'il jetait les six champs d'étape.
   */
  ref: string;
  nom: string;
  qty: number;
  unit: string;
  /** Une base est cuisinée en amont, jamais achetée : on n'achète nulle part
   *  250 g de lentilles *cuites*. */
  base: boolean;
  assaisonnement: boolean;
  /**
   * La surcharge de centralité de CETTE ligne, qui l'emporte sur son rayon.
   *
   * Sans elle, `rayons.centraux` décide, et il décide bien sur 86 plats. Elle
   * existe pour la recette qui tient sur un ingrédient que son rayon dit
   * secondaire — des gnocchis, un tofu fumé. Elle ne se pose que là où elle
   * change une question ; ailleurs elle vaut faux et ne coûte rien.
   */
  central: boolean;
  /**
   * T186 — LE PLAT SE FAIT SANS. Le fromage râpé servi à table, le persil du
   * dessus, ce que la recette dit elle-même « facultatif ». Absent, il ne
   * coûte pas le dîner : la carte du soir le dit (« sans fromage râpé ») et ne
   * le compte pas. Il reste à la liste de courses d'un plat posé — on le
   * rachète, on ne renonce pas pour lui. `?` : vaut faux partout ailleurs.
   */
  facultatif?: boolean;
  /**
   * T167 — CE QUI FAIT AUSSI BIEN, POUR CETTE RECETTE. « Farine T110 de blé ou
   * de grand épeautre » : la ligne achète `farine-complete`, mais une farine
   * d'épeautre au placard fait le pain. Par PAIRE et pas par famille — une
   * T55 ne fait pas le pain d'une T110. T178 : la ligne reçoit aussi les
   * équivalences du commerce (`catalogue/equivalences.yaml`), après les siens.
   */
  remplacants?: readonly Remplacant[];
  /**
   * T178 — ÇA SE CULTIVE OU SE CUEILLE, ÇA NE S'ACHÈTE PAS : une cébette, un
   * vert de blette, des orties. Quand rien n'est là, c'est le premier
   * remplaçant qui part au panier, pas l'original. Jamais posé sans remplaçant.
   * T198 : vaut aussi pour ce que le foyer n'achète pas exprès (`evite` dans
   * `equivalences.yaml` — huile de coco, margarine, ghee, sucre de bouleau).
   */
  potager?: boolean;
}

/** Un remplaçant qui s'achète : son id, son nom, et combien en mettre pour un
 *  de l'original (3 c. à s. de miel pour 2 de sirop d'agave : 1,5). */
export interface Remplacant {
  id: string;
  nom: string;
  ratio: number;
}

/** Le repli quand l'anticipation a été manquée : six étapes en portent un, et
 *  toutes les six sont des trempages ou une marinade. L'`effet` est écrit
 *  honnête — il dit ce qu'on perd, il ne rassure pas. */
export interface Rattrapage {
  action: string;
  /** Ce que le repli coûte, en minutes. Un trempage de 12 h se rattrape en 1 h
   *  de pousse à température ambiante : 720 deviennent 60, pas 0. */
  coutMin: number;
  effet: string;
}

export interface Etape {
  id: string;
  action: string;
  minutes: number;
  /** Le matériel et le geste : `bake`, `simmer`, `chop-coarse`… L'écran en
   *  dérive la chauffe ; le vocabulaire appartient au compilateur de recettes. */
  needs: string[];
  /** `false` = le temps passe sans qu'on reste devant. C'est ce qui sépare une
   *  journée de 90 minutes tenable d'une autre qui ne l'est pas. */
  surveille: boolean;
  /**
   * Le POURQUOI du geste, séparé du geste.
   *
   * 196 étapes sur 692 le portaient soudé à `action`, après un « : » ou un
   * « — », faute d'un champ où le mettre — et le guide rend `action` en gros
   * titre. « Goûter et saler en fin de cuisson, jamais au début : la sauce
   * réduit de moitié et le sel, lui, ne réduit pas » arrivait donc à l'écran
   * en six lignes de Caprasimo dont la moitié n'était pas l'instruction.
   *
   * `null` QUAND L'ÉTAPE N'A RIEN À AJOUTER, et c'est le cas le plus fréquent.
   * Se taire est une réponse ; remplir chaque étape d'un conseil serait
   * l'ornement que cet écran passe son temps à refuser.
   */
  astuce: string | null;
  /** Les ids de lignes d'ingrédient que CETTE étape consomme — donc, mis à
   *  l'échelle, la quantité du geste en cours.
   *
   *  `null` ET `[]` NE SONT PAS LA MÊME CHOSE, et c'est pour ça que ce champ
   *  n'est pas `string[]`. `[]` dit « rien à verser ici » — on remue, on
   *  enfourne ; `null` dit « la recette n'a pas encore le lien ». Mesuré sur
   *  l'export : 406 `null`, 98 `[]`, 126 non vides. Aplatir les deux premiers
   *  ferait promettre à un écran qu'une étape ne consomme rien alors qu'on
   *  l'ignore, ce qui est exactement le mensonge plausible que ce chargeur
   *  existe pour attraper. `export_json.py` le dit déjà en commentaire ; on le
   *  tient de ce côté-ci. */
  uses: string[] | null;
  /** L'id de l'étape — du MÊME plat — que celle-ci accompagne. Né d'une
   *  plainte : des carottes à tailler « pendant le mijotage » que le guide avait
   *  mises à la queue leu leu, trente minutes d'attente de trop. */
  enParallele: string | null;
  /** Du temps mort, en minutes : trempage 720, prise au frais 240, repos 10.
   *  LA SECONDE HORLOGE — elle ne compte pas dans les gestes (`anticipation.py`
   *  l'exclut de la somme) mais elle décide à quelle heure s'y mettre. */
  attente: number | null;
  /** Pourquoi on attend. `null` sur 5 des 42 attentes — toutes des levées de
   *  pâte, où l'action le dit déjà. */
  attenteRaison: string | null;
  /** `false` = dépasser l'attente abîme le plat. Trois étapes seulement : deux
   *  refroidissements et un repos de mousse. Le défaut est `true` — une pâte
   *  qui lève une heure de trop lève, elle ne casse pas. */
  attenteSouple: boolean;
  rattrapage: Rattrapage | null;
  enfant: string | null;
  /** Âge en mois à partir duquel le geste enfant est possible. */
  enfantDes: number | null;
  porteAssaisonnement: boolean;
}

export interface Emit {
  type: string;
  kind: EmitKind;
  /** `null` quand la sortie ne se chiffre pas — un reste de plat se compte en
   *  repas, pas en grammes. C'est `band` qui le mesure alors. */
  qty: Quantite | null;
  /** En repas : « 2-repas », « lunchbox ». L'unité du budget de rangement. */
  band: string;
  espace: Espace;
  note: string | null;
  gardeFrigo: number;
  congelo: boolean;
  /**
   * T108 — la table n'en mange rien : un sous-produit (carcasse, bouillon,
   * aquafaba) ou une préparation qui sort entière (pâte, pain, yaourts).
   *
   * C'EST LA SEULE CHOSE QUE LE CATALOGUE DEVAIT AJOUTER POUR QUE LE RESTE SE
   * CALCULE. Tout le reste — `portions`, `band`, `Foyer.parts` — y était déjà ;
   * mais retrancher les invités d'une carcasse donnerait « pas de carcasse » à
   * huit, et rien ne distinguait un bouillon d'une mitonnée.
   */
  horsTable: boolean;
  /**
   * T142 — le reste mis de côté pour le déjeuner de demain (`repas.resteDuMidi`).
   * Jamais au corpus : il naît quand « Je lance ça » agrandit le dîner. Sa
   * bande EST le nombre de repas, elle ne suit ni le facteur ni la table.
   */
  midi?: boolean;
}

export interface Accept {
  /** Vise une sortie précise… */
  type: string | null;
  /** …ou toute une classe de sorties : une carte « reste réchauffé » mange le
   *  gratin d'hier comme la quiche d'avant-hier. */
  kind: EmitKind | null;
  requis: boolean;
  qty: Quantite | null;
  mere: string | null;
}

export interface Apports {
  proteine: string;
  feculent: string;
  legumes: string[];
  profil: string;
  origine?: string;
}

export interface Vaisselle {
  id: string;
  label: string;
  /** Le facteur d'échelle au-delà duquel le lot ne tient plus dans le récipient.
   *  L'analogue exact de la RAM : un lot qui n'y entre pas ne part pas. */
  facteurMax: number;
}

/** Ce qu'un plat coûte quand il ne trouve pas le reste qu'il attendait.
 *  Ses lignes arrivent sans `base` ni `assaisonnement` : le chargeur les pose à
 *  faux, parce que ce qu'on achète faute de reste n'est ni l'un ni l'autre. */
export interface SansReste {
  minutes: number;
  ingredients: Ingredient[];
}

/**
 * D'où vient la recette. `null` sur les 21 plats du foyer — et ce `null` se dit
 * à l'écran (« Recette du foyer ») au lieu de se taire : un champ vide sur un
 * quart du catalogue ressemble à un bug, alors que c'est une réponse.
 *
 * CRÉDITER N'EST PAS REPUBLIER. Le cadre de la carte Workspace#26 interdit de
 * recopier la prose et les photos, jamais de nommer l'auteur ; les 5 `url`
 * pointent là où #26 a délibérément laissé la prose.
 */
export interface Source {
  auteur: string;
  /** Déjà une phrase affichable, page comprise — « La cuisine bio du quotidien,
   *  Terre vivante, p. 116 ». Rien à composer : on l'affiche telle quelle. */
  ouvrage: string;
  url: string | null;
  /**
   * LA SAISON NE PILOTE RIEN, ET C'EST UN NO-OP DÉCLARÉ.
   *
   * 64 des 117 sources en portent une, elle arrive gratuitement avec le champ,
   * et aucun score ne la lit. Workspace#41 a tranché : la saisonnalité roule
   * sur le plancher (#43), pas sur la planification. C'est écrit ici pour que
   * le prochain lecteur ne la branche pas au classement en croyant bien faire.
   */
  saison: string | null;
}

export interface Plat {
  id: string;
  titre: string;
  minutes: number;
  portions: number;
  source: Source | null;
  apports: Apports;
  ingredients: Ingredient[];
  /** Ce que ce plat est dans un repas. `plat` par défaut, résolu à l'export. */
  role: Role;
  /** La forme du plat sur la table. Exigée sur tout plat de dîner par le
   *  vérificateur ; `null` ailleurs (desserts, bases), où elle ne se pose pas. */
  format: Format | null;
  /** Ce qu'il faut à côté — vide quand la recette ne le dit pas, ce qui n'est
   *  pas la même chose que « rien à ajouter ». */
  avec: Accompagnement[];
  steps: Etape[];
  bebe: string | null;
  actifMin: number | null;
  accepts: Accept[];
  /** Les créneaux qui lui vont ; vide vaut « repas principal ». */
  creneaux: RepasId[];
  transportable: boolean;
  sansReste: SansReste | null;
  emits: Emit[];
  /** Un lot qui ne se coupe pas : « faire 0,42 poulet rôti » n'est pas une
   *  quantité. */
  lotEntier: boolean;
  /** Un seul objet, pris plus gros — un poulet se choisit entre 1,2 et 2 kg. */
  calibreMax: number | null;
  vaisselle: Vaisselle | null;
  gainChainage: number;
  cuisinable: boolean;
}

/**
 * Ce qu'un plat EST dans un repas, et non ce qu'il contient.
 *
 * `plat` fait un repas à soi seul ; les quatre autres valeurs répondent non,
 * chacune pour une raison différente — à côté, avant, dedans, dans un verre.
 * C'est la seule question que le rôle tranche, et c'est elle qui décide si une
 * carte se propose pour un dîner.
 *
 * `dessert` N'EST PAS UN RÔLE : `creneaux:` dit déjà le MOMENT où un plat se
 * mange, et deux champs qui portent la même information finissent par se
 * contredire. Le rôle dit la PLACE dans le repas.
 */
export type Role = "plat" | "accompagnement" | "entree" | "base" | "boisson";

/**
 * La FORME que prend un dîner, dans les mots du foyer — 2026-10-18.
 *
 * NI LE RÔLE NI LE PROFIL. Le rôle dit la place dans le repas ; `profil` dit
 * le mode de cuisson (four, mijoté). Une quiche et un gratin sont tous deux
 * `four`, et c'est pourtant la différence qui compte pour quelqu'un qui choisit
 * à 15 h ce qu'il sait faire les yeux fermés : « encourager la quiche, la
 * soupe, le gratin ».
 *
 * `piece` : une pièce (viande, poisson) et sa garniture. `galettes` : ce qui
 * se façonne en portions (burgers, croquettes, falafels). `pizza` : toute pâte
 * garnie qui n'est pas une tarte (focaccia, chausson, samoussas).
 */
export type Format =
  | "quiche" | "soupe" | "gratin" | "poelee" | "mijote" | "salade" | "omelette"
  | "pates" | "galettes" | "piece" | "tartine" | "pizza" | "cake" | "terrine";

/**
 * Ce qui se sert À CÔTÉ pour que le plat fasse un repas — le riz et la salade
 * verte des escalopes.
 *
 * CE N'EST PAS UN INGRÉDIENT, ET LES CHAMPS ABSENTS LE DISENT. Pas de `ref` :
 * aucun `uses:` ne le vise, puisqu'il n'entre dans aucune étape. Pas de `base`
 * ni d'`assaisonnement` : rien ne le produit en amont et on ne le sale pas à
 * l'intérieur du plat. Ce qu'il partage avec un ingrédient est le seul voyage
 * qui compte ici — mis à l'échelle du foyer, puis au panier.
 */
export interface Accompagnement {
  id: string;
  nom: string;
  qty: number;
  unit: string;
}

export interface Mangeur {
  id: string;
  genre: string;
  parts: number;
  bebe: boolean;
}

/** Un espace a DEUX plafonds, tous deux réels : les étagères et les contenants.
 *  Le plus bas commande, et `cause` dit lequel — dégager une étagère et laver
 *  des boîtes ne sont pas le même geste. */
export interface EspaceConfig {
  places: number;
  /** `null` : AUCUN CONTENANT DE RESTE NE VA DANS CET ESPACE — le placard du
   *  foyer réel, depuis que les bocaux sont rendus à la farine. L'espace n'est
   *  alors borné que par ses étagères, et l'écran ne montre qu'un plafond. */
  contenants: number | null;
  limite: number;
  cause: CauseLimite;
}

export interface Contenant {
  id: string;
  label: string;
  nombre: number;
  portions: number;
  /** T109 — ce qu'une boîte contient, en ml. `null` quand le label ne le dit
   *  pas (les sacs) : on se contente alors des portions. */
  volumeMl: number | null;
  espaces: Espace[];
  consommable: boolean;
}

export interface Recipient {
  id: string;
  label: string;
  contenance: number;
  exemplaires: number;
}

/**
 * L'outil du foyer qui porte une capacité — `pan-fry` → « sauteuse 28 cm ».
 *
 * RÉSOLU UNE FOIS, EN AMONT, ET SEULEMENT LU ICI. `needs:` est en capacités et
 * jamais en outils : c'est le pari anti-explosion de #31, et il permet à une
 * recette écrite pour une autre cuisine de compiler contre celle-ci. Refaire la
 * résolution côté app la ferait diverger de celle que `compile.py` imprime déjà
 * sur le plan texte ; `export_json.py` la calcule donc une fois et l'exporte.
 */
export interface Outil {
  /** L'id de l'équipement retenu — c'est lui qui dit si l'outil est un
   *  RÉCIPIENT (il figure alors dans `Foyer.vaisselle`) ou un appareil.
   *  `null` quand la résolution n'atterrit sur aucun outil possédé. */
  id: string | null;
  /** `null` quand AUCUN outil du foyer ne porte la capacité — le gaufrier, la
   *  machine à pain. L'étape est alors impossible telle qu'écrite, et se taire
   *  vaut mieux que nommer un ustensile qu'on n'a pas. */
  label: string | null;
  /** La vraie instruction quand l'outil retenu est un repli : « au petit
   *  blender, en 2–3 fois, par impulsions courtes ». Elle remplace le libellé,
   *  parce qu'un nom d'outil seul ne dit pas comment s'en servir autrement. */
  reecrit: string | null;
  /** Ce que le repli coûte en minutes. Lu nulle part pour l'instant — l'app
   *  affiche `Etape.minutes` brut, comme l'export. Voir le backlog. */
  deltaMin: number;
}

/**
 * Un nœud : un outil qu'on possède ou un savoir-faire qu'on maîtrise.
 *
 * VOLONTAIREMENT SANS UN MOT DE CUISINE. Le domaine dit à quel métier il sert ;
 * le reste — capacités, prérequis, coût, acte — vaut pour un gaufrier comme pour
 * un voile de forçage. Ce qu'un nœud OUVRE n'est pas stocké : `ceQuOuvre`
 * (`noeuds.ts`) le calcule du catalogue et de ce qui est déjà acquis.
 */
export type GenreNoeud = "outil" | "savoir-faire";
export type DomaineNoeud = "cuisine" | "jardin";

export interface Noeud {
  id: string;
  /** Court : il se lit dans une liste. */
  titre: string;
  genre: GenreNoeud;
  domaine: DomaineNoeud;
  /** Ce que le nœud apporte, dans le vocabulaire de `Etape.needs`. */
  capacites: string[];
  /** Ids d'autres nœuds à acquérir d'abord. */
  prerequis: string[];
  /** Fourchette en euros, ordre de grandeur ; `null` pour un savoir-faire gratuit. */
  cout: { min: number; max: number } | null;
  /** À quoi on reconnaît qu'on sait faire. */
  acte: string;
  /** Déjà possédé d'après l'équipement du foyer (déduit à l'export), OU
   *  déclaré par le foyer — voir `model/acquisitions.ts`. */
  acquis: boolean;
  /** Le jour où le foyer l'a déclaré (`AAAA-MM-JJ`). Absent : le nœud vient
   *  tel quel du catalogue, et ne se rend pas depuis l'app. */
  declareLe?: string;
  /** Ce qu'un savoir-faire AMÉLIORE plutôt qu'il n'ouvre : l'ingrédient acheté
   *  qu'il rend inutile. Absent pour un outil et pour un savoir-faire qui ouvre. */
  remplace?: Remplacement;
}

/**
 * L'ingrédient acheté qu'un savoir-faire remplace, et la recette de base du
 * catalogue qui le produit à la place (bouillon-cube → bouillon maison).
 */
export interface Remplacement {
  /** L'id d'achat des recettes (`bouillon-legumes`). */
  ingredient: string;
  /** L'id de la recette `role: base` qui le produit. */
  base: string;
  /** Ce qu'UNE unité de la ligne de recette devient en base, par unité de la
   *  ligne : `pièce` → 50 cl. Une unité absente ne se convertit pas. */
  pour: Record<string, Quantite>;
}

/** Un maillon d'une chaîne de repli (`rules.yaml`) : l'outil candidat, et ce que
 *  le foyer en possède HORS nœuds — un outil qui a son nœud passe par `acquis`. */
export interface MaillonChaine {
  /** Id d'un outil, ou `none` : le repli sans outil. */
  outil: string;
  possede: boolean;
  reecrit: string | null;
  deltaMin: number;
  /** Heures d'avance, pour les chaînes qui se paient en préavis. */
  avanceH: number | null;
}

export interface Foyer {
  nom: string;
  parts: number;
  /** Jours au bout desquels un reste au frigo cesse d'être proposé. */
  fenetreFrigo: number;
  tiroirs: number;
  mangeurs: Mangeur[];
  espaces: Record<Espace, EspaceConfig>;
  contenants: Contenant[];
  vaisselle: Recipient[];
  /** Capacité → l'outil de CE foyer qui la porte. Clés : le vocabulaire de
   *  `Etape.needs`. */
  outils: Record<string, Outil>;
}

export interface Repas {
  label: string;
  nature: NatureCreneau;
  minutes: number;
}

export interface ConfigCreneaux {
  repas: Record<RepasId, Repas>;
  jours: {
    defaut: RepasId[];
    exceptions?: Record<string, RepasId[]>;
  };
  /** Les repas qui partent en gamelle, par jour : `{ dejeuner: ["mardi"] }`. */
  emporte: Record<RepasId, string[]>;
  equilibre_sur: RepasId[];
  /** T142 — ce que les repas `routine` consomment chaque jour. `?` : les
   *  catalogues fabriqués à la main des tests datent d'avant. */
  routines?: Routines;
  /** T206 — la ration du midi sans reste (`creneaux.yaml:midi_sans_reste`).
   *  `?` : les catalogues des tests datent d'avant. */
  midiSansReste?: MidiSansReste;
}

/** T206 — ce que le foyer mange au midi quand rien ne le couvre : une recette
 *  du foyer, comptée après le déjeuner pour les parts non couvertes. */
export interface MidiSansReste {
  /** Rien ne se compte avant ce jour, `AAAA-MM-JJ`. */
  depuis: string;
  recette: string;
  /** Ce que la ration prend au dépôt (le pain des tartines), comme une routine. */
  duDepot: { types: string[]; parts: number } | null;
}

/** Une routine : la ration d'un jour (une recette du foyer) et ce qu'elle
 *  prend au dépôt. Voir `creneaux.yaml:routines`. */
export interface Routine {
  repas: RepasId;
  recette: string;
  duDepot: { types: string[]; parts: number } | null;
}

export interface Routines {
  /** Le jour où les routines ont commencé à compter, `AAAA-MM-JJ`. */
  depuis: string;
  liste: Routine[];
}

export interface ConfigRayons {
  ordre: string[];
  /** Deux identifiants d'ingrédient qui désignent la même course. */
  aliases: Record<string, string>;
  rayons: Record<string, string[]>;
  /** Ce qu'on a toujours, et qu'on vérifie au lieu de l'acheter. */
  placard: string[];
  /** T194 — le nom d'une denrée sur une étagère, quand l'id dé-tiretisé ne le
   *  dit pas (« huile d'olive », pas « huile olive »). */
  noms: Record<string, string>;
  /** T224 — les sortes proposées d'un doigt (« spaghetti », « penne »). `?` :
   *  les catalogues fabriqués à la main des tests. */
  sortes?: Record<string, string[]>;
  /** T224 — ce qui se compte un par un : « pot », « tranche », et son poids. */
  pieces?: Record<string, { mot: string; grammes: number }>;
  /**
   * Ce dont un plat ne se fait pas — la matière de la question de T33.
   *
   * DEUX FORMES PARCE QUE CE SONT DEUX FAITS. `rayons` porte la règle : la
   * boucherie est centrale en entier, et le dire rayon par rayon la garde vraie
   * quand un id s'y ajoute. `ids` porte l'exception : l'épicerie mélange le riz
   * et le vinaigre balsamique, donc seuls ses féculents s'y nomment un par un.
   */
  centraux: { rayons: string[]; ids: string[] };
}

export interface Equilibre {
  cibles: {
    proteine: Record<string, { min?: number; max?: number }>;
    familles_legumes_min: number;
    repetition_max: Record<string, number>;
  };
  poids: Record<string, number>;
  congelateur: Record<string, number | boolean>;
  main: {
    taille: number;
    cooldown_jours: number;
    garantir: string[];
  };
}

export interface LigneStock {
  type: string;
  kind: EmitKind;
  qty_band: string;
  qty: Quantite;
  /** ISO `YYYY-MM-DD`. Converti en `Date` par le modèle, pas ici : le
   *  catalogue est du texte, la fraîcheur est un calcul. */
  born: string;
  location: Espace;
  note?: string;
}

export interface Conservation {
  id: string;
  label: string;
  acquis: boolean;
  /**
   * Combien de jours la méthode fait durer, ou `null` quand ce n'est pas une
   * durée.
   *
   * EN JOURS, PARCE QUE C'EST CE QU'UNE HORLOGE COMPARE. Le garde-manger reçoit
   * la même valeur en texte (`ConservationDenree.fenetre`, « 3 mois ») : deux
   * formes du même fait, l'une pour l'écran, l'autre pour le calcul. Jusqu'à
   * T55 seule la première existait, et la seconde était jetée à l'export — donc
   * le congélateur n'avait pas d'horloge, faute de dénominateur.
   *
   * `null` sur le sous-vide, qui porte un MULTIPLICATEUR : il rallonge le froid
   * d'un facteur, il ne donne pas de fenêtre à lui.
   */
  fenetreJours: number | null;
  manque: string | null;
  noeud: string | null;
  /** La capacité que la méthode demande (`null` : tout le monde l'a). C'est ce
   *  qu'un nœud apporte pour la débloquer — voir `ceQuOuvre`. */
  besoin: string | null;
  acideSeulement: boolean;
}

/* ─────────────────────────────────────────────────────── le garde-manger */

/** Ce qui abîme une denrée. Chacune a pour miroir un attribut de zone : c'est
 *  la confrontation des deux que `garde_manger.py` vérifie. */
export type Agression = "lumiere" | "humidite" | "chaleur";

/** Comment c'est conditionné — donc quelle barrière ça oppose au monde. Un
 *  sachet entamé et une conserve ne se conservent pas pareil, et ce n'est pas la
 *  denrée qui change, c'est son emballage. */
export type Etat = "conserve" | "bocal" | "sec" | "entame" | "frais";

export type Forme = "rectangle" | "demi-lune";

/**
 * À quel point il faut manger ça bientôt.
 *
 * DÉRIVÉE, ET SANS AUCUNE DATE. Le relevé n'en porte pas — ni DLC, ni DLUO, ni
 * date d'ouverture. Ce qu'il sait, c'est le conditionnement et l'endroit : un
 * sachet ouvert n'oppose plus de barrière, un légume frais ne se garde pas, une
 * denrée rangée là où elle s'abîme se dégrade en ce moment. Ces trois faits
 * suffisent à classer, et on peut aller les vérifier de l'œil.
 */
export type Urgence = "haute" | "moyenne" | "basse";

/** Ce qu'une chose EST — pas comment elle est emballée (`Etat`). C'est la nature
 *  qui décide des méthodes de conservation applicables : on ne lacto-fermente
 *  pas de la farine. `plat` est une sortie de cuisine, ce que `stock.yaml`
 *  porte ; les autres sont de la matière première. */
export type Nature = "legume-cru" | "fruit" | "herbe" | "sec" | "gras" | "plat" | "autre";

/**
 * À quoi une denrée sert, quand ce n'est pas à faire un plat — T40.
 *
 * NI UN RAYON NI UNE NATURE, et c'est pourquoi il a fallu un champ. Le rayon dit
 * OÙ ÇA S'ACHÈTE : les fruits secs et le riz sont tous deux en épicerie, ce qui
 * ne les rend pas interchangeables. La nature dit ce que la chose EST, pour
 * décider des méthodes de conservation. Aucun des deux ne sait dire « ça, c'est
 * pour l'apéro ».
 *
 * ET SURTOUT PAS UN CRÉNEAU : `creneaux.yaml` fait 21 créneaux, sept jours ×
 * trois repas. Un vingt-deuxième reviendrait à demander de PLANIFIER ses apéros.
 *
 * `null` est la réponse normale — 47 des 53 denrées relevées.
 */
export type Usage = "apero";

/**
 * Une façon d'arrêter l'horloge d'une denrée.
 *
 * LA SECONDE RÉPONSE AU GASPILLAGE. La première est de cuisiner la chose ce
 * soir ; celle-ci est de la transformer pour qu'elle tienne. `conservation.yaml`
 * la porte depuis le prototype, et le garde-manger en est le premier
 * consommateur.
 *
 * Les méthodes VERROUILLÉES sont rendues aussi, et c'est délibéré : un nœud de
 * compétence qu'on ne possède pas n'est pas une erreur à taire, c'est ce qu'il
 * faudrait acquérir. `manque` nomme le kit, `noeud` nomme le geste à apprendre.
 */
export interface ConservationDenree {
  id: string;
  label: string;
  acquis: boolean;
  /** « 3 mois », « ×2,5 » pour un multiplicateur, ou vide. */
  fenetre: string;
  manque: string | null;
  noeud: string | null;
  /** Taillée pour cette matière (lacto-fermentation, séchage) plutôt que
   *  passe-partout (sous-vide). Seules les spécifiques valent d'être proposées :
   *  le sous-vide est le premier verrou de tout, et le dire partout écrit treize
   *  fois la même phrase. */
  specifique: boolean;
}

/**
 * Un rangement physique.
 *
 * IL NE REMPLACE PAS `Espace`, IL S'Y RATTACHE. `Espace` dit comment une chose
 * vieillit — c'est ce dont la fenêtre de fraîcheur a besoin. Une zone dit OÙ
 * c'est, avec les cotes et l'ambiance qui décident de ce qu'on peut y ranger.
 * Les sept rangements de ce foyer tombent tous sur `placard` ; sans les zones,
 * les 17 cm de l'étagère et l'humidité du sous-évier n'ont nulle part où aller.
 */
export interface Zone {
  id: string;
  label: string;
  espace: Espace;
  niveaux: number;
  /** Cotes en cm. `null` par cote quand elle n'a pas été relevée. */
  dimensions: { largeur_cm: number | null; profondeur_cm: number | null; hauteur_cm: number | null };
  forme: Forme;
  /** Volume utile en litres, dérivé des cotes et de la forme. `null` dès qu'une
   *  cote manque : inventer une cote ferait entrer la zone dans un total faux. */
  volumeL: number | null;
  exposition: "jour" | "sombre";
  hygrometrie: "sec" | "humide";
  chaleur: boolean;
  note: string | null;
  /** T143 — le jour où CETTE zone a été relevée, `AAAA-MM-JJ`. Le relevé du
   *  fichier, sauf pour une zone qu'il n'a pas couverte. `?` : les catalogues
   *  des tests datent d'avant ; absent, on lit `GardeManger.releve`. */
  releve?: string | null;
}

/** Une matière première rangée quelque part.
 *
 *  `ingredient` est un id du vocabulaire de `rayons.yaml`, PAS un type de
 *  chaînage : c'est ce qui distingue une conserve de maïs d'une sauce cuisinée,
 *  et ce qui permettra un jour à `provenance()` de répondre autre chose qu'une
 *  appartenance binaire. */
export interface Denree {
  ingredient: string;
  zone: string;
  unites: number;
  /** `null` = constaté sans être pesé, ce qui est une information. */
  parUnite: Quantite | null;
  /** `unites × parUnite`, en grammes, quand l'unité s'y prête. */
  poidsG: number | null;
  etat: Etat;
  sensible: Agression[];
  /** Ce avec quoi cette denrée ne doit pas partager une zone. */
  incompatibles: string[];
  /** Calculée à l'export, parce qu'elle dépend de la denrée ET de sa zone : le
   *  même sachet de pignons est `basse` dans un placard fermé et `haute` sur
   *  l'étagère au soleil. */
  urgence: Urgence;
  nature: Nature;
  /** Ce à quoi elle sert quand ce n'est pas à cuisiner. `null` par défaut. */
  usage: Usage | null;
  /** T142 — un produit industriel que le foyer ne rachète plus (biscottes,
   *  purée en flocons…). Le lot reste au stock ; l'écran le dit « à ne pas
   *  racheter », et aucune proposition ne le remet au panier. `?` : les
   *  catalogues fabriqués à la main des tests datent d'avant. */
  industriel?: boolean;
  /** Ce qu'on peut en faire pour qu'elle tienne, acquis ou non. */
  conservations: ConservationDenree[];
  /** L'id de sa famille de garde (`Catalogue.garde`), ou `null` quand aucune
   *  ne la nomme — c'est ce qui permet d'afficher le conseil de rangement LÀ
   *  où la denrée est rangée. */
  garde: string | null;
  /** T224 — laquelle : « spaghetti », « T55 ». `?` : les catalogues des tests. */
  variete?: string | null;
  note: string | null;
}

/**
 * Une famille de garde : combien tient une matière première bien rangée, et le
 * geste qui la fait tenir — `conservation.yaml:familles`.
 *
 * LA MÊME HORLOGE QUE `Conservation`, D'AUTRES LONGUEURS (Workspace#50) : le
 * frigo en jours, le congélateur en mois, les conserves en années. Les
 * méthodes disent ce qu'une transformation fait gagner ; une famille dit ce
 * que tient ce qu'on range sans le transformer.
 */
export interface FamilleDeGarde {
  id: string;
  label: string;
  /** Tient assez pour être « toujours là » — donc porter un plancher. Faux sur
   *  le frais fragile (salade, viande, herbes), qui reste hors du fond. */
  fond: boolean;
  /** T140 : une boîte entamée ne se garde pas — conserve, brique, bocal. Le
   *  plat la prend ENTIÈRE dès qu'il en demande une bonne part (`paquet.ts`).
   *  Faux pour le sec, qui se garde ouvert et se compte à la quantité. */
  entameSeFinit: boolean;
  espace: Espace;
  /** Où et comment la ranger, en quelques mots. */
  rangement: string;
  /** La méthode de `conservation` qui relance l'horloge, s'il y en a une. */
  methode: string | null;
  /** EN JOURS, pour comparer — le pendant de `fenetre`, qui s'affiche. */
  fenetreJours: number;
  /** « 6 semaines », « 2 ans ». */
  fenetre: string;
  /** D'où vient la fenêtre. Presque toujours « ordre de grandeur » : un seul
   *  chiffre est réglementaire (les œufs), et l'écran ne doit pas faire croire
   *  le contraire. */
  source: string;
  /** Le geste, en une phrase qu'on lit debout devant le placard. */
  conseil: string;
  ids: string[];
}

/** Une denrée du fond de roulement : ce qu'on veut avoir, et combien au moins. */
export interface DenreeDuFond {
  ingredient: string;
  /** En UNITÉS D'ACHAT, comme `PlancherDenree.niveau` — ce qu'un œil compte. */
  minimum: number;
  /** Ce qu'est une unité : « sachet de 500 g », « boîte de 6 ». */
  unite: string;
  /** T142 — jusqu'où remonter en rachetant, en unités d'achat. `minimum`
   *  déclenche la ligne, `jusqua` la chiffre. `null` : on remonte au minimum.
   *  `?` pour les catalogues des tests, antérieurs au champ. */
  jusqua?: number | null;
  /** T142 — le frais de la semaine (fruits, yaourts, lait) : il se rachète
   *  chaque semaine au lieu de se garder des mois. */
  hebdo?: boolean;
}

/**
 * Le fond de roulement — une INTENTION, ni un relevé ni un niveau.
 *
 * Le relevé reste `gardeManger` (ce que le placard ÉTAIT le 26/08) et le
 * niveau reste le rejeu du journal (ce qu'il en RESTE). Le fond dit ce qu'on
 * VEUT y avoir : c'est lui qui fait exister, comme stock, les lentilles corail
 * et les surgelés qu'aucun relevé n'avait vus.
 */
export interface Fond {
  date: string | null;
  denrees: DenreeDuFond[];
  /** Les dîners que le fond promet sans courses — le vérificateur les tient. */
  diners: { plat: string; titre: string }[];
  /** T183 — la taille d'un paquet sans minimum (`fond.yaml:conditionnements`) :
   *  ce qui s'achète au pack sans être « toujours là ». */
  conditionnements: { ingredient: string; unite: string }[];
}

/** Le calendrier des saisons : ingrédient → mois (1 = janvier). */
export interface Saisons {
  region: string | null;
  mois: Record<string, number[]>;
}

export interface GardeManger {
  /**
   * Le jour du relevé, en `AAAA-MM-JJ`. `null` quand le fichier n'en porte pas.
   *
   * CE N'EST PAS UNE MÉTADONNÉE. T25 lit ce relevé comme la PREMIÈRE
   * OBSERVATION du journal, et une observation sans date ne restaure aucune
   * confiance : « je n'ai rien vu depuis » n'aurait pas de depuis. C'est la
   * date qui rend le chiffre honnête, pas le chiffre qui se rend juste.
   */
  releve: string | null;
  zones: Zone[];
  denrees: Denree[];
  /** Les erreurs de RANGEMENT, calculées à l'export. Elles ne parlent pas des
   *  données mais de la cuisine : elles se corrigent en déplaçant un sachet. */
  alertes: string[];
  /** Le dessin de la cuisine (T141), ou `null` sur un export qui n'en porte pas. */
  plan: PlanCuisine | null;
}

export type Mur = "gauche" | "fond";
export type TeinteRangement = "bois-clair" | "bois" | "bois-fonce" | "blanc" | "froid";
export type TeinteDecor = "mur" | "mur-fonce" | "plan-de-travail" | "plaques" | "electromenager";

/** Une place sur un mur, en pixels CSS à l'échelle 1. */
export interface Cadre {
  mur: Mur;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Ce qu'on touche sur le plan — T141.
 *
 * UNE ZONE DU GARDE-MANGER OU UN APPAREIL, et `zone` dit lequel : l'id de la
 * zone, ou `null` pour le frigo et le congélateur, dont le contenu vient du
 * dépôt par leur `espace`.
 */
export interface RangementDuPlan extends Cadre {
  id: string;
  zone: string | null;
  espace: Espace;
  /** Le titre du panneau : « sous-évier », « Congélateur ». */
  label: string;
  /** Le mot écrit sur le meuble : « Coin, haut ». */
  court: string;
  teinte: TeinteRangement;
}

export interface DecorDuPlan extends Cadre {
  label: string;
  teinte: TeinteDecor;
}

export interface PlanCuisine {
  murs: Record<Mur, { w: number; h: number; label: string }>;
  rangements: RangementDuPlan[];
  decor: DecorDuPlan[];
}

export interface Catalogue {
  /** T193 — type émis → ce qu'on lit à l'écran (« pâté de lentilles »). */
  typesLisibles: Record<string, string>;
  foyer: Foyer;
  plats: Plat[];
  creneaux: ConfigCreneaux;
  rayons: ConfigRayons;
  equilibre: Equilibre;
  conservation: Conservation[];
  /** Les nœuds de savoir-faire, tous domaines confondus. */
  noeuds: Noeud[];
  /** Capacité → chaîne de repli ordonnée : de quoi recalculer une étape avec un
   *  outil de plus. */
  chaines: Record<string, MaillonChaine[]>;
  /** Capacités que porte le foyer par un équipement sans nœud. */
  capacitesNatives: string[];
  /** Tout le vocabulaire de capacités : chaînes de repli, équipement,
   *  conservation. Un nœud n'en apporte pas d'autres. */
  capacitesConnues: string[];
  stock: LigneStock[];
  gardeManger: GardeManger;
  /** Combien tient une matière première, et comment la ranger. */
  garde: FamilleDeGarde[];
  fond: Fond;
  saisons: Saisons;
  provenances: Record<Provenance, string>;
  /** Les provenances qui ne produisent pas de ligne de courses. */
  horsCourses: Provenance[];
}
