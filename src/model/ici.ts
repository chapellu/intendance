// Ce qui est ici — et donc ce qu'il manque pour lancer un plat maintenant
// (T127, Workspace#67).
//
// ────────────────────────────────────────────────────────────────────────────
// LA QUESTION QUE PERSONNE NE POSAIT : « QU'EST-CE QUE JE PEUX FAIRE AVEC CE QUI
// EST ICI ? »
//
// L'année du foyer simulé (Workspace#71, deuxième passage) l'a mesuré : 1 026
// des 1 035 cartes refusées l'étaient pour « 4 à 8 articles à acheter un jour
// sans courses ». Avec le fond complet, une bonne vingtaine de dîners ne
// demandent rien ou un seul article — et l'app ne les montrait jamais en
// premier, parce que rien ne savait compter « à acheter » contre ce qui est
// dans la cuisine. `Carte.marginal` compte ce que le plat ajoute au PANIER DE LA
// SEMAINE, ce qui n'est pas la même question : un article déjà réclamé par un
// autre posé y vaut zéro, qu'il soit dans le placard ou non.
//
// ────────────────────────────────────────────────────────────────────────────
// CE FICHIER NE TOUCHE NI À LA LISTE DE COURSES NI À `Jeu.gardeManger`.
//
// `Jeu.gardeManger` est une INTERSECTION — le relevé du 26/08 filtré par le
// rejeu (PR #32, voir `db/gardeManger.ts`) — et elle commande la liste : un id
// qui y entre sort de « à acheter » pour « vous en avez ». L'élargir aux achats
// rentrés ferait disparaître une ligne sous le doigt de qui range ses courses,
// exactement le bug que l'intersection existe pour empêcher.
//
// Ici on répond à une AUTRE question, pour le classement seulement : « si je
// lance ce plat maintenant, qu'est-ce qui me manque ? ». Elle a le droit de
// lire tout ce que le rejeu sait — la crème rentrée hier, le fond de roulement
// rentré samedi — parce qu'elle ne retire rien à personne : elle ordonne des
// cartes.

import { retenir } from "./remplacants";
import { commeIngredient, facteur } from "./calcul";
import { familleDe } from "./froid";
import { contexte, type Classe, type EtatIngredient, type Rejeu } from "./journal";
import type { Catalogue, Ingredient, Plat } from "./types";

/* ═════════════════════════════════════════════ ce qui est ici, maintenant */

/**
 * Les classes qui ne se gardent que quelques jours.
 *
 * `de-garde` N'EN EST PAS, ET C'EST TOUT LE FOND DE ROULEMENT. L'oignon, l'ail,
 * la pomme de terre, les carottes et les œufs « se gardent des semaines »
 * (18/10) : leur famille de garde les sort du frais court (`journal.classeDe`),
 * et un filet d'oignons rentré il y a dix jours est encore là ce soir.
 */
const COURTES: ReadonlySet<Classe> = new Set<Classe>(["frais-court", "fruits-legumes"]);

const JOUR_MS = 86_400_000;
const joursEntre = (a: string, b: string): number =>
  Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / JOUR_MS));

/**
 * Cet ingrédient est-il dans la cuisine ce soir, d'après le rejeu ?
 *
 * DES LOTS, ET POUR LE FRAIS COURT UNE VIE. Un lot de crème rentré il y a dix
 * jours est encore au rejeu — rien ne l'en a fait sortir — mais personne ne
 * lancera une quiche dessus. La vie est celle de T111 (`rentreEnVie`, la
 * fenêtre du frigo), élargie à ce qu'un œil a VU dans cette fenêtre : « j'ai
 * regardé, il y a de la crème » vaut un achat d'hier.
 *
 * LA FENÊTRE NE SERT QU'À CLASSER, JAMAIS À DIRE « À JETER ». Les fenêtres de
 * garde sont des ordres de grandeur ; une crème de six jours n'est pas
 * nécessairement perdue, elle est seulement trop incertaine pour être la
 * raison d'un dîner « sans rien acheter ».
 */
export function estLa(catalogue: Catalogue, e: EtatIngredient, aujourdhui: string): boolean {
  if (e.lots.length === 0 && e.unites <= 0) return false;
  if (!COURTES.has(e.classe)) return true;
  if (e.rentreEnVie) return true;
  const fenetre = catalogue.foyer?.fenetreFrigo ?? 4;
  return e.vuLe !== null && joursEntre(e.vuLe, aujourdhui) <= fenetre;
}

