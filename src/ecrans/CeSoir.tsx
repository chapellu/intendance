// Écran « Ce soir » — T128 (Workspace#66).
//
// LA PAUSE DE 15 H, EN UN ÉCRAN. Trois ou quatre plats pour le dîner de 18 h,
// rangés par ce qu'il faut acheter contre ce qui est là ; un doigt sur l'un
// d'eux le pose en silence sur le dîner de ce soir et ouvre sa mise en place
// (T112). Pas d'horizon, pas de créneau, pas de passe : le foyer ne planifie
// pas, et la question de 15 h n'en demande pas.
//
// LE MÊME BLOC VIT EN TÊTE DE L'OUVERTURE DU FIL. « Combien de repas ? » reste
// — c'est « prévoir plusieurs repas », que Workspace#66 garde en option — mais
// il passe second : la porte de la facette s'ouvre sur ce soir.

import { useMemo, useState } from "react";
import { base, jourISO, poserCeMidi, poserCeSoir } from "../db";
import { useCatalogue, useJournal, useSavoir, useSemaine } from "../db/hooks";
import { annulerEvenement, jeNenAiPlus, mangerSansRecette } from "../db/journal";
import { useSortisLaVeille } from "../db/reglages";
import type { Depannage } from "../model/depannage";
import type { Article } from "../model/ici";
import { joue, type Jeu } from "../model/jeu";
import { cuissonsRecentes, SACS, sacsEnReserve, type Evenement } from "../model/journal";
import { HEURE } from "../model/heures";
import { nomDuType } from "../model/plancher";
import { dejeunerDe, JOURS_DE_VARIETE, minuteDuJour, proposerCeMidi, proposerCeSoir, type CarteDuSoir, type PropositionDuSoir, type RepasVise } from "../model/pause";
import type { Savoir } from "../model/scoring";
import { chemin, type CleCreneau } from "../nav/routes";
import { aller } from "../nav/useRoute";
import { Corps } from "../ui/Coquille";
import { Annulable, Bouton, Depliant, LienBouton, Note, Pile, Rangee, Section, Titre, Vide, type Fait } from "../ui/kit";
import { duree } from "../ui/format";
import { LIBELLE_LANCER } from "../ui/phrases";
import {
  attendSansASortir,
  avecLeReste,
  chapeau,
  classeAchats,
  ceQuiAttend,
  ligneACote,
  ligneAchats,
  ligneASortir,
  ligneAvec,
  ligneHeure,
  nomCourt,
  partager,
  raison,
  titreDepannage,
} from "./ceSoir.vue";
import { ligneDeFournee, ligneMidi, partsPourDemain } from "./repas.vue";
import { contenantsLibres } from "./sortie.vue";
import { lotsEnBoites, RESTE_DE_LA_VEILLE, resteDuFrigoAuMidi } from "../model/repas";

/** Combien de cartes « voir plus » déplie. Le reste du catalogue a sa
 *  recherche (le fil) et son index (le répertoire) : ici on choisit un dîner,
 *  on ne feuillette pas. */
const PLUS = 8;

/** Jusqu'à quand le matin propose le midi : une demi-heure après l'heure de
 *  table, pour un déjeuner en retard. */
const FIN_DU_MIDI = (HEURE["dejeuner"] ?? 12 * 60 + 30) + 30;

export interface CeSoirVivant {
  /** Le repas que le bloc propose — le dîner, ou le midi d'aujourd'hui. */
  repas: RepasVise;
  /**
   * Ce qui nourrit déjà ce repas sans rien cuisiner — « le reste de lentilles
   * corail ». Le bloc le dit, et ne propose de cuisiner que si on le demande.
   */
  couvert: string | null;
  /** T232 — de quoi compléter ce reste s'il est léger, ou rien. */
  avec: string;
  jeu: Jeu;
  proposition: PropositionDuSoir;
  /** Le créneau du dîner de ce soir, tel que l'URL de la fiche le nomme. */
  creneau: CleCreneau;
  /** Ce qui est posé sur ce soir, s'il y a quelque chose. */
  pose: string | null;
  /** Le dîner de ce soir a déjà été cuisiné. */
  cuisine: boolean;
  /** T229 — l'événement « On mange ça » de ce repas, s'il y en a un. */
  sansRecette: number | null;
  /** T229 — « On mange ça » : écrit le repas sans recette. `null` : déjà fait. */
  mangerCa: (d: Depannage) => Promise<number | null>;
  /** Pose le plat sur ce soir, PUIS ouvre sa mise en place. */
  lancer: (plat: string) => Promise<void>;
}

