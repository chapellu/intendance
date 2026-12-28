// La liste de courses, telle qu'elle se lit dans un rayon.
//
// LA LISTE N'EST PAS STOCKÉE, ELLE EST CALCULÉE. Ce qui se stocke, c'est
// l'ÉTAT d'un article — coché, rentré — parce que ça, aucun calcul ne peut le
// retrouver. La conséquence, qu'il vaut mieux dire tout de suite : changer la
// semaine change la liste, et un état peut se retrouver orphelin. On les compte
// plutôt que de les cacher (voir `orphelins`).
//
// Port de `apps/proto-shell/comptoir.js` (`ecranCourses`).

import type { EtatCourse } from "../db";
import { cleArticle, cleDeLArticle } from "../db";
import { cleDeLaLigne, type LigneAAcheter } from "../model/aAcheter";
import { boitesAAcheter, ecrireQuantite, type LignePanier, type PiecesDAchat, type UniteChoisie } from "../model/calcul";
import { pluriel } from "../model/paquet";
import { enAchats, enUnitesDAchat, piecesDAchat, UNITE_PLANCHER, unitesDAchat, type LignePlancher } from "../model/plancherGardeManger";
import { panierCarrefour, texteCarrefour } from "../model/panierCarrefour";
import type { References } from "../model/references";
import { estRetire, type Retrait } from "../model/retires";
import { parRayon } from "../model/scoring";
import type { Catalogue, Provenance } from "../model/types";
import { fmt } from "../ui/format";
import { contenuDit, nomEtSorte } from "./stock.vue";

export type Mode = "magasin" | "maison";

export interface Article {
  cle: string;
  ligne: LignePanier;
  coche: boolean;
  rentre: boolean;
  /**
   * Ce que le plancher dit de cet ingrédient, quand il en dit quelque chose.
   *
   * DEUX SOURCES, UNE SEULE LIGNE. Un ingrédient peut être réclamé par la
   * semaine ET être sous son plancher ; l'écrire deux fois ferait acheter deux
   * fois, ce qu'une liste de courses n'a pas le droit de faire. La demande de la
   * semaine porte la ligne, le plancher l'ANNOTE — et quand la semaine ne
   * demande rien, le plancher fait la ligne à lui tout seul, ce qui est
   * exactement le propos de T41 : le canal ne vient pas du plan.
   */
  plancher: LignePlancher | null;
  /**
   * T215 — la ligne voulue à la main, quand il y en a une. Même règle que le
   * plancher : la semaine porte la ligne et la main l'annote ; sans semaine,
   * elle se fond dans la ligne du plancher (la plus grande des deux quantités)
   * ou fait la ligne à elle seule.
   */
  aLaMain: LigneAAcheter | null;
  /**
   * T233 — le fond la demande et l'app n'en sait rien : ni lot, ni œil récent.
   * Ce n'est pas un manque, c'est une question ; la liste la range à part.
   */
  aVerifier?: boolean;
  /** T225 — toutes, quand la semaine porte la ligne et que plusieurs sortes
   *  sont voulues : elle les annonce, sans en faire d'autres lignes. */
  mains?: readonly LigneAAcheter[];
}

export interface Rayon {
  nom: string;
  articles: Article[];
}

export interface VueCourses {
  rayons: Rayon[];
  /** T237 — retirés d'un doigt : hors des rayons et des comptes, à remettre. */
  retires: Article[];
  /** Tous les articles de la liste, à plat — pour compter. */
  articles: Article[];
  /** Cochés, donc dans le caddie. */
  coches: number;
  /** Rentrés, donc rangés. */
  rentres: number;
  /** Des états qui ne correspondent plus à aucun article de la liste : la
   *  semaine a changé sous eux. */
  orphelins: number;
  /**
   * La semaine PLUS les planchers, prêt pour `rentrer`.
   *
   * `calc.panier` ne suffit plus : c'est lui qui porte la quantité au moment de
   * rentrer un article au stock (T27), et une ligne de plancher n'y est pas.
   * Sans cette carte, cocher « 2 boîtes de maïs » puis les rentrer ne mettrait
   * rien dans le placard — la boucle serait coupée exactement là où T27 l'avait
   * refermée.
   */
  panier: Map<string, LignePanier>;
  /** Combien de lignes n'existent QUE par leur plancher. Le chiffre de la
   *  promesse de T41 : la liste vit sans plan. */
  parPlancher: number;
}