/**
 * Tout ce qui est ici — en ids d'achat, alias résolus.
 *
 * TROIS SOURCES, ET AUCUNE N'EN REMPLACE UNE AUTRE :
 *   — le placard « toujours là » (`rayons.placard`) : le sel, l'huile, la
 *     farine. Une appartenance, pas un stock ;
 *   — `Jeu.gardeManger` : le relevé, filtré par ce qu'il en reste ;
 *   — le rejeu entier : ce qui est entré depuis (courses rentrées, relevés),
 *     fond de roulement compris.
 *
 * UNE RÉUNION ICI, ET C'EST SANS DANGER POUR LA LISTE : voir l'en-tête. Le jour
 * où l'on voudra que la liste lise la même chose, il faudra trancher la
 * question de #32 (« une ligne qui s'efface sous le doigt »), pas recopier cet
 * ensemble dans `calculer`.
 */
/**
 * T187 — UN POULET CONGELÉ À LA MAISON N'EST PAS LÀ POUR CE SOIR. Il demande une
 * nuit au frigo. Les surgelés du commerce, eux, vont du sachet à la poêle :
 * c'est la famille qui le dit (`espace: frigo` = du frais qu'on a congelé).
 */
function aDecongeler(catalogue: Catalogue, e: EtatIngredient): boolean {
  if (!e.lots.length || !e.lots.every((l) => l.zone === "congelo")) return false;
  return familleDe(catalogue, e.ingredient)?.espace === "frigo";
}

export function ceQuiEstIci(
  catalogue: Catalogue,
  gardeManger: readonly string[],
  rejeu: Rejeu,
  aujourdhui: string,
): Set<string> {
  const ctx = contexte(catalogue);
  const ici = new Set<string>(catalogue.rayons.placard.map(ctx.alias));
  for (const id of gardeManger) ici.add(id);
  for (const e of rejeu.parIngredient.values())
    if (estLa(catalogue, e, aujourdhui) && !aDecongeler(catalogue, e)) ici.add(ctx.alias(e.ingredient));
  return ici;
}

/* ══════════════════════════════════════════════════════ ce qu'il manque */

export interface Article {
  id: string;
  nom: string;
  /** T185 — il y en a, mais moins que la recette n'en demande. */
  pasAssez?: boolean;
}

/** Pour une ligne d'un plat, ce qu'il y a au stock suffit-il ? */
export type Suffit = (plat: Plat, ligne: Ingredient, id: string) => boolean;

/**
 * T185 — « il y en a » ne veut pas dire « il y en a assez ».
 *
 * DEUX ŒUFS NE FONT PAS UNE OMELETTE DE SIX. `ceQuiEstIci` répond oui ou non ;
 * la proposition du soir disait donc « rien à acheter » devant un stock qui
 * contenait l'ingrédient, en n'importe quelle quantité. On compare ici ce que
 * le rejeu compte à ce que la recette demande pour le foyer (`facteur`), dans
 * les deux cas où les deux se comptent pareil : des grammes contre des
 * grammes, des pièces contre des pièces.
 *
 * DANS LE DOUTE, ÇA SUFFIT. Un lot pesé « à l'œil », une recette en cuillères,
 * un ingrédient du placard « toujours là » : on ne sait pas comparer, et l'on
 * garde la réponse d'avant plutôt que d'inventer un manque. Une marge de 10 %
 * absorbe l'arrondi d'une balance et d'un relevé.
 */