/**
 * La proposition de ce soir, montée sur la base.
 *
 * `null` TANT QUE TOUT N'A PAS RÉPONDU — la semaine, le journal, les
 * planchers. Une proposition calculée sur un journal pas encore lu
 * classerait sur un placard vide, puis se réordonnerait sous le doigt : la
 * « main qu'on sait fausse » de Workspace#45, obtenue par accident.
 */
export function useCeSoir(): CeSoirVivant | null {
  return useRepas("diner");
}

/**
 * Le midi d'aujourd'hui, LE MATIN SEULEMENT, et seulement s'il reste à faire.
 *
 * L'APP NE PROPOSAIT QUE LE DÎNER, même à 9 h quand le déjeuner était à
 * préparer. Le matin, « Proposer » ouvre donc sur le midi ; après l'heure de
 * table, il disparaît et « Ce soir » reprend la tête. Un midi déjà cuisiné ne
 * se propose plus.
 */
export function useCeMidi(): CeSoirVivant | null {
  const matin = minuteDuJour(new Date()) < FIN_DU_MIDI;
  const vivant = useRepas("dejeuner", matin);
  if (!matin || !vivant || vivant.cuisine) return null;
  return vivant;
}

function useRepas(repas: RepasVise, actif = true): CeSoirVivant | null {
  const { catalogue } = useCatalogue();
  const { jeu, cuisines } = useSemaine(catalogue);
  const proposition = useProposition(actif ? jeu : null, repas);
  const evts = useJournal();

  if (!jeu || !proposition || !cuisines || !evts || proposition.soir < 0) return null;
  const jour0 = jeu.jours[0]!;
  const iso = jourISO(jour0.date);
  const creneau: CleCreneau = { jour: iso, repas };
  const choix = jeu.choix[proposition.soir] ?? null;

  // CE QUI NOURRIT DÉJÀ LE MIDI : le reste de la veille mis de côté, ou un
  // reste du frigo — ce que la ligne « Midi » du cockpit nomme aussi.
  let couvert: string | null = null;
  let avec = "";
  if (repas === "dejeuner") {
    const de = jeu.deLaVeille?.[proposition.soir] ?? null;
    const reste = resteDuFrigoAuMidi(jeu.catalogue, jeu.stock, iso);
    const type = choix === RESTE_DE_LA_VEILLE && de ? de : reste?.type;
    if (type) avec = ligneAvec(avecLeReste(jeu.catalogue, type, proposition.ici));
    if (choix === RESTE_DE_LA_VEILLE && de) couvert = `le reste de ${jeu.plats[de]?.titre ?? nomDuType(de)}`;
    else if (!joue(choix) && reste) couvert = `le reste au frigo — ${nomDuType(reste.type)}`;
  }

  return {
    repas,
    couvert,
    avec,
    jeu,
    proposition,
    creneau,
    pose: joue(choix) && choix !== RESTE_DE_LA_VEILLE ? choix : null,
    cuisine: cuisines.has(`${creneau.jour}|${creneau.repas}`),
    sansRecette:
      evts.find((e) => e.sorte === "sansRecette" && e.jour === creneau.jour && e.repas === repas)?.id ?? null,
    // L'HORLOGE AU DOIGT, comme `lancer` : « aujourd'hui » n'est pas celui du cache.
    mangerCa: (d: Depannage) => mangerSansRecette(base, jeu.catalogue, d, { jour: jourISO(new Date()), repas }, new Date()),
    lancer: async (plat: string) => {
      // CE QUE LA CARTE DISAIT LÀ PART AVEC LE PLAT : la liste de courses ne
      // demandera que ce qu'elle disait manquer (`DecisionCreneau.ici`).
      const c = [...proposition.cartes, ...proposition.presque, ...proposition.plus].find((x) => x.plat.id === plat);
      // CE SOIR SE LIT SUR L'HORLOGE AU DOIGT, pas sur la fenêtre en cache
      // (T134) : un onglet resté ouvert trois jours posait sur avant-hier.
      // T142 — ET DEMAIN MIDI, quand les boîtes le permettent : le dîner
      // s'agrandit, le déjeuner de demain part sur son reste.
      const pose =
        repas === "dejeuner"
          ? await poserCeMidi(base, jeu.catalogue, plat, c?.ici, new Date())
          : await poserCeSoir(base, jeu.catalogue, plat, c?.ici, new Date(), partsPourDemain(c));
      aller({ ecran: "cuisiner", creneau: pose });
    },
  };
}

