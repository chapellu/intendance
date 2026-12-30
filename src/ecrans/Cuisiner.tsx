// Écran « En cuisine » — T12 du backlog.
//
// LE SEUL ÉCRAN QUI SORT DE LA COQUILLE. Pas de barre du bas, pas de
// sous-navigation : on le lit à bout de bras, avec les mains sales, et tout ce
// qui n'est pas l'étape en cours est du bruit. Une étape par écran, en gros.
//
// CE QUI SE PERSISTE ICI EST DIFFÉRENT DU RESTE DE L'APP. Ailleurs on range des
// décisions ; ici on range un AVANCEMENT — où l'on en est dans la recette, et
// jusqu'à quand le minuteur court. C'est le seul état dont la perte fasse
// vraiment mal : un téléphone qui se verrouille à l'étape 5 sur 9 avec une
// casserole sur le feu. Le reste (la liste d'ingrédients dépliée) est un regard,
// et reste en mémoire.
//
// Port de `apps/proto-shell/comptoir.js` (`ecranCuisine`).

import { useEffect, useState, type ReactNode } from "react";
import { cleCreneau, cleDuCreneau, faireMaison, indexDuCreneau } from "../db";
import { reglerCuisine } from "../db/semaine";
import { useCatalogue, usePlacard, useSemaine } from "../db/hooks";
import { outilDeclare, outilsQuiManquent, outilsQuiManquentALEtape } from "../model/acquisitions";
import { dejaCuisine, jeNenAiPlus, journaliserCuisson, observerPoids, type RangementLot } from "../db/journal";
import {
  cleEtape,
  cleMinuteur,
  cleMiseEnPlace,
  poserReglage,
  useDrapeau,
  useNombre,
  useObjets,
} from "../db/reglages";
import { base, jourISO } from "../db/schema";
import { prisesMaison, quantiteACuire, type Calcul } from "../model/calcul";
import { estUneFournee, lotsEnBoites, platDuSoir, titrePose } from "../model/repas";
import { joue, type Jeu } from "../model/jeu";
import { heureDe } from "../model/heures";
import type { Catalogue, Etape, Foyer, Plat } from "../model/types";
import { SACS, sacsEnReserve } from "../model/journal";
import { ENTREE_CUISINE, type CleCreneau } from "../nav/routes";
import { aller } from "../nav/useRoute";
import { armer, arreter, demanderBandeau, desarmer, plateforme, promesse } from "../pwa/alarme";
import { duree, fmt, hhmm, mmss } from "../ui/format";
import { Icone, iconeEspace } from "../ui/icones";
import { AjouterAuStock } from "../ui/Ajouter";
import { nomCourt, nomDeLOriginal, options, repartir } from "../model/remplacants";
import { Bouton, Choix, Compteur, Note, Pied, Pile, Rangee, Section } from "../ui/kit";
import { nomEspace } from "../ui/phrases";
import { phraseIlFaut } from "./repertoire.vue";
import {
  aArmer,
  aSortir,
  aTable,
  avancement,
  basculerMinuteur,
  chauffeDe,
  credit,
  minuteur,
  minuteurUtile,
  miseEnPlace,
  minuteursAilleurs,
  ligneAvecRemplacant,
  maisonDeLaLigne,
  montrerMiseEnPlace,
  AUCUN_OUTIL,
  outilDe,
  phraseAussi,
  mesureDeLaFiche,
  phraseDesParts,
  phraseDuRole,
  pourLire,
  provenanceIngredient,
  type Provenance,
  resteCourt,
  quantitesDeLEtape,
  sansRecette,
  type EtatMinuteur,
  type Recipient,
} from "./cuisiner.vue";
import {
  DESTINATIONS,
  phraseDesBoites,
  phraseDuManque,
  phraseDuReste,
  quantiteDuLot,
  quantiteDuReste,
  rangementDesReponses,
  restesDeLaSortie,
  vueDeLaSortie,
  type OuEstParti,
  type Reste,
} from "./sortie.vue";

/** Ce qu'est devenue la réponse de la sortie. */
type Issue = "note" | "deja" | "hors";

/** « 2 », « 1,5 » — des pièces, au demi près. */
const fmtPieces = (n: number): string => String(Math.round(n * 2) / 2).replace(".", ",");

export function Cuisiner({ creneau, plat }: { creneau: CleCreneau; plat?: string }) {
  const { catalogue } = useCatalogue();
  const { jeu, calc } = useSemaine(catalogue);
  if (!jeu || !calc) return null;

  const i = indexDuCreneau(jeu, creneau.jour, creneau.repas);
  // `?? null` PARCE QU'UN INDEX HORS SEMAINE NE REND RIEN : « pas de créneau »
  // et « un créneau qui ne porte rien » se cuisinent pareil — pas du tout.
  const pose = (i >= 0 ? jeu.choix[i] : null) ?? null;
  // Sans plat dans l'URL, c'est celui du créneau ; avec, c'est le candidat
  // qu'on est venu lire depuis « Poser ».
  const rid = plat ?? pose;
  const p = joue(rid ?? null) ? jeu.plats[rid as string] : undefined;
  if (!p) return <Introuvable />;

  return (
    <Fiche
      jeu={jeu}
      calc={calc}
      i={i}
      creneau={creneau}
      p={p}
      lecture={pourLire(plat, pose)}
    />
  );
}

const Introuvable = () => (
  <div className="co-corps plat">
    <div className="co-vide">Ce plat n’existe pas — ou plus.</div>
  </div>
);

/** « Sortir » rend la main à ce qu'on faisait avant, quel que soit l'écran qui
 *  a ouvert la fiche : depuis « Poser » on revient choisir, depuis le fil on
 *  revient au pas. Sans histoire — la fiche ouverte directement par son URL —
 *  on retombe sur l'ENTRÉE de la cuisine, pas sur « Aujourd'hui » en dur : sans
 *  les jours, c'était un renvoi vers un écran éteint (balayage de T110). */
function sortir() {
  if (window.history.length > 1) window.history.back();
  else aller(ENTREE_CUISINE);
}

