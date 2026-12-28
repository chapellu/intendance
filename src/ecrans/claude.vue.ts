// Ce que Claude voit de la cuisine, et ce qu'une carte écrira — T228.
//
// LA CARTE DIT CE QUI SERA ÉCRIT, AVANT LE DOIGT. Un modèle de langue a compris
// une phrase ; l'app l'a traduite dans ses unités, ses repas, ses lots. Les deux
// peuvent se tromper, et le foyer ne relit que ce qu'on lui montre : chaque plan
// rend donc le « avant → après » que l'écran affiche, et c'est ce plan-là, pas
// la phrase, que le geste exécute.
//
// CE QUI NE TIENT PAS SE DIT AUSSI. Un repas déjà cuisiné, un reste déjà sorti,
// « trois tranches » d'un jambon que rien ne pèse : la carte le montre et ne
// l'écrit pas.

import type { Cuisson } from "../db/journal";
import { cleDuCreneau, indexDuCreneau } from "../db/semaine";
import { cleCreneau, jourISO, type LotStock } from "../db/schema";
import type { ArticleResolu } from "../db/boite";
import { caseDite, quantiteDite, refDuLot, type ArticlePropose, type CaseProposee, type CuisineBrute, type DenreeDite, type Proposition, type Repas } from "../model/boite";
import { facteurAffiche, prisesMaison, type Calcul } from "../model/calcul";
import { prisesDuRepas } from "../model/depannage";
import { ceQuiEstIci, estLa, suffitAuStock } from "../model/ici";
import { estUneRation, faitUnRepas, joue, lotVise, SAUTE, type Jeu } from "../model/jeu";
import { contexte, SACS, sacsEnReserve, varieteDe, type Evenement, type EvtCuisine, type LigneEntree, type PriseSansRecette, type Rejeu } from "../model/journal";
import { correctionDe, doseDite, lecturesDe, ligneDAchat, mesurerCeQuiEstDit, paquetsALister, type Correction, type Denree, type Dose } from "../model/mesure";
import { finitUnReste, platQuiPrend, type CarteDuSoir } from "../model/pause";
import { sansAccents } from "../model/plancherGardeManger";
import { estUneFournee, lotsEnBoites, platDuSoir, RESTE_DE_LA_VEILLE, titrePose } from "../model/repas";
import { nomCourt } from "../model/remplacants";
import type { Catalogue, Plat } from "../model/types";
import { nomDuType } from "../model/typesLisibles";
import { fmt } from "../ui/format";
import { nomLisible } from "../ui/noms";
import { quantiteDuLot, quantiteDuReste, rangementDesReponses, restesDeLaSortie, vueDeLaSortie, type LotSortie, type Reste } from "./sortie.vue";
import { accorder, contenuDit, correspond, enPaquets, ingredientsConnus, lots, motDuPaquet, motsDe, nomEtSorte, parPorte, sortesDe, type Porte } from "./stock.vue";

/* ═══════════════════════════════════════════════════ ce que Claude lit */

/** Au-delà, ce n'est plus « presque faisable ». Le serveur l'annonce aussi. */
const MANQUES_MAX = 2;

const OU: Record<Porte, string> = {
  frigo: "au frigo",
  congelo: "au congélo",
  placard: "au placard",
  fruits: "dans la corbeille",
};

const repasPrincipal = (r: string): r is "dejeuner" | "diner" => r === "dejeuner" || r === "diner";

const cuissonsDe = (evts: readonly Evenement[]): EvtCuisine[] =>
  evts.filter((e): e is EvtCuisine => e.sorte === "cuisine" && !e.routine);

export { refDuLot };

