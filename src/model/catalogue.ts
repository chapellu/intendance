// Le chargeur du catalogue, et sa porte d'entrée.
//
// POURQUOI VALIDER ICI ET NULLE PART AILLEURS
// `cuisine-data.json` est un export : il change quand le catalogue Python
// change, sans que ce dépôt en sache rien. Un champ renommé en amont ne produit
// pas une erreur, il produit un `undefined` qui traverse le modèle et ressort à
// l'écran en « NaN parts » ou en créneau vide — c'est-à-dire en mensonge
// plausible. Le seul endroit où l'attraper est la frontière.
//
// CE QU'ON VÉRIFIE, ET CE QU'ON NE VÉRIFIE PAS
// Pas un schéma exhaustif : une bibliothèque de validation qui décrit chaque
// champ décrit surtout le passé, et ce sont ses règles qu'on maintient ensuite.
// On vérifie ce dont le modèle DÉPEND pour ne pas mentir — les grandeurs, les
// vocabulaires sur lesquels il branche, les invariants qui rendent un calcul
// possible. Un champ qu'aucun calcul ne lit peut manquer sans dommage.

import { retenirTypesLisibles } from "./typesLisibles";
import { retenirLesNoms } from "./plancherGardeManger";
import type {
  Accept, Cadre, DecorDuPlan, Mur, PlanCuisine, RangementDuPlan, TeinteDecor, TeinteRangement,
  Accompagnement, Agression, Catalogue, Denree, DomaineNoeud, GenreNoeud, Emit, EmitKind, Espace, Etape, Etat,
  FamilleDeGarde, Fond, Format, Forme, Foyer, GardeManger, Ingredient, LigneStock, Nature, Outil,
  MidiSansReste, Noeud, MaillonChaine, Plat, Remplacement, Provenance, Quantite, Rattrapage, Role, Routine, Routines, Saisons, Source, Urgence, Usage, Zone,
} from "./types";

const ESPACES: readonly Espace[] = ["frigo", "congelo", "placard"];
const EMIT_KINDS: readonly EmitKind[] = ["base", "parure", "portion-bebe", "reste-plat"];
// `base` EST DANS LES DEUX LISTES ET NE DIT PAS LA MÊME CHOSE. Un `EmitKind`
// « base » veut dire « ce plat LAISSE quelque chose pour un autre » ; un `Role`
// « base » veut dire « ce plat ne se mange pas tel quel ». Le grand wok de
// légumes verts est le premier sans être le second — il se mange, à côté.
const ROLES: readonly Role[] = ["plat", "accompagnement", "entree", "base", "boisson"];
// LA MÊME LISTE QUE `verifier.py:FORMATS`, et c'est voulu qu'elle soit écrite
// deux fois : le vérificateur garde le corpus, ce chargeur garde l'export — et
// un export plus vieux ou plus jeune que l'app est précisément le cas qu'il
// attrape. Un format inconnu ici ferait sortir un plat de tous les filtres sans
// un mot.
const FORMATS: readonly Format[] = [
  "quiche", "soupe", "gratin", "poelee", "mijote", "salade", "omelette",
  "pates", "galettes", "piece", "tartine", "pizza", "cake", "terrine",
];
const PROVENANCES: readonly Provenance[] = [
  "placard", "garde-manger", "chaine", "frigo", "courses", "absent",
];
const AGRESSIONS: readonly Agression[] = ["lumiere", "humidite", "chaleur"];
const ETATS: readonly Etat[] = ["conserve", "bocal", "sec", "entame", "frais"];
const FORMES: readonly Forme[] = ["rectangle", "demi-lune"];
const URGENCES: readonly Urgence[] = ["haute", "moyenne", "basse"];
const NATURES: readonly Nature[] = ["legume-cru", "fruit", "herbe", "sec", "gras", "plat", "autre"];
const USAGES: readonly Usage[] = ["apero"];
const GENRES_NOEUD: readonly GenreNoeud[] = ["outil", "savoir-faire"];
const DOMAINES_NOEUD: readonly DomaineNoeud[] = ["cuisine", "jardin"];

/** Les deux repas que le code nomme en dur : `gamelles()` cherche « le dîner de
 *  la veille », et l'équilibre se mesure sur les repas principaux. Le reste de
 *  la configuration est libre. */
const REPAS_REQUIS = ["dejeuner", "diner"] as const;

/** Une donnée d'entrée qui ne tient pas ses promesses. Le message porte le
 *  chemin : « plats[12].emits[0].espace », pas « champ invalide ». */
export class CatalogueInvalide extends Error {
  constructor(chemin: string, attendu: string, recu: unknown) {
    super(`${chemin} : attendu ${attendu}, reçu ${JSON.stringify(recu)?.slice(0, 80)}`);
    this.name = "CatalogueInvalide";
  }
}

/* ─────────────────────────────────────────────────────────── les primitives */

const estObjet = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function obj(v: unknown, ou: string): Record<string, unknown> {
  if (!estObjet(v)) throw new CatalogueInvalide(ou, "un objet", v);
  return v;
}

function tableau(v: unknown, ou: string): unknown[] {
  if (!Array.isArray(v)) throw new CatalogueInvalide(ou, "un tableau", v);
  return v;
}

function texte(v: unknown, ou: string): string {
  if (typeof v !== "string") throw new CatalogueInvalide(ou, "une chaîne", v);
  return v;
}

function texteOuNull(v: unknown, ou: string): string | null {
  if (v === null) return null;
  return texte(v, ou);
}

// Un nombre, et pas seulement `typeof v === "number"` : `NaN` passe ce test et
// contamine ensuite chaque somme qu'il touche, sans jamais lever.
function nombre(v: unknown, ou: string): number {
  if (typeof v !== "number" || !Number.isFinite(v))
    throw new CatalogueInvalide(ou, "un nombre fini", v);
  return v;
}

function nombreOuNull(v: unknown, ou: string): number | null {
  if (v === null) return null;
  return nombre(v, ou);
}

function booleen(v: unknown, ou: string): boolean {
  if (typeof v !== "boolean") throw new CatalogueInvalide(ou, "un booléen", v);
  return v;
}

function parmi<T extends string>(v: unknown, valeurs: readonly T[], ou: string): T {
  if (typeof v !== "string" || !(valeurs as readonly string[]).includes(v))
    throw new CatalogueInvalide(ou, `l'une de ${valeurs.join(" | ")}`, v);
  return v as T;
}

const listeDeTextes = (v: unknown, ou: string): string[] =>
  tableau(v, ou).map((x, i) => texte(x, `${ou}[${i}]`));

/* ────────────────────────────────────────────────────────── les grandeurs */

function quantite(v: unknown, ou: string): Quantite {
  const o = obj(v, ou);
  return { amount: nombre(o["amount"], `${ou}.amount`), unit: texte(o["unit"], `${ou}.unit`) };
}

function quantiteOuNull(v: unknown, ou: string): Quantite | null {
  return v === null || v === undefined ? null : quantite(v, ou);
}