/**
 * Les lignes à la main que la liste montre : celles qui restent à acheter,
 * plus celles rangées AUJOURD'HUI depuis la liste.
 *
 * SANS LES SECONDES, « DÉJÀ RANGÉS » MENTIRAIT. Ranger une ligne voulue à la
 * main la satisfait — l'entrée au stock est là —, donc le calcul la sort de la
 * liste, et le rangement trop vite fait n'aurait plus d'endroit où se défaire.
 * L'état « rentré » de sa clé, posé depuis l'ajout et depuis ce matin, la garde
 * à l'écran avec les autres rangés.
 */
export function aLaMainVisibles(
  toutes: readonly LigneAAcheter[],
  ouvertes: readonly LigneAAcheter[],
  etats: ReadonlyMap<string, EtatCourse>,
  depuis = 0,
  aliases: Readonly<Record<string, string>> = {},
): LigneAAcheter[] {
  const ouv = new Set(ouvertes.map(cleDeLaLigne));
  return toutes.filter((l) => {
    if (ouv.has(cleDeLaLigne(l))) return true;
    const e = etats.get(cleArticle(aliases[l.ingredient] ?? l.ingredient, UNITE_PLANCHER, l.variete));
    return !!e?.rentre && e.maj >= l.ajouteLe && e.maj >= depuis;
  });
}

/**
 * La liste, telle qu'elle se lit dans un rayon.
 *
 * DEUX SOURCES QUI SE FONDENT AVANT LE TRI, JAMAIS DEUX SECTIONS. Un rayon se
 * traverse une fois ; deux listes obligeraient à revenir sur ses pas devant les
 * conserves. C'est aussi ce que dit T41 en toutes lettres — « ce qui est sous
 * son plancher EST la liste Carrefour », pas un appendice de la liste.
 */