export function suffitAuStock(catalogue: Catalogue, rejeu: Rejeu): Suffit {
  const ctx = contexte(catalogue);
  const par = new Map<string, EtatIngredient[]>();
  for (const e of rejeu.parIngredient.values()) {
    const id = ctx.alias(e.ingredient);
    par.set(id, [...(par.get(id) ?? []), e]);
  }
  const pieces = (e: EtatIngredient): number | null => {
    let n = 0;
    for (const l of e.lots) {
      if (!l.parUnite || l.parUnite.unit !== "pièce") return null;
      n += l.unites * l.parUnite.amount + (l.entame ?? 0);
      if (l.etat === "entame" && l.entame == null) return null;
    }
    return n;
  };
  return (plat, ligne, id) => {
    const etats = par.get(id);
    if (!etats?.length) return true;
    const besoin = ligne.qty * facteur(plat, catalogue.foyer.parts) * 0.9;
    if (ligne.unit === "g") {
      if (etats.some((e) => e.grammes == null)) return true;
      return etats.reduce((s, e) => s + e.grammes!, 0) >= besoin;
    }
    if (ligne.unit === "pièce") {
      const n = etats.map(pieces);
      if (n.some((x) => x == null)) return true;
      return n.reduce((s: number, x) => s + x!, 0) >= besoin;
    }
    return true;
  };
}

export interface CeQuiManque {
  /** Les ingrédients du plat qu'il faut acheter pour le lancer. */
  ingredients: Article[];
  /** Ce qui va À CÔTÉ (T92) et qui n'est pas là — dit, jamais compté. */
  aCote: Article[];
  /** T186 — les lignes facultatives qui ne sont pas là : le plat se fait
   *  sans, la carte le dit. Jamais comptées. */
  sans: Article[];
}

/**
 * Ce qu'il faudrait acheter pour lancer ce plat maintenant.
 *
 * TROIS SORTES DE LIGNES NE MANQUENT JAMAIS :
 *   — une BASE (`250 g de lentilles cuites`) : elle ne s'achète nulle part. Ou
 *     le dépôt la porte, ou le plat ne se fait pas — c'est `Carte.manque`, et
 *     la proposition l'écarte avant d'arriver ici ;
 *   — un ASSAISONNEMENT : le cumin, le paprika, la muscade. Le fond les dit
 *     « toujours là » et `rayons.placard` n'en nomme qu'une partie ; on ne
 *     renonce pas à un dîner pour une pincée. DÉCISION À FAIRE CONFIRMER,
 *     notée au backlog ;
 *   — ce qui EST ICI (`ceQuiEstIci`).
 *
 * L'ACCOMPAGNEMENT SE DIT ET NE SE COMPTE PAS. Le riz et la salade des
 * escalopes font le repas (T92), mais on remplace une salade verte par ce qui
 * est dans le bac sans changer de dîner ; compter la salade ferait passer les
 * escalopes de « rien à acheter » à « il manque : salade verte » pour un
 * article que personne n'irait chercher à 15 h.
 *
 * `plein` : le plat n'a pas trouvé le reste qu'il attendait et se fait « sans
 * reste » (`Plat.sansReste`) — ses lignes de remplacement comptent alors.
 */
export function ceQuiManque(
  catalogue: Catalogue,
  plat: Plat,
  ici: ReadonlySet<string>,
  plein = false,
  suffit?: Suffit,
): CeQuiManque {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const sans = new Map<string, Article>();
  const manquants = (lignes: readonly Ingredient[]): Article[] => {
    const vus = new Map<string, Article>();
    for (const ing of lignes) {
      if (ing.base || ing.assaisonnement) continue;
      if (ing.facultatif) {
        const id = alias(retenir(ing, (x) => ici.has(x), alias).id);
        if (!ici.has(id) && !sans.has(id)) sans.set(id, { id, nom: ing.nom });
        continue;
      }
      // T167 — un remplaçant qui est là vaut l'original.
      const id = alias(retenir(ing, (x) => ici.has(x), alias).id);
      if (vus.has(id)) continue;
      if (ici.has(id)) {
        // T185 — là, mais pas assez : la ligne reste à acheter.
        if (!suffit || suffit(plat, ing, id)) continue;
        vus.set(id, { id, nom: ing.nom, pasAssez: true });
        continue;
      }
      vus.set(id, { id, nom: ing.nom });
    }
    return [...vus.values()];
  };
  const lignes = [...plat.ingredients, ...(plein && plat.sansReste ? plat.sansReste.ingredients : [])];
  const ingredients = manquants(lignes);
  const dejaDits = new Set(ingredients.map((a) => a.id));
  // Une ligne facultative d'un id qu'une autre ligne exige déjà est dite là.
  for (const id of dejaDits) sans.delete(id);
  return {
    ingredients,
    aCote: manquants(plat.avec.map(commeIngredient)).filter((a) => !dejaDits.has(a.id)),
    sans: [...sans.values()],
  };
}