// LES LIGNES DE `sansReste` N'ONT PAS LA MÊME FORME, et c'est ce chargeur qui
// l'a appris : l'export omet `base` et `assaisonnement` sur elles. Le proto en
// JS ne s'en apercevait pas — `ing.base` valait `undefined`, donc faux, donc la
// bonne réponse par accident. Ici on le dit : ce qu'un plat achète faute de
// reste n'est par construction ni une base (une base se cuisine, elle ne
// s'achète pas) ni un assaisonnement. L'absence VAUT faux, elle ne l'approxime
// pas — mais elle ne vaut faux que sur ces lignes-là, d'où le paramètre.
function ingredient(v: unknown, ou: string, defauts = false): Ingredient {
  const o = obj(v, ou);
  const drapeau = (cle: "base" | "assaisonnement") =>
    o[cle] === undefined && defauts ? false : booleen(o[cle], `${ou}.${cle}`);
  return {
    id: texte(o["id"], `${ou}.id`),
    // L'export résout déjà le défaut (`i.get("ref") or i["id"]`), donc `ref`
    // est toujours là ; le `??` couvre la ligne de `sansReste`, qui n'a pas la
    // même forme — voir plus haut. Sans ce champ, `uses` ne se résout pas sur
    // les 9 plats à composants multiples.
    ref: texte(o["ref"] ?? o["id"], `${ou}.ref`),
    nom: texte(o["nom"], `${ou}.nom`),
    qty: nombre(o["qty"], `${ou}.qty`),
    unit: texte(o["unit"], `${ou}.unit`),
    base: drapeau("base"),
    assaisonnement: drapeau("assaisonnement"),
    // `central` est une SURCHARGE, donc son absence vaut faux partout — y
    // compris sur les lignes pleines, contrairement aux deux drapeaux
    // au-dessus. Le rayon reste alors seul juge, ce qui est le défaut voulu.
    central: o["central"] === undefined ? false : booleen(o["central"], `${ou}.central`),
    ...(o["facultatif"] === undefined ? {} : { facultatif: booleen(o["facultatif"], `${ou}.facultatif`) }),
    ...(o["remplacants"] === undefined
      ? {}
      : {
          remplacants: tableau(o["remplacants"], `${ou}.remplacants`).map((r, k) => {
            const x = obj(r, `${ou}.remplacants[${k}]`);
            return {
              id: texte(x["id"], `${ou}.remplacants[${k}].id`),
              nom: texte(x["nom"], `${ou}.remplacants[${k}].nom`),
              ratio: nombre(x["ratio"], `${ou}.remplacants[${k}].ratio`),
            };
          }),
        }),
    ...(o["potager"] === undefined ? {} : { potager: booleen(o["potager"], `${ou}.potager`) }),
  };
}

/**
 * Une ligne d'accompagnement — quatre champs, et pas un de plus.
 *
 * ON NE LA FAIT PAS PASSER PAR `ingredient()`, qui remplirait `ref`, `base`,
 * `assaisonnement` et `central` de valeurs que rien ne lit : un
 * accompagnement n'entre dans aucune étape, donc aucun `uses:` ne le vise, et
 * aucune chaîne ne le produit. Quatre champs obligatoires rendent aussi le
 * contrôle plus sévère que le défaut — une ligne sans `qty` se verrait ici, au
 * chargement, et pas à l'écran sous la forme d'un « NaN g de riz ».
 */
function accompagnement(v: unknown, ou: string): Accompagnement {
  const o = obj(v, ou);
  return {
    id: texte(o["id"], `${ou}.id`),
    nom: texte(o["nom"], `${ou}.nom`),
    qty: nombre(o["qty"], `${ou}.qty`),
    unit: texte(o["unit"], `${ou}.unit`),
  };
}

// `rattrapage` EST LE SEUL ENDROIT OÙ L'EXPORT LAISSE PASSER DU SNAKE_CASE.
// `export_json.py` recopie l'objet YAML tel quel (`s.get("rattrapage")`) au lieu
// de le recomposer champ par champ comme il le fait partout ailleurs — d'où
// `cout_min` au milieu de `attenteRaison` et `porteAssaisonnement`. Renommer en
// amont obligerait à régénérer l'export pour un ticket qui a promis de ne rien
// changer d'autre ; le chargeur est de toute façon l'endroit où le vocabulaire
// du dehors devient celui du dedans. On traduit ici, et on le dit.
function rattrapage(v: unknown, ou: string): Rattrapage | null {
  if (v === null || v === undefined) return null;
  const o = obj(v, ou);
  return {
    action: texte(o["action"], `${ou}.action`),
    coutMin: nombre(o["cout_min"], `${ou}.cout_min`),
    effet: texte(o["effet"], `${ou}.effet`),
  };
}

// `auteur` et `ouvrage` sont EXIGÉS dès qu'une source existe, `url` et `saison`
// non : une source sans crédit n'est pas une source, et laisser passer un
// `auteur` absent produirait « Recette du foyer » sur une recette qui ne l'est
// pas — le silence dirait le contraire de la vérité, sur un champ dont tout
// l'intérêt est de créditer.
function source(v: unknown, ou: string): Source | null {
  if (v === null || v === undefined) return null;
  const o = obj(v, ou);
  return {
    auteur: texte(o["auteur"], `${ou}.auteur`),
    ouvrage: texte(o["ouvrage"], `${ou}.ouvrage`),
    url: texteOuNull(o["url"] ?? null, `${ou}.url`),
    saison: texteOuNull(o["saison"] ?? null, `${ou}.saison`),
  };
}

function etape(v: unknown, ou: string): Etape {
  const o = obj(v, ou);
  return {
    id: texte(o["id"], `${ou}.id`),
    action: texte(o["action"], `${ou}.action`),
    minutes: nombre(o["minutes"], `${ou}.minutes`),
    needs: listeDeTextes(o["needs"] ?? [], `${ou}.needs`),
    surveille: booleen(o["surveille"], `${ou}.surveille`),
    astuce: texteOuNull(o["astuce"], `${ou}.astuce`),
    // Pas de `?? []` ici, contrairement à `needs` : l'absence est une donnée.
    // Voir le commentaire de `Etape.uses`.
    uses: o["uses"] == null ? null : listeDeTextes(o["uses"], `${ou}.uses`),
    enParallele: texteOuNull(o["enParallele"] ?? null, `${ou}.enParallele`),
    attente: nombreOuNull(o["attente"] ?? null, `${ou}.attente`),
    attenteRaison: texteOuNull(o["attenteRaison"] ?? null, `${ou}.attenteRaison`),
    // `attente_souple` a un défaut côté Python (`True`) et l'export le résout
    // toujours : ici on exige le booléen, comme pour `surveille`.
    attenteSouple: booleen(o["attenteSouple"], `${ou}.attenteSouple`),
    rattrapage: rattrapage(o["rattrapage"] ?? null, `${ou}.rattrapage`),
    enfant: texteOuNull(o["enfant"] ?? null, `${ou}.enfant`),
    enfantDes: nombreOuNull(o["enfantDes"] ?? null, `${ou}.enfantDes`),
    porteAssaisonnement: booleen(o["porteAssaisonnement"], `${ou}.porteAssaisonnement`),
  };
}

function emit(v: unknown, ou: string): Emit {
  const o = obj(v, ou);
  return {
    type: texte(o["type"], `${ou}.type`),
    kind: parmi(o["kind"], EMIT_KINDS, `${ou}.kind`),
    qty: quantiteOuNull(o["qty"], `${ou}.qty`),
    band: texte(o["band"], `${ou}.band`),
    espace: parmi(o["espace"], ESPACES, `${ou}.espace`),
    note: texteOuNull(o["note"] ?? null, `${ou}.note`),
    gardeFrigo: nombre(o["gardeFrigo"], `${ou}.gardeFrigo`),
    congelo: booleen(o["congelo"], `${ou}.congelo`),
    horsTable: booleen(o["horsTable"], `${ou}.horsTable`),
  };
}

function accept(v: unknown, ou: string): Accept {
  const o = obj(v, ou);
  const type = texteOuNull(o["type"] ?? null, `${ou}.type`);
  const kind = o["kind"] == null ? null : parmi(o["kind"], EMIT_KINDS, `${ou}.kind`);
  // Un `accepts` qui ne vise ni une sortie ni une classe n'accepte rien : le
  // plat serait proposé comme dérivé et ne trouverait jamais son reste.
  if (type === null && kind === null)
    throw new CatalogueInvalide(ou, "un `type` ou un `kind`", o);
  return {
    type, kind,
    requis: booleen(o["requis"], `${ou}.requis`),
    qty: quantiteOuNull(o["qty"], `${ou}.qty`),
    mere: texteOuNull(o["mere"] ?? null, `${ou}.mere`),
  };
}