export function vueDesCourses(
  catalogue: Catalogue,
  panier: Map<string, LignePanier>,
  etats: Map<string, EtatCourse>,
  planchers: readonly LignePlancher[] = [],
  /**
   * T134 — le début du jour, en ms. Une ligne née du SEUL plancher dont l'état
   * (coché, rentré) date d'avant n'en a plus : elle est revenue parce que la
   * cuisine a remangé ce qu'on avait rentré. Sans ça, les carottes rentrées
   * samedi restaient « déjà rentré » pour toujours — la clé `id|unité` ne
   * change jamais — et le fond ne se rachetait plus. Les lignes de la semaine
   * gardent leur état : elles ont leur propre « vider ».
   */
  depuis = 0,
  /** T215 — les lignes voulues à la main, déjà filtrées (`aLaMainVisibles`). */
  aLaMain: readonly LigneAAcheter[] = [],
  /** T233 — ce que la semaine demande et que le stock couvre (`Calcul.couverts`). */
  dejaCouverts: ReadonlyMap<string, LignePanier> = new Map(),
  /** T237 — les articles retirés de la liste, par ingrédient (`lireRetraits`). */
  retraits: ReadonlyMap<string, Retrait> = new Map(),
): VueCourses {
  const parIngredient = new Map(planchers.map((p) => [p.ingredient, p]));
  const dejaDemandes = new Set([...panier.values()].map((l) => l.id));
  // LES ALIAS, COMME LA SEMAINE ET LES PLANCHERS : leurs ids sont déjà ceux
  // d'achat, une ligne à la main doit l'être aussi pour se fondre avec eux.
  // La ligne d'origine reste attachée à l'article — c'est sa clé en base.
  const canon = (id: string): string => catalogue.rayons.aliases[id] ?? id;
  const mainsDe = new Map<string, LigneAAcheter[]>();
  for (const l of aLaMain) mainsDe.set(canon(l.ingredient), [...(mainsDe.get(canon(l.ingredient)) ?? []), l]);

  // Les planchers que la semaine ne réclame pas deviennent des lignes à part
  // entière. Ceux qu'elle réclame déjà n'en font pas une de plus : ils
  // annoteront la ligne existante, plus bas.
  const complet = new Map(panier);
  const achats = unitesDAchat(catalogue);
  const pieces = (id: string): Pick<LignePanier, "pieces"> => {
    const x = piecesDAchat(catalogue, id, achats.get(id));
    return x ? { pieces: x } : {};
  };
  // T225 — une ligne de la semaine rentre aussi en tranches, et prend la sorte
  // voulue à la main quand il n'y en a qu'une.
  for (const [cle, l] of complet) {
    const voulues = [...new Set((mainsDe.get(l.id) ?? []).map((m) => m.variete ?? ""))];
    const variete = voulues.length === 1 ? voulues[0]! : "";
    complet.set(cle, { ...l, ...pieces(l.id), ...(variete ? { variete, nom: nomEtSorte(l.nom, variete) } : {}) });
  }
  // UNE SORTE VOULUE RÉPOND AU PLANCHER (T225) : « il manque 2 pâtes » et
  // « prends 2 spaghetti » font deux paquets, pas quatre. Ce que les sortes ne
  // couvrent pas reste une ligne sans sorte.
  const couverts = new Set<string>();
  for (const p of planchers) {
    if (dejaDemandes.has(p.ingredient)) continue;
    const achat = achats.get(p.ingredient);
    const dites = (mainsDe.get(p.ingredient) ?? []).filter((m) => m.variete);
    const reste = p.manque - dites.reduce((n, m) => n + enAchats(catalogue, p.ingredient, achat, m), 0);
    if (dites.length && reste < 0.05) {
      couverts.add(p.ingredient);
      continue;
    }
    complet.set(`${p.ingredient}|${UNITE_PLANCHER}`, {
      id: p.ingredient,
      nom: p.nom,
      qty: dites.length ? Math.ceil(reste - 0.05) : p.manque,
      unit: UNITE_PLANCHER,
      ...(achat ? { achat } : {}),
      ...pieces(p.ingredient),
      // ZÉRO PLAT, ET C'EST L'INFORMATION. `n` compte les plats de la semaine
      // qui réclament la ligne ; pour un plancher il n'y en a aucun, et écrire
      // 1 pour faire joli dirait qu'un plat la demande.
      n: 0,
    });
  }
  // LA MAIN, APRÈS LE PLANCHER : quand les deux demandent le même ingrédient
  // hors semaine, c'est une seule ligne à la plus grande des deux quantités —
  // « il en manque 1 » et « prends-en 2 » font 2, pas 3.
  // T225 — et quand la main a choisi son unité, c'est dans la sienne qu'elle se
  // dit : seize pots voulus, un pack de quatre qui manque, seize pots.
  for (const m of aLaMain) {
    const id = canon(m.ingredient);
    if (dejaDemandes.has(id)) continue;
    const cle = cleArticle(id, UNITE_PLANCHER, m.variete);
    const deja = complet.get(cle);
    if (deja && m.mot === undefined && !deja.compte) {
      complet.set(cle, { ...deja, qty: Math.max(deja.qty, m.unites) });
      continue;
    }
    const compte: UniteChoisie | null = m.mot === undefined ? null : { mot: m.mot, parUnite: m.parUnite ?? null };
    const achat = achats.get(id);
    const manque = deja ? deja.qty / enAchats(catalogue, id, achat, { ...m, unites: 1 }) : 0;
    const qty = Math.max(m.unites, Math.ceil(manque - 0.05));
    complet.set(cle, {
      id,
      nom: nomEtSorte(m.nom, m.variete ?? ""),
      // Au poids, c'est le poids qui grandit, pas le nombre de sacs.
      qty: compte?.mot === "" ? 1 : qty,
      unit: UNITE_PLANCHER,
      ...(achat ? { achat } : {}),
      ...pieces(id),
      ...(m.variete ? { variete: m.variete } : {}),
      ...(compte
        ? {
            compte:
              compte.mot === "" && compte.parUnite
                ? { mot: "", parUnite: { ...compte.parUnite, amount: Math.round(compte.parUnite.amount * Math.max(m.unites, manque)) } }
                : compte,
          }
        : {}),
      n: 0,
    });
  }

  // T233 — CE QU'ON VIENT DE RANGER RESTE SOUS « DÉJÀ RANGÉS ». Rangé, l'article
  // est au stock, donc la semaine ne le demande plus : sans cette reprise il
  // s'effacerait sous le doigt, et un rangement trop vite fait n'aurait plus
  // d'endroit où se défaire.
  for (const [cle, l] of dejaCouverts)
    if (!complet.has(cle) && etats.get(cle)?.rentre) complet.set(cle, { ...l, ...pieces(l.id) });

  const vus = new Set<string>();
  const annotesMain = new Set<string>();
  const annotes = new Set<string>();
  const tous = parRayon(catalogue, complet).map(([nom, lignes]) => ({
    nom,
    articles: lignes.map((ligne) => {
      const cle = cleDeLArticle(ligne);
      vus.add(cle);
      const brut = etats.get(cle);
      const mains = annotesMain.has(cle)
        ? []
        : (mainsDe.get(ligne.id) ?? []).filter((x) => ligne.n > 0 || (x.variete ?? "") === (ligne.variete ?? ""));
      const m = mains[0] ?? null;
      // La semaine peut porter deux lignes d'un ingrédient (g et pièces) : la
      // première seule annonce la main.
      if (m) for (const l of lignes) if (l.id === ligne.id && l.n > 0) annotesMain.add(cleDeLArticle(l));
      // T215 — un état d'avant l'ajout à la main est celui d'une AUTRE
      // demande : remettre des pâtes sur la liste ne les met pas dans le sac.
      const horsSemaine = ligne.unit === UNITE_PLANCHER && ligne.n === 0;
      const seuil = Math.max(horsSemaine ? depuis : 0, horsSemaine && m ? m.ajouteLe : 0);
      const e = brut && brut.maj < seuil ? undefined : brut;
      // UNE SEULE ANNOTATION PAR INGRÉDIENT. `farine` peut paraître en `g` et en
      // `kg` sur la même semaine ; répéter « sous son plancher » sur chaque
      // ligne ferait croire à deux manques.
      // T225 — entre deux sortes, il va à la ligne sans sorte quand elle est là.
      const sien = ligne.n > 0 || !ligne.variete || couverts.has(ligne.id);
      const p = annotes.has(ligne.id) || !sien ? null : (parIngredient.get(ligne.id) ?? null);
      if (p) annotes.add(ligne.id);
      return { cle, ligne, coche: e?.coche ?? false, rentre: e?.rentre ?? false, plancher: p, aLaMain: m, ...(p && ligne.n === 0 && !m && aRegarder(p) ? { aVerifier: true } : {}), ...(mains.length > 1 ? { mains } : {}) };
    }),
  }));

  // Dans le sac ou rangé, il est acheté ; redemandé à la main, il est voulu.
  const retire = (a: Article): boolean =>
    !a.coche && !a.rentre && !a.aLaMain && estRetire(retraits.get(a.ligne.id), a.cle, a.ligne);
  const rayons = tous
    .map((r) => ({ ...r, articles: r.articles.filter((a) => !retire(a)) }))
    .filter((r) => r.articles.length > 0);

  const articles = rayons.flatMap((r) => r.articles);
  return {
    rayons,
    retires: tous.flatMap((r) => r.articles.filter(retire)),
    articles,
    coches: articles.filter((a) => a.coche).length,
    rentres: articles.filter((a) => a.rentre).length,
    orphelins: [...etats.values()].filter(
      (e) => !vus.has(e.cle) && (e.coche || e.rentre) && !(e.cle.endsWith(`|${UNITE_PLANCHER}`) && e.maj < depuis),
    ).length,
    panier: complet,
    parPlancher: articles.filter((a) => a.plancher && a.ligne.n === 0).length,
  };
}