/** Ce que la proposition lit, une fois la base répondue. */
export interface MatiereDuSoir {
  jeu: Jeu;
  savoir: Savoir;
  evts: readonly Evenement[];
  sortis: ReadonlySet<string>;
}

/**
 * La matière, sans le calcul — T228. Le relais de Claude propose hors du rendu,
 * une fois par minute au plus : noter tout le corpus coûte trop pour le refaire
 * à chaque écriture d'un écran qui ne l'affiche pas.
 */
export function useMatiereDuSoir(jeu: Jeu | null): MatiereDuSoir | null {
  const savoir = useSavoir(jeu?.catalogue ?? null, jeu);
  const evts = useJournal();
  // CE QUI A ÉTÉ SORTI HIER SOIR a décongelé cette nuit : le « Fait » du geste
  // de la veille rend le lot cuisinable ce soir.
  const sortis = useSortisLaVeille(jeu ? jourISO(jeu.jours[0]!.date) : null);
  return useMemo(() => (jeu && savoir && evts && sortis ? { jeu, savoir, evts, sortis } : null), [jeu, savoir, evts, sortis]);
}

export function proposerDepuis({ jeu, savoir, evts, sortis }: MatiereDuSoir, repas: RepasVise, maintenant: Date, leSoir?: PropositionDuSoir): PropositionDuSoir {
  const recents = cuissonsRecentes(evts, jourISO(maintenant), JOURS_DE_VARIETE);
  const mange = evts.flatMap((e) => (e.sorte === "cuisine" ? [{ plat: e.plat, jour: e.jour }] : []));
  // LES BOÎTES PROPRES, après ce que le dépôt occupe : c'est elles qui disent
  // si demain midi se prend au dîner (T142).
  const sacs = sacsEnReserve(savoir.rejeu, jeu.catalogue);
  const libres = contenantsLibres(jeu.catalogue.foyer, lotsEnBoites(jeu.catalogue, jeu.stock, maintenant),
    sacs == null ? new Map() : new Map([[SACS, sacs]]));
  const entree = { jeu, savoir, recents, maintenant, sortis, mange, libres };
  if (repas === "dejeuner") return proposerCeMidi(entree, leSoir);
  return proposerCeSoir({ ...entree, repas });
}

/**
 * La proposition seule, pour un écran qui a déjà son `jeu` — le cockpit.
 *
 * `maintenant` EST LU AU CALCUL, PAS AU MONTAGE : la proposition se refait à
 * chaque écriture de la base (une cuisson, une course rentrée), et l'heure
 * qu'elle annonce (« à lancer avant 16h50 ») suit. Elle ne se refait pas toute
 * seule à la minute, et elle n'en a pas besoin : on la lit au moment où l'on
 * ouvre l'écran.
 */
export function useProposition(jeu: Jeu | null, repas: RepasVise = "diner"): PropositionDuSoir | null {
  const matiere = useMatiereDuSoir(jeu);
  return useMemo(() => (matiere ? proposerDepuis(matiere, repas, new Date()) : null), [matiere, repas]);
}

/** Le dîner, et le midi que « Repas » montre — pour le cockpit (T234). */
export function useJournee(jeu: Jeu | null): PropositionDuSoir | null {
  const matiere = useMatiereDuSoir(jeu);
  return useMemo(() => {
    if (!matiere) return null;
    const maintenant = new Date();
    const soir = proposerDepuis(matiere, "diner", maintenant);
    return { ...soir, dejeuner: dejeunerDe(proposerDepuis(matiere, "dejeuner", maintenant, soir)) };
  }, [matiere]);
}