function plat(v: unknown, ou: string): Plat {
  const o = obj(v, ou);
  const portions = nombre(o["portions"], `${ou}.portions`);
  // Le facteur d'échelle divise par les portions : à zéro, chaque quantité de
  // la recette devient infinie, et l'écran affiche « Infinity g de riz ».
  if (portions <= 0) throw new CatalogueInvalide(`${ou}.portions`, "un nombre > 0", portions);

  const apports = obj(o["apports"], `${ou}.apports`);
  const origine = apports["origine"];
  const vaisselleBrute = o["vaisselle"];

  // `enParallele` EST UNE RÉFÉRENCE, DONC ELLE SE VÉRIFIE ICI ET PAS DANS
  // `etape()` : une étape seule ne peut pas savoir si sa cible existe. C'est
  // exactement le genre d'invariant que l'en-tête de ce fichier réclame — un
  // id mort ne lèverait rien, il produirait un appariement silencieusement
  // vide, et le guide remettrait les deux gestes à la queue leu leu sans
  // jamais dire pourquoi. `verifier.py` tient déjà la règle en amont ; le
  // corpus passe (0 orphelin sur 50 liens), et ce mur est là pour le jour où
  // une recette renomme une étape sans renommer ce qui la vise.
  const steps = tableau(o["steps"] ?? [], `${ou}.steps`).map((x, i) =>
    etape(x, `${ou}.steps[${i}]`),
  );
  const idsEtapes = new Set(steps.map((s) => s.id));
  for (const [i, s] of steps.entries())
    if (s.enParallele !== null && !idsEtapes.has(s.enParallele))
      throw new CatalogueInvalide(
        `${ou}.steps[${i}].enParallele`,
        "l'id d'une étape du même plat",
        s.enParallele,
      );

  return {
    id: texte(o["id"], `${ou}.id`),
    titre: texte(o["titre"], `${ou}.titre`),
    minutes: nombre(o["minutes"], `${ou}.minutes`),
    portions,
    source: source(o["source"] ?? null, `${ou}.source`),
    apports: {
      proteine: texte(apports["proteine"], `${ou}.apports.proteine`),
      feculent: texte(apports["feculent"], `${ou}.apports.feculent`),
      legumes: listeDeTextes(apports["legumes"], `${ou}.apports.legumes`),
      profil: texte(apports["profil"], `${ou}.apports.profil`),
      ...(origine === undefined ? {} : { origine: texte(origine, `${ou}.apports.origine`) }),
    },
    ingredients: tableau(o["ingredients"], `${ou}.ingredients`)
      .map((x, i) => ingredient(x, `${ou}.ingredients[${i}]`)),
    // PAS DE `?? "plat"` ICI : l'export résout le défaut, et un chargeur qui le
    // redéviné couvrirait une dérive au lieu de la dire. C'est l'inverse du
    // `?? []` de `avec` juste en dessous — une liste vide est une VALEUR, un
    // rôle absent est un export qui n'a pas fait son travail.
    role: parmi(o["role"], ROLES, `${ou}.role`),
    // ABSENT ET `null` SONT LA MÊME RÉPONSE — l'export ne l'écrit que sur les
    // dîners, et un JSON en cache peut être plus vieux que le champ. Écrit, en
    // revanche, il doit être connu.
    format: o["format"] == null ? null : parmi(o["format"], FORMATS, `${ou}.format`),
    // `?? []` PARCE QUE LE JSON COMMITÉ PEUT ÊTRE PLUS VIEUX QUE CE CHAMP —
    // un service worker sert le vidage qu'il a en cache, et une app qui se met
    // à jour avant son catalogue ne doit pas s'ouvrir sur une erreur de
    // chargement pour une ligne d'accompagnement.
    avec: tableau(o["avec"] ?? [], `${ou}.avec`)
      .map((x, i) => accompagnement(x, `${ou}.avec[${i}]`)),
    steps,
    bebe: texteOuNull(o["bebe"] ?? null, `${ou}.bebe`),
    actifMin: nombreOuNull(o["actifMin"] ?? null, `${ou}.actifMin`),
    accepts: tableau(o["accepts"], `${ou}.accepts`).map((x, i) => accept(x, `${ou}.accepts[${i}]`)),
    creneaux: listeDeTextes(o["creneaux"] ?? [], `${ou}.creneaux`),
    transportable: booleen(o["transportable"], `${ou}.transportable`),
    sansReste: o["sansReste"] == null ? null : (() => {
      const s = obj(o["sansReste"], `${ou}.sansReste`);
      return {
        minutes: nombre(s["minutes"], `${ou}.sansReste.minutes`),
        ingredients: tableau(s["ingredients"], `${ou}.sansReste.ingredients`)
          .map((x, i) => ingredient(x, `${ou}.sansReste.ingredients[${i}]`, true)),
      };
    })(),
    emits: tableau(o["emits"], `${ou}.emits`).map((x, i) => emit(x, `${ou}.emits[${i}]`)),
    lotEntier: booleen(o["lotEntier"], `${ou}.lotEntier`),
    calibreMax: nombreOuNull(o["calibreMax"] ?? null, `${ou}.calibreMax`),
    vaisselle: vaisselleBrute == null ? null : (() => {
      const w = obj(vaisselleBrute, `${ou}.vaisselle`);
      return {
        id: texte(w["id"], `${ou}.vaisselle.id`),
        label: texte(w["label"], `${ou}.vaisselle.label`),
        facteurMax: nombre(w["facteurMax"], `${ou}.vaisselle.facteurMax`),
      };
    })(),
    gainChainage: nombre(o["gainChainage"], `${ou}.gainChainage`),
    cuisinable: cuisinable(o["cuisinable"], steps, ou),
  };
}

/**
 * `cuisinable` DOIT DIRE LA MÊME CHOSE QUE `steps`, sinon il ne sert à rien.
 *
 * Le champ porte la définition du catalogue — `est_cuisinable()` : « a
 * plan-level entry has no steps: it can be planned, not cooked ». L'app s'en
 * sert pour dire à l'écran qu'un plat n'a pas sa recette, et c'est le seul
 * endroit où elle le dit. Un export où les deux divergent produirait donc
 * exactement le mensonge plausible que ce chargeur existe pour attraper : un
 * plat annoncé cuisinable qui s'ouvre sur rien, ou l'étiquette « sans recette »
 * sur un plat qui a ses étapes.
 *
 * Le contrôle est ici et pas dans un test parce que la divergence viendrait de
 * l'EXPORT, pas du code : la dériver à la lecture (`steps.length > 0`) la
 * masquerait au lieu de la signaler, et le champ déclaré cesserait d'être lu —
 * ce qui est précisément l'état dont on sort.
 */
function cuisinable(v: unknown, steps: Etape[], ou: string): boolean {
  const dit = booleen(v, `${ou}.cuisinable`);
  if (dit !== steps.length > 0)
    throw new CatalogueInvalide(
      `${ou}.cuisinable`,
      `${steps.length > 0} — le plat porte ${steps.length} étape(s)`,
      dit,
    );
  return dit;
}

/** Capacité → outil. Les CLÉS sont le vocabulaire de `needs`, donc libres :
 *  on ne les contraint pas, on vérifie la forme de ce qu'elles portent. */