/**
 * Pourquoi cette ligne est là, quand ce n'est pas la semaine qui la demande.
 *
 * « 0 PLAT » AURAIT ÉTÉ EXACT ET INCOMPRÉHENSIBLE. Le chiffre sous un article
 * répond à « pourquoi cette quantité » ; pour un plancher la réponse n'est pas
 * dans la semaine, elle est dans le placard — « il en reste 1, j'en veux 2 ».
 *
 * LA CONFIANCE VOYAGE JUSQU'AU RAYON, en mots de rayon : quand l'app n'a pas
 * regardé, elle ne prétend pas savoir ce qu'il reste (« il en reste 0 · jamais
 * vu » se contredisait) — elle dit d'aller voir.
 */
/** « 2026-10-13 » → « 13/10 » ; tout autre format passe tel quel. */
const court = (iso: string): string => {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(iso);
  return m ? `${m[2]}/${m[1]}` : iso;
};

/** T233 — l'app n'a aucun lot, et personne n'a regardé. Le frais de la semaine
 *  n'en est pas : passé sa vie, il est mangé, la question ne se pose guère. */
const aRegarder = (p: LignePlancher): boolean => p.confiance !== "sur" && p.a <= 0 && !p.hebdo;

/**
 * T193 — le reste se compte comme la quantité de la ligne : « il en reste 1 kg ».
 *
 * T233 — LE REPÈRE EST CELUI DE L'ACHAT. « Il en reste 0, vous en voulez 24 » à
 * côté de « 36 pots » montrait le seuil qui déclenche et cachait celui qu'on
 * vise. « Il en reste 4 pots sur 36 » et « 32 pots » se lisent ensemble. Et un
 * reste estimé se dit avec son chiffre : « acheté le 27/12, à vérifier » taisait
 * les trois paquets que l'app comptait.
 */