export function cuisineAEnvoyer({
  jeu,
  calc,
  rejeu,
  evts,
  cartes,
  pasCeMidi,
  maintenant,
}: {
  jeu: Jeu;
  calc: Calcul;
  rejeu: Rejeu;
  evts: readonly Evenement[];
  /** Les cartes de « Ce soir », toutes : l'ordre et les manques sont les leurs. */
  cartes: readonly CarteDuSoir[];
  /** « Pas ce midi » a été dit aujourd'hui. */
  pasCeMidi: boolean;
  maintenant: Date;
}): CuisineBrute {
  const { catalogue } = jeu;
  const jour = jourISO(maintenant);
  const cuites = new Map<string, string>();
  for (const e of cuissonsDe(evts)) if (!e.horsCreneau) cuites.set(cleCreneau(e.jour, e.repas), e.plat);
  const titre = (id: string): string => jeu.plats[id]?.titre ?? id;

  const menu: CuisineBrute["menu"] = [];
  jeu.creneaux.forEach((c, i) => {
    const cle = cleDuCreneau(jeu, i);
    if (!cle || !repasPrincipal(c.repas)) return;
    const base = { jour: cle.split("|")[0]!, repas: c.repas };
    const choix = jeu.choix[i] ?? null;
    const parts = jeu.parts[i];
    const cuit = cuites.get(cle);
    if (cuit) menu.push({ ...base, etat: "cuisine", recette: cuit, titre: titre(cuit) });
    else if (choix === SAUTE || (choix === null && pasCeMidi && base.jour === jour && base.repas === "dejeuner"))
      menu.push({ ...base, etat: "dehors" });
    else if (choix === RESTE_DE_LA_VEILLE) menu.push({ ...base, etat: "reste", ...(lotVise(jeu, i, choix) ? { titre: titrePose(jeu, i)! } : {}) });
    else if (joue(choix)) menu.push({ ...base, etat: "a-cuisiner", recette: choix, titre: titre(choix), ...(parts ? { parts } : {}) });
    else menu.push({ ...base, etat: "libre" });
  });

  return {
    jour,
    stock: parPorte(catalogue, rejeu).map((x) => {
      const vu = rejeu.parIngredient.get(x.id)?.vuLe;
      return { id: x.id, nom: nomEtSorte(x.nom, x.variete), reste: x.quantite, ou: OU[x.porte], ...(vu ? { vu } : {}) };
    }),
    prets: lots(jeu, calc.depot, null, maintenant).flatMap((l) => {
      if (!l.ref) return [];
      const ne = calc.depot.initiales.find((x) => x.ref === l.ref)?.born;
      return [
        {
          ref: refDuLot(l.ref),
          nom: l.nom,
          reste: l.perime ? `${l.quantite}, périmé` : l.quantite,
          ou: OU[l.espace],
          ...(ne ? { depuis: ne.toISOString().slice(0, 10) } : {}),
        },
      ];
    }),
    menu,
    plats: cartes
      .filter((c) => !c.horsSaison.length && c.manque.length <= MANQUES_MAX && !estUneRation(catalogue, c.plat.id))
      .sort((a, b) => a.manque.length - b.manque.length)
      .map((c) => ({
        id: c.plat.id,
        titre: c.plat.titre,
        ...(c.plat.minutes ? { minutes: c.plat.minutes } : {}),
        manque: c.manque.map((a) => nomCourt(a.nom)),
      })),
  };
}

/* ═════════════════════════════════════════ d'un article à ce qu'on écrit */

/** Un article de Claude, rapporté à l'app (`model/boite.resoudre`). */
export interface Resolu {
  ingredient: string;
  nom: string;
  /** L'app ne connaît pas ce produit. */
  nouveau: boolean;
  /** T224 — « spaghetti », quand la phrase l'a dit d'une sorte connue. */
  variete?: string | undefined;
}

/** La sorte que porte un nom dit : « pâtes complètes », « spaghetti ». La plus
 *  précise l'emporte. */
export const sorteDite = (sortes: readonly string[], nom: string): string | undefined =>
  sortes.filter((v) => correspond(nom, v)).sort((a, b) => b.length - a.length)[0];

export const denreeDe = (catalogue: Catalogue, id: string): Denree => ({
  id,
  nom: nomLisible(catalogue, id),
  contenu: contexte(catalogue).contenu(id),
  mot: motDuPaquet(catalogue, id),
  piece: catalogue.rayons.pieces?.[id] ?? null,
});

export interface LigneDeConstat {
  ingredient: string;
  /** La sorte comptée ; absente, tout l'ingrédient. */
  variete: string | undefined;
  nom: string;
  nouveau: boolean;
  /** « 3 tranches », comme la phrase le disait. */
  dit: string;
  /** Ce que l'app croyait. */
  avant: string;
  /** Ce qu'elle écrira, ou `null` : à corriger à la main dans Stock. */
  apres: string | null;
  correction: Correction | null;
}

const denreeDuResolu = (catalogue: Catalogue, r: Resolu): Denree =>
  r.nouveau ? { id: r.ingredient, nom: r.nom, contenu: null, mot: null } : denreeDe(catalogue, r.ingredient);

export interface LigneDArticle {
  nom: string;
  /** « 6 œufs », comme la phrase le disait. */
  dit: string;
  /** « 1 boîte » : ce qui s'écrira, quand ce n'est pas ce qui a été dit. */
  compte: string | null;
  nouveau: boolean;
  aLister: ArticleResolu;
  auStock: LigneEntree;
}

