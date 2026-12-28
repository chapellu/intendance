// Manger sans recette, avec ce qui est là — T229.
//
// « AUCUN DÎNER NE SE FAIT » DEVANT UN PLACARD PLEIN (27/12). Il manquait un
// oignon, et aucune recette n'emploie la sauce en bocal, la ratatouille en
// boîte ni les légumes surgelés : l'app ne voyait pas le repas que n'importe
// qui voit en ouvrant la porte.
//
// CE NE SONT PAS DES RECETTES, ET ELLES N'ENTRENT PAS AU CATALOGUE. Le foyer n'y
// veut que des recettes sourcées (T197). Ici, rien n'est rédigé : on rapproche
// des denrées déjà là — un féculent, un légume, de quoi tenir — et l'on dit
// lesquelles sortir. Ni étapes, ni durée, ni quantités inventées.
//
// « ON MANGE ÇA » DÉCOMPTE LE REPAS DU STOCK, PAR CETTE RÈGLE (`prisesDuRepas`) :
//   — une denrée comptée à l'unité (bocal, boîte, sachet, pièce) perd UNE unité ;
//   — un féculent pesé perd `FECULENT_G × parts du foyer`, la mesure dont
//     `depannages` se sert pour juger qu'il y en a assez (jamais plus que ce qui
//     reste) ;
//   — un féculent au compte non chiffré (pas de poids) : son lot part EN ENTIER,
//     comme `journaliserCuisson` le fait quand une face ne chiffre rien ;
//   — un fromage, un légume surgelé, des pommes de terre ou du colin surgelé pesés
//     perdent `FROMAGE_G` / `LEGUME_G` / `POMME_DE_TERRE_G` / `COLIN_G` × parts
//     (jamais plus que ce qui reste) : le bloc, le sachet, le sac restent, entamés ;
//   — le même, non pesé (rentré sans poids : la taille que le fond prête au
//     paquet ne compte pas) : on suit une ligne de cuisson non chiffrée
//     (`retirer(…, null)`) — le premier repas ouvre le lot, le suivant le finit.
//     Aucun gramme inventé. Conserves, bocaux : une unité, comme avant.
// Aucune autre quantité n'est supposée : ni « un demi-bocal », ni « un peu ».
// Une quantité DITE par le foyer (« deux œufs ») passe devant (`Prise.dite`).

import { contexte, type EtatIngredient, type PriseSansRecette, type Rejeu } from "./journal";
import type { Dose } from "./mesure";
import type { Catalogue } from "./types";

/** Une denrée à sortir, sous le nom qu'on lui donne à table. */
export interface Prise {
  id: string;
  nom: string;
  /** Ce que le foyer a dit en avoir pris (`mesure.doseDite`). */
  dite?: Dose;
}

/** Un repas sans recette : ce qu'on sort, dans l'ordre où on le dit. */
export interface Depannage {
  denrees: Prise[];
}

/** Au plus trois idées : c'est un secours, pas un second menu. */
export const DEPANNAGES = 3;

/** Ce qu'une portion de féculent sec pèse, pour écarter un fond de paquet. */
export const FECULENT_G = 60;

/** Du fromage râpé sur un plat : 60 à 100 g pour quatre parts dans les recettes du catalogue. */
export const FROMAGE_G = 20;

/** Une poêlée de légumes surgelés : environ 300 g pour quatre parts dans les recettes du catalogue. */
export const LEGUME_G = 75;

/** Des pommes de terre en accompagnement : 250 à 600 g pour 4 à 6 portions dans les recettes du catalogue, soit environ 100 g par part. */
export const POMME_DE_TERRE_G = 100;

/** Du colin surgelé : 400 g pour 4 portions dans les recettes du catalogue qui en emploient, soit 100 g par part. */
export const COLIN_G = 100;

const d = (id: string, nom: string): Prise => ({ id, nom });

const PATES = [d("pates", "pâtes"), d("gnocchis", "gnocchis")];
const GRAINS = [
  d("couscous", "couscous"),
  d("semoule", "semoule"),
  d("riz", "riz"),
  d("ble-lentilles", "blé-lentilles"),
  d("polenta", "polenta"),
];
const LEGUMES = [
  d("haricots-verts-surgeles", "haricots verts"),
  d("legumes-surgeles", "légumes surgelés"),
  d("petits-pois-surgeles", "petits pois"),
  d("courgettes-surgelees", "courgettes"),
  d("epinards-surgeles", "épinards"),
  d("poivrons-surgeles", "poivrons"),
  d("champignons-surgeles", "champignons"),
];
const BOITES = [
  d("maquereaux-boite", "maquereaux"),
  d("sardines-boite", "sardines"),
  d("thon-boite", "thon"),
];
const POISSON = [d("colin-surgele", "colin")];
const FROMAGES = [d("parmesan", "parmesan"), d("comte", "comté"), d("fromage-rape", "fromage râpé")];