function Fiche({
  jeu,
  calc,
  i,
  creneau,
  p,
  lecture,
}: {
  jeu: Jeu;
  calc: Calcul;
  i: number;
  creneau: CleCreneau;
  p: Plat;
  /** On est venu LIRE cette recette pour décider, pas la cuisiner — T91. */
  lecture: boolean;
}) {
  const [ingr, setIngr] = useState(false);
  // LA PORTE DU GUIDE, DEPUIS UN RÉSUMÉ — T91. Un regard, donc un état de
  // composant et pas un réglage persisté : rouvrir cette fiche demain, c'est
  // revenir décider, pas reprendre une cuisson qu'on n'avait pas commencée.
  // (Ce qui se persiste ici est un AVANCEMENT — voir l'en-tête du fichier.)
  const [guide, setGuide] = useState(false);
  // LA SORTIE — T99. Pas persistée, et l'avancement la rattrape : tant qu'on
  // n'a pas répondu, l'étape reste la dernière, donc rouvrir la fiche ramène
  // sur « Terminer », qui ramène ici. Persister cet écran-là ferait rouvrir
  // demain matin une question sur une casserole qu'on a rangée hier soir.
  const [sortie, setSortie] = useState(false);
  // T167 — la farine qu'on prend, par `ref` de ligne, quand la recette en
  // accepte plusieurs. Vide : chaque ligne prend ce qui est en stock.
  const [choix, setChoix] = useState<Record<string, string>>({});
  // T235 — les parts qu'on cuisine, sur une fiche lue. Le plat prévu, lui, les
  // garde au créneau : la liste de courses les lit aussi.
  const [lues, setLues] = useState<number | null>(null);
  const regler = (n: number | null) => {
    if (lecture) setLues(n);
    else void reglerCuisine(base, cleCreneau(creneau.jour, creneau.repas), n);
  };
  const choisir = (ref: string, id: string) => setChoix((c) => ({ ...c, [ref]: id }));
  const cle = cleEtape(creneau.jour, creneau.repas, p.id);
  const range = useNombre(cle);
  // LA MISE EN PLACE PASSÉE — T112. Persistée comme l'avancement, et pour la
  // même raison : c'en est le premier cran. Un regard (`ingr`) se perd sans
  // dommage ; revoir la liste de ce qu'on a déjà sorti, la casserole sur le feu,
  // serait l'écran qui fait sortir du guide au mauvais moment.
  const cleP = cleMiseEnPlace(creneau.jour, creneau.repas, p.id);
  const passee = useDrapeau(cleP);

  if (range === undefined || passee === undefined) return null;
  const steps = p.steps;
  const clesM = steps.map((s) => cleMinuteur(creneau.jour, creneau.repas, p.id, s.id));
  const etape = Math.min(range, Math.max(0, steps.length - 1));

  const { parts, midi, f, cuisinees } = mesureDeLaFiche(jeu, calc, i, p, lecture, lues);
  const pSoir = platDuSoir(p, midi);

  /**
   * Terminer une recette JOURNALISE la cuisson — T26.
   *
   * SEULEMENT SUR LE PLAT QUE LE CRÉNEAU PORTE. La garde disait `i >= 0` et
   * croyait dire ça ; elle disait en fait « le créneau est dans la semaine »,
   * ce qui est vrai pendant toute une passe. Lire un candidat sur le dîner de
   * jeudi, c'était donc `i >= 0`, et « Terminer » y journalisait la cuisson
   * d'un plat jamais posé — le placard descendait pour avoir feuilleté une
   * recette. Le cas se touchait au doigt sur les plats sans étapes, dont la
   * fiche s'ouvre directement sur son bouton.
   *
   * T91 ferme le chemin par en haut : une lecture n'ouvre plus le guide, donc
   * plus de « Terminer » à toucher par accident. Elle le rouvre à la demande
   * — `guide` —, et LÀ, terminer journalise pour de bon : faire un plat qu'on
   * n'avait pas posé reste une cuisson, et le placard doit le savoir. La
   * différence n'est pas le créneau, c'est qu'un doigt l'a demandé.
   *
   * `parts` est figé ICI, à l'instant où l'on cuisine, et pas relu du foyer plus
   * tard : un foyer qui grandit ne doit pas changer rétroactivement ce qui a
   * été mangé.
   *
   * `dejaCuisine` protège du double décrément — marquer deux fois « fait » est
   * un geste qu'on fait vraiment, et rien d'autre dans l'app ne le rattraperait.
   */
  const terminer = async (
    rangement: RangementLot[] | null,
    marque?: "suivie" | "autre",
    rienGarde = false,
  ) => {
    if ((lecture && !guide) || i < 0) return "hors" as const;
    // UN PLAT LU, CUISINÉ POUR UN AUTRE JOUR QUE CELUI DE SON CRÉNEAU DE LECTURE :
    // la cuisson se date d'aujourd'hui et n'occupe pas ce créneau
    // (`EvtCuisine.horsCreneau`). Lu sur un créneau d'aujourd'hui, rien ne change.
    const aujourdhui = jourISO(new Date());
    const horsCreneau = lecture && creneau.jour !== aujourdhui;
    if (!horsCreneau && (await dejaCuisine(base, creneau.jour, creneau.repas))) return "deja" as const;
    await journaliserCuisson(base, {
      horsCreneau,
      jour: horsCreneau ? aujourdhui : creneau.jour,
      repas: creneau.repas,
      plat: pSoir,
      parts,
      cuisinees,
      midi,
      rangement,
      sortie: marque,
      rienGarde,
      remplacements: choix,
      maison: prisesMaison(jeu, i, p),
      foyer: jeu.catalogue.foyer,
    });
    return "note" as const;
  };

  /**
   * Répondre à la sortie EST le geste qui journalise — T99.
   *
   * LE DÉCOMPTE ARRIVE APRÈS LA QUESTION, ET PAS AVANT. Jusqu'ici « Terminer »
   * engageait les trois effets puis sortait de l'écran sans un mot : les quatre
   * issues possibles — journalisée, refusée parce qu'on lisait, refusée faute
   * de créneau, refusée parce que déjà cuisinée — rendaient le MÊME écran, à
   * savoir celui d'avant. « Même arrivé au bout de la recette je n'ai pas eu de
   * message pour la clore » (24/09) ne dit pas que le décompte a raté : il dit
   * qu'il n'avait aucun témoin.
   *
   * L'AVANCEMENT NE S'EFFACE QU'UNE FOIS LA RÉPONSE PARTIE. Quitter la sortie
   * sans répondre laisse donc la fiche à sa dernière étape, et « Terminer » la
   * rouvre. On ne perd pas une cuisson pour avoir posé le téléphone.
   */
  const repondre = (
    rangement: RangementLot[] | null,
    marque?: "suivie" | "autre",
    { rienGarde = false, rester = false }: { rienGarde?: boolean; rester?: boolean } = {},
  ): Promise<Issue> =>
    terminer(rangement, marque, rienGarde).finally(() =>
      // La mise en place s'efface AVEC l'avancement : la prochaine cuisson du
      // même plat sur le même créneau — une seconde fournée — repart du début.
      // `rester` : la sortie montre d'abord ce qu'elle a noté, et c'est son
      // « Terminer » qui fermera.
      // LES MINUTEURS AUSSI (T223) : le plat est fait, et une alarme oubliée
      // sonnerait dans le salon.
      Promise.all([
        poserReglage(cle, null),
        poserReglage(cleP, null),
        ...clesM.map((k) => {
          desarmer(k);
          return poserReglage(k, null);
        }),
      ]).finally(() => {
        if (!rester) sortir();
      }),
    );

  const tete = (
    <>
      <Tete retour="Sortir" titre={(jeu.choix[i] === p.id && titrePose(jeu, i)) || p.titre}>
        <Bouton variante={ingr ? "primaire" : "secondaire"} onClick={() => setIngr(!ingr)}>
          Ingrédients
        </Bouton>
      </Tete>
      <div className="co-segments">
        {steps.map((s, n) => (
          <i key={s.id} className={n < etape ? "faite" : n === etape ? "ici" : ""} />
        ))}
      </div>
    </>
  );

  // LA SORTIE PASSE AVANT TOUT LE RESTE — T99. C'est le dernier écran de la
  // cuisson, et il n'a ni ingrédients, ni étapes, ni minuteur : la casserole
  // est vide, il ne reste qu'à ranger.
  if (sortie)
    return (
      <Sortie
        p={pSoir}
        parts={parts - midi}
        sachets={estUneFournee(jeu.catalogue, p)}
        f={f}
        foyer={jeu.catalogue.foyer}
        catalogue={jeu.catalogue}
        stock={lotsEnBoites(jeu.catalogue, jeu.stock, new Date())}
        revenir={() => setSortie(false)}
        repondre={repondre}
        fermer={sortir}
      />
    );

  // UNE SEULE PAGE AVANT LE GUIDE — T221. Lire pour décider (T91) et sortir ce
  // qu'il faut (T112) étaient deux écrans, l'un après l'autre, qui montraient la
  // même liste. Ce qui les distingue tient dans le bouton : une lecture ne
  // cuisine que si on le demande, et n'offre jamais « Terminer » d'elle-même.
  //
  // Une cuisson déjà commencée reprend où elle en était : `commencer` ouvre le
  // guide, et l'avancement persisté dit l'étape.
  if (lecture && !guide) {
    const commencer = () => {
      setGuide(true);
      if (steps.length) void poserReglage(cleP, true);
    };
    return (
      <Preparer
        retour="Revenir"
        i={i}
        p={p}
        parts={parts}
        midi={midi}
        f={f}
        jeu={jeu}
        calc={calc}
        choix={choix}
        choisir={choisir}
        regle={cuisinees !== null}
        regler={i >= 0 || lecture ? regler : undefined}
        geste={
          <Bouton large onClick={commencer}>
            {etape > 0 ? `Reprendre à l’étape ${etape + 1}` : "Cuisiner ce plat"}
          </Bouton>
        }
      />
    );
  }

  // Le plat prévu, avant l'étape 1 (`montrerMiseEnPlace`).
  //
  // Un plat sans étapes n'a pas de mode guidé — il n'a qu'une liste. La fiche
  // s'ouvre alors dessus, plutôt que sur un écran vide ; depuis T112, cette
  // liste est sa mise en place, qui porte son « Terminer ».
  //
  // ⚠ ET IL POUVAIT ALORS N'ÊTRE JAMAIS TERMINÉ, ce qui est un trou dans la
  // promesse centrale de l'app. « Terminer » est le SEUL endroit où le stock
  // descend, et il ne vivait que dans le mode guidé : les 15 plats du corpus
  // sans `steps` — la bolognaise, le poulet rôti, la quiche aux poireaux —
  // pouvaient être cuisinés sans que rien ne soit jamais journalisé. Le parcours
  // e2e ne l'a pas vu pendant des mois parce qu'il tirait toujours une carte qui,
  // elle, avait des étapes ; c'est un simple changement de classement qui a fini
  // par lui en tirer une autre. Trouvé et bouché en marge de Workspace#50.
  if (!ingr && montrerMiseEnPlace(steps, range, passee))
    return (
      <Preparer
        retour="Sortir"
        i={i}
        p={p}
        parts={parts}
        midi={midi}
        f={f}
        jeu={jeu}
        calc={calc}
        choix={choix}
        choisir={choisir}
        regle={cuisinees !== null}
        regler={i >= 0 || lecture ? regler : undefined}
        geste={
          steps.length ? (
            <Bouton variante="primaire" large onClick={() => void poserReglage(cleP, true)}>
              C’est parti
            </Bouton>
          ) : (
            <Bouton variante="primaire" large onClick={() => setSortie(true)}>
              Terminer
            </Bouton>
          )
        }
      />
    );

  // LA LISTE, EN COURS DE ROUTE. Seulement sur un plat qui a des étapes : celui
  // qui n'en a pas reste sur sa mise en place, qui porte déjà la phrase de T78
  // (« ce plat n'a pas encore ses étapes ») et son « Terminer ».
  if (ingr)
    return (
      <>
        {tete}
        <Ingredients p={p} parts={parts} midi={midi} f={f} jeu={jeu} i={i} choix={choix} choisir={choisir} calc={calc} />
        <Pied>
          <Bouton large onClick={() => setIngr(false)}>
            Revenir à l’étape {etape + 1}
          </Bouton>
        </Pied>
      </>
    );

  return (
    <>
      {tete}
      <Guide
        p={p}
        foyer={jeu.catalogue.foyer}
        catalogue={jeu.catalogue}
        steps={steps}
        etape={etape}
        repas={creneau.repas}
        cle={cle}
        clesM={clesM}
        fin={() => setSortie(true)}
        avant={() => void poserReglage(cleP, null)}
        f={f}
      />
    </>
  );
}