function outils(v: unknown, ou: string): Record<string, Outil> {
  const o = obj(v, ou);
  const table: Record<string, Outil> = {};
  for (const [cap, brut] of Object.entries(o)) {
    const t = obj(brut, `${ou}.${cap}`);
    table[cap] = {
      id: texteOuNull(t["id"], `${ou}.${cap}.id`),
      label: texteOuNull(t["label"], `${ou}.${cap}.label`),
      reecrit: texteOuNull(t["reecrit"], `${ou}.${cap}.reecrit`),
      deltaMin: nombre(t["deltaMin"], `${ou}.${cap}.deltaMin`),
    };
  }
  return table;
}

function remplacement(v: unknown, ou: string): Remplacement {
  const r = obj(v, ou);
  const pour: Record<string, Quantite> = {};
  for (const [u, brut] of Object.entries(obj(r["pour"], `${ou}.pour`))) {
    const q = obj(brut, `${ou}.pour.${u}`);
    const amount = nombre(q["amount"], `${ou}.pour.${u}.amount`);
    if (amount <= 0) throw new CatalogueInvalide(`${ou}.pour.${u}.amount`, "une quantité positive", amount);
    pour[u] = { amount, unit: texte(q["unit"], `${ou}.pour.${u}.unit`) };
  }
  return { ingredient: texte(r["ingredient"], `${ou}.ingredient`), base: texte(r["base"], `${ou}.base`), pour };
}

/**
 * Les nœuds, validés à la frontière : un genre, un domaine, un prérequis ou une
 * capacité inconnus font échouer le chargement en disant OÙ. Un prérequis qui
 * ne mène nulle part rendrait un nœud inacquérable sans un mot.
 */
function noeuds(v: unknown, ou: string, capacites: ReadonlySet<string>): Noeud[] {
  const liste = tableau(v ?? [], ou).map((x, i): Noeud => {
    const o = obj(x, `${ou}[${i}]`);
    const c = o["cout"] ?? null;
    let cout: Noeud["cout"] = null;
    if (c !== null) {
      const k = obj(c, `${ou}[${i}].cout`);
      cout = { min: nombre(k["min"], `${ou}[${i}].cout.min`), max: nombre(k["max"], `${ou}[${i}].cout.max`) };
      if (cout.min < 0 || cout.min > cout.max)
        throw new CatalogueInvalide(`${ou}[${i}].cout`, "une fourchette min ≤ max, positive", cout);
    }
    return {
      id: texte(o["id"], `${ou}[${i}].id`),
      titre: texte(o["titre"], `${ou}[${i}].titre`),
      genre: parmi(o["genre"], GENRES_NOEUD, `${ou}[${i}].genre`),
      domaine: parmi(o["domaine"], DOMAINES_NOEUD, `${ou}[${i}].domaine`),
      capacites: listeDeTextes(o["capacites"] ?? [], `${ou}[${i}].capacites`),
      prerequis: listeDeTextes(o["prerequis"] ?? [], `${ou}[${i}].prerequis`),
      cout,
      acte: texte(o["acte"], `${ou}[${i}].acte`),
      acquis: booleen(o["acquis"], `${ou}[${i}].acquis`),
      ...(o["remplace"] != null ? { remplace: remplacement(o["remplace"], `${ou}[${i}].remplace`) } : {}),
    };
  });
  const ids = new Set<string>();
  for (const [i, n] of liste.entries()) {
    if (ids.has(n.id)) throw new CatalogueInvalide(`${ou}[${i}].id`, "un id unique", n.id);
    ids.add(n.id);
  }
  for (const [i, n] of liste.entries()) {
    n.prerequis.forEach((p, j) => {
      if (!ids.has(p)) throw new CatalogueInvalide(`${ou}[${i}].prerequis[${j}]`, "l'id d'un nœud connu", p);
    });
    n.capacites.forEach((k, j) => {
      if (!capacites.has(k)) throw new CatalogueInvalide(`${ou}[${i}].capacites[${j}]`, "une capacité connue du catalogue", k);
    });
  }
  return liste;
}

function chaines(v: unknown, ou: string): Record<string, MaillonChaine[]> {
  const res: Record<string, MaillonChaine[]> = {};
  for (const [cap, brut] of Object.entries(obj(v ?? {}, ou)))
    res[cap] = tableau(brut, `${ou}.${cap}`).map((x, i) => {
      const m = obj(x, `${ou}.${cap}[${i}]`);
      return {
        outil: texte(m["outil"], `${ou}.${cap}[${i}].outil`),
        possede: booleen(m["possede"], `${ou}.${cap}[${i}].possede`),
        reecrit: texteOuNull(m["reecrit"] ?? null, `${ou}.${cap}[${i}].reecrit`),
        deltaMin: nombre(m["deltaMin"], `${ou}.${cap}[${i}].deltaMin`),
        avanceH: nombreOuNull(m["avanceH"] ?? null, `${ou}.${cap}[${i}].avanceH`),
      };
    });
  return res;
}

function foyer(v: unknown, ou: string): Foyer {
  const o = obj(v, ou);
  const espacesBruts = obj(o["espaces"], `${ou}.espaces`);
  const espaces = {} as Foyer["espaces"];
  for (const e of ESPACES) {
    const c = obj(espacesBruts[e], `${ou}.espaces.${e}`);
    espaces[e] = {
      places: nombre(c["places"], `${ou}.espaces.${e}.places`),
      contenants: nombreOuNull(c["contenants"] ?? null, `${ou}.espaces.${e}.contenants`),
      limite: nombre(c["limite"], `${ou}.espaces.${e}.limite`),
      cause: parmi(c["cause"], ["place", "contenant"] as const, `${ou}.espaces.${e}.cause`),
    };
  }

  const parts = nombre(o["parts"], `${ou}.parts`);
  if (parts <= 0) throw new CatalogueInvalide(`${ou}.parts`, "un nombre > 0", parts);

  return {
    nom: texte(o["nom"], `${ou}.nom`),
    parts,
    fenetreFrigo: nombre(o["fenetreFrigo"], `${ou}.fenetreFrigo`),
    tiroirs: nombre(o["tiroirs"], `${ou}.tiroirs`),
    mangeurs: tableau(o["mangeurs"], `${ou}.mangeurs`).map((x, i) => {
      const m = obj(x, `${ou}.mangeurs[${i}]`);
      return {
        id: texte(m["id"], `${ou}.mangeurs[${i}].id`),
        genre: texte(m["genre"], `${ou}.mangeurs[${i}].genre`),
        parts: nombre(m["parts"], `${ou}.mangeurs[${i}].parts`),
        bebe: booleen(m["bebe"], `${ou}.mangeurs[${i}].bebe`),
      };
    }),
    espaces,
    contenants: tableau(o["contenants"], `${ou}.contenants`).map((x, i) => {
      const c = obj(x, `${ou}.contenants[${i}]`);
      return {
        id: texte(c["id"], `${ou}.contenants[${i}].id`),
        label: texte(c["label"], `${ou}.contenants[${i}].label`),
        nombre: nombre(c["nombre"], `${ou}.contenants[${i}].nombre`),
        portions: nombre(c["portions"], `${ou}.contenants[${i}].portions`),
        volumeMl: nombreOuNull(c["volumeMl"] ?? null, `${ou}.contenants[${i}].volumeMl`),
        espaces: tableau(c["espaces"], `${ou}.contenants[${i}].espaces`)
          .map((e, j) => parmi(e, ESPACES, `${ou}.contenants[${i}].espaces[${j}]`)),
        consommable: booleen(c["consommable"], `${ou}.contenants[${i}].consommable`),
      };
    }),
    vaisselle: tableau(o["vaisselle"], `${ou}.vaisselle`).map((x, i) => {
      const w = obj(x, `${ou}.vaisselle[${i}]`);
      return {
        id: texte(w["id"], `${ou}.vaisselle[${i}].id`),
        label: texte(w["label"], `${ou}.vaisselle[${i}].label`),
        contenance: nombre(w["contenance"], `${ou}.vaisselle[${i}].contenance`),
        exemplaires: nombre(w["exemplaires"], `${ou}.vaisselle[${i}].exemplaires`),
      };
    }),
    // LA TABLE ÉTAIT EXPORTÉE DEPUIS LE DÉBUT, ET LE CHARGEUR LA JETAIT — même
    // geste que les six champs d'étape de T72. `export_json.py` résout chaque
    // capacité sur l'outil du foyer et l'écrit dans `foyer.outils` ; l'app
    // lisait « pan-fry » et n'avait aucun moyen de dire « sauteuse 28 cm ».
    outils: outils(o["outils"], `${ou}.outils`),
  };
}