/** L'écran, par sa route `#/cuisine/ce-soir`. */
export function CeSoir() {
  const vivant = useCeSoir();
  const midi = useCeMidi();
  if (!vivant) return null;
  return (
    <Corps>
      <Pile espace="l">
        {midi ? <BlocDuSoir vivant={midi} /> : null}
        <BlocDuSoir vivant={vivant} second={!!midi} />
        <LienBouton variante="discret" large href={chemin({ ecran: "fil" })}>
          Prévoir plusieurs repas
        </LienBouton>
      </Pile>
    </Corps>
  );
}

/**
 * Le bloc « Ce soir » — l'écran entier, ou la tête de l'ouverture du fil.
 *
 * TROIS ÉTATS DU DÎNER, ET CHACUN DIT LE SIEN : déjà cuisiné (rien à
 * proposer), posé (on le lance, ou on change), libre (la proposition).
 */
export function BlocDuSoir({ vivant, second = false }: { vivant: CeSoirVivant; second?: boolean }) {
  const { jeu, proposition, creneau, pose, cuisine, lancer, repas, couvert, avec, sansRecette, mangerCa } = vivant;
  const auMidi = repas === "dejeuner";
  const niveau = second ? 2 : 1;
  const [autreChose, setAutreChose] = useState(false);
  // UN DOIGT, UNE ÉCRITURE. Le second tap d'un double-tap tomberait sur le
  // bouton d'une autre carte pendant que la première s'écrit, et poserait un
  // autre plat par-dessus.
  const [enCours, setEnCours] = useState(false);
  const [fait, setFait] = useState<Fait | null>(null);
  const jouer = (id: string) => {
    if (enCours) return;
    setEnCours(true);
    void lancer(id).finally(() => setEnCours(false));
  };

  // T229 — « ON MANGE ÇA » SE DÉFAIT ICI : l'annonce, puis ce bouton, tant que
  // le créneau est fait sans recette.
  const annonce = <Annulable fait={fait} onFini={() => setFait(null)} />;
  const mange = (d: Depannage) => {
    if (enCours) return;
    setEnCours(true);
    void mangerCa(d)
      .then((id) => {
        if (id != null) setFait({ texte: "Noté : on mange ça", annuler: () => annulerEvenement(base, id) });
      })
      .finally(() => setEnCours(false));
  };

  if (cuisine)
    return (
      <Pile espace="s">
        <Titre niveau={niveau}>{auMidi ? "Ce midi" : "Ce soir"}</Titre>
        <Note>{auMidi ? "Le déjeuner est fait." : "Le dîner de ce soir est fait."} Rien à lancer.</Note>
        {sansRecette != null ? (
          <Bouton variante="discret" onClick={() => void annulerEvenement(base, sansRecette)}>
            Annuler « On mange ça »
          </Bouton>
        ) : null}
        {annonce}
      </Pile>
    );

  // UN MIDI DÉJÀ NOURRI PAR UN RESTE se dit en une ligne ; les cartes restent
  // à un doigt, pour qui préfère cuisiner autre chose.
  if (couvert && !pose && !autreChose)
    return (
      <section aria-label="ce midi">
        <Pile espace="s">
          <Titre niveau={niveau}>Ce midi, {aTable(repas)}</Titre>
          <Note>
            Prévu : {couvert}
            {avec ? `, ${avec}` : ""}. Rien à lancer.
          </Note>
          <Bouton large onClick={() => setAutreChose(true)}>
            Cuisiner autre chose
          </Bouton>
        </Pile>
      </section>
    );

  const platPose = pose ? jeu.plats[pose] : undefined;
  const attend = ceQuiAttend(attendSansASortir(proposition));
  // La sortie du congélateur et la fournée sont des gestes de la pause de 15 h :
  // le bloc du dîner les porte, pas celui du midi.
  const sortir = auMidi ? "" : ligneASortir(proposition);
  const { sans, courses } = partager(proposition, PLUS);
  const fournee = !auMidi && proposition.fournee ? ligneDeFournee(proposition.fournee, creneau.jour) : null;

  const carte = (c: CarteDuSoir) => (
    <CarteSoir key={c.plat.id} c={c} creneau={creneau} jouer={jouer} enCours={enCours} />
  );
  const { cartes, presque, depannages } = proposition;
  const choix = (
    <>
      {cartes.map(carte)}
      {/* T229 — UN PLACARD PLEIN NOURRIT TOUJOURS QUELQU'UN. Sans plat faisable,
          l'écran disait « aucun dîner » pour un oignon manquant. */}
      {depannages.length ? (
        <Section titre={cartes.length ? "Ou sans recette" : "Sans recette, rien à acheter"}>
          {depannages.map((d) => (
            <CarteSansRecette key={d.denrees.map((x) => x.id).join("|")} d={d} creneau={creneau} mange={mange} enCours={enCours} />
          ))}
        </Section>
      ) : null}
      {presque.length ? <Section titre="Il ne manque qu’une chose">{presque.map(carte)}</Section> : null}
      {cartes.length || depannages.length || presque.length ? null : (
        <Vide>
          {auMidi ? "Aucun déjeuner ne se fait avec ce qui est là." : "Aucun dîner ne se fait ce soir avec ce qui est là."}
        </Vide>
      )}
      {/* T232 — le bouton dit ce qu'il cache : d'autres plats sans rien acheter. */}
      {sans.length ? (
        <Depliant titre={sans.length > 1 ? `${sans.length} autres, rien à acheter` : "Un autre, rien à acheter"}>
          <Pile>{sans.map(carte)}</Pile>
        </Depliant>
      ) : null}
      {courses.length ? (
        <Depliant titre="Avec des courses">
          <Pile>{courses.map(carte)}</Pile>
        </Depliant>
      ) : null}
    </>
  );

  return (
    <section aria-label={auMidi ? "ce midi" : "ce soir"}>
      {annonce}
      <Pile>
        <Titre niveau={niveau}>
          {auMidi ? "Ce midi" : "Ce soir"}, {aTable(repas)}
        </Titre>
        <Note>
          {chapeau(proposition)}
          {attend ? ` En attente : ${attend}.` : ""}
        </Note>
        {/* CE QUI NE DÉCONGÈLE PAS D'ICI 18 H : pas une carte du soir, un geste
            pour demain — le même que le cockpit rappelle. */}
        {sortir ? <p className="co-action">{sortir}</p> : null}
        {/* LA FOURNÉE DU GOÛTER (T142) : la pause est le moment où l'on décide de
            ce qui cuit, et c'est ici qu'elle se propose — une recette, pas un
            choix de plus. */}
        {fournee ? (
          <p className="co-action">{fournee.route ? <a href={chemin(fournee.route)}>{fournee.texte}</a> : fournee.texte}</p>
        ) : null}

        {/* POSÉ, C'EST DÉCIDÉ : les autres plats passent derrière un geste. Les
            aligner dessous rouvrait la question qu'on venait de fermer. */}
        {platPose ? (
          <>
            <div className="co-soir pose">
              <div className="tete">
                <span className="nom">{platPose.titre}</span>
                <span className="meta">prévu</span>
              </div>
              <div className="pied">
                <Bouton variante="primaire" large onClick={() => aller({ ecran: "cuisiner", creneau })}>
                  Le lancer
                </Bouton>
              </div>
            </div>
            <Depliant titre="Changer de plat">
              <Pile>{choix}</Pile>
            </Depliant>
          </>
        ) : (
          choix
        )}
      </Pile>
    </section>
  );
}