/** Les articles d'une carte. `pour` : la liste compte des paquets, le stock
 *  garde les grammes et les pièces. */
export function lignesDArticles(
  catalogue: Catalogue,
  articles: readonly { a: ArticlePropose; r: Resolu }[],
  pour: "liste" | "stock",
): LigneDArticle[] {
  return articles.map(({ a, r }) => {
    const d = denreeDuResolu(catalogue, r);
    const m = a.quantite ? mesurerCeQuiEstDit(d, a.quantite, a.unite) : null;
    const unites = paquetsALister(d, m);
    const auStock = ligneDAchat(d, m);
    const q = auStock.parUnite;
    const ecrit = correctionDite(
      d,
      pour === "stock" && q
        ? { sorte: "reste", reste: { amount: q.amount * auStock.unites, unit: q.unit } }
        : { sorte: "unites", n: pour === "stock" ? auStock.unites : unites },
    );
    const dit = quantiteDite(a);
    return {
      nom: a.nom,
      dit,
      // Rien de dit sur la liste : une ligne, comme « + Ajouter ». Au stock, on
      // annonce toujours combien il en rentre.
      compte: dit === ecrit || (!dit && (pour === "liste" || ecrit === "1")) ? null : ecrit,
      nouveau: r.nouveau,
      aLister: { ingredient: r.ingredient, nom: r.nom, unites },
      auStock: { ...auStock, ...(r.variete ? { variete: r.variete } : {}) },
    };
  });
}

/* ═══════════════════════════════════════════════════ il en reste tant */

const correctionDite = (d: Denree, c: Correction): string => {
  if (c.sorte === "unites") return d.mot ? enPaquets([lotDe(d, c.n)], d.mot) : String(c.n);
  const { amount, unit } = c.reste;
  if (unit === "pièce") return `${fmt(amount)} ${accorder(d.piece?.mot ?? d.nom, amount)}`;
  const gros = unit === "ml" ? "L" : "kg";
  return amount >= 1000 ? `${fmt(amount / 1000)} ${gros}` : `${fmt(amount)} ${unit}`;
};

const lotDe = (d: Denree, unites: number) => ({
  ingredient: d.id, zone: "", unites, parUnite: null, etat: "sec" as const, entame: null, court: false,
});

export function planDuStock(
  catalogue: Catalogue,
  rejeu: Rejeu,
  constats: readonly { a: ArticlePropose & { quantite: number }; r: Resolu }[],
): LigneDeConstat[] {
  return constats.map(({ a, r }) => {
    const d = denreeDuResolu(catalogue, r);
    const correction = correctionDe(d, mesurerCeQuiEstDit(d, a.quantite, a.unite));
    const la = rejeu.parIngredient.get(r.ingredient)?.lots ?? [];
    // UNE SEULE SORTE AU PLACARD : c'est d'elle qu'on parle. Plusieurs, et rien
    // de dit : « il reste deux paquets de pâtes » les compte ensemble.
    const presentes = new Set(la.map(varieteDe));
    const variete = r.variete ?? (presentes.size === 1 ? [...presentes][0] : undefined);
    const ici = variete === undefined ? la : la.filter((l) => varieteDe(l) === variete);
    return {
      ingredient: r.ingredient,
      variete,
      nom: nomEtSorte(d.nom, variete ?? ""),
      nouveau: r.nouveau,
      dit: quantiteDite(a),
      avant: ici.length ? enPaquets(ici, d.mot, d.piece?.mot ?? d.nom) : "rien",
      apres: correction && correctionDite(d, correction),
      correction,
    };
  });
}

/* ═══════════════════════════════════════════════════════════ plus de */

/** « Plus de carottes » : ce qui sort du stock, et ce qui ne le peut pas.
 *  Un produit inconnu, ou connu mais absent du stock, se dit sur la carte —
 *  l'écrire à zéro inventerait un changement. */
export function planDuPlusDe(
  rejeu: Rejeu,
  resolus: readonly Resolu[],
): { retires: string[]; inconnus: string[]; absents: string[] } {
  const retires = new Set<string>();
  const inconnus: string[] = [];
  const absents: string[] = [];
  for (const r of resolus) {
    if (r.nouveau) inconnus.push(r.nom);
    else if (rejeu.parIngredient.get(r.ingredient)?.lots.length) retires.add(r.ingredient);
    else absents.push(r.nom);
  }
  return { retires: [...retires], inconnus, absents };
}

/* ═══════════════════════════════════════════════════════════ le menu */