export function phraseDuPlancher(p: LignePlancher, plats: number, achat?: string, pieces?: PiecesDAchat): string {
  const bouts: string[] = [];
  if (plats > 0) bouts.push(plats > 1 ? `pour ${plats} plats` : "pour 1 plat");
  if (p.usage === "apero") bouts.push("pour l’apéro");
  else if (p.hebdo) bouts.push("pour la semaine");
  else if (p.fond) bouts.push("à toujours avoir");
  const dire = (n: number): string => (pieces?.aLaPiece ? enPieces(n, pieces) : achat ? enUnitesDAchat(n, achat) : fmt(n));
  if (p.a > 0) {
    const cible = p.sansPlancher ? null : (p.cible ?? p.niveau);
    // Le vrac garde son unité (« 500 g sur 1,5 kg »), le reste ne la répète pas.
    const sur = cible === null ? "" : ` sur ${/en vrac/.test(achat ?? "") ? dire(cible) : fmt(pieces?.aLaPiece ? cible * pieces.parAchat : cible)}`;
    bouts.push(`il en reste ${p.confiance === "sur" ? "" : "environ "}${dire(p.a)}${sur}`);
  } else if (p.confiance === "sur") bouts.push("il n’y en a plus");
  else if (p.rentreLe) bouts.push(`sans doute fini, acheté le ${court(p.rentreLe)}`);
  else bouts.push(p.vuLe ? `vu le ${court(p.vuLe)}` : "jamais compté");
  return bouts.join(" · ");
}