function ligneStock(v: unknown, ou: string): LigneStock {
  const o = obj(v, ou);
  const born = texte(o["born"], `${ou}.born`);
  // La fraîcheur d'un reste se calcule sur cette date. Une date que `Date` ne
  // sait pas lire donne un âge `NaN`, et un `NaN` compare faux partout : le
  // reste ne serait ni frais ni périmé, simplement invisible.
  if (Number.isNaN(new Date(born).getTime()))
    throw new CatalogueInvalide(`${ou}.born`, "une date ISO lisible", born);
  const note = o["note"];
  return {
    type: texte(o["type"], `${ou}.type`),
    kind: parmi(o["kind"], EMIT_KINDS, `${ou}.kind`),
    qty_band: texte(o["qty_band"], `${ou}.qty_band`),
    qty: quantite(o["qty"], `${ou}.qty`),
    born,
    location: parmi(o["location"], ESPACES, `${ou}.location`),
    ...(note === undefined || note === null ? {} : { note: texte(note, `${ou}.note`) }),
  };
}

/* ───────────────────────────────────────────────────────── le garde-manger */

const coteOuNull = (v: unknown, ou: string): number | null =>
  v === undefined || v === null ? null : nombre(v, ou);

function zone(v: unknown, ou: string): Zone {
  const o = obj(v, ou);
  const d = obj(o["dimensions"] ?? {}, `${ou}.dimensions`);
  const note = o["note"];
  return {
    id: texte(o["id"], `${ou}.id`),
    label: texte(o["label"], `${ou}.label`),
    espace: parmi(o["espace"], ESPACES, `${ou}.espace`),
    niveaux: nombre(o["niveaux"], `${ou}.niveaux`),
    dimensions: {
      largeur_cm: coteOuNull(d["largeur_cm"], `${ou}.dimensions.largeur_cm`),
      profondeur_cm: coteOuNull(d["profondeur_cm"], `${ou}.dimensions.profondeur_cm`),
      hauteur_cm: coteOuNull(d["hauteur_cm"], `${ou}.dimensions.hauteur_cm`),
    },
    forme: parmi(o["forme"], FORMES, `${ou}.forme`),
    volumeL: nombreOuNull(o["volumeL"] ?? null, `${ou}.volumeL`),
    exposition: parmi(o["exposition"], ["jour", "sombre"] as const, `${ou}.exposition`),
    hygrometrie: parmi(o["hygrometrie"], ["sec", "humide"] as const, `${ou}.hygrometrie`),
    releve: texteOuNull(o["releve"] ?? null, `${ou}.releve`),
    chaleur: booleen(o["chaleur"], `${ou}.chaleur`),
    note: note === undefined || note === null ? null : texte(note, `${ou}.note`),
  };
}

function denree(v: unknown, ou: string): Denree {
  const o = obj(v, ou);
  const note = o["note"];
  return {
    ingredient: texte(o["ingredient"], `${ou}.ingredient`),
    zone: texte(o["zone"], `${ou}.zone`),
    unites: nombre(o["unites"], `${ou}.unites`),
    parUnite: quantiteOuNull(o["parUnite"] ?? null, `${ou}.parUnite`),
    poidsG: nombreOuNull(o["poidsG"] ?? null, `${ou}.poidsG`),
    etat: parmi(o["etat"], ETATS, `${ou}.etat`),
    sensible: tableau(o["sensible"] ?? [], `${ou}.sensible`)
      .map((x, i) => parmi(x, AGRESSIONS, `${ou}.sensible[${i}]`)),
    incompatibles: listeDeTextes(o["incompatibles"] ?? [], `${ou}.incompatibles`),
    urgence: parmi(o["urgence"], URGENCES, `${ou}.urgence`),
    nature: parmi(o["nature"], NATURES, `${ou}.nature`),
    // ABSENT ET `null` SONT LA MÊME RÉPONSE, et c'est le cas de 47 denrées sur
    // 53 : cette chose sert à cuisiner. Un usage écrit, en revanche, doit être
    // connu — une faute de frappe y serait silencieuse et ferait simplement
    // disparaître la denrée de la liste d'apéro, sans que rien ne le dise.
    usage: o["usage"] == null ? null : parmi(o["usage"], USAGES, `${ou}.usage`),
    industriel: o["industriel"] == null ? false : booleen(o["industriel"], `${ou}.industriel`),
    conservations: tableau(o["conservations"] ?? [], `${ou}.conservations`).map((x, i) => {
      const c = obj(x, `${ou}.conservations[${i}]`);
      return {
        id: texte(c["id"], `${ou}.conservations[${i}].id`),
        label: texte(c["label"], `${ou}.conservations[${i}].label`),
        acquis: booleen(c["acquis"], `${ou}.conservations[${i}].acquis`),
        fenetre: texte(c["fenetre"], `${ou}.conservations[${i}].fenetre`),
        manque: texteOuNull(c["manque"] ?? null, `${ou}.conservations[${i}].manque`),
        noeud: texteOuNull(c["noeud"] ?? null, `${ou}.conservations[${i}].noeud`),
        specifique: booleen(c["specifique"], `${ou}.conservations[${i}].specifique`),
      };
    }),
    garde: texteOuNull(o["garde"] ?? null, `${ou}.garde`),
    variete: texteOuNull(o["variete"] ?? null, `${ou}.variete`),
    note: note === undefined || note === null ? null : texte(note, `${ou}.note`),
  };
}

/**
 * Le garde-manger, et le seul invariant qui compte vraiment ici.
 *
 * UNE DENRÉE RATTACHÉE À UNE ZONE QUI N'EXISTE PAS EST INVISIBLE, pas fausse :
 * l'écran groupe par zone, donc la ligne ne s'affiche nulle part et personne ne
 * la cherche. C'est le mode de panne le plus coûteux de cette structure, parce
 * qu'il ressemble à « je n'en ai plus ». Le vérificateur Python l'attrape déjà —
 * mais l'export peut être plus vieux que le corpus, et c'est justement contre ça
 * que cette frontière existe.
 */
function gardeManger(v: unknown, ou: string): GardeManger {
  const o = obj(v, ou);
  const zones = tableau(o["zones"] ?? [], `${ou}.zones`).map((x, i) => zone(x, `${ou}.zones[${i}]`));
  const connues = new Set(zones.map((z) => z.id));
  const denrees = tableau(o["denrees"] ?? [], `${ou}.denrees`)
    .map((x, i) => denree(x, `${ou}.denrees[${i}]`));
  for (const d of denrees)
    if (!connues.has(d.zone))
      throw new CatalogueInvalide(`${ou}.denrees`, "une zone déclarée", d.zone);
  // `releve` reste optionnel, et l'absence VAUT `null` — elle ne s'approxime
  // pas par « aujourd'hui ». Un relevé daté d'aujourd'hui par défaut
  // restaurerait une confiance que personne n'a gagnée en ouvrant un placard.
  const brutReleve = o["releve"];
  return {
    releve: typeof brutReleve === "string" && brutReleve ? brutReleve : null,
    zones,
    denrees,
    alertes: listeDeTextes(o["alertes"] ?? [], `${ou}.alertes`),
    plan: o["plan"] == null ? null : planCuisine(o["plan"], `${ou}.plan`, connues),
  };
}