/** La tête d'une fiche : d'où l'on vient, le plat, et un mot ou un geste. */
const Tete = ({
  retour,
  onRetour = sortir,
  titre,
  children,
}: {
  /** Absent : il n'y a pas à revenir, la réponse est donnée. */
  retour?: string;
  onRetour?: () => void;
  titre: string;
  children?: ReactNode;
}) => (
  <div className="co-fiche-tete">
    {retour ? (
      <button className="co-retour" onClick={onRetour}>
        ‹ {retour}
      </button>
    ) : null}
    <span className="t">{titre}</span>
    {children}
  </div>
);

/* ─────────────────────────────────────────────────────────── avant de cuisiner */

/**
 * CE QU'ON LIT AVANT D'ALLUMER LE FEU — T221, qui réunit le résumé de T91 et la
 * mise en place de T112. Dans l'ordre où la main s'en sert : les parts, le
 * récipient et s'il suffit, les quantités, les boîtes à prévoir, le déroulé.
 *
 * LES BOÎTES AVANT LE DÉROULÉ, PARCE QUE C'EST LÀ QU'ON PEUT ENCORE LES
 * CHERCHER : la sortie de T99 les nomme quand la casserole est pleine et les
 * mains occupées (« pas assez de boîtes », le pot-au-feu). Rien à ranger, rien
 * d'écrit.
 *
 * LE TEMPS SE DIT UNE FOIS, en tête du déroulé, avec ce qui se passe sans
 * surveiller.
 */
function Preparer({
  retour,
  i,
  p,
  parts,
  midi,
  f,
  jeu,
  calc,
  choix,
  choisir,
  regle,
  regler,
  geste,
}: {
  calc: Calcul;
  /** « Revenir » quand on est allé voir ; « Sortir » quand on cuisine. */
  retour: "Revenir" | "Sortir";
  /** Le créneau de la fiche — pour ce que la carte de 15 h disait là. */
  i: number;
  p: Plat;
  parts: number;
  midi: number;
  f: number;
  jeu: Jeu;
  choix: Readonly<Record<string, string>>;
  choisir: (ref: string, id: string) => void;
  /** T235 — un doigt a changé la quantité, et le geste qui la change. */
  regle: boolean;
  regler: ((parts: number | null) => void) | undefined;
  geste: ReactNode;
}) {
  const m = miseEnPlace(p, parts, f, jeu.catalogue.foyer);
  const muet = sansRecette(p);
  // CE QUI MANQUE SE DIT ICI, PAS À L'ÉTAPE 3 DU GUIDE. Un repas posé reste posé
  // quand on rend l'outil (« Ce qu'on sait faire ») : c'est la fiche qui prévient.
  const ilFaut = phraseIlFaut(outilsQuiManquent(jeu.catalogue)(p));
  return (
    <>
      <Tete retour={retour} titre={(jeu.choix[i] === p.id && titrePose(jeu, i)) || p.titre}>
        <span className="d">{p.steps.length ? duree(m.total) : ""}</span>
      </Tete>
      {/* LA FICHE LE DIT AVANT LA LISTE, PAS APRÈS — la plainte du 14/09, « tu
          m'as encore fourni une recette sans étapes ». Un écran qui se tait sur
          ce qui lui manque se lit comme un écran cassé. */}
      {muet ? <Avis>{muet.long}</Avis> : null}
      {ilFaut ? <Avis>{ilFaut.replace(/^i/, "I")}.</Avis> : null}
      <Ingredients p={p} parts={parts} midi={midi} f={f} jeu={jeu} i={i} tient={m.recipient} choix={choix} choisir={choisir} calc={calc} regle={regle} regler={regler}>
        {m.rien ? null : (
          <div className="co-mep">
            <Section titre="Pour ranger à la fin">
              {/* DEUX SACHETS PAREILS FONT UNE LIGNE « 2 × », pas deux cartes
                  identiques qu'on prend pour un doublon. */}
              {regrouper(m.ranger).map(({ l, n: combien }, n) => (
                <div key={`${l.location}-${n}`} className="co-lot">
                  <Icone nom={iconeEspace(l.location)} />
                  <span className="corps">
                    <div className="nom">
                      {nomEspace(l.location)} · {combien > 1 ? `${combien} × ` : ""}
                      {l.quantite}
                    </div>
                    {/* Muet quand le foyer n'a déclaré aucun contenant pour cet
                        espace — même silence que la sortie. */}
                    {l.boites ? <div className="ou">{l.boites}</div> : null}
                  </span>
                </div>
              ))}
            </Section>
          </div>
        )}
        <Deroule steps={p.steps} temps={m} />
      </Ingredients>
      <Pied>{geste}</Pied>
    </>
  );
}

/** Ce que la fiche dit avant sa liste : ce qui lui manque. */
const Avis = ({ children }: { children: ReactNode }) => (
  <div className="co-sansrecette">
    <Icone nom="info" />
    <span>{children}</span>
  </div>
);

/** Les lignes « à ranger » identiques, comptées une fois. */
function regrouper<L extends { location: unknown; quantite: string; boites: string | null }>(
  lignes: readonly L[],
): { l: L; n: number }[] {
  const out: { l: L; n: number }[] = [];
  for (const l of lignes) {
    const deja = out.find((o) => o.l.location === l.location && o.l.quantite === l.quantite && o.l.boites === l.boites);
    if (deja) deja.n += 1;
    else out.push({ l, n: 1 });
  }
  return out;
}

/* ──────────────────────────────────────────────────────────────── la sortie */

