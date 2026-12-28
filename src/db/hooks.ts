// Les hooks React — la base vue depuis un écran.
//
// `useLiveQuery` réexécute la requête quand la table change, d'où qu'elle
// vienne : un autre onglet, un autre écran, une écriture en tâche de fond.
// C'est ce qui permet aux écrans de ne rien savoir les uns des autres — cocher
// une course dans « Courses » rafraîchit le compteur du cockpit sans qu'aucun
// des deux ne connaisse l'autre.
//
// LE `Jeu` EST RECONSTRUIT, JAMAIS MUTÉ EN PLACE ICI. Le modèle mute son état
// (c'est son style, et il est cohérent), mais React ne redessine que sur un
// changement d'identité. Chaque lecture de la base refabrique donc un `Jeu`
// neuf, hydraté : c'est aussi ce qui garantit qu'un rendu ne voit jamais un
// jeu à moitié écrit.

import { useLiveQuery } from "dexie-react-hooks";
import { useCallback, useEffect, useMemo, useState } from "react";
import { calculer, type Calcul } from "../model/calcul";
import { avecDeclarations } from "../model/acquisitions";
import { chargerCatalogue } from "../model/catalogue";
import { creerJeu, joue, type Choix, type Jeu } from "../model/jeu";
import type { Catalogue, Plat } from "../model/types";
import { dernierMidiPasse } from "../model/repas";
import { contexte, cuissonsRecentes, rejouer, type Evenement, type Rejeu } from "../model/journal";
import type { PlancherDenree } from "../model/plancherGardeManger";
import { passeDuJour } from "../model/questions";
import type { Savoir } from "../model/scoring";
import type { LigneAAcheter } from "../model/aAcheter";
import type { AchatsDuProduit } from "../model/rythmeMaison";
import { lireAAcheter } from "./aAcheter";
import { lireRetraits } from "./retires";
import type { Retrait } from "../model/retires";
import { lireAchatsMaison } from "./achatsMaison";
import { lireCourses } from "./courses";
import { hydraterGardeManger } from "./gardeManger";
import { lireJournal } from "./journal";
import { lireDecisions, lireMoins, lirePlanchersDenrees, validesParmi, type ReglagesMoins } from "./planchers";
import { base, jourISO, type EtatCourse, type LotStock } from "./schema";
import { amorcer, hydraterStock } from "./stock";
import { routinesDuJour } from "./routines";
import { reporterLesPoses } from "./report";
import { hydrater, oublier, poser, prevoirGamelle, reglerParts, toutOublier } from "./semaine";

/** Le catalogue, chargé une fois pour la vie de l'onglet. Il ne change pas en
 *  cours de route : c'est un asset, pas une donnée vivante. Seules les
 *  acquisitions déclarées s'y ajoutent, et elles suivent la base. */
export function useCatalogue(): { catalogue: Catalogue | null; erreur: Error | null } {
  const [catalogue, setCatalogue] = useState<Catalogue | null>(null);
  const [erreur, setErreur] = useState<Error | null>(null);

  useEffect(() => {
    let vivant = true;
    chargerCatalogue()
      .then((c) => vivant && setCatalogue(c))
      // Un catalogue qui a dérivé doit s'afficher comme une panne, pas se
      // rattraper en écran vide : `lireCatalogue` lève avec le chemin fautif,
      // et cette phrase est la seule chose qui permettra de le diagnostiquer
      // depuis un téléphone.
      .catch((e: unknown) => vivant && setErreur(e instanceof Error ? e : new Error(String(e))));
    return () => {
      vivant = false;
    };
  }, []);

  // CE QUE LE FOYER A DÉCLARÉ S'AJOUTE ICI, UNE FOIS POUR TOUS LES ÉCRANS
  // (`model/acquisitions.ts`). On attend la table comme on attend le
  // catalogue : rendre l'export seul un instant ferait clignoter un verrou sur
  // une recette que le foyer vient d'ouvrir.
  const declarations = useLiveQuery(() => base.acquisitions.toArray(), []);
  const vu = useMemo(
    () => (catalogue && declarations ? avecDeclarations(catalogue, declarations) : null),
    [catalogue, declarations],
  );

  return { catalogue: vu, erreur };
}