const MURS: readonly Mur[] = ["gauche", "fond"];
const TEINTES_RANGEMENT: readonly TeinteRangement[] = ["bois-clair", "bois", "bois-fonce", "blanc", "froid"];
const TEINTES_DECOR: readonly TeinteDecor[] = ["mur", "mur-fonce", "plan-de-travail", "plaques", "electromenager"];

function cadre(o: Record<string, unknown>, ou: string): Cadre {
  return {
    mur: parmi(o["mur"], MURS, `${ou}.mur`),
    x: nombre(o["x"], `${ou}.x`),
    y: nombre(o["y"], `${ou}.y`),
    w: nombre(o["w"], `${ou}.w`),
    h: nombre(o["h"], `${ou}.h`),
  };
}

/**
 * Le plan de la cuisine — T141.
 *
 * UN RANGEMENT QUI NOMME UNE ZONE INCONNUE EST REFUSÉ, pour la même raison que
 * la denrée plus haut : il s'ouvrirait sur un panneau vide, qu'on lirait
 * « il n'y a rien ici ».
 */
function planCuisine(v: unknown, ou: string, zones: ReadonlySet<string>): PlanCuisine {
  const o = obj(v, ou);
  const murs = obj(o["murs"], `${ou}.murs`);
  const mur = (m: Mur) => {
    const x = obj(murs[m], `${ou}.murs.${m}`);
    return {
      w: nombre(x["w"], `${ou}.murs.${m}.w`),
      h: nombre(x["h"], `${ou}.murs.${m}.h`),
      label: texte(x["label"], `${ou}.murs.${m}.label`),
    };
  };
  const rangements = tableau(o["rangements"] ?? [], `${ou}.rangements`).map((x, i): RangementDuPlan => {
    const r = obj(x, `${ou}.rangements[${i}]`);
    const zone = texteOuNull(r["zone"] ?? null, `${ou}.rangements[${i}].zone`);
    if (zone !== null && !zones.has(zone))
      throw new CatalogueInvalide(`${ou}.rangements[${i}].zone`, "une zone déclarée", zone);
    return {
      ...cadre(r, `${ou}.rangements[${i}]`),
      id: texte(r["id"], `${ou}.rangements[${i}].id`),
      zone,
      espace: parmi(r["espace"], ESPACES, `${ou}.rangements[${i}].espace`),
      label: texte(r["label"], `${ou}.rangements[${i}].label`),
      court: texte(r["court"], `${ou}.rangements[${i}].court`),
      teinte: parmi(r["teinte"], TEINTES_RANGEMENT, `${ou}.rangements[${i}].teinte`),
    };
  });
  const decor = tableau(o["decor"] ?? [], `${ou}.decor`).map((x, i): DecorDuPlan => {
    const d = obj(x, `${ou}.decor[${i}]`);
    return {
      ...cadre(d, `${ou}.decor[${i}]`),
      label: typeof d["label"] === "string" ? d["label"] : "",
      teinte: parmi(d["teinte"] ?? "mur", TEINTES_DECOR, `${ou}.decor[${i}].teinte`),
    };
  });
  return { murs: { gauche: mur("gauche"), fond: mur("fond") }, rangements, decor };
}

/* ─────────────────────────────────── la garde, le fond, les saisons (2026-10-18) */

/**
 * Les familles de garde, et l'invariant qui les rend lisibles : UN ID, UNE
 * FAMILLE. Deux fenêtres pour la même denrée, et l'écran afficherait l'une ou
 * l'autre selon l'ordre du fichier — le genre de mensonge plausible que cette
 * frontière existe pour attraper.
 */
function garde(v: unknown, ou: string): FamilleDeGarde[] {
  const familles = tableau(v, ou).map((x, i): FamilleDeGarde => {
    const o = obj(x, `${ou}[${i}]`);
    const jours = nombre(o["fenetreJours"], `${ou}[${i}].fenetreJours`);
    // Une fenêtre nulle ferait périmer la denrée le jour de son arrivée.
    if (jours <= 0) throw new CatalogueInvalide(`${ou}[${i}].fenetreJours`, "un nombre > 0", jours);
    return {
      id: texte(o["id"], `${ou}[${i}].id`),
      label: texte(o["label"], `${ou}[${i}].label`),
      fond: booleen(o["fond"], `${ou}[${i}].fond`),
      entameSeFinit: booleen(o["entameSeFinit"] ?? false, `${ou}[${i}].entameSeFinit`),
      espace: parmi(o["espace"], ESPACES, `${ou}[${i}].espace`),
      rangement: texte(o["rangement"], `${ou}[${i}].rangement`),
      methode: texteOuNull(o["methode"] ?? null, `${ou}[${i}].methode`),
      fenetreJours: jours,
      fenetre: texte(o["fenetre"], `${ou}[${i}].fenetre`),
      source: texte(o["source"], `${ou}[${i}].source`),
      conseil: texte(o["conseil"], `${ou}[${i}].conseil`),
      ids: listeDeTextes(o["ids"], `${ou}[${i}].ids`),
    };
  });
  const vus = new Set<string>();
  for (const f of familles)
    for (const id of f.ids) {
      if (vus.has(id)) throw new CatalogueInvalide(ou, "un id dans une seule famille", id);
      vus.add(id);
    }
  return familles;
}

function fond(v: unknown, ou: string): Fond {
  const o = obj(v, ou);
  return {
    date: texteOuNull(o["date"] ?? null, `${ou}.date`),
    denrees: tableau(o["denrees"] ?? [], `${ou}.denrees`).map((x, i) => {
      const d = obj(x, `${ou}.denrees[${i}]`);
      const minimum = nombre(d["minimum"], `${ou}.denrees[${i}].minimum`);
      // EN UNITÉS D'ACHAT : « 1,5 sachet » n'est pas une chose qu'un œil
      // vérifie, et zéro n'est pas un minimum.
      if (!Number.isInteger(minimum) || minimum < 1)
        throw new CatalogueInvalide(`${ou}.denrees[${i}].minimum`, "un entier ≥ 1", minimum);
      const jusqua = d["jusqua"] == null ? null : nombre(d["jusqua"], `${ou}.denrees[${i}].jusqua`);
      // AU-DESSUS DU MINIMUM, sinon « remonter jusqu'à » descendrait.
      if (jusqua !== null && (!Number.isInteger(jusqua) || jusqua <= minimum))
        throw new CatalogueInvalide(`${ou}.denrees[${i}].jusqua`, "un entier au-dessus du minimum", jusqua);
      return {
        ingredient: texte(d["ingredient"], `${ou}.denrees[${i}].ingredient`),
        minimum,
        unite: texte(d["unite"], `${ou}.denrees[${i}].unite`),
        jusqua,
        hebdo: d["hebdo"] == null ? false : booleen(d["hebdo"], `${ou}.denrees[${i}].hebdo`),
      };
    }),
    conditionnements: tableau(o["conditionnements"] ?? [], `${ou}.conditionnements`).map((x, i) => {
      const d = obj(x, `${ou}.conditionnements[${i}]`);
      return {
        ingredient: texte(d["ingredient"], `${ou}.conditionnements[${i}].ingredient`),
        unite: texte(d["unite"], `${ou}.conditionnements[${i}].unite`),
      };
    }),
    diners: tableau(o["diners"] ?? [], `${ou}.diners`).map((x, i) => {
      const d = obj(x, `${ou}.diners[${i}]`);
      return {
        plat: texte(d["plat"], `${ou}.diners[${i}].plat`),
        titre: texte(d["titre"], `${ou}.diners[${i}].titre`),
      };
    }),
  };
}