/**
 * LE DERNIER ÉCRAN DE LA CUISSON — T99, demandé le 24/09 au sortir d'une
 * ratatouille : « même arrivé au bout de la recette je n'ai pas eu de message
 * pour la clore ».
 *
 * TROIS DESTINATIONS, ET L'ÉCRAN LES NOMME TOUTES LES TROIS. Les assiettes —
 * les parts du soir, qu'on ne range pas —, le frigo pour ce qui se mange dans
 * les jours qui viennent, le congélateur pour le surplus. C'est le découpage
 * que la demande décrivait mot pour mot, et `sortie.vue.ts` le calcule à partir
 * de ce que la recette et le foyer déclaraient déjà.
 *
 * LA QUESTION EST « AVEZ-VOUS SUIVI », PAS « AVEZ-VOUS CUISINÉ ». Les deux
 * réponses journalisent : le plat a été fait dans les deux cas, et faire
 * dépendre le décompte de l'obéissance à une suggestion serait la meilleure
 * façon de perdre des cuissons. Ce qui change entre les deux, c'est ce que la
 * base apprend du RANGEMENT — « suivie » écrit les `location` proposées, et
 * c'est le seul chemin de l'app vers un `location: "congelo"` ; « autre » les
 * laisse au frigo, là où la prudence de T87 les mettait déjà.
 *
 * PAS DE TROISIÈME BOUTON POUR PASSER. Un « plus tard » en un doigt rendrait
 * exactement l'écran d'avant — celui qui ne disait rien — et c'est ce qu'on
 * répare. La porte de sortie sans réponse existe quand même, et c'est
 * « ‹ Le guide » : elle ne journalise rien et laisse la fiche à sa dernière
 * étape, d'où « Terminer » ramène ici.
 */
function Sortie({
  p,
  parts,
  f,
  foyer,
  catalogue,
  stock,
  sachets = false,
  revenir,
  repondre,
  fermer,
}: {
  p: Plat;
  parts: number;
  f: number;
  foyer: Foyer;
  /** Ce que le dépôt porte déjà — ses boîtes ne sont pas libres (T109). */
  stock: Jeu["stock"];
  /** T142 — une fournée part en sachets de congélation, pas en boîtes. */
  sachets?: boolean;
  /** T198 — pour lire les sacs au stock. */
  catalogue?: Catalogue;
  revenir: () => void;
  repondre: (
    rangement: RangementLot[] | null,
    marque?: "suivie" | "autre",
    opts?: { rienGarde?: boolean; rester?: boolean },
  ) => Promise<Issue>;
  fermer: () => void;
}) {
  // T198 — LES SACS QUI RESTENT AU STOCK : un sac rangé ne revient pas.
  const placard = usePlacard(catalogue ?? null);
  const enReserve = placard ? sacsEnReserve(placard, catalogue) : null;
  const v = vueDeLaSortie(p, parts, f, foyer, stock, sachets, enReserve == null ? new Map() : new Map([[SACS, enReserve]]));
  // « J'AI FAIT AUTREMENT » POSE LA QUESTION, au lieu de fermer la recette sur
  // un rangement que personne n'a dit (le frigo par défaut). Puis il montre ce
  // qu'il a retenu : c'est le témoin que le 07/11 réclamait — « je ne sais pas
  // ce qui a été stocké, ni comment ».
  const [autrement, setAutrement] = useState(false);
  const [note, setNote] = useState<Issue | null>(null);
  const [reponses, setReponses] = useState<Map<number, OuEstParti>>(new Map());
  const restes = restesDeLaSortie(p, v.lots);
  if (autrement)
    return (
      <Autrement
        p={p}
        restes={restes}
        reponses={reponses}
        note={note}
        choisir={(emit, ou) => setReponses(new Map(reponses).set(emit, ou))}
        revenir={() => setAutrement(false)}
        valider={() => {
          const { rangement, rienGarde } = rangementDesReponses(p, restes, reponses);
          void repondre(rangement, "autre", { rienGarde, rester: true }).then(setNote);
        }}
        fermer={fermer}
      />
    );
  return (
    <>
      <Tete retour="Le guide" onRetour={revenir} titre={p.titre} />
      <div className="co-corps">
        <Pile>
        <div className="co-encart">
          <Icone nom="info" />
          <span>
            <b>C’est prêt.</b>{" "}
            {/* Une base — un pain, un bouillon — ne passe pas à table ce soir :
                « 2,5 parts passent à table » sous un pain de mie se contredisait. */}
            {p.role === "base" ? null : <>{fmt(v.table)} parts passent à table.</>}
          </span>
        </div>

        {v.rien ? (
          /* 23 plats du corpus sur 138 ne déclarent aucun `emit`. Se taire ici
             laisserait croire à un écran qui n'a pas fini de charger ; la
             phrase dit que le vide est une réponse. */
          <Note>Rien à mettre de côté pour cette recette&nbsp;: tout part dans les assiettes.</Note>
        ) : (
          <Section titre="Et le reste se range">
            {v.lots.map((l, n) => (
              <div key={`${l.emit}-${l.location}-${n}`} className="co-lot">
                <Icone nom={iconeEspace(l.location)} />
                <span className="corps">
                  <div className="nom">
                    {nomEspace(l.location)} · {quantiteDuLot(l)}
                  </div>
                  {/* LE GESTE, ET PAS SEULEMENT LA DESTINATION. « Au congélateur »
                      laisse la question qu'on se pose vraiment, les mains pleines :
                      dans quoi. Muet quand le foyer n'a déclaré aucun contenant
                      pour cet espace — inventer une boîte serait pire que de se
                      taire. */}
                  {l.boites.length ? <div className="ou">{phraseDesBoites(l.boites)}</div> : null}
                  {/* T109 — LE MANQUE SE DIT, au lieu de proposer une boîte
                      qu'on n'a plus : « il manque 2 × … : sacs congélation ? ». */}
                  {l.manque ? <div className="ou">⚠ {phraseDuManque(l.manque)}</div> : null}
                  {/* La phrase de la recette, à l'instant où elle sert. */}
                  {l.note ? <div className="ou">{l.note}</div> : null}
                </span>
                {l.garde != null ? (
                  <span>
                    <div className="q">{l.garde} j</div>
                    <div className="src">à manger</div>
                  </span>
                ) : null}
              </div>
            ))}
          </Section>
        )}
        </Pile>
      </div>
      {/* LES DEUX RÉPONSES RESTENT SOUS LE POUCE, comme le bouton du guide qui
          mène ici : sous trois restes à ranger, il fallait défiler pour finir. */}
      <Pied>
        <Pile espace="s">
          {/* CE QUE LE BOUTON FAIT VRAIMENT, ÉCRIT AVEC LUI (24/09) : ces effets
              partaient sans que personne ne les annonce. */}
          <Note>Les ingrédients sortent du stock, et le plat quitte la liste des prévus.</Note>
          {v.rien ? (
            <Bouton variante="primaire" large onClick={() => void repondre(null)}>
              C’est fait
            </Bouton>
          ) : (
            <>
              <Bouton variante="primaire" large onClick={() => void repondre(v.lots, "suivie")}>
                C’est rangé comme ça
              </Bouton>
              {/* Les deux réponses ferment la recette ; celle-ci dit seulement
                  qu'on ne sait pas encore où les boîtes sont parties. */}
              <Bouton large onClick={() => setAutrement(true)}>
                J’ai fait autrement
              </Bouton>
            </>
          )}
        </Pile>
      </Pied>
    </>
  );
}

/**
 * « J'ai fait autrement » : où chaque reste est parti, puis ce qui est noté.
 *
 * UNE QUESTION PAR RESTE, QUATRE RÉPONSES, AUCUNE PRÉCOCHÉE. Précocher la
 * proposition qu'on vient de refuser ferait valider d'un doigt distrait ce que
 * le bouton disait justement ne pas être vrai. « Noter » attend donc que
 * chaque reste ait sa réponse.
 */