/**
 * L'amorce du stock, et le fait de SAVOIR qu'elle est passée.
 *
 * Le calcul lit maintenant la table `stock` (voir `model/calcul.ts`). Entre le
 * premier rendu et la fin de l'amorce, cette table est vide — et une cuisine
 * vide n'est pas un état d'attente, c'est une réponse fausse : la semaine se
 * calculerait un instant sans le bocal du congélo, l'écran afficherait des
 * manques, puis ils disparaîtraient. On attend donc, comme on attend le
 * catalogue.
 *
 * `finally` et pas `then` : une amorce qui échoue doit laisser l'app démarrer
 * sur ce que la base porte déjà — un écran bloqué sur « chargement… » ne dit
 * rien à personne, alors qu'un inventaire vide se voit.
 */
export function useAmorce(catalogue: Catalogue | null): boolean {
  const [faite, setFaite] = useState(false);
  useEffect(() => {
    if (!catalogue) return;
    let vivant = true;
    // T142 — puis ce que le petit-déjeuner et le goûter ont pris au dépôt
    // depuis la dernière ouverture (le pain, la fournée).
    void amorcer(base, catalogue)
      .then(() => routinesDuJour(base, catalogue))
      .finally(() => {
        if (vivant) setFaite(true);
      });
    return () => {
      vivant = false;
    };
  }, [catalogue]);
  return faite;
}

/**
 * LE REPORT DES POSÉS, et le fait de SAVOIR qu'il est passé — correctif du
 * 23/09.
 *
 * Même forme que `useAmorce`, et pour la même raison : c'est une écriture qui
 * doit être finie avant que quiconque lise. Voir `db/report.ts` pour ce qu'elle
 * fait. Ce qui est propre à celle-ci, c'est qu'elle doit arriver AVANT la
 * première lecture de la fenêtre et pas seulement avant le premier rendu : lire
 * d'abord afficherait la liste amputée — exactement la panne qu'on répare —
 * puis la ferait sauter d'un cran quand `useLiveQuery` reverrait la table.
 *
 * UNE SEULE FOIS PAR JOUR ET PAR ONGLET, quel que soit le nombre d'écrans
 * montés. Deux `useSemaine` concurrents lanceraient deux reports, qui se
 * partageraient les places libres avant que l'un ait écrit : le second
 * poserait le plat d'à côté sur le créneau que le premier venait de prendre.
 * La transaction protège la base, pas l'arithmétique des places.
 */
const REPORTS = new Map<string, Promise<unknown>>();

export function useReport(squelette: Jeu | null): boolean {
  const jour0 = squelette?.jours[0] ? jourISO(squelette.jours[0].date) : "";
  const [fait, setFait] = useState("");

  useEffect(() => {
    if (!squelette || !jour0) return;
    let vivant = true;
    let p = REPORTS.get(jour0);
    if (!p) {
      // La veille n'a plus rien à nous dire : garder sa promesse ferait de
      // cette table un journal de la durée de vie de l'onglet.
      REPORTS.clear();
      // T146 — les routines du jour d'abord : l'onglet resté ouvert passe
      // minuit sans redémarrer, et le pain du matin doit quand même se manger.
      p = routinesDuJour(base, squelette.catalogue).then(() => reporterLesPoses(base, squelette));
      REPORTS.set(jour0, p);
    }
    // `finally` ET PAS `then` : un report qui échoue doit laisser l'app
    // démarrer sur ce que la base porte déjà. Bloquer l'écran sur une écriture
    // ratée coûterait la cuisine entière, là où l'échec ne coûte qu'une liste
    // incomplète — et c'est le raisonnement de `useAmorce`, mot pour mot.
    void p.finally(() => {
      if (vivant) setFait(jour0);
    });
    return () => {
      vivant = false;
    };
  }, [squelette, jour0]);

  return fait !== "" && fait === jour0;
}

export interface SemaineVivante {
  jeu: Jeu | null;
  calc: Calcul | null;
  /** `true` tant que la base n'a pas répondu : distinct d'une semaine vide. */
  chargement: boolean;
  /** `ici` : ce que la carte de 15 h disait là — voir `DecisionCreneau.ici`. */
  poserPlat: (i: number, plat: Choix, ici?: readonly string[]) => Promise<void>;
  reglerLesParts: (i: number, parts: number | null) => Promise<void>;
  /** Le dîner de la veille grossit ET le midi part sur le reste : une seule
   *  transaction, parce que l'une sans l'autre est un dégât. */
  prevoirLaGamelle: (midi: number, veille: number, parts: number, plat: string) => Promise<void>;
  oublierCreneau: (i: number) => Promise<void>;
  /** « J'ai fini » : tout ce qui est posé s'efface. Rend ce qui a été effacé. */
  toutOublierLesPoses: () => Promise<number>;
  /**
   * Les créneaux déjà cuisinés de la fenêtre, en clés `(jour, repas)` — T100.
   *
   * IL ÉTAIT DÉJÀ CALCULÉ ICI, ET AUCUN ÉCRAN NE POUVAIT LE LIRE. `useCuisines`
   * existait pour `calculer()`, qui s'en sert à ne pas reprojeter une cuisson
   * déjà faite ; le rendre ne coûte donc pas une requête de plus, et c'est ce
   * qui permet à « Posés » de rayer ce qui est fait sans rouvrir le journal.
   *
   * `undefined` TANT QUE LA BASE N'A PAS RÉPONDU, et l'appelant doit attendre :
   * un ensemble vide se lit « rien n'est cuisiné », ce qui est justement l'état
   * qu'on affiche à tort pendant un rendu.
   */
  cuisines: ReadonlySet<string> | undefined;
}