/**
 * T142 — les routines. La recette d'une ration doit exister : une routine qui
 * ne retire rien se tairait, et le placard mentirait en silence.
 */
function routines(v: unknown, plats: ReadonlySet<string>): Routines {
  const o = obj(v, "creneaux.routines");
  const liste: Routine[] = [];
  for (const [repas, brut] of Object.entries(o)) {
    if (repas === "depuis") continue;
    const ou = `creneaux.routines.${repas}`;
    const r = obj(brut, ou);
    const recette = texte(r["recette"], `${ou}.recette`);
    if (!plats.has(recette)) throw new CatalogueInvalide(`${ou}.recette`, "l'id d'un plat", recette);
    const dd = r["du_depot"] == null ? null : obj(r["du_depot"], `${ou}.du_depot`);
    liste.push({
      repas,
      recette,
      duDepot: dd
        ? {
            types: listeDeTextes(dd["types"] ?? [], `${ou}.du_depot.types`),
            parts: dd["parts"] == null ? 1 : nombre(dd["parts"], `${ou}.du_depot.parts`),
          }
        : null,
    });
  }
  return { depuis: texte(o["depuis"], "creneaux.routines.depuis"), liste };
}

/** T206 — le midi sans reste. Même exigence que les routines : une recette
 *  absente ne compterait rien, en silence. */
function midiSansReste(v: unknown, plats: ReadonlySet<string>): MidiSansReste {
  const ou = "creneaux.midi_sans_reste";
  const o = obj(v, ou);
  const recette = texte(o["recette"], `${ou}.recette`);
  if (!plats.has(recette)) throw new CatalogueInvalide(`${ou}.recette`, "l'id d'un plat", recette);
  const dd = o["du_depot"] == null ? null : obj(o["du_depot"], `${ou}.du_depot`);
  return {
    depuis: texte(o["depuis"], `${ou}.depuis`),
    recette,
    duDepot: dd
      ? {
          types: listeDeTextes(dd["types"] ?? [], `${ou}.du_depot.types`),
          parts: dd["parts"] == null ? 1 : nombre(dd["parts"], `${ou}.du_depot.parts`),
        }
      : null,
  };
}

function saisons(v: unknown, ou: string): Saisons {
  const o = obj(v, ou);
  const mois: Record<string, number[]> = {};
  for (const [id, brut] of Object.entries(obj(o["mois"] ?? {}, `${ou}.mois`))) {
    mois[id] = tableau(brut, `${ou}.mois.${id}`).map((m, j) => {
      const n = nombre(m, `${ou}.mois.${id}[${j}]`);
      // Un mois 13 ne serait jamais « maintenant » : l'ingrédient sortirait de
      // toutes les saisons sans que rien le dise.
      if (!Number.isInteger(n) || n < 1 || n > 12)
        throw new CatalogueInvalide(`${ou}.mois.${id}[${j}]`, "un mois de 1 à 12", n);
      return n;
    });
  }
  return { region: texteOuNull(o["region"] ?? null, `${ou}.region`), mois };
}

/* ──────────────────────────────────────────────────────────── le catalogue */

/**
 * Valide un JSON déjà analysé et le rend typé. Lève `CatalogueInvalide` au
 * premier manquement, avec le chemin fautif.
 */