/** « à 18 h », « à 12 h 30 » — l'heure de table du repas, `heures.ts`. */
function aTable(repas: RepasVise): string {
  const m = HEURE[repas] ?? 18 * 60;
  const h = Math.floor(m / 60);
  const mm = m % 60;
  return `à ${h} h${mm ? ` ${String(mm).padStart(2, "0")}` : ""}`;
}

/**
 * Une carte du soir — plus courte que celle du fil, et c'est voulu.
 *
 * TROIS LIGNES QUI DÉCIDENT, DANS L'ORDRE DU RANG : ce qu'il faut acheter,
 * quand le lancer, et pourquoi lui. Le « Consomme / Produit » de la carte du
 * fil est la fiche d'un plat qu'on POSE pour plus tard ; ici on le lance dans
 * dix minutes, et la mise en place qui s'ouvre dira tout ce qu'il faut sortir.
 */
function CarteSoir({
  c,
  creneau,
  jouer,
  enCours,
}: {
  c: CarteDuSoir;
  creneau: CleCreneau;
  jouer: (id: string) => void;
  enCours: boolean;
}) {
  const pourquoi = raison(c);
  const aCote = ligneACote(c);
  const midi = ligneMidi(c);
  const avec = ligneAvec(c.avec);
  return (
    <div className="co-soir">
      <div className="tete">
        <span className="nom">{c.plat.titre}</span>
        <span className="meta">{duree(c.parRattrapage ? c.horaire.rattrape : c.horaire.total)}</span>
      </div>
      <LigneAchats classe={classeAchats(c)} texte={ligneAchats(c)} compteSur={c.compteSur} creneau={creneau} />
      <div className="heure">{ligneHeure(c)}</div>
      {aCote ? <div className="heure">{aCote}</div> : null}
      {avec ? <div className="heure">{avec}</div> : null}
      {midi ? <div className="midi">{midi}</div> : null}
      {pourquoi ? <div className="co-action">{pourquoi}</div> : null}
      <div className="pied">
        <Bouton variante="primaire" large inactif={enCours} onClick={() => jouer(c.plat.id)}>
          {LIBELLE_LANCER}
        </Bouton>
        {/* LA FICHE DU CANDIDAT, en lecture (T91) : on peut lire avant de lancer. */}
        <LienBouton variante="discret" href={chemin({ ecran: "cuisiner", creneau, plat: c.plat.id })}>
          Fiche
        </LienBouton>
      </div>
    </div>
  );
}