export interface LigneDeMenu {
  /** Ce que « Mettre au menu » écrira : pour un plat prêt, `recette` est le plat
   *  de l'app qui prend le lot (`pret` garde la ref, pour revérifier au doigt). */
  cas: CaseProposee;
  quand: string;
  /** « Lasagnes, 4 parts », « lasagnes, la boîte du congélo », « rien de
   *  prévu », « personne à la maison ». */
  quoi: string;
  /** Le plat qui était là, s'il s'en va. */
  remplace: string | null;
  /** Pourquoi la case ne s'écrira pas. */
  refus: string | null;
}

/** Où dort le plat prêt, comme on le dirait à table. */
const OU_DU_PRET: Partial<Record<string, string>> = { congelo: "la boîte du congélo", frigo: "le reste du frigo" };

/**
 * Le lot que Claude a lu dans l'instantané, retrouvé dans le stock d'AUJOURD'HUI
 * (même règle que `lotsFinis` : la ref ET le nom). Mangé ou fini depuis, il n'y
 * est plus.
 */
const lotDuPret = (jeu: Jeu, ref: string, nom: string | undefined): Jeu["stock"][number] | undefined =>
  jeu.stock.find((l) => l.ref != null && refDuLot(l.ref) === ref && (nom === undefined || nomDuType(l.type) === nom));

/**
 * Le plat de l'app qui mange ce lot à ce repas : celui qui le prend
 * expressément et demande le moins d'achats (`platQuiPrend`, la règle de la
 * carte du soir), sinon « Reste réchauffé » — au midi comme au soir.
 */
function platDuPret(jeu: Jeu, rejeu: Rejeu, lot: Jeu["stock"][number], repas: "dejeuner" | "diner", aujourdhui: string): Plat | null {
  const { catalogue } = jeu;
  const ici = ceQuiEstIci(catalogue, jeu.gardeManger, rejeu, aujourdhui);
  const dedie = platQuiPrend(catalogue, lot.type, repas, ici, suffitAuStock(catalogue, rejeu));
  if (dedie) return dedie;
  // « Reste réchauffé » ne finit qu'un plat entier : une base (sauce, lentilles
  // cuites) n'est pas un repas qu'on réchauffe.
  const reste = jeu.plats[RESTE_DE_LA_VEILLE];
  return reste && finitUnReste(reste) && lot.kind === "reste-plat" ? reste : null;
}

export function planDuMenu(
  jeu: Jeu,
  cuisines: ReadonlySet<string>,
  repas: readonly CaseProposee[],
  aujourdhui: string,
  rejeu: Rejeu,
): LigneDeMenu[] {
  return repas.map((cas) => {
    const i = indexDuCreneau(jeu, cas.jour, cas.repas);
    const avant = i >= 0 ? (jeu.choix[i] ?? null) : null;
    const pose = cas.geste === "poser";
    const lot = pose && cas.pret ? lotDuPret(jeu, cas.pret, cas.plat) : undefined;
    const preneur = lot ? platDuPret(jeu, rejeu, lot, cas.repas, aujourdhui) : null;
    const plat = pose && cas.pret ? (preneur ?? undefined) : cas.recette ? jeu.plats[cas.recette] : undefined;
    const nouveau = pose ? (plat?.id ?? null) : cas.geste === "dehors" ? SAUTE : null;
    // Un reste pour un autre : le même « Reste réchauffé », pas le même repas.
    const autreReste = !!lot && nouveau === RESTE_DE_LA_VEILLE && lotVise(jeu, i, avant)?.ref !== lot.ref;
    const quoi =
      cas.geste === "retirer"
        ? "rien de prévu"
        : cas.geste === "dehors"
          ? "personne à la maison"
          : cas.pret
            ? `${cas.plat ?? cas.pret}${lot && OU_DU_PRET[lot.location] ? `, ${OU_DU_PRET[lot.location]}` : ""}`
            : `${plat?.titre ?? cas.plat ?? cas.recette}${cas.parts ? `, ${cas.parts} parts` : ""}`;
    const refus =
      i < 0
        ? "hors de la semaine"
        : cuisines.has(cleCreneau(cas.jour, cas.repas))
          ? "déjà cuisiné"
          : pose && cas.pret
            ? !lot
              ? "ce plat n'est plus au stock (mangé ou fini depuis)"
              : !preneur
                ? "aucun plat de l'app ne le prend"
                : null
            : pose && (!plat || !faitUnRepas(plat))
              ? "recette inconnue ici"
              : null;
    return {
      cas: !refus && pose && cas.pret && plat ? { ...cas, recette: plat.id } : cas,
      quand: caseDite(cas.jour, cas.repas, aujourdhui),
      quoi,
      remplace: !refus && joue(avant) && (avant !== nouveau || autreReste) ? titrePose(jeu, i) : null,
      refus,
    };
  });
}