/**
 * Ce que la carte dit « ici » pour ce plat — tout ce qu'elle ne réclame pas.
 *
 * LE COMPLÉMENT EXACT DE `ceQuiManque`, sur les mêmes lignes : les ingrédients
 * (et ceux du « sans reste » quand le plat s'y résout), l'accompagnement, moins
 * les bases (le dépôt les porte, pas les courses), moins ce qui manque et ce qui
 * va à côté sans y être. L'assaisonnement y est : la carte le tient pour là, la
 * liste ne doit pas le réclamer à sa place.
 *
 * C'est l'instantané que « Je lance ça » écrit sur le créneau
 * (`DecisionCreneau.ici`), pour que la liste ne demande que ce que la carte a
 * dit manquer.
 */
export function ceQueLaCarteDitIci(
  catalogue: Catalogue,
  plat: Plat,
  manque: Pick<CeQuiManque, "ingredients" | "aCote"> & { sans?: Article[] },
  plein = false,
  /** T207 — ce qui est là : l'instantané retient l'id que la ligne PREND (le
   *  remplaçant quand c'est lui), comme `ceQuiManque` et `ceSurQuoiCompte`.
   *  Il gardait l'original : « plus de poireaux surgelés », dit sur la carte,
   *  laissait « poireau » dans l'instantané, et la liste ne rachetait rien. */
  ici?: ReadonlySet<string>,
): string[] {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const exclus = new Set([...manque.ingredients, ...manque.aCote, ...(manque.sans ?? [])].map((a) => a.id));
  const lignes = [
    ...plat.ingredients,
    ...(plein && plat.sansReste ? plat.sansReste.ingredients : []),
    ...plat.avec.map(commeIngredient),
  ];
  const ids = new Set<string>();
  for (const ing of lignes) {
    if (ing.base) continue;
    const id = alias(ici ? retenir(ing, (x) => ici.has(x), alias).id : ing.id);
    if (!exclus.has(id)) ids.add(id);
  }
  return [...ids].sort();
}

/**
 * T207 — CE SUR QUOI LA CARTE COMPTE, nommé pour qu'un doigt dise « pas là ».
 *
 * LA CARTE DU SOIR DIT « RIEN À ACHETER », LA CUISINE DIT « PLUS DE CAROTTES ».
 * C'est là qu'on découvre le manque, devant le bac, et la correction (T139)
 * vivait au garde-manger, trois écrans plus loin. La carte revenait le
 * lendemain, à l'identique. L'année simulée bousculée (T204) l'a lu : deux
 * denrées du fond sur trois fausses d'une unité, dans le monde parfait déjà.
 *
 * L'ID QUE LA LIGNE PREND VRAIMENT — le remplaçant quand c'est lui qui sert :
 * dire « plus de farine » devant la farine d'épeautre prise pour la T110 doit
 * corriger l'épeautre, pas la T110 qu'on n'a déjà plus. Ni les bases (le dépôt
 * les porte), ni l'assaisonnement que le catalogue tient pour toujours là
 * (`rayons.placard` — une correction n'y changerait rien), ni l'eau.
 */
export function ceSurQuoiCompte(
  catalogue: Catalogue,
  plat: Plat,
  ici: ReadonlySet<string>,
  manque: Pick<CeQuiManque, "ingredients" | "aCote"> & { sans?: Article[] },
  plein = false,
): Article[] {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const exclus = new Set([...manque.ingredients, ...manque.aCote, ...(manque.sans ?? [])].map((a) => a.id));
  const toujours = new Set(catalogue.rayons.placard.map(alias));
  const lignes = [
    ...plat.ingredients,
    ...(plein && plat.sansReste ? plat.sansReste.ingredients : []),
    ...plat.avec.map(commeIngredient),
  ];
  const vus = new Map<string, Article>();
  for (const ing of lignes) {
    if (ing.base || /^eau(-|$)/.test(ing.id)) continue;
    const r = retenir(ing, (x) => ici.has(x), alias);
    const id = alias(r.id);
    if (exclus.has(id) || toujours.has(id) || vus.has(id) || !ici.has(id)) continue;
    vus.set(id, { id, nom: r.remplacant?.nom ?? ing.nom });
  }
  return [...vus.values()];
}