/**
 * Un repas sans recette — T229. Rien à lancer ni à lire : on sort ce qui est
 * nommé. Le même « il en manque ? » que les autres cartes, qui dit aussi ce
 * qu'on vient de finir.
 */
function CarteSansRecette({
  d,
  creneau,
  mange,
  enCours,
}: {
  d: Depannage;
  creneau: CleCreneau;
  mange: (d: Depannage) => void;
  enCours: boolean;
}) {
  return (
    <div className="co-soir sans-recette">
      <div className="tete">
        <span className="nom">{titreDepannage(d)}</span>
      </div>
      <LigneAchats classe="zero" texte="Rien à acheter" compteSur={d.denrees} creneau={creneau} />
      <div className="pied">
        <Bouton variante="primaire" large inactif={enCours} onClick={() => mange(d)}>
          On mange ça
        </Bouton>
      </div>
    </div>
  );
}

/**
 * T207 — « RIEN À ACHETER », ET LE BAC EST VIDE. C'est ici qu'on le découvre :
 * la carte nomme ce sur quoi elle compte, un doigt dit ce qui n'est plus là, et
 * elle se recalcule sous lui.
 */
function LigneAchats({
  classe,
  texte,
  compteSur,
  creneau,
}: {
  classe: string;
  texte: string;
  compteSur: readonly Article[];
  creneau: CleCreneau;
}) {
  const [verifier, setVerifier] = useState(false);
  return (
    <>
      <div className={`achats ${classe}`}>
        {texte}
        {compteSur.length ? (
          <Bouton variante="discret" ouvert={verifier} onClick={() => setVerifier(!verifier)}>
            {verifier ? "fermer" : "il en manque ?"}
          </Bouton>
        ) : null}
      </div>
      {verifier && compteSur.length ? (
        <div className="co-pese" role="group" aria-label="Ce qui n’est plus là">
          <span className="k">Elle compte sur ceci — touche ce qui n’est plus là&nbsp;:</span>
          <Rangee>
            {compteSur.map((a) => (
              <Bouton
                key={a.id}
                variante="discret"
                nom={`${nomCourt(a.nom)} : je n’en ai plus`}
                onClick={() => void jeNenAiPlus(base, a.id, `${creneau.jour}|${creneau.repas}`)}
              >
                {nomCourt(a.nom)}
              </Bouton>
            ))}
          </Rangee>
        </div>
      ) : null}
    </>
  );
}