/** « Pas ce midi » : ce qui s'en va avec, ou pourquoi rien ne s'écrit. */
export function planDuMidiSaute(jeu: Jeu, cuisines: ReadonlySet<string>, jour: string): { deja: boolean; remplace: string | null } {
  const i = indexDuCreneau(jeu, jour, "dejeuner");
  return {
    deja: cuisines.has(cleCreneau(jour, "dejeuner")),
    remplace: titrePose(jeu, i),
  };
}

/* ═══════════════════════════════════════════════════════ un reste fini */

/** Les lots visés, retrouvés dans la base d'aujourd'hui. La ref vient d'un
 *  instantané : un lot qui a changé de contenu entre-temps n'est plus le même. */
export function lotsFinis(
  stock: readonly LotStock[],
  restes: readonly { ref: string; nom: string }[],
): { nom: string; id: number | null }[] {
  return restes.map(({ ref, nom }) => {
    const lot = stock.find((l) => l.id != null && refDuLot(l.id) === ref && nomDuType(l.type) === nom);
    return { nom, id: lot?.id ?? null };
  });
}

/* ═════════════════════════════════════════════════════════ une cuisson */

/** Où va le reste. `propose` : ce que la sortie de la recette aurait dit. */
export type OuVaLeReste = "propose" | "frigo" | "congelo" | "rien";

export interface PlanDeCuisson {
  plat: Plat;
  jour: string;
  repas: Repas;
  parts: number;
  /** Le même plat est déjà noté ce jour-là : rien à écrire. */
  deja: boolean;
  /** La cuisson ne prend pas la place d'un repas (goûter, repas déjà pris). */
  horsCreneau: boolean;
  /** Le plat prévu à ce repas, qui y reste. */
  resteAuMenu: string | null;
  /** Les remplacements que la recette connaît, par ligne. */
  remplacements: Record<string, string>;
  /** Ceux qu'elle ne connaît pas : dits, pas décomptés. */
  ignores: string[];
  lots: LotSortie[];
  restes: Reste[];
  /** Ce qu'on passera au journal. */
  pour: (ou: OuVaLeReste) => Cuisson;
}

/** L'heure où « on a fait une omelette » cesse de parler du midi. */
const FIN_DU_MIDI = 15;

const memeNom = (a: string, b: string): boolean => motsDe(a).join(" ") === motsDe(b).join(" ");

function lireRemplacements(
  catalogue: Catalogue,
  plat: Plat,
  dits: readonly { de: string; par: string }[],
): Pick<PlanDeCuisson, "remplacements" | "ignores"> {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const est = (dit: string, id: string, nom: string): boolean =>
    alias(dit) === alias(id) || memeNom(dit, nom) || memeNom(dit, nomCourt(nom)) || memeNom(dit, nomLisible(catalogue, alias(id)));
  const remplacements: Record<string, string> = {};
  const ignores: string[] = [];
  for (const r of dits) {
    const lignes = plat.ingredients.filter((i) => est(r.de, i.id, i.nom));
    const trouve = lignes.flatMap((i) => {
      const x = (i.remplacants ?? []).find((x) => est(r.par, x.id, x.nom));
      return x ? [{ ref: i.ref, id: x.id }] : [];
    })[0];
    if (trouve) remplacements[trouve.ref] = trouve.id;
    else ignores.push(`${r.par} au lieu de ${r.de}`);
  }
  return { remplacements, ignores };
}

/* ════════════════════════════════════ un repas dit, hors catalogue */

/** Le repas qu'une cuisson hors catalogue occupe — la règle de `planDeCuisson`. */
export interface RepasHorsCatalogue {
  jour: string;
  repas: Repas;
  parts: number;
  /** Le créneau est déjà fait (cuisson ou repas sans recette) : rien ne s'écrit. */
  deja: boolean;
}