/**
 * Pourquoi cette ligne est là — la petite phrase sous le nom.
 *
 * T215 — LA MAIN SE DIT, ET QUI. « ajouté à la main » quand c'est le doigt,
 * « ajouté par Claude » quand c'est la boîte aux lettres (T214) : une ligne
 * dont personne ne se souvient d'avoir voulu doit pouvoir dire d'où elle vient.
 */
export function raisonDeLArticle(a: Pick<Article, "ligne" | "plancher" | "aLaMain" | "mains">): string {
  const bouts: string[] = [];
  if (a.plancher) bouts.push(phraseDuPlancher(a.plancher, a.ligne.n, a.ligne.achat, a.ligne.pieces));
  else if (a.ligne.n > 0) bouts.push(a.ligne.n > 1 ? `pour ${a.ligne.n} plats` : "pour 1 plat");
  if (a.aLaMain) {
    const qui = a.aLaMain.par ? `par ${a.aLaMain.par}` : "à la main";
    // Sur une ligne que la semaine porte, la quantité de la main ne se voit
    // pas dans celle de la ligne : on la dit.
    const dites = (a.mains ?? [a.aLaMain]).map((m) =>
      [m.mot === undefined ? String(m.unites) : enUnitesChoisies(m.unites, { mot: m.mot, parUnite: m.parUnite ?? null }), m.variete].filter(Boolean).join(" "),
    );
    const combien = a.ligne.n > 0 ? ` (${dites.join(", ")})` : "";
    bouts.push(a.ligne.n > 0 || a.plancher ? `aussi demandé ${qui}${combien}` : `ajouté ${qui}`);
  }
  return bouts.filter(Boolean).join(" · ");
}

/** « 24 pots » pour six packs de quatre — T225. */
const enPieces = (n: number, p: PiecesDAchat): string => {
  const k = Math.round(n * p.parAchat);
  return `${fmt(k)} ${pluriel(p.mot, k)}`;
};

/** « 16 pots », « 2 bocaux de 750 g », « 1,5 kg » — l'unité choisie à la main. */
export function enUnitesChoisies(n: number, c: UniteChoisie): string {
  if (c.mot === "") return c.parUnite ? contenuDit({ ...c.parUnite, amount: c.parUnite.amount * n }) : "au poids";
  // Le pot de seize et la tranche se comptent un par un : rien à dire de plus.
  const contenu = c.parUnite && !(c.parUnite.unit === "pièce" && c.parUnite.amount === 1) ? ` de ${contenuDit(c.parUnite)}` : "";
  return `${fmt(n)} ${pluriel(c.mot, n)}${contenu}`;
}

/** La quantité d'un article, dite comme elle se compte. Les unités d'achat
 *  s'accordent — « 2 unité » se lit comme un bug, et une liste de courses qui a
 *  l'air cassée ne se croit plus. Les autres unités ne s'accordent pas : on
 *  écrit « 500 g », jamais « 500 gs ».
 *
 *  T140 : une ligne qu'un plat prend en boîtes entières s'achète en boîtes —
 *  « 2 boîtes (570 g) » —, puisque c'est ce qui partira dans la casserole. */
export const quantiteDeLArticle = (l: LignePanier): string => {
  if (l.compte) return enUnitesChoisies(l.qty, l.compte);
  if (l.unit === UNITE_PLANCHER) return l.pieces?.aLaPiece ? enPieces(l.qty, l.pieces) : enUnitesDAchat(l.qty, l.achat);
  const n = boitesAAcheter(l);
  if (n != null && l.boite) return `${n} ${pluriel(l.boite.nom, n)} (${fmt(l.qty)} ${l.unit})`;
  // « 4 pièces » : la pièce se dit ici, le nom est à l'autre bout de la ligne.
  if (l.unit === "pièce") return `${fmt(l.qty)} ${pluriel(l.unit, l.qty)}`;
  return ecrireQuantite(l.qty, l.unit);
};