function Autrement({
  p,
  restes,
  reponses,
  note,
  choisir,
  revenir,
  valider,
  fermer,
}: {
  p: Plat;
  restes: readonly Reste[];
  reponses: ReadonlyMap<number, OuEstParti>;
  /** La réponse est partie : l'écran devient le récapitulatif. */
  note: Issue | null;
  choisir: (emit: number, ou: OuEstParti) => void;
  revenir: () => void;
  valider: () => void;
  fermer: () => void;
}) {
  const complet = restes.every((r) => reponses.has(r.emit));
  const aujourdhui = new Date();
  if (note)
    return (
      <>
        <Tete titre={p.titre} />
        <div className="co-corps">
          <div className="co-encart">
            <Icone nom="info" />
            {/* LE RÉCAPITULATIF NE MENT PAS SUR SA PROPRE ISSUE : une cuisson
                déjà notée sur ce créneau n'est pas écrite deux fois. */}
            <span>
              {note === "note" ? (
                <>
                  <b>C’est noté.</b> Ses ingrédients sont sortis du stock.
                </>
              ) : note === "deja" ? (
                <>
                  <b>Déjà noté</b> pour ce repas : rien n’a changé dans le stock.
                </>
              ) : (
                <>
                  <b>Rien n’est noté</b> : ce plat n’était prévu pour aucun repas.
                </>
              )}
            </span>
          </div>
          {(note === "note" ? restes : []).map((r) => {
            const ou = reponses.get(r.emit) ?? null;
            return (
              <div key={r.emit} className={`co-lot${ou === null ? " mange" : ""}`}>
                <Icone nom={ou ? iconeEspace(ou) : "info"} />
                <span className="corps">
                  <div className="nom">
                    {r.nom} · {quantiteDuReste(r)}
                  </div>
                  <div className="ou">{phraseDuReste(r, ou, aujourdhui)}</div>
                </span>
              </div>
            );
          })}
        </div>
        <Pied>
          <Pile espace="s">
            <Bouton variante="primaire" large onClick={fermer}>
              Terminer
            </Bouton>
            {note === "note" && restes.some((r) => reponses.get(r.emit)) ? (
              <Bouton large onClick={() => aller({ ecran: "stock" }, true)}>
                Voir dans le stock
              </Bouton>
            ) : null}
          </Pile>
        </Pied>
      </>
    );
  return (
    <>
      <Tete retour="La proposition" onRetour={revenir} titre={p.titre} />
      <div className="co-corps">
        <Section titre="Où est parti le reste ?">
          {restes.map((r) => (
            <div key={r.emit} className="co-lot co-ou">
              <div className="nom">
                {r.nom} · {quantiteDuReste(r)}
              </div>
              <Choix
                nom={`Où est parti : ${r.nom}`}
                valeur={reponses.has(r.emit) ? (DESTINATIONS.find((d) => d.ou === reponses.get(r.emit))?.label ?? null) : null}
                choix={DESTINATIONS.map((d) => ({ valeur: d.label, nom: d.label }))}
                onChange={(label) => choisir(r.emit, DESTINATIONS.find((d) => d.label === label)!.ou)}
              />
            </div>
          ))}
        </Section>
      </div>
      <Pied>
        <Bouton variante="primaire" large inactif={!complet} onClick={valider}>
          Noter
        </Bouton>
      </Pied>
    </>
  );
}

/* ─────────────────────────────────────────────────────────── les ingrédients */

/** Les poids qu'on dit d'un coup d'œil sur un fond de sac. */
const POIDS = [50, 150, 300, 500, 1000] as const;

/** T207 — les provenances qu'un doigt peut démentir : ce que le stock, le
 *  relevé ou la carte de 15 h tiennent pour là. Pas « placard » (le sel, que
 *  le catalogue tient pour toujours là), ni « base » (le dépôt la porte). */
const LA = new Set(["en stock", "au garde-manger", "déjà là"]);