/**
 * La semaine posée, vivante : le modèle reconstruit à chaque écriture.
 *
 * `aujourdhui` est un paramètre parce que la semaine part du jour courant, et
 * qu'un test ne peut pas attendre demain pour vérifier qu'elle roule bien.
 */
export function useSemaine(catalogue: Catalogue | null, aujourdhui = new Date()): SemaineVivante {
  const jour0 = jourISO(aujourdhui);

  // Le squelette de la semaine ne dépend que du catalogue et du jour : le
  // refabriquer à chaque rendu jetterait le travail de `creerJeu` pour rien.
  const squelette = useMemo(
    () => (catalogue ? creerJeu(catalogue, 7, new Date(aujourdhui)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `jour0` EST la date, à la journée près
    [catalogue, jour0],
  );

  const bornes = useMemo(
    () => (squelette ? squelette.jours.map((j) => jourISO(j.date)) : []),
    [squelette],
  );
  // ON NE LIT PAS AVANT D'AVOIR REPORTÉ. Des bornes vides tiennent tout le hook
  // en `chargement` — la machinerie existe déjà, elle est juste en dessous —
  // plutôt que d'afficher une fenêtre amputée le temps d'une frame.
  const reporte = useReport(squelette);
  // T146 — LE MIDI PASSÉ, l'onglet ouvert : ce que le déjeuner a pris au frigo
  // libère ses boîtes avant la carte de 15 h. Sans bloquer l'écran — le stock
  // est vivant, il se relira tout seul.
  const midiPasse = dernierMidiPasse(new Date(aujourdhui));
  useEffect(() => {
    if (catalogue && reporte) void routinesDuJour(base, catalogue);
  }, [catalogue, reporte, midiPasse]);
  const debut = reporte ? (bornes[0] ?? "") : "";
  const fin = reporte ? (bornes.at(-1) ?? "") : "";

  // LA RÉPONSE PORTE LES BORNES QU'ELLE A LUES — correctif du 22/09, et c'est
  // la seule façon de distinguer « rien de posé » de « pas encore lu ».
  //
  // `useLiveQuery` GARDE LE RÉSULTAT PRÉCÉDENT PENDANT QU'IL REJOUE LA REQUÊTE
  // sur de nouvelles bornes. Or les bornes sont vides tant que le catalogue
  // n'est pas là, et une requête sans bornes répond `[]` : à l'instant où le
  // squelette arrive, `decisions` vaut donc un tableau VIDE lu sur une AUTRE
  // fenêtre. Le `jeu` se construisait dessus, sans aucune décision, et le
  // rendait à des écrans qui le croyaient complet — `Fil` y lisait « rien n'est
  // posé », renvoyait sur un créneau déjà décidé, et le plat suivant écrasait
  // le précédent. Un tableau vide n'est pas une réponse d'attente : il se lit
  // comme une semaine nue, ce qu'aucun appelant ne peut deviner.
  const lues = useLiveQuery(
    async () =>
      debut
        ? {
            debut,
            fin,
            lignes: await base.creneaux.where("jour").between(debut, fin, true, true).toArray(),
          }
        : undefined,
    [debut, fin],
  );

  // Une réponse qui vise d'autres bornes est une réponse qu'on n'a pas encore :
  // `undefined`, comme avant la première lecture, et tout le hook attend déjà ça.
  const decisions = lues && lues.debut === debut && lues.fin === fin ? lues.lignes : undefined;

  // LE STOCK EST UNE ENTRÉE DU CALCUL, au même titre que les décisions. Il n'est
  // pas là pour le seul écran « L'inventaire » : c'est lui que le dépôt sert,
  // donc c'est lui qui décide de ce qui se chaîne, de ce qui manque et de ce
  // qui part aux courses.
  const lots = useStock();

  // LE GARDE-MANGER AUSSI, ET POUR EXACTEMENT LA MÊME RAISON. Ce n'est pas la
  // matière du seul écran « L'inventaire » : c'est lui qui décide si une ligne
  // de recette part aux courses ou finit dans « Vous en avez ». Tant qu'il
  // venait du catalogue, un placard vidé ne changeait rien à la liste.
  //
  // ON ATTEND QU'IL AIT RÉPONDU, comme pour `cuisines` plus bas : calculer avec
  // l'amorce du catalogue en attendant le rejeu afficherait « vous en avez »
  // pendant un rendu, puis ferait sauter la ligne dans la liste — le
  // clignotement que `useCuisines` décrit déjà mot pour mot.
  const placard = usePlacard(catalogue, aujourdhui);

  const jeu = useMemo(() => {
    if (!squelette || !decisions || !lots || !placard) return null;
    const frais = creerJeu(squelette.catalogue, 7, new Date(aujourdhui));
    hydraterStock(frais, lots);
    hydraterGardeManger(frais, placard);
    return hydrater(frais, new Map(decisions.map((d) => [d.cle, d])));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- même raison que ci-dessus
  }, [squelette, decisions, lots, placard, jour0]);

  // LES CRÉNEAUX DÉJÀ CUISINÉS SONT UNE ENTRÉE DU CALCUL. Sans eux, `calculer`
  // reprojette une cuisson dont les effets sont DÉJÀ dans la base, et compte la
  // sauce deux fois — voir la couture en tête de `model/calcul.ts`.
  const cuisines = useCuisines(debut, fin);

  const calc = useMemo(
    () => (jeu && cuisines ? calculer(jeu, jeu.choix, [], jeu.parts, cuisines) : null),
    [jeu, cuisines],
  );

  const poserPlat = useCallback(
    async (i: number, plat: Choix, ici?: readonly string[]) => {
      if (jeu) await poser(base, jeu, i, plat, ici);
    },
    [jeu],
  );
  const reglerLesParts = useCallback(
    async (i: number, parts: number | null) => {
      if (jeu) await reglerParts(base, jeu, i, parts);
    },
    [jeu],
  );
  const prevoirLaGamelle = useCallback(
    async (midi: number, veille: number, parts: number, plat: string) => {
      if (jeu) await prevoirGamelle(base, jeu, midi, veille, parts, plat);
    },
    [jeu],
  );
  const oublierCreneau = useCallback(
    async (i: number) => {
      if (jeu) await oublier(base, jeu, i);
    },
    [jeu],
  );
  const toutOublierLesPoses = useCallback(async () => (jeu ? toutOublier(base, jeu) : 0), [jeu]);

  return {
    jeu,
    calc,
    chargement:
      !catalogue ||
      !reporte ||
      decisions === undefined ||
      lots === undefined ||
      placard === null ||
      cuisines === undefined,
    poserPlat,
    reglerLesParts,
    prevoirLaGamelle,
    oublierCreneau,
    toutOublierLesPoses,
    cuisines,
  };
}

/** L'état des courses, vivant. `undefined` tant que la base n'a pas répondu. */
export function useCourses(): Map<string, EtatCourse> | undefined {
  const etats = useLiveQuery(() => lireCourses(base), []);
  return etats;
}

/** T215 — les lignes posées à la main sur la liste, satisfaites ou non. */
export function useAAcheter(): LigneAAcheter[] | undefined {
  return useLiveQuery(() => lireAAcheter(base), []);
}

/** Les articles retirés de la liste, par ingrédient — T237. */
export function useRetraits(): Map<string, Retrait> | undefined {
  return useLiveQuery(() => lireRetraits(base), []);
}

/** Le stock réel, vivant. */
/** Les produits de la maison dont un achat a été retenu, liste ou pas. */
export function useAchatsMaison(): AchatsDuProduit[] | undefined {
  return useLiveQuery(() => lireAchatsMaison(base), []);
}

export function useStock(): LotStock[] | undefined {
  return useLiveQuery(() => base.stock.toArray(), []);
}

/**
 * Les créneaux déjà cuisinés sur la fenêtre, en clés `(jour, repas)`.
 *
 * `undefined` tant que la base n'a pas répondu, et l'appelant DOIT attendre :
 * calculer avec un ensemble vide provisoire reprojetterait les cuissons de la
 * semaine, ferait clignoter des manques puis les ferait disparaître.
 */
export function useCuisines(debut: string, fin: string): ReadonlySet<string> | undefined {
  return useLiveQuery(async () => {
    if (!debut) return new Set<string>();
    const evts = await base.evenements.where("jour").between(debut, fin, true, true).toArray();
    return new Set(
      // T206 — la ration du midi sans reste ne marque pas le créneau cuisiné.
      // T229 — un repas sans recette occupe le créneau comme une cuisson.
      evts
        .filter((e) => (e.sorte === "cuisine" && !e.horsCreneau && !e.routine) || e.sorte === "sansRecette")
        .map((e) => `${e.jour}|${(e as { repas: string }).repas}`),
    );
  }, [debut, fin]);
}

/** Le journal complet, vivant — la matière du rejeu du garde-manger. */
export function useJournal(): Evenement[] | undefined {
  return useLiveQuery(() => lireJournal(base), []);
}

/**
 * Le garde-manger REJOUÉ — le niveau qui n'est stocké nulle part.
 *
 * C'est ici que T25 devient visible : rien de ce que rend ce hook n'existe dans
 * la base. L'amorce du catalogue plus le journal, et le reste est une déduction
 * datée, que l'écran peut afficher avec sa confiance et son « vu le ».
 */
export function usePlacard(catalogue: Catalogue | null, aujourdhui = new Date()): Rejeu | null {
  const evts = useJournal();
  const jour = jourISO(aujourdhui);
  return useMemo(
    () => (catalogue && evts ? rejouer(catalogue, evts, contexte(catalogue), jour) : null),
    [catalogue, evts, jour],
  );
}

/**
 * Ce que la proposition sait du placard et de la passe — T33.
 *
 * `null` TANT QUE LE JOURNAL N'A PAS RÉPONDU, et l'écran DOIT attendre. Une
 * proposition calculée sur un journal vide ne bloque rien et ne parie rien, puis
 * se corrige au rendu suivant : on verrait une main s'afficher, puis une
 * question apparaître par-dessus. C'est-à-dire précisément la main qu'on sait
 * fausse que Workspace#45 a écartée, obtenue par accident.
 */
export function useSavoir(
  catalogue: Catalogue | null,
  jeu: Jeu | null,
  aujourdhui = new Date(),
): Savoir | null {
  const evts = useJournal();
  const decisions = usePlanchers();
  const jour = jourISO(aujourdhui);
  return useMemo(() => {
    if (!catalogue || !evts || !jeu || !decisions) return null;
    const ctx = contexte(catalogue);
    const poses = jeu.choix
      .map((c) => (joue(c) ? (jeu.plats[c] ?? null) : null))
      .filter((p): p is Plat => p !== null);
    return {
      rejeu: rejouer(catalogue, evts, ctx, jour),
      passe: passeDuJour(catalogue, ctx, evts, poses, jour),
      cuisinesRecemment: cuissonsRecentes(evts, jour, catalogue.equilibre.main.cooldown_jours),
      // ON ATTEND LES PLANCHERS COMME ON ATTEND LE JOURNAL. Les servir vides en
      // attendant afficherait une main, puis la même main réordonnée : c'est la
      // main qu'on sait fausse que Workspace#45 a écartée, obtenue par accident
      // — exactement le raisonnement qui a rendu `useSavoir` bloquant.
      planchers: validesParmi(decisions),
    };
  }, [catalogue, evts, jeu, decisions, jour]);
}

/**
 * Les décisions prises sur les planchers, vivantes — T37.
 *
 * Rendues telles quelles, refus compris : l'écran qui propose a besoin de savoir
 * ce qui a été REFUSÉ pour ne pas le reproposer, là où le score n'a besoin que
 * de ce qui a été accepté. Deux lecteurs, deux questions.
 */
export function usePlanchers(): Map<string, number | null> | undefined {
  return useLiveQuery(() => lireDecisions(base), []);
}

/**
 * Les planchers posés sur des denrées — T39.
 *
 * UN HOOK À PART, PARCE QUE CE SONT DEUX LECTEURS DIFFÉRENTS. Les planchers du
 * congélateur nourrissent le SCORE, donc `useSavoir` les attend avant de rendre
 * une main. Ceux-ci ne nourrissent que la LISTE DE COURSES : les servir en
 * retard ne peut pas fabriquer une main qu'on sait fausse, tout au plus une
 * ligne qui apparaît une frame après les autres. Les brancher dans `useSavoir`
 * aurait rendu la proposition bloquante sur une donnée qu'elle n'utilise pas.
 */
/** T230 — « en prendre moins » : les denrées réglées, et les refus. */
export function useMoins(): ReglagesMoins | undefined {
  return useLiveQuery(() => lireMoins(base), []);
}

export function usePlanchersDenrees(): PlancherDenree[] | undefined {
  return useLiveQuery(() => lirePlanchersDenrees(base), []);
}