export function lireCatalogue(brut: unknown): Catalogue {
  const o = obj(brut, "catalogue");

  const creneauxBruts = obj(o["creneaux"], "creneaux");
  const repasBruts = obj(creneauxBruts["repas"], "creneaux.repas");
  const repas: Catalogue["creneaux"]["repas"] = {};
  for (const [id, v] of Object.entries(repasBruts)) {
    const r = obj(v, `creneaux.repas.${id}`);
    repas[id] = {
      label: texte(r["label"], `creneaux.repas.${id}.label`),
      nature: parmi(r["nature"], ["choisi", "routine", "optionnel"] as const, `creneaux.repas.${id}.nature`),
      minutes: nombre(r["minutes"], `creneaux.repas.${id}.minutes`),
    };
  }
  for (const requis of REPAS_REQUIS) {
    if (!repas[requis])
      throw new CatalogueInvalide("creneaux.repas", `un repas « ${requis} »`, Object.keys(repas));
  }

  const joursBruts = obj(creneauxBruts["jours"], "creneaux.jours");
  const exceptionsBrutes = joursBruts["exceptions"];
  const exceptions: Record<string, string[]> = {};
  if (exceptionsBrutes != null)
    for (const [j, v] of Object.entries(obj(exceptionsBrutes, "creneaux.jours.exceptions")))
      exceptions[j] = listeDeTextes(v, `creneaux.jours.exceptions.${j}`);

  const emporteBrut = obj(creneauxBruts["emporte"] ?? {}, "creneaux.emporte");
  const emporte: Record<string, string[]> = {};
  for (const [r, v] of Object.entries(emporteBrut))
    emporte[r] = listeDeTextes(v, `creneaux.emporte.${r}`);

  const rayonsBruts = obj(o["rayons"], "rayons");
  const rayonsParNom: Record<string, string[]> = {};
  for (const [nom, v] of Object.entries(obj(rayonsBruts["rayons"], "rayons.rayons")))
    rayonsParNom[nom] = listeDeTextes(v, `rayons.rayons.${nom}`);
  const aliases: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(rayonsBruts["aliases"] ?? {}, "rayons.aliases")))
    aliases[k] = texte(v, `rayons.aliases.${k}`);
  // `centraux` absent VAUT « aucune question », pas une panne : un catalogue
  // d'avant T33 doit encore charger, et il se comporte alors comme l'app se
  // comportait avant — elle parie sur tout, en silence.
  const centrauxBruts = obj(rayonsBruts["centraux"] ?? {}, "rayons.centraux");

  const equilibreBrut = obj(o["equilibre"], "equilibre");
  const cibles = obj(equilibreBrut["cibles"], "equilibre.cibles");
  const cibleProteine: Record<string, { min?: number; max?: number }> = {};
  for (const [p, v] of Object.entries(obj(cibles["proteine"], "equilibre.cibles.proteine"))) {
    const c = obj(v, `equilibre.cibles.proteine.${p}`);
    cibleProteine[p] = {
      ...(c["min"] === undefined ? {} : { min: nombre(c["min"], `equilibre.cibles.proteine.${p}.min`) }),
      ...(c["max"] === undefined ? {} : { max: nombre(c["max"], `equilibre.cibles.proteine.${p}.max`) }),
    };
  }
  const poids: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(equilibreBrut["poids"], "equilibre.poids")))
    poids[k] = nombre(v, `equilibre.poids.${k}`);
  const repetition: Record<string, number> = {};
  for (const [k, v] of Object.entries(obj(cibles["repetition_max"], "equilibre.cibles.repetition_max")))
    repetition[k] = nombre(v, `equilibre.cibles.repetition_max.${k}`);
  const congelateur: Record<string, number | boolean> = {};
  for (const [k, v] of Object.entries(obj(equilibreBrut["congelateur"] ?? {}, "equilibre.congelateur")))
    congelateur[k] = typeof v === "boolean" ? v : nombre(v, `equilibre.congelateur.${k}`);
  const mainBrute = obj(equilibreBrut["main"], "equilibre.main");

  const provenancesBrutes = obj(o["provenances"], "provenances");
  const provenances = {} as Catalogue["provenances"];
  for (const p of PROVENANCES)
    provenances[p] = texte(provenancesBrutes[p], `provenances.${p}`);

  const plats = tableau(o["plats"], "plats").map((x, i) => plat(x, `plats[${i}]`));
  if (plats.length === 0) throw new CatalogueInvalide("plats", "au moins un plat", plats);

  // Deux plats sous le même identifiant, et la carte jouée n'est pas celle que
  // le doigt a touchée : `plats[rid]` en garde une seule.
  const vus = new Set<string>();
  for (const p of plats) {
    if (vus.has(p.id)) throw new CatalogueInvalide("plats", "des identifiants uniques", p.id);
    vus.add(p.id);
  }

  // LES TROIS BLOCS DU 2026-10-18 ont un défaut VIDE, pour la raison de
  // `avec` : un service worker peut servir un JSON plus vieux que l'app, et
  // celle-ci ne doit pas refuser de s'ouvrir faute d'un calendrier des saisons.
  const familles = garde(o["garde"] ?? [], "garde");
  const leFond = fond(o["fond"] ?? {}, "fond");
  const lesSaisons = saisons(o["saisons"] ?? {}, "saisons");
  const capacitesNatives = listeDeTextes(o["capacitesNatives"] ?? [], "capacitesNatives");
  const capacitesConnues = listeDeTextes(o["capacitesConnues"] ?? [], "capacitesConnues");
  const lesNoeuds = noeuds(o["noeuds"], "noeuds", new Set(capacitesConnues));
  const lesChaines = chaines(o["chaines"], "chaines");
  const lePlacard = gardeManger(o["gardeManger"] ?? {}, "gardeManger");

  // DEUX RÉFÉRENCES QUI SE VÉRIFIENT ICI, parce qu'une seule pièce ne peut
  // pas savoir si l'autre existe. Un dîner du fond qui ne désigne aucun plat
  // ne s'afficherait nulle part ; une denrée qui vise une famille inconnue
  // perdrait son conseil sans le dire.
  // Un savoir-faire qui remplace un ingrédient par une base que le catalogue
  // n'a pas ferait proposer « fait maison » sans rien à cuisiner.
  lesNoeuds.forEach((n, i) => {
    if (n.remplace && !vus.has(n.remplace.base))
      throw new CatalogueInvalide(`noeuds[${i}].remplace.base`, "l'id d'une recette du catalogue", n.remplace.base);
  });
  for (const d of leFond.diners)
    if (!vus.has(d.plat)) throw new CatalogueInvalide("fond.diners", "l'id d'un plat", d.plat);
  const idsFamilles = new Set(familles.map((f) => f.id));
  for (const d of lePlacard.denrees)
    if (d.garde !== null && !idsFamilles.has(d.garde))
      throw new CatalogueInvalide("gardeManger.denrees", "une famille de garde déclarée", d.garde);

  // T193 — ce qu'un plat produit, dit en français. Facultatif : un catalogue
  // d'avant T193 (ou fabriqué par un test) garde l'identifiant dé-tiretisé.
  const typesLisibles: Record<string, string> = {};
  for (const [t, nom] of Object.entries(obj(o["typesLisibles"] ?? {}, "typesLisibles")))
    typesLisibles[t] = texte(nom, `typesLisibles.${t}`);
  retenirTypesLisibles(typesLisibles);

  return {
    typesLisibles,
    foyer: foyer(o["foyer"], "foyer"),
    plats,
    creneaux: {
      repas,
      jours: {
        defaut: listeDeTextes(joursBruts["defaut"], "creneaux.jours.defaut"),
        ...(Object.keys(exceptions).length ? { exceptions } : {}),
      },
      emporte,
      equilibre_sur: listeDeTextes(creneauxBruts["equilibre_sur"], "creneaux.equilibre_sur"),
      ...(creneauxBruts["routines"] != null ? { routines: routines(creneauxBruts["routines"], vus) } : {}),
      ...(creneauxBruts["midi_sans_reste"] != null
        ? { midiSansReste: midiSansReste(creneauxBruts["midi_sans_reste"], vus) }
        : {}),
    },
    rayons: {
      ordre: listeDeTextes(rayonsBruts["ordre"], "rayons.ordre"),
      aliases,
      rayons: rayonsParNom,
      placard: listeDeTextes(rayonsBruts["placard"] ?? [], "rayons.placard"),
      pieces: Object.fromEntries(
        Object.entries(obj(rayonsBruts["pieces"] ?? {}, "rayons.pieces")).map(([id, v]) => {
          const p = obj(v, `rayons.pieces.${id}`);
          return [id, { mot: texte(p["mot"], `rayons.pieces.${id}.mot`), grammes: nombre(p["grammes"], `rayons.pieces.${id}.grammes`) }];
        }),
      ),
      sortes: Object.fromEntries(
        Object.entries(obj(rayonsBruts["sortes"] ?? {}, "rayons.sortes")).map(([id, l]) => [id, listeDeTextes(l, `rayons.sortes.${id}`)]),
      ),
      noms: Object.fromEntries(
        Object.entries(obj(rayonsBruts["noms"] ?? {}, "rayons.noms")).map(([id, n]) => [id, texte(n, `rayons.noms.${id}`)]),
      ),
      centraux: {
        rayons: listeDeTextes(centrauxBruts["rayons"] ?? [], "rayons.centraux.rayons"),
        ids: listeDeTextes(centrauxBruts["ids"] ?? [], "rayons.centraux.ids"),
      },
    },
    equilibre: {
      cibles: {
        proteine: cibleProteine,
        familles_legumes_min: nombre(cibles["familles_legumes_min"], "equilibre.cibles.familles_legumes_min"),
        repetition_max: repetition,
      },
      poids,
      congelateur,
      main: {
        taille: nombre(mainBrute["taille"], "equilibre.main.taille"),
        cooldown_jours: nombre(mainBrute["cooldown_jours"], "equilibre.main.cooldown_jours"),
        garantir: listeDeTextes(mainBrute["garantir"], "equilibre.main.garantir"),
      },
    },
    conservation: tableau(o["conservation"] ?? [], "conservation").map((x, i) => {
      const c = obj(x, `conservation[${i}]`);
      return {
        id: texte(c["id"], `conservation[${i}].id`),
        label: texte(c["label"], `conservation[${i}].label`),
        acquis: booleen(c["acquis"], `conservation[${i}].acquis`),
        fenetreJours: nombreOuNull(c["fenetreJours"] ?? null, `conservation[${i}].fenetreJours`),
        manque: texteOuNull(c["manque"] ?? null, `conservation[${i}].manque`),
        noeud: texteOuNull(c["noeud"] ?? null, `conservation[${i}].noeud`),
        besoin: texteOuNull(c["besoin"] ?? null, `conservation[${i}].besoin`),
        acideSeulement: booleen(c["acideSeulement"], `conservation[${i}].acideSeulement`),
      };
    }),
    noeuds: lesNoeuds,
    chaines: lesChaines,
    capacitesNatives,
    capacitesConnues,
    stock: tableau(o["stock"] ?? [], "stock").map((x, i) => ligneStock(x, `stock[${i}]`)),
    gardeManger: lePlacard,
    garde: familles,
    fond: leFond,
    saisons: lesSaisons,
    provenances,
    horsCourses: tableau(o["horsCourses"], "horsCourses")
      .map((x, i) => parmi(x, PROVENANCES, `horsCourses[${i}]`)),
  };
}

/** Le catalogue est un asset, pas un module : il vit dans `public/`, se met en
 *  cache tout seul et se remplace sans reconstruire l'app. */
export const CHEMIN_CATALOGUE = "/cuisine-data.json";

export async function chargerCatalogue(chemin = CHEMIN_CATALOGUE): Promise<Catalogue> {
  const r = await fetch(chemin);
  if (!r.ok) throw new Error(`${chemin} : ${r.status} ${r.statusText}`);
  const catalogue = lireCatalogue(await r.json());
  retenirLesNoms(catalogue.plats, catalogue.rayons.noms);
  return catalogue;
}