/**
 * Les rapprochements, du plus évident au moins. Chaque place prend la première
 * denrée qui est là ; une place sans rien, et l'idée ne se dit pas.
 */
const IDEES: readonly (readonly (readonly Prise[])[])[] = [
  [PATES, [d("sauce-bolognaise-bocal", "sauce bolognaise")]],
  [GRAINS, [d("ratatouille-boite", "ratatouille")], BOITES],
  [[...GRAINS.slice(2, 4), d("pomme-de-terre", "pommes de terre"), ...GRAINS.slice(0, 2)], LEGUMES, POISSON],
  [PATES, LEGUMES.slice(3), FROMAGES],
  [GRAINS, LEGUMES, BOITES],
];

/** Rien de pesé : un lot sans poids, ou dont le poids est celui que le fond prête au paquet. */
const sansPoids = (es: readonly EtatIngredient[]): boolean =>
  es.some((e) => e.grammes == null || e.lots.some((l) => l.poidsDuFond));

/**
 * Ce qui se mange ce soir sans recette ni courses.
 *
 * UNE DENRÉE NE SERT QU'UNE FOIS, d'une idée à l'autre : trois fois « pâtes »
 * ne font pas trois idées.
 *
 * `ici` EST CELUI DE LA PROPOSITION (`ceQuiEstIci`) : mêmes denrées, même
 * prudence sur le frais. Un féculent pesé doit nourrir la table ; ce qui n'est
 * pas pesé compte pour assez, comme partout (`suffitAuStock`).
 */
export function depannages(catalogue: Catalogue, ici: ReadonlySet<string>, rejeu: Rejeu): Depannage[] {
  const { alias } = contexte(catalogue);
  const feculents = new Set([...PATES, ...GRAINS].map((x) => x.id));
  const etats = new Map<string, EtatIngredient[]>();
  for (const e of rejeu.parIngredient.values()) {
    const id = alias(e.ingredient);
    etats.set(id, [...(etats.get(id) ?? []), e]);
  }
  const assez = (id: string): boolean => {
    const pdt = id === alias("pomme-de-terre");
    if (!feculents.has(id) && !pdt) return true;
    const es = etats.get(alias(id)) ?? [];
    if (pdt && sansPoids(es)) return true;
    if (es.some((e) => e.grammes == null)) return true;
    return es.reduce((s, e) => s + e.grammes!, 0) >= (pdt ? POMME_DE_TERRE_G : FECULENT_G) * catalogue.foyer.parts;
  };

  const pris = new Set<string>();
  const out: Depannage[] = [];
  for (const places of IDEES) {
    if (out.length === DEPANNAGES) break;
    const denrees = places.map((choix) => choix.find((x) => ici.has(alias(x.id)) && !pris.has(x.id) && assez(x.id)));
    if (!denrees.every((x): x is Prise => x !== undefined)) continue;
    for (const x of denrees) pris.add(x.id);
    out.push({ denrees });
  }
  return out;
}

/**
 * Ce que « On mange ça » retire du stock pour ce repas — la règle en tête de ce
 * fichier. Écrit dans l'événement : le rejeu ne la recalcule pas.
 */
export function prisesDuRepas(catalogue: Catalogue, d: Depannage, rejeu: Rejeu): PriseSansRecette[] {
  const { alias } = contexte(catalogue);
  const feculents = new Set([...PATES, ...GRAINS].map((x) => alias(x.id)));
  const fromages = new Set(FROMAGES.map((x) => alias(x.id)));
  const legumes = new Set(LEGUMES.map((x) => alias(x.id)));
  const pdt = alias("pomme-de-terre");
  const colin = alias("colin-surgele");
  return d.denrees.map((x) => {
    const id = alias(x.id);
    if (x.dite) return { ingredient: id, ...x.dite };
    const es = [...rejeu.parIngredient.values()].filter((e) => alias(e.ingredient) === id);
    const portion = fromages.has(id)
      ? FROMAGE_G
      : legumes.has(id)
        ? LEGUME_G
        : id === pdt
          ? POMME_DE_TERRE_G
          : id === colin
            ? COLIN_G
            : 0;
    if (portion) {
      // Pesé, c'est le lot lui-même : le poids que le fond prête à un paquet rentré
      // sans poids (`poidsDuFond`) ne fait pas une portion.
      if (!es.length || sansPoids(es)) return { ingredient: id, entame: true as const };
      const total = es.reduce((s, e) => s + e.grammes!, 0);
      return { ingredient: id, grammes: Math.min(portion * catalogue.foyer.parts, total) };
    }
    if (!feculents.has(id)) return { ingredient: id };
    if (es.some((e) => e.grammes == null)) return { ingredient: id, tout: true as const };
    const total = es.reduce((s, e) => s + e.grammes!, 0);
    return { ingredient: id, grammes: Math.min(FECULENT_G * catalogue.foyer.parts, total) };
  });
}