/**
 * Ce que le doigt fait, selon l'endroit où l'on est.
 *
 * DEUX GESTES, DEUX LIEUX, et c'est toute la raison d'être des deux modes. Au
 * magasin, cocher veut dire « c'est dans le caddie » ; à la maison, rentrer
 * veut dire « c'est rangé ». Les confondre donnait, dans le proto, une liste
 * qui s'effaçait sous le doigt au milieu d'un rayon.
 */
export const basculeDe = (mode: Mode, a: Article): { rentrer: boolean; valeur: boolean } =>
  mode === "magasin" ? { rentrer: false, valeur: !a.coche } : { rentrer: true, valeur: !a.rentre };

/** L'état d'un article dans le mode courant — c'est lui qui allume la puce. */
export const marque = (mode: Mode, a: Article): boolean => (mode === "magasin" ? a.coche : a.rentre);

/** Ce que la semaine demande et qu'on n'achète PAS, par provenance. « À
 *  cuisiner d'avance » est le cas contre-intuitif : une base manquante ne
 *  s'achète nulle part, elle se cuisine. */
export function horsListe(
  catalogue: Catalogue,
  provenances: Partial<Record<Provenance, number>>,
): [string, number][] {
  return Object.entries(provenances)
    .filter(([p, n]) => p !== "courses" && !!n)
    .map(([p, n]) => [catalogue.provenances[p as Provenance] ?? p, n as number]);
}

/**
 * Ce qu'on ne met pas au panier parce qu'on l'a déjà — séparé par la RAISON.
 *
 * DEUX LISTES, PARCE QUE CE SONT DEUX CERTITUDES DIFFÉRENTES. `placard` est une
 * appartenance : on a toujours du sel, la question de la quantité ne se pose
 * pas. `garde-manger` est un stock relevé qui s'épuise, et dont personne ne suit
 * la consommation — la seule phrase honnête y est « va voir combien ».
 *
 * Les fondre en une seule ferait passer la seconde pour la première, et c'est le
 * genre de raccourci qui fait rentrer du magasin sans le maïs.
 */
export function aVerifierParRaison(
  aVerifier: Map<string, { nom: string; prov: Provenance }>,
): { stock: string[]; fond: string[] } {
  const stock: string[] = [];
  const fond: string[] = [];
  for (const v of aVerifier.values()) (v.prov === "garde-manger" ? stock : fond).push(v.nom);
  return { stock, fond };
}

/**
 * Ce qui reste à acheter — ni rangé, ni déjà dans le sac —, rayon par rayon.
 * C'est ce que copie « Copier pour Carrefour » (T199) et ce que lit Claude
 * (T216) : une seule définition, pour qu'ils ne divergent jamais.
 */
export const aAcheterEncore = (vue: VueCourses): { article: Article; rayon: string }[] =>
  vue.rayons.flatMap((r) => r.articles.filter((a) => !a.rentre && !a.coche).map((article) => ({ article, rayon: r.nom })));

/**
 * Le texte « Copier pour Carrefour » d'une liste d'articles.
 *
 * T233 — CE QU'ON N'A PAS REGARDÉ NE SE COMMANDE PAS : ces articles partent dans
 * une partie à eux, que l'assistant doit demander avant de mettre au panier.
 */
export const texteDeLaListe = (articles: readonly Article[], refs: References | null, jour: string): string => {
  const dit = (a: Article) => ({ ligne: a.ligne, besoin: quantiteDeLArticle(a.ligne) });
  return texteCarrefour(
    panierCarrefour(articles.filter((a) => !a.aVerifier).map(dit), refs),
    jour,
    refs,
    articles.filter((a) => a.aVerifier).map(dit),
  );
};