function Ingredients({
  p,
  parts,
  midi = 0,
  f,
  jeu,
  i,
  tient,
  choix = {},
  choisir,
  calc,
  regle = false,
  regler,
  children,
}: {
  /** Le calcul de la semaine : d'où sort la base d'une ligne faite maison. */
  calc?: Calcul;
  /** T167 — la farine prise, par `ref`, et le geste qui la change. */
  choix?: Readonly<Record<string, string>>;
  choisir?: (ref: string, id: string) => void;
  /** T235 — la quantité se règle avant de cuisiner ; en cours de route, elle est
   *  dans la casserole. */
  regle?: boolean;
  regler?: ((parts: number | null) => void) | undefined;
  /** Le créneau de la fiche : la provenance lit ce que la carte de 15 h y
   *  disait là (`Jeu.dejaLa`), comme la liste de courses. */
  i: number;
  p: Plat;
  parts: number;
  /** T142 — les parts mises de côté pour demain midi, comprises dans `parts`. */
  midi?: number;
  f: number;
  // LE JEU, ET PLUS LE SEUL CATALOGUE : la provenance d'un ingrédient dépend de
  // ce qu'il reste au garde-manger, que le rejeu du journal repose sur le jeu.
  jeu: Jeu;
  /** Ce que le résumé glisse entre la liste et le crédit — T91. Un enfant
   *  plutôt qu'un second bloc collé dessous, parce que le crédit FERME la
   *  fiche : posé après le déroulé, il resterait dernier ; posé avant, il
   *  couperait la lecture en deux. */
  children?: ReactNode;
  /** L'ustensile ET s'il tient — T112, avant de cuisiner. Absent (la liste
   *  rouverte en cours de route), la ligne « À sortir » reste neutre. */
  tient?: Recipient | null;
}) {
  const produit = +(p.portions * f).toFixed(1);
  const [jEnAi, setJEnAi] = useState<{ id: string; nom: string } | null>(null);
  const [pese, setPese] = useState<string | null>(null);
  // « LE RESTE SE GARDE » SEULEMENT QUAND LA RECETTE DIT QUOI GARDER (T221) :
  // la même page annonçait un reste, puis « rien à mettre de côté ».
  const garde = !miseEnPlace(p, parts, f, jeu.catalogue.foyer).rien;
  const ustensile = aSortir(p);
  const cr = credit(p);
  // CE QUI EST LÀ, ACHATS RANGÉS COMPRIS : c'est ce que « j'en ai » écrit.
  const placard = usePlacard(jeu.catalogue);
  const enStock = placard ? new Set(placard.parIngredient.keys()) : undefined;
  const table = aTable(jeu, p, parts, i, enStock);
  return (
    <div className="co-corps">
      {regler ? (
        <Section titre="Combien de parts ?">
          <Rangee>
            <Compteur
              nom="parts à cuisiner"
              valeur={produit}
              min={p.lotEntier ? p.portions : 1}
              max={99}
              pas={p.lotEntier ? p.portions : 1}
              onChange={regler}
            />
            {regle ? <Bouton variante="discret" onClick={() => regler(null)}>Comme d’habitude</Bouton> : null}
          </Rangee>
        </Section>
      ) : null}
      <div className="co-encart">
        <Icone nom="info" />
        <span>
          {produit > parts + 0.05 ? (
            <>
              <b>{regle ? "On cuisine" : "Recette entière :"} {fmt(produit)} parts.</b> {phraseDesParts(parts, midi, garde)}{" "}
            </>
          ) : (
            <>
              <b>Pour {fmt(parts)} parts.</b> {midi ? phraseDesParts(parts, midi, false) : null}{" "}
            </>
          )}
          {/* LE RÔLE, DANS LA LIGNE QUI PORTE DÉJÀ LES PARTS, parce que c'est
              cette phrase-là qu'il corrige : « on en cuisine 6 » ne veut pas
              dire six dîners quand la recette compte ses parts en
              accompagnement. Muette sur un plat — 121 fiches sur 138. */}
          {phraseDuRole(p)}
        </span>
      </div>
      {/* T159 — LE CRÉDIT OUVRE LA FICHE (il la fermait depuis T73). Le
          24/10, le foyer a voulu vérifier des recettes dans le livre : il faut
          le livre et la page sous les yeux, sans descendre sous les
          ingrédients — et savoir tout de suite quand il n'y a pas de livre. */}
      {cr.texte ? (
      <div className="co-credit">
        {cr.url ? (
          <a href={cr.url} target="_blank" rel="noreferrer">
            {cr.texte}
          </a>
        ) : (
          cr.texte
        )}
      </div>
      ) : null}
      {/* T74 — « à sortir avant de commencer », sur la FICHE et pas sur
          l'étape : le guide se lit à bout de bras et tout ce qui n'est pas
          l'étape en cours y est du bruit. Muet sur les 72 plats sans
          vaisselle. */}
      {ustensile && (
        <div className={`co-sortir${tient && !tient.tient ? " deborde" : ""}`}>
          <Icone nom={tient && !tient.tient ? "alerte" : "info"} />
          <span>
            À sortir : <b>{ustensile}</b>
            {/* LA MÊME LIGNE, PAS UNE SECONDE. Le récipient et la question de
                savoir s'il suffit se lisent ensemble, au moment où la main va
                le chercher dans le placard. */}
            {tient ? <span className="tient">{tient.phrase}</span> : null}
          </span>
        </div>
      )}
      <div className="co-ing">
        {p.ingredients.map((x) => {
          const maison = maisonDeLaLigne(jeu, i, p, x, f);
          const faite = maison?.choisi ? calc?.maison.find((m) => m.creneau === i && m.ingredient === maison.id) : undefined;
          // UNE LIGNE FAITE MAISON N'EST PLUS À ACHETER NI À VÉRIFIER : la base la
          // remplace, prise au stock ou à préparer. Les remplaçants ne s'y mêlent pas.
          const prov: Provenance = faite
            ? { label: faite.depuis === "stock" ? "fait maison · du stock" : "fait maison · à préparer", acheter: false }
            : provenanceIngredient(jeu, x, { i, plat: p.id }, enStock, choix[x.ref]);
          const pris = prov.avec?.id ?? x.id;
          // La quantité DU REMPLAÇANT : 3 c. à s. de miel pour 2 de sirop ; et
          // T198, en grammes quand la pièce sort d'un sachet surgelé.
          const avecR = ligneAvecRemplacant(x, prov.avec, (id) => jeu.catalogue.rayons.aliases[id] ?? id);
          const xq = avecR.ing;
          // T167 — UN FOND PESÉ QUI NE SUFFIT PAS SE COMPLÈTE avec l'autre
          // option présente : « 200 g d'épeautre, puis 175 g de T110 ».
          const parts =
            x.remplacants?.length && x.unit === "g" && placard
              ? repartir(
                  x,
                  x.qty * f,
                  (id) => {
                    const e = placard.parIngredient.get(id);
                    if (e) return e.grammes;
                    return jeu.catalogue.rayons.placard.includes(id) || jeu.gardeManger.includes(id) ? null : 0;
                  },
                  (id) => jeu.catalogue.rayons.aliases[id] ?? id,
                  choix[x.ref] ?? prov.avec?.id ?? null,
                )
              : [];
          const complete = parts.length > 1;
          const court = prov.acheter || complete || faite
            ? null
            : resteCourt(placard?.parIngredient.get(jeu.catalogue.rayons.aliases[pris] ?? pris), {
                qty: xq.qty * f,
                unit: xq.unit,
              });
          // `key` sur `ref` ET PAS SUR `id` : onze plats portent deux lignes du
          // même ingrédient — la farine de la pâte et celle de la crème — et
          // React recevait deux fois la même clé. C'est `ref` qui les
          // distingue, et elle n'existait pas avant T72.
          return (
            <div key={x.ref} className="l">
              <span className="nom">
                {x.nom}
                {/* T167 — LES FARINES QUI SE REMPLACENT, À UN DOIGT. Celle qui
                    est en stock est prise d'office ; toucher l'autre la prend,
                    et c'est elle que la cuisson retirera du stock. */}
                {x.remplacants?.length && choisir ? (
                  <span className="co-avec" role="radiogroup" aria-label={`${x.nom} : avec quoi`}>
                    <span className="k">avec</span>
                    {options(x).map((o) => (
                      <button
                        key={o.id}
                        role="radio"
                        aria-checked={o.id === pris}
                        className={`co-avec-puce${o.id === pris ? " choisi" : ""}`}
                        onClick={() => choisir(x.ref, o.id)}
                      >
                        {o.id === x.id ? nomDeLOriginal(x, jeu.catalogue.plats) : o.nom}
                      </button>
                    ))}
                  </span>
                ) : null}
                {/* « FAIT MAISON », D'UN DOIGT, à côté de la ligne achetée : un
                    savoir-faire acquis l'a rendu possible, et le choix se range
                    sur ce repas. Muet sans lui. */}
                {maison ? (
                  <Choix
                    nom={`${x.nom} : d’où`}
                    valeur={maison.choisi ? "maison" : "achete"}
                    choix={[
                      { valeur: "achete", nom: "acheté" },
                      { valeur: "maison", nom: "fait maison" },
                    ]}
                    onChange={(v) => void faireMaison(base, jeu, i, maison.id, v === "maison")}
                  />
                ) : null}
                {faite && maison ? (
                  <span className="co-complete">{`${maison.base} : ${fmt(maison.quantite.amount)} ${maison.quantite.unit}`}</span>
                ) : null}
                {complete ? (
                  <span className="co-complete">
                    {parts
                      .map((pt, n) => `${n ? "puis " : ""}${Math.round(pt.qty)} g de ${pt.remplacant ? pt.remplacant.nom : nomDeLOriginal(x, jeu.catalogue.plats)}`)
                      .join(", ")}
                  </span>
                ) : null}
              </span>
              <span className="q">
                {complete
                  ? parts.map((pt) => `${Math.round(pt.qty)} g`).join(" + ")
                  : quantiteACuire(jeu.catalogue, xq, f)}
                {avecR.pieces != null && !complete ? (
                  <span className="co-soit">{` (${fmtPieces(avecR.pieces * f)} ${nomCourt(x.nom)})`}</span>
                ) : null}
              </span>
              {/* « À ACHETER » SE TOUCHE : si on en a, on le dit ici même, et la
                  ligne passe au vert. L'eau n'a pas d'étiquette. */}
              {prov.acheter && !x.base ? (
                <button
                  className="p acheter"
                  aria-label={`${x.nom} : à acheter — j’en ai`}
                  onClick={() => setJEnAi({ id: pris, nom: prov.avec?.nom ?? x.nom })}
                >
                  à acheter · j’en ai
                </button>
              ) : /^eau(-|$)/.test(x.id) ? null : (
                court ? (
                  /* T167 — « ENTAMÉ » SE TOUCHE : on dit à l'œil ce qu'il en
                     reste, et la ligne se complète si ça ne suffit pas. */
                  <button
                    className="p peu"
                    aria-label={`${prov.avec?.nom ?? x.nom} : ${court} — dire combien il en reste`}
                    onClick={() => setPese(pese === x.ref ? null : x.ref)}
                  >
                    {court}
                  </button>
                ) : !prov.acheter && LA.has(prov.label) ? (
                  /* T207 — « EN STOCK » SE TOUCHE AUSSI : c'est sur la fiche,
                     le placard ouvert, qu'on voit qu'il n'y en a plus. La
                     ligne repasse « à acheter » (ou prend son remplaçant) et
                     la liste de courses le rachète. */
                  <button
                    className="p"
                    aria-label={`${prov.avec?.nom ?? x.nom} : ${prov.label} — il en reste ?`}
                    onClick={() => setPese(pese === x.ref ? null : x.ref)}
                  >
                    {prov.label}
                  </button>
                ) : (
                  <span className={`p ${prov.acheter ? "acheter" : ""}`}>{prov.label}</span>
                )
              )}
              {pese === x.ref ? (
                <span className="co-pese" role="group" aria-label="Il en reste combien, en tout ?">
                  <span className="k">Il en reste combien, en tout&nbsp;?</span>
                  <button
                    className="co-avec-puce"
                    onClick={() => {
                      void jeNenAiPlus(base, jeu.catalogue.rayons.aliases[pris] ?? pris, cleDuCreneau(jeu, i));
                      setPese(null);
                    }}
                  >
                    plus du tout
                  </button>
                  {(court || xq.unit === "g" || xq.unit === "kg" ? POIDS : []).map((g) => (
                    <button
                      key={g}
                      className="co-avec-puce"
                      onClick={() => {
                        void observerPoids(base, jeu.catalogue.rayons.aliases[pris] ?? pris, g);
                        setPese(null);
                      }}
                    >
                      {g >= 1000 ? "1 kg ou plus" : `~${g} g`}
                    </button>
                  ))}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      {/* MONTÉ EN PERMANENCE, ET C'EST LE CORRECTIF : démonté à la fermeture du
          panneau, il emportait avec lui le toast « ajouté au stock » — le doigt
          touchait « Ajouter » et rien ne se voyait. */}
      <AjouterAuStock
        catalogue={jeu.catalogue}
        ouvrirSur={jEnAi?.id ?? null}
        nomDepart={jEnAi?.nom}
        onFerme={() => setJEnAi(null)}
      />
      {children}
      {/* À TABLE — ce qu'il faut À CÔTÉ, sous les ingrédients et pas dedans.
          « Il manque toujours les accompagnements, je n'ai pas un repas
          complet » (22/09) : la fiche listait ce qui entre dans le plat et
          s'arrêtait là, alors que le riz et la salade verte des escalopes
          décident autant du repas que les 500 g de champignons.

          DEUX LISTES ET PAS UNE, parce que ce ne sont pas les mêmes gestes ni
          les mêmes quantités : ce qui est au-dessus se pèse et se mélange, ce
          qui est ici se pose sur la table à côté, et se compte pour ceux qui
          sont là ce soir plutôt que pour le lot cuisiné (cf. `aTable`).
          Muet sur les plats qui ne le disent pas — se taire dit « on ne sait
          pas », une section vide dirait « rien à ajouter ». */}
      {table.length > 0 && (
        <div className="co-atable">
          <div className="tt">À table, à côté</div>
          {table.map((x) => (
            <div key={x.id} className="l">
              <span className="nom">{x.nom}</span>
              <span className="q">{x.quantite}</span>
              <span className={`p ${x.prov.acheter ? "acheter" : ""}`}>{x.prov.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────── le déroulé, en lecture */

/**
 * La suite des gestes, sans les faire — T91.
 *
 * LES GESTES ET LEURS MINUTES, RIEN DE PLUS. Pas d'astuce, pas d'encart
 * enfant, pas de chauffe : le guide les donne au moment où ils servent, c'est-
 * à-dire l'étape sous la main, et les empiler ici rendrait douze écrans en un
 * seul. La question du résumé n'est pas « comment on fait » mais « qu'est-ce
 * que ça me demande » — et ça, ça tient dans une liste numérotée.
 *
 * MUET SANS ÉTAPES, et la fiche l'a déjà dit plus haut : le plat entré « niveau
 * plan » porte sa phrase entre le titre et les quantités (T78). Un bloc
 * « Le déroulé » vide juste en dessous répéterait le manque en ayant l'air
 * d'une panne.
 */
function Deroule({
  steps,
  temps,
}: {
  steps: Etape[];
  temps: { total: number; libre: number };
}) {
  if (!steps.length) return null;
  return (
    <div className="co-etapes">
      <div className="tete">
        {/* LE TEMPS N'EST PAS DANS LE KICKER, et ce n'est pas un détail de
            goût : `.co-kicker` passe en capitales, et « 1 h » y devient
            « 1 H ». Un titre de bloc se crie, une durée se lit. */}
        <span className="co-kicker">Le déroulé</span>
        <span className="d">
          {steps.length} étape{steps.length > 1 ? "s" : ""} · {duree(temps.total)}
          {/* CE QUI FAIT DIRE OUI UN MARDI SOIR. Voir `tempsDuPlat` : le total
              seul se lit comme un refus, alors que l'essentiel de l'heure se
              passe souvent sans personne devant. */}
          {temps.libre ? `, dont ${duree(temps.libre)} sans surveiller` : ""}
        </span>
      </div>
      {steps.map((e, n) => (
        <div key={e.id} className="l">
          <span className="n">{n + 1}</span>
          <span className="a">{e.action}</span>
          {e.minutes ? <span className="m">{duree(e.minutes)}</span> : null}
        </div>
      ))}
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────── le guide */

function Guide({
  p,
  foyer,
  catalogue,
  steps,
  etape,
  repas,
  cle,
  clesM,
  fin,
  avant,
  f,
}: {
  p: Plat;
  foyer: Foyer;
  /** T140 : pour dire « 1 boîte entière » à l'étape comme dans la liste. */
  catalogue: Catalogue;
  steps: Etape[];
  etape: number;
  repas: string;
  cle: string;
  /** La clé du minuteur de chaque étape, dans leur ordre. */
  clesM: readonly string[];
  /** La dernière étape est faite — T99. Le guide ne journalise plus rien
   *  lui-même : il passe la main à la sortie, qui pose la question. */
  fin: () => void;
  /** « ‹ » sur l'étape 1 : revenir à la mise en place — T112. */
  avant: () => void;
  /** Le facteur de la fiche — celui de la liste des ingrédients — T113. */
  f: number;
}) {
  const e = steps[etape]!;
  const etats = useObjets<EtatMinuteur>(clesM);
  const cleM = clesM[etape]!;
  const etat = etats?.[etape] ?? null;
  const maintenant = useHorloge(!!etats?.some((x) => x && "fin" in x));
  const ailleurs = minuteursAilleurs(etats ?? [], etape, maintenant);

  // T82 — l'app rouverte sur un minuteur qui courait déjà. `armer` est
  // idempotente sur l'échéance, donc cet effet ne défait pas ce que le doigt
  // vient de faire ; `false` dit qu'aucun geste ne le porte, et seul le bandeau
  // s'arme alors — le son, lui, exige une interaction et ne se rattrape pas.
  //
  // AUCUN NETTOYAGE AU DÉMONTAGE, ET C'EST LE POINT DU TICKET. Avancer d'une
  // étape pendant que la casserole mijote est le cas NORMAL — c'est même ce que
  // « sans surveiller » invite à faire. Désarmer en quittant l'étape retirerait
  // l'alarme exactement quand elle sert ; ce qui la retire, c'est la pause, le
  // relancement, ou l'échéance atteinte.
  useEffect(() => {
    // TOUTES LES ÉTAPES, PAS LA SEULE QU'ON LIT (T223) : rouverte à l'étape 3,
    // l'app oubliait la casserole de l'étape 1.
    etats?.forEach((x, n) => {
      const fin = aArmer(x, Date.now());
      if (fin !== null) armer(clesM[n]!, fin, false);
    });
  }, [clesM.join("\n"), etats]);

  const { reste, total } = avancement(steps, etape);
  const chauffe = chauffeDe(e);
  // « Outil : four » sous « Chauffe : Four » dit deux fois la même chose.
  // L'ÉTAPE QUI N'A PAS SON OUTIL LE DIT, avec les mots de `compile.py` — et un
  // « On l'a » sur « Ce qu'on sait faire » la fait nommer l'outil déclaré.
  const outilDit = outilDe(foyer, e) ?? (outilsQuiManquentALEtape(catalogue)(e).length ? AUCUN_OUTIL : null);
  const outil =
    outilDit && outilDit.texte.toLowerCase() === chauffe.nom.toLowerCase() && !outilDeclare(catalogue, e) ? null : outilDit;
  // Le minuteur demande DEUX conditions, et elles ne disent pas la même chose :
  // qu'il y ait une durée à compter, et que la compter serve à quelque chose.
  const avecMinuteur = e.minutes > 0 && minuteurUtile(e);
  const m = minuteur(etat ?? null, e.minutes, maintenant);
  const dernier = etape === steps.length - 1;
  const quantites = quantitesDeLEtape(p, etape, f, catalogue);

  const bouger = (d: number) => {
    if (d > 0 && dernier) {
      // LA DERNIÈRE ÉTAPE OUVRE LA SORTIE, ELLE NE JOURNALISE PLUS — T99.
      //
      // Le stock descend toujours en un seul endroit, mais ce n'est plus ici :
      // c'est la réponse à la sortie. Ce bouton engageait les trois effets et
      // rendait la main sans un mot, si bien qu'une cuisson journalisée et une
      // cuisson refusée quittaient le même écran de la même façon.
      //
      // L'AVANCEMENT NE S'EFFACE PLUS ICI NON PLUS, et c'est ce qui rend cet
      // écran rattrapable : tant que la sortie n'a pas répondu, la fiche est
      // restée à sa dernière étape, donc « Terminer » y ramène.
      fin();
      return;
    }
    // « ‹ » SUR L'ÉTAPE 1 RAMÈNE À LA MISE EN PLACE — T112. Le bouton était
    // grisé là, faute d'avant ; il y en a un maintenant, et c'est le seul
    // chemin pour revoir ce qu'il fallait sortir sans quitter la cuisson.
    if (d < 0 && etape === 0) {
      avant();
      return;
    }
    // PASSER À LA SUITE, C'EST AVOIR ENTENDU : un minuteur fini ne suit pas.
    if (d > 0 && m.sonne) faireTaire(etape);
    void poserReglage(cle, Math.max(0, Math.min(steps.length - 1, etape + d)));
  };

  /** Le bruit s'arrête, et le minuteur de cette étape revient à zéro. */
  const faireTaire = (n: number) => {
    arreter();
    void poserReglage(clesM[n]!, null);
  };

  return (
    <div className="co-etape">
      <div className="bandeau">
        <span>À table {hhmm(heureDe(repas))}</span>
        <em>
          reste {duree(reste)} sur {duree(total)}
        </em>
      </div>
      {/* T223 — CE QUI TOURNE AILLEURS, EN TÊTE DE CHAQUE ÉTAPE. Toucher ramène à
          l'étape ; quand c'est fini, on l'arrête d'ici. */}
      {ailleurs.map((a) =>
        a.sonne ? (
          <div key={a.etape} className="co-encart enfant co-sonne" role="alert">
            <Icone nom="cloche" />
            <span>
              <b>Étape {a.etape + 1} : minuteur terminé.</b> {steps[a.etape]!.action}
            </span>
            <Bouton onClick={() => faireTaire(a.etape)}>Arrêter</Bouton>
          </div>
        ) : (
          <button
            key={a.etape}
            className="co-ailleurs"
            aria-label={`Minuteur de l’étape ${a.etape + 1}, y revenir`}
            onClick={() => void poserReglage(cle, a.etape)}
          >
            <Icone nom="minuteur" />
            <span className="a">
              Étape {a.etape + 1} · {steps[a.etape]!.action}
            </span>
            <b>{mmss(a.reste)}</b>
          </button>
        ),
      )}
      <div className="co-kicker accent">
        Étape {etape + 1} sur {steps.length}
      </div>
      <div className={`geste${e.action.length > 90 ? " long" : ""}`}>{e.action}</div>
      <div className="texte">
        {/* « Sans surveiller » est la seule chose qui sépare une journée de
            90 minutes tenable d'une autre qui ne l'est pas. */}
        {e.surveille ? "" : "Sans surveiller. "}
        {e.minutes ? `${e.minutes} min.` : ""}
      </div>

      {/* L'ASTUCE SOUS LE GESTE, EN CORPS DE TEXTE, ET JAMAIS DANS LE TITRE.
          Elle y était : 196 étapes du corpus portaient leur explication soudée
          à `action`, que cet écran rend en Caprasimo 27 px. Le geste se lit à
          bout de bras et doit tenir en un coup d'œil ; le pourquoi se lit
          après, une fois qu'on sait quoi faire, et n'a pas à peser le même
          poids typographique. Pas un encart coloré non plus — un encart dit
          « attention », et une astuce ne prévient de rien. */}
      {/* CE QUE L'ÉTAPE PREND, SOUS LE GESTE — T113. Avant l'astuce : on
          verse avant de se demander pourquoi. Même échelle que la liste des
          ingrédients (`quantitesDeLEtape`). `null` le dit en une ligne
          discrète, `[]` se tait — voir `SANS_USES`. */}
      {quantites?.length ? (
        <div className="co-qetape">
          {quantites.map((x) => (
            <div key={x.ref} className="l">
              <span className="q">{x.quantite}</span>
              <span className="nom">
                {x.nom}
                {x.aussi.length ? <span className="aussi"> · {phraseAussi(x.aussi)}</span> : null}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {e.astuce ? <div className="co-astuce">{e.astuce}</div> : null}

      {e.enfant ? (
        <div className="co-encart enfant">
          <Icone nom="enfant" />
          <span>
            <span className="co-kicker">
              Avec l’enfant{e.enfantDes ? ` · dès ${e.enfantDes} mois` : ""}
            </span>
            <br />
            {e.enfant}
          </span>
        </div>
      ) : null}

      {e.porteAssaisonnement && p.bebe ? (
        <div className="co-encart">
          <Icone nom="info" />
          <span>
            Prélever la portion bébé <b>avant</b> d’assaisonner — {p.bebe}
          </span>
        </div>
      ) : null}

      <div className="vide" />

      {/* L'OUTIL SE LIT AU-DESSUS DES RÉGLAGES, PAS DANS LA LIGNE DU GESTE.
          Les deux derniers blocs de l'écran sont ceux sur lesquels la main
          part — le récipient qu'on attrape, le feu qu'on règle, le minuteur
          qu'on lance — et les garder ensemble en bas les met dans le pouce.
          Complémentaire de « Chauffe » plutôt que redondant : l'une dit la
          source de chaleur, l'autre dit dans quoi on met. Muet sur 374 étapes
          des 692. */}
      {outil ? (
        <div className="co-outil">
          <Icone nom="ustensile" />
          <span>
            <span className="co-kicker">Outil</span>
            <br />
            {outil.methode ? outil.texte : <b>{outil.texte}</b>}
          </span>
        </div>
      ) : null}

      {chauffe.niveau > 0 || avecMinuteur ? (
        <div className="co-reglages">
          {chauffe.niveau > 0 ? (
            <div>
              <span className="co-kicker">Chauffe</span>
              <div className="chauffe-nom">{chauffe.nom}</div>
              <div className="barres">
                {[1, 2, 3, 4].map((n) => (
                  <i key={n} className={n <= chauffe.niveau ? "on" : ""} />
                ))}
              </div>
            </div>
          ) : null}
          {avecMinuteur ? (
            <button
              className={`co-minuteur${m.actif ? " actif" : ""}`}
              onClick={() => {
                const t = Date.now();
                const suivant = basculerMinuteur(etat ?? null, e.minutes, t);
                // TOUT SE FAIT DANS LE GESTE, AVANT L'ÉCRITURE EN BASE. La
                // politique d'autoplay ne regarde pas l'intention mais la pile
                // d'appels : la même demande de son, passée de l'autre côté
                // d'un `await` de Dexie, est refusée. Même raison pour la
                // permission du bandeau, qu'iOS n'accorde que sous un doigt.
                demanderBandeau();
                const fin = aArmer(suivant, t);
                if (fin !== null) armer(cleM, fin, true);
                else desarmer(cleM);
                void poserReglage(cleM, suivant);
              }}
            >
              <span className="k">
                <span className="co-kicker">Minuteur</span>
                <Icone nom="minuteur" />
              </span>
              <div className="n">{mmss(m.reste)}</div>
              <div className="aide">
                {m.actif
                  ? "en cours"
                  : m.sonne
                    ? "terminé · toucher pour relancer"
                    : m.reste < e.minutes * 60
                      ? "en pause · toucher pour reprendre"
                      : "toucher pour lancer"}
              </div>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* T82 — ce que l'alarme NE peut pas faire ici, et seulement ça. Muette
          quand tout va bien : une ligne qui dirait « armée » à chaque minuteur
          serait lue trois fois puis jamais plus, et cet écran se lit à bout de
          bras. Voir `promesse()` — c'est la doctrine de T78 appliquée à une
          capacité de plateforme plutôt qu'à une lacune du corpus. */}
      {m.actif ? <Aveu /> : null}

      {m.sonne ? (
        <div className="co-encart enfant co-sonne">
          <Icone nom="cloche" />
          <span>
            <b>Minuteur terminé.</b>
          </span>
          {/* « Arrêter » est ICI et pas dans la barre du bas : les deux boutons
              du bas font avancer la recette, et un geste qui ne la fait pas
              avancer n'y a pas sa place. Il ne touche pas au minuteur — celui-ci
              reste « terminé », et se relance par son propre bouton, comme
              avant. Faire taire n'est pas remettre à zéro. */}
          <Bouton onClick={() => arreter()}>Arrêter</Bouton>
        </div>
      ) : null}

      <div className="co-pas">
        <button className="prec" aria-label="Étape précédente" onClick={() => bouger(-1)}>
          ‹
        </button>
        <button className="suiv" onClick={() => bouger(1)}>
          {dernier ? "Terminer" : "C’est fait"}
        </button>
      </div>
    </div>
  );
}

/** Ce que la plateforme sous l'app ne sait pas faire, quand il y a quelque
 *  chose à en dire. Relu à chaque rendu, et c'est voulu : la permission du
 *  bandeau change SOUS l'écran — elle est demandée au premier doigt sur le
 *  minuteur et la réponse arrive une seconde plus tard. L'horloge de 250 ms
 *  qui bat déjà pendant qu'un minuteur court suffit à l'afficher. */
function Aveu() {
  const dire = promesse(plateforme());
  return dire ? <div className="co-promesse">{dire}</div> : null;
}

/** Une horloge qui ne bat QUE pendant qu'un minuteur court. Un `setInterval`
 *  permanent ferait redessiner l'écran toute la nuit pour rien. */
function useHorloge(actif: boolean): number {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    if (!actif) return;
    const h = setInterval(() => setT(Date.now()), 250);
    return () => clearInterval(h);
  }, [actif]);
  return actif ? t : Date.now();
}