export function repasHorsCatalogue(
  p: Extract<Proposition, { type: "cuisson" }>,
  { catalogue, evts, maintenant }: { catalogue: Catalogue; evts: readonly Evenement[]; maintenant: Date },
): RepasHorsCatalogue {
  const aujourdhui = jourISO(maintenant);
  // On n'a pas cuisiné demain : un jour à venir est un jour mal lu.
  const jour = p.jour > aujourdhui ? aujourdhui : p.jour;
  const repas: Repas = p.repas ?? (jour === aujourdhui && new Date(p.creeeLe).getHours() < FIN_DU_MIDI ? "dejeuner" : "diner");
  const deja = evts.some(
    (e) =>
      (e.sorte === "cuisine" && !e.routine && !e.horsCreneau && e.jour === jour && e.repas === repas) ||
      (e.sorte === "sansRecette" && e.jour === jour && e.repas === repas),
  );
  return { jour, repas, parts: p.parts ?? catalogue.foyer.parts, deja };
}

/** Une denrée au stock, avec les noms sous lesquels on la cherche. */
export interface DenreeDuStock {
  id: string;
  nom: string;
  /** Son nom, puis chaque sorte (« pâtes spaghetti ») : « spaghetti » la trouve. */
  cherche: string[];
}

/** Ce qui est là, au stock, pour dire ce qui a servi. */
export function denreesDuStock(catalogue: Catalogue, evts: readonly Evenement[], rejeu: Rejeu, aujourdhui: string): DenreeDuStock[] {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const ids = new Set<string>();
  for (const e of rejeu.parIngredient.values()) if (estLa(catalogue, e, aujourdhui)) ids.add(alias(e.ingredient));
  return [...ids]
    .map((id) => {
      const nom = nomLisible(catalogue, id);
      return { id, nom, cherche: [nom, ...sortesDe(catalogue, evts, id).map((v) => `${nom} ${v}`)] };
    })
    .sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Les denrées du stock qui répondent à un mot du plat dit, par la recherche du stock. */
export function denreesDuPlatDit(stock: readonly DenreeDuStock[], plat: string): DenreeDuStock[] {
  const mots = motsDe(plat);
  return stock.filter((d) => mots.some((m) => correspond(d.cherche, m)));
}

/** « thon en boîte », « épinards surgelés » : le nom qu'on dit à table, sans ce qui le garde. */
const sansGarde = (nom: string): string =>
  nomCourt(nom).replace(/ (en (boîte|bocal|conserve)|(surgel|congel)[ée]e?s?)$/i, "");

/** Une denrée dite, retrouvée au stock. Sans `dose`, la prise d'office. */
export interface DenreeTrouvee extends DenreeDuStock {
  dose?: Dose;
}

export interface DenreesDites {
  /** Une seule denrée du stock porte ce nom : cochée. */
  trouvees: DenreeTrouvee[];
  /** Le mot en désigne plusieurs, ou de loin (« haricots ») : proposées, jamais cochées. */
  aPreciser: { dit: string; denrees: DenreeTrouvee[] }[];
  /** Pas au stock : dites sur la carte, jamais décomptées. */
  absentes: string[];
}

/**
 * Les denrées que le foyer a nommées (`avec`), rapprochées du stock, avec la
 * quantité dite.
 *
 * LE NOM ENTIER, OU RIEN DE COCHÉ. Id (alias compris), nom, ou une sorte
 * (« pâtes spaghetti »), avec ou sans ce qui le garde : « thon » est le thon en
 * boîte. « Riz cuit » ou « reste de riz » ne sont pas le paquet de riz.
 */
export function denreesDites(
  catalogue: Catalogue,
  stock: readonly DenreeDuStock[],
  avec: readonly DenreeDite[],
  rejeu: Rejeu,
): DenreesDites {
  const alias = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const est = (dit: string, d: DenreeDuStock): boolean =>
    alias(dit) === d.id || d.cherche.some((c) => memeNom(dit, c) || memeNom(dit, c.replace(d.nom, sansGarde(d.nom))));
  // De loin : la recherche du stock (« spaghetti », « haricots »). Mais un mot qui
  // est lui-même une denrée n'appelle que ses formes : « jambon » le jambon cru,
  // « poulet » ses filets ; jamais « pomme » les pommes de terre, ni « lait » le
  // lait de coco.
  let connues: ReadonlySet<string> | null = null;
  const deLoin = (dit: string): DenreeDuStock[] => {
    const mots = motsDe(dit);
    if (!mots.length) return [];
    connues ??= new Set(ingredientsConnus(catalogue).map((c) => motsDe(c.nom).join(" ")));
    if (!connues.has(mots.join(" "))) return stock.filter((d) => correspond(d.cherche, dit));
    return stock.filter((d) => {
      const nom = sansAccents(d.nom).replace(/^(filet|pave)s de /, "");
      return mots.every((m, i) => motsDe(nom)[i] === m) && !/ (de|d|du|des|a|au|aux) /.test(nom);
    });
  };
  const avecDose = (d: DenreeDuStock, { quantite, unite }: DenreeDite): DenreeTrouvee => {
    if (!quantite) return d;
    const lots = [...rejeu.parIngredient.values()].filter((e) => alias(e.ingredient) === d.id).flatMap((e) => e.lots);
    const { ingredient: _, ...office } = prisesDuRepas(catalogue, { denrees: [d] }, rejeu)[0]!;
    const dose = doseDite(denreeDe(catalogue, d.id), lots, quantite, unite, Object.keys(office).length > 0);
    return dose ? { ...d, dose } : d;
  };

  const trouvees = new Map<string, { d: DenreeDuStock; dit: DenreeDite }>();
  const aPreciser: DenreesDites["aPreciser"] = [];
  const absentes: string[] = [];
  for (const a of avec) {
    const lues = lecturesDe(a).map((dit) => ({ dit, exactes: stock.filter((d) => est(dit.nom, d)) }));
    const lue = lues.find((l) => l.exactes.length);
    if (lue?.exactes.length === 1) {
      const d = lue.exactes[0]!;
      const deja = trouvees.get(d.id)?.dit;
      // « Une boîte de thon au naturel, une à l'huile » : deux boîtes de la même denrée.
      const ensemble = deja?.quantite && lue.dit.quantite && memeNom(deja.unite ?? "", lue.dit.unite ?? "");
      if (ensemble) trouvees.set(d.id, { d, dit: { ...deja, quantite: deja.quantite! + lue.dit.quantite! } });
      else if (!deja?.quantite) trouvees.set(d.id, { d, dit: lue.dit });
      continue;
    }
    const choix = lue ? { dit: lue.dit, denrees: lue.exactes } : lues.map(({ dit }) => ({ dit, denrees: deLoin(dit.nom) })).find((l) => l.denrees.length);
    if (choix) aPreciser.push({ dit: lues[0]!.dit.nom, denrees: choix.denrees.map((d) => avecDose(d, choix.dit)) });
    else absentes.push(lues[0]!.dit.nom);
  }
  return { trouvees: [...trouvees.values()].map(({ d, dit }) => avecDose(d, dit)), aPreciser, absentes };
}

/** Ce que la frappe trouve au stock. */
export const chercherAuStock = (stock: readonly DenreeDuStock[], q: string): DenreeDuStock[] =>
  motsDe(q).length ? stock.filter((d) => correspond(d.cherche, q)) : [];

/** « œufs × 2 », « riz · 200 g » : la quantité retenue ; le nom seul, sans elle. */
export const nomEtDose = (nom: string, dose?: Dose): string => {
  const n = dose?.pieces ?? dose?.unites;
  if (n != null) return `${nom} × ${fmt(n)}`;
  return dose?.grammes != null ? `${nom} · ${contenuDit({ amount: Math.round(dose.grammes), unit: dose.ml ? "ml" : "g" })}` : nom;
};

/** « 1 pâtes, 1 pesto » : ce qui est sorti, d'après les prises écrites. */
export function phraseDesPrises(prises: readonly PriseSansRecette[], nom: (id: string) => string): string {
  if (!prises.length) return "rien du stock";
  return prises
    .map((x) => (x.pieces != null || x.unites != null || x.ml ? nomEtDose(nom(x.ingredient), x) : x.grammes != null ? `${Math.round(x.grammes)} g de ${nom(x.ingredient)}` : x.tout ? `tout ${nom(x.ingredient)}` : x.entame ? `${nom(x.ingredient)} entamé` : `1 ${nom(x.ingredient)}`))
    .join(", ");
}

export function planDeCuisson(
  p: Extract<Proposition, { type: "cuisson" }>,
  {
    jeu,
    calc,
    evts,
    rejeu,
    maintenant,
  }: { jeu: Jeu; calc: Calcul; evts: readonly Evenement[]; rejeu: Rejeu; maintenant: Date },
): PlanDeCuisson | null {
  const { catalogue } = jeu;
  const plat = p.recette ? jeu.plats[p.recette] : undefined;
  if (!plat) return null;
  const aujourdhui = jourISO(maintenant);
  // On n'a pas cuisiné demain : un jour à venir est un jour mal lu.
  const jour = p.jour > aujourdhui ? aujourdhui : p.jour;
  const duJour = cuissonsDe(evts).filter((e) => e.jour === jour);

  const porteur = jeu.creneaux.findIndex(
    (c, i) => jeu.choix[i] === plat.id && repasPrincipal(c.repas) && cleDuCreneau(jeu, i) === cleCreneau(jour, c.repas),
  );
  const heure = new Date(p.creeeLe).getHours();
  const repas: Repas =
    p.repas ??
    (porteur >= 0 ? (jeu.creneaux[porteur]!.repas as Repas) : jour === aujourdhui && heure < FIN_DU_MIDI ? "dejeuner" : "diner");
  const i = indexDuCreneau(jeu, jour, repas);
  const prevu = i >= 0 ? (jeu.choix[i] ?? null) : null;
  const surSonCreneau = prevu === plat.id;
  const pris = duJour.some((e) => e.repas === repas && !e.horsCreneau);
  const autrePrevu = joue(prevu) && !surSonCreneau && prevu !== RESTE_DE_LA_VEILLE;
  const horsCreneau = !repasPrincipal(repas) || pris || autrePrevu;

  // LES PARTS DITES SONT CELLES DE LA TABLE : le midi que le créneau mettait de
  // côté était un calcul sur d'autres parts, il ne s'y ajoute pas.
  const parts = p.parts ?? (surSonCreneau ? jeu.parts[i] : undefined) ?? catalogue.foyer.parts;
  const midi = !p.parts && surSonCreneau ? (jeu.midi?.[i] ?? 0) : 0;
  const pSoir = platDuSoir(plat, midi);
  const f = !p.parts && surSonCreneau ? calc.facteurs[i] || facteurAffiche(plat, parts) : facteurAffiche(plat, parts);
  const reserve = sacsEnReserve(rejeu, catalogue);
  const v = vueDeLaSortie(
    pSoir,
    parts - midi,
    f,
    catalogue.foyer,
    lotsEnBoites(catalogue, jeu.stock, maintenant),
    estUneFournee(catalogue, plat),
    reserve == null ? new Map() : new Map([[SACS, reserve]]),
  );
  const restes = restesDeLaSortie(pSoir, v.lots);
  const { remplacements, ignores } = lireRemplacements(catalogue, plat, p.remplacements ?? []);

  const pour = (ou: OuVaLeReste): Cuisson => {
    // Dit de loin, c'est le même repas : ses lignes faites maison prennent leur boîte.
    const maison = surSonCreneau ? prisesMaison(jeu, i, plat) : null;
    const commun = { jour, repas, plat: pSoir, parts, midi, horsCreneau, remplacements, maison,
      // T235 — la taille réglée sur la fiche, quand Claude n'a pas dit la sienne.
      ...(!p.parts && surSonCreneau && jeu.aCuisiner?.[i]?.plat === plat.id ? { cuisinees: jeu.aCuisiner[i]!.parts } : {}),
      foyer: catalogue.foyer };
    if (v.rien) return { ...commun, rangement: null };
    if (ou === "propose")
      return {
        ...commun,
        sortie: "suivie",
        rangement: v.lots.map((l) => ({ emit: l.emit, location: l.location, band: l.band, qty: l.qty })),
      };
    const ici = ou === "rien" ? null : ou;
    return { ...commun, sortie: "autre", ...rangementDesReponses(pSoir, restes, new Map(restes.map((r) => [r.emit, ici]))) };
  };

  return {
    plat,
    jour,
    repas,
    parts,
    deja: duJour.some((e) => e.plat === plat.id && (e.repas === repas || !p.repas)),
    horsCreneau,
    resteAuMenu: autrePrevu && !pris ? (jeu.plats[prevu]?.titre ?? null) : null,
    remplacements,
    ignores,
    lots: v.lots,
    restes,
    pour,
  };
}

/** « Le reste : 800 g au frigo. », selon le choix du doigt. */
export function phraseDesRestes(plan: PlanDeCuisson, ou: OuVaLeReste): string {
  if (ou === "rien") return "Rien de gardé.";
  const vers = (e: Porte): string => (e === "placard" ? "à l’air libre" : OU[e]);
  const plusieurs = plan.restes.length > 1;
  const nomDe = (emit: number): string => (plusieurs ? `${plan.restes.find((r) => r.emit === emit)!.nom}, ` : "");
  const lignes =
    ou === "propose"
      ? plan.lots.map((l) => `${nomDe(l.emit)}${quantiteDuLot(l)} ${vers(l.location)}`)
      : plan.restes.map((r) => `${nomDe(r.emit)}${quantiteDuReste(r)} ${vers(ou)}`);
  return `${plusieurs ? "Les restes" : "Le reste"} : ${lignes.join(" ; ")}.`;
}
