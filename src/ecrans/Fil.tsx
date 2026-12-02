// Écran « Le fil » — T49, T50, T51 du backlog (Workspace#45).
//
// LA PASSE DE PLANIFICATION, ET LA PREMIÈRE CHOSE DE L'APP QUI A UN DÉBUT ET UNE
// FIN. Jusqu'ici on posait un plat, puis on retrouvait soi-même le créneau
// suivant dans la grille : la cérémonie existait dans la tête de
// l'utilisateur et nulle part dans le logiciel.
//
// TROIS RÈGLES, ET ELLES VIENNENT TOUTES DU PROTOTYPE (branche `proto/rail-45`,
// trois variantes montées côte à côte dans la coquille réelle) :
//
//   1. L'horizon d'abord, en crans. On répond du pouce, avant de commencer.
//   2. Un pas à la fois, plein écran. Ce n'est pas un solveur de semaine.
//   3. Une question est un pas. Une seule file, jamais deux — parce que
//      répondre change la main qui suit.
//
// Les points de progression en haut sont des BOUTONS : on retourne à *jeudi
// déjeuner*, on ne recule pas « d'un ». C'est pour ça qu'il n'y a pas de bouton
// « précédent » sur cet écran, et que son absence est une décision.
//
// ET UN QUATRIÈME POINT DEPUIS T90 : LE CHAMP DE RECHERCHE. T80 l'avait laissé
// hors du fil exprès — « un pas à la fois » est une question de rythme, et un
// champ posait celle d'un écran qui feuillette. T88 a tranché à sa place en
// cachant les jours : « Poser », qui portait le champ, ne s'ouvrait plus que
// depuis la grille, et la grille n'a plus d'onglet. La recherche n'a pas changé
// d'avis, elle a perdu sa porte. Elle reprend donc la place qu'elle a toujours
// eue — devant la file de questions, à la place de la main tant qu'elle dure.

import { useEffect, useMemo, useState } from "react";
import { indexDuCreneau, jourISO } from "../db";
import { useCatalogue, useSavoir, useSemaine } from "../db/hooks";
import { cleRepioche, poserReglage, useNombre, useObjet } from "../db/reglages";
import {
  CLE_FIL, CRANS, cleDuPas, decidesDuFil, itineraire, jusquAuxCourses, pasSuivant, perimesDuFil, premierPas,
  type Fil as Passe,
} from "../model/fil";
import { SAUTE, type Jeu } from "../model/jeu";
import { JOURS_VISIBLES } from "../nav/jours";
import { contexte } from "../model/journal";
import { questions } from "../model/questions";
import { main, offre, type Savoir } from "../model/scoring";
import { JOURS_DE_COURSES } from "../model/pause";
import { chemin, type CleCreneau } from "../nav/routes";
import { aller } from "../nav/useRoute";
import { Demande, Jouable } from "../ui/Cartes";
import { Corps } from "../ui/Coquille";
import { BlocDuSoir, useCeMidi, useCeSoir } from "./CeSoir";
import { avancement, libelleCran, pointsDuFil, resteAPoser } from "./fil.vue";
import { chercher, normaliser, REQUETE_MIN } from "./poser.vue";

type Poser = (i: number, plat: string | null) => Promise<void>;

export function Fil({ creneau }: { creneau?: CleCreneau }) {
  const { catalogue } = useCatalogue();
  const { jeu, poserPlat } = useSemaine(catalogue);
  const savoir = useSavoir(catalogue, jeu);
  const passe = useObjet<Passe>(CLE_FIL);

  // CE QUE « JE NE PLANIFIE PAS CELUI-LÀ » LAISSE DERRIÈRE LUI : rien en base,
  // et un ensemble ici. T51 est catégorique — ce bouton n'écrit pas, il
  // raccourcit la passe, c'est de la navigation. Donc ça ne survit pas au
  // rechargement, et c'est exact : aucune décision n'a été prise, il n'y a rien
  // à retrouver.
  const [passes, setPasses] = useState<ReadonlySet<string>>(() => new Set());

  if (!jeu || !savoir || passe === undefined) return null;
  if (!passe) return <Ouverture jeu={jeu} />;

  // CE QUE LA FENÊTRE A LAISSÉ DERRIÈRE ELLE s'enjambe exactement comme un
  // créneau qu'un doigt a passé : ce n'est pas un état de plus, c'est de la
  // navigation. Voir `perimesDuFil`.
  const perimes = perimesDuFil(jeu, passe);
  if (perimes.size === passe.creneaux.length) return <Perimee />;

  const decides = decidesDuFil(jeu, passe);
  const enjambes = new Set([...passes, ...perimes]);

  if (!creneau) return <Reprise passe={passe} decides={decides} passes={enjambes} />;

  const i = indexDuCreneau(jeu, creneau.jour, creneau.repas);
  if (i < 0) return <Reprise passe={passe} decides={decides} passes={enjambes} />;

  return (
    <Pas
      // UN PAS EST UN PAS, ET LA FRAPPE NE LUI SURVIT PAS. Sans cette clé, React
      // garderait le même composant d'un créneau au suivant : on poserait le
      // plat cherché et le pas d'après s'ouvrirait sur la même requête, donc sur
      // les mêmes cartes — une main qu'on n'a pas demandée, pour un repas qu'on
      // n'a pas encore regardé. Une recherche ne se rejoue pas (T80).
      key={cleDuPas(creneau)}
      jeu={jeu}
      savoir={savoir}
      passe={passe}
      decides={decides}
      passes={passes}
      ignorer={(cle) => setPasses(new Set([...passes, cle]))}
      creneau={creneau}
      i={i}
      poserPlat={poserPlat}
    />
  );
}

/**
 * Une passe dont plus aucun créneau n'existe : on la ferme, et le fil rouvre
 * sur « Combien de repas ? ».
 *
 * PAS « LA PASSE EST FINIE », qui annoncerait « 0 repas posé sur 3 » à quelqu'un
 * qui vient d'ouvrir sa cuisine — un bilan d'échec sur une semaine dont il ne
 * reste rien à poser. Rien n'a échoué : les jours visés sont passés, et la seule
 * chose qu'on puisse encore faire est celle qu'on aurait proposée de toute
 * façon.
 *
 * On efface plutôt que d'ignorer, parce qu'une passe qu'on garderait en base
 * sans jamais pouvoir la reprendre se rappellerait à nous au prochain bug.
 * On ne rend rien pendant ce temps : la suppression rouvre l'écran par le haut,
 * sans clignotement d'une ouverture qu'on remplacerait aussitôt.
 */
function Perimee() {
  useEffect(() => {
    void poserReglage(CLE_FIL, null);
  }, []);
  return null;
}

/* ═══════════════════════════════════════════════════════════ l'ouverture */

/**
 * « Combien de repas ? », en crans.
 *
 * PAS UN CHAMP LIBRE, et c'est la première décision du fil. Un champ demande un
 * clavier, donc une intention chiffrée, donc une décision de plus au moment
 * précis où on voulait juste commencer. Cinq boutons se répondent du pouce.
 */
function Ouverture({ jeu }: { jeu: Jeu }) {
  const demarrer = (horizon: number, choisis?: CleCreneau[]) => {
    const creneaux = choisis ?? itineraire(jeu, horizon);
    if (!creneaux.length) return;
    void poserReglage(CLE_FIL, { horizon, creneaux } satisfies Passe).then(() =>
      aller({ ecran: "fil", creneau: creneaux[0]! }),
    );
  };

  const libres = itineraire(jeu, 99).length;
  const courses = jusquAuxCourses(jeu, JOURS_DE_COURSES);
  // CE SOIR D'ABORD — T128. La porte de la facette ouvrait sur une passe de
  // planification ; le foyer ne planifie pas, il décide à 15 h pour 18 h. La
  // passe reste, en dessous : c'est « prévoir plusieurs repas », que
  // Workspace#66 garde en option et que rien n'oblige à traverser.
  const soir = useCeSoir();
  // LE MATIN, LE MIDI D'ABORD : il se prépare avant le dîner.
  const midi = useCeMidi();

  return (
    <Corps>
      {midi ? <BlocDuSoir vivant={midi} /> : null}
      {soir ? (
        <div style={midi ? { marginTop: "var(--space-6)" } : undefined}>
          <BlocDuSoir vivant={soir} />
        </div>
      ) : null}

      <div className="co-h" style={soir ? { marginTop: "var(--space-6)" } : undefined}>
        Combien de repas ?
      </div>
      <p className="co-note">
        {soir ? "Pour prévoir plusieurs repas d’un coup : on" : "On"} les choisit un par un, dans
        l’ordre.
      </p>

      {/* T198 — LE MATIN DES COURSES, les dîners jusqu'aux suivantes : leur frais
          part sur la liste qu'on va lire au magasin. */}
      {courses && courses.creneaux.length ? (
        <button
          className="btn btn-primary btn-block"
          style={{ marginBottom: "var(--space-3)" }}
          onClick={() => demarrer(courses.creneaux.length, courses.creneaux)}
        >
          {`Jusqu’aux courses de ${courses.jusqua} · ${courses.creneaux.length} dîner${courses.creneaux.length > 1 ? "s" : ""}`}
        </button>
      ) : null}

      <div className="co-crans">
        {CRANS.map((n) => (
          <button
            key={n}
            className="btn btn-secondary"
            onClick={() => demarrer(n)}
            disabled={libres === 0}
          >
            {libelleCran(n)}
          </button>
        ))}
      </div>

      {/* ON DIT, ON NE GRISE PAS — un bouton grisé n'explique jamais pourquoi.
          Sauf quand il n'y a rien du tout : là il n'y a pas de passe à lancer. */}
      {resteAPoser(libres, Math.max(...CRANS)) ? (
        <p className="co-note" style={{ marginTop: "var(--space-3)" }}>
          {resteAPoser(libres, Math.max(...CRANS))}
        </p>
      ) : null}

      <a
        className="btn btn-ghost btn-block"
        href={chemin(JOURS_VISIBLES ? { ecran: "semaine" } : { ecran: "stock" })}
        style={{ marginTop: "var(--space-3)" }}
      >
        {JOURS_VISIBLES ? "Voir la semaine" : "Voir le stock"}
      </a>
    </Corps>
  );
}

/* ══════════════════════════════════════════════════════ reprendre, ou finir */

/**
 * Une passe rouverte reprend où elle en était — on ne redemande pas l'horizon.
 *
 * La redirection passe par `replace` : une reprise n'a rien à faire dans
 * l'historique du pouce, sinon le geste de retour d'iOS ramènerait sur une
 * URL qui redirige aussitôt, en boucle.
 */
function Reprise({
  passe,
  decides,
  passes,
}: {
  passe: Passe;
  decides: ReadonlySet<string>;
  passes: ReadonlySet<string>;
}) {
  const suite = premierPas(passe, decides, passes);

  useEffect(() => {
    if (suite) aller({ ecran: "fil", creneau: suite }, true);
  }, [suite]);

  if (suite) return null;
  return <Fin passe={passe} faits={decides.size} />;
}

/**
 * La fin de la passe.
 *
 * T53 EST TOMBÉ, ET CET ÉCRAN EN EST LA CONSÉQUENCE. Il devait fermer le fil sur
 * deux canaux — le frais contre la réserve — mais Workspace#44 a refusé le
 * partage : *« as we have not yet integrated channels keep stuff simple »*, une
 * seule liste dans `rayons.ordre`, comme aujourd'hui. Un canal est un endroit
 * où l'on va, jamais un écran de l'app. Ce qui reste vrai de #44 tient en une
 * phrase, et c'est elle qu'on écrit ici : la cérémonie pose des créneaux, les
 * créneaux font la liste.
 */
function Fin({ passe, faits }: { passe: Passe; faits: number }) {
  return (
    <Corps>
      <div className="co-h">La passe est finie</div>
      <p className="co-note">{avancement(passe.creneaux.length, faits)}.</p>
      <p className="co-note">
        La liste de courses vient de ces repas-là, et de rien d’autre.
      </p>

      <a
        className="btn btn-primary btn-block"
        href={chemin({ ecran: "courses" })}
        style={{ marginTop: "var(--space-3)" }}
      >
        Voir la liste
      </a>
      <a
        className="btn btn-secondary btn-block"
        href={chemin(JOURS_VISIBLES ? { ecran: "semaine" } : { ecran: "poses" })}
      >
        {JOURS_VISIBLES ? "Voir la semaine" : "Voir les posés"}
      </a>
      {/* LE MÊME GESTE QUE LE BOUTON QUI MÈNE ICI, SOUS LE MÊME NOM. « Poser un
          plat de plus » (écran « Posés ») ouvre le fil ; le fil retrouve une
          passe terminée et affiche cet écran ; et la seule sortie s'appelait
          « Fermer le fil », qui nomme la plomberie et pas l'intention. On
          arrivait donc sur un cul-de-sac en ayant demandé exactement ce que le
          bouton d'à côté faisait. Fermer la passe EST la façon d'en rouvrir
          une : `poserReglage(null)` rend la main à « Combien de repas ? ». */}
      <button
        className="btn btn-secondary btn-block"
        onClick={() => void poserReglage(CLE_FIL, null).then(() => aller({ ecran: "fil" }, true))}
      >
        Poser un plat de plus
      </button>
    </Corps>
  );
}

/* ═════════════════════════════════════════════════════════════════ un pas */

function Pas({
  jeu,
  savoir,
  passe,
  decides,
  passes,
  ignorer,
  creneau,
  i,
  poserPlat,
}: {
  jeu: Jeu;
  savoir: Savoir;
  passe: Passe;
  decides: ReadonlySet<string>;
  passes: ReadonlySet<string>;
  ignorer: (cle: string) => void;
  creneau: CleCreneau;
  i: number;
  poserPlat: Poser;
}) {
  const repioches = useNombre(cleRepioche(creneau.jour, creneau.repas));
  const c = jeu.creneaux[i]!;
  const jour = jeu.jours[c.jour]!;

  // LA FRAPPE VIT DANS L'ÉCRAN, PAS DANS LA BASE — la règle de T80, et elle vaut
  // mot pour mot ici : une recherche n'est pas une décision, elle ne se rejoue
  // pas, et la ranger à côté des repioches ferait d'un mot tapé au passage un
  // réglage qu'on retrouve trois jours plus tard sans savoir qui l'a mis là.
  const [requete, setRequete] = useState("");
  const recherche = useMemo(
    () =>
      normaliser(requete).length < REQUETE_MIN
        ? null
        : chercher(jeu, jeu.choix, i, requete, savoir),
    [jeu, i, requete, savoir],
  );

  const cartes = useMemo(() => {
    if (repioches === undefined) return [];
    jeu.slot = i;
    jeu.repioches[i] = repioches;
    return main(jeu, undefined, savoir);
  }, [jeu, i, repioches, savoir]);

  // L'ensemble vient de la main, l'ordre du vivier — voir `model/questions.ts`.
  const aDemander = useMemo(() => {
    if (!cartes.length) return [];
    return questions({
      catalogue: jeu.catalogue,
      ctx: contexte(jeu.catalogue),
      rejeu: savoir.rejeu,
      proposes: cartes.map((x) => x.plat),
      candidats: offre(jeu, jeu.choix, i, savoir).map((x) => x.plat),
      repondu: savoir.passe.repondu,
    });
  }, [jeu, i, cartes, savoir]);

  // Le modèle connaît des dates, l'écran veut des mots — « jeu. déjeuner » et
  // non « 2026-09-10 dejeuner ». La table se construit une fois par semaine,
  // pas une fois par point.
  const noms = useMemo(() => {
    const m = new Map<string, { jour: string; repas: string }>();
    for (const x of jeu.creneaux) {
      const j = jeu.jours[x.jour];
      if (j) m.set(cleDuPas({ jour: jourISO(j.date), repas: x.repas }), { jour: j.nom, repas: x.label });
    }
    return m;
  }, [jeu]);

  const points = useMemo(
    () =>
      pointsDuFil({
        creneaux: passe.creneaux,
        nommer: (x) => noms.get(cleDuPas(x)) ?? { jour: x.jour, repas: x.repas },
        decides,
        courant: creneau,
        questions: aDemander,
      }),
    [passe, noms, decides, creneau, aDemander],
  );

  const suivant = () => {
    const s = pasSuivant(passe, decides, passes, creneau);
    aller(s ? { ecran: "fil", creneau: s } : { ecran: "fil" });
  };

  const poser = (plat: string | null) => {
    void poserPlat(i, plat).then(suivant);
  };

  if (repioches === undefined) return null;

  return (
    <Corps>
      {/* LA BARRE DE POINTS EST L'AGENDA, ET C'EST ELLE QU'ON A DEMANDÉ DE
          CACHER. Elle promettait de revenir sur un repas nommé ; en pratique
          elle offrait surtout de CHANGER de créneau au milieu d'une décision, et
          une main est tirée pour un créneau — la toucher retirait les cartes
          qu'on regardait. Voir `nav/jours.ts`. */}
      {JOURS_VISIBLES ? <Points points={points} /> : null}

      <div className="co-note" style={{ marginBottom: "var(--space-2)" }}>
        {/* Le nom du jour part avec le reste ; « doit voyager » reste, parce
            qu'il ne dit pas une date mais une contrainte du plat — ça se mange
            ailleurs, donc ça doit tenir dans une boîte. */}
        {JOURS_VISIBLES ? `${jour.nom} ${c.label}` : "À poser"}
        {c.emporte ? " · doit voyager" : ""} — {avancement(passe.creneaux.length, decides.size)}
      </div>

      {/* LE CHAMP EST TOUJOURS LÀ, ET IL PASSE DEVANT LA QUESTION — T80, et
          la raison n'a pas bougé en venant ici : le réserver aux pas sans
          question le retirerait exactement quand il sert le plus. Sur une app
          neuve tout central est inconnu, donc le premier pas EST une file de
          relevés, et quelqu'un qui sait déjà ce qu'il veut faire n'a aucune
          raison de les payer d'abord. La question n'est pas annulée, elle
          attend — elle revient dès que le champ est vide. */}
      <div className="co-chercher">
        <input
          type="search"
          value={requete}
          onChange={(e) => setRequete(e.target.value)}
          placeholder="Chercher un plat…"
          aria-label="chercher un plat par son nom"
        />
        {requete ? (
          <button className="btn btn-ghost" onClick={() => setRequete("")}>
            Effacer
          </button>
        ) : null}
      </div>

      {/* LA QUESTION PREND L'ÉCRAN, LA MAIN ATTEND DERRIÈRE — T50. C'est la
          règle qui a fait gagner la variante A : afficher les cartes pendant
          qu'on demande, c'est afficher une main qu'on sait fausse. La recherche
          passe devant les deux : elle est ce qu'on vient de demander. */}
      {recherche ? (
        recherche.trouvailles.length ? (
          <>
            {recherche.trouvailles.map((t) => (
              <Jouable
                key={t.carte.plat.id}
                carte={t.carte}
                ecarts={t.ecarts}
                creneau={creneau}
                jouer={poser}
              />
            ))}
            {/* ON DIT CE QU'ON N'A PAS MONTRÉ. Une liste coupée en silence fait
                chercher deux fois le plat qui n'y était pas. */}
            {recherche.total > recherche.trouvailles.length ? (
              <div className="co-note">
                {recherche.total - recherche.trouvailles.length} autres plats portent ce nom —
                précisez.
              </div>
            ) : null}
          </>
        ) : (
          <div className="co-vide">Aucun plat ne porte ce nom.</div>
        )
      ) : aDemander[0] ? (
        <Demande question={aDemander[0]} reste={aDemander.length - 1} />
      ) : cartes.length ? (
        cartes.map((carte) => (
          <Jouable key={carte.plat.id} carte={carte} creneau={creneau} jouer={poser} />
        ))
      ) : (
        <div className="co-vide">Plus de cartes pour ce créneau.</div>
      )}

      <div className="co-pied-fil">
        <button className="btn btn-secondary" onClick={() => poser(SAUTE)}>
          On ne mange pas là
        </button>
        {/* CELUI-CI N'ÉCRIT RIEN, et c'est tout l'objet de T51. « Je ne
            planifie pas ce repas » n'est pas un troisième état du modèle :
            c'est une décision qu'on n'a pas prise, et on passe. */}
        <button
          className="btn btn-ghost"
          onClick={() => {
            ignorer(cleDuPas(creneau));
            suivant();
          }}
        >
          Pas celui-là
        </button>
        {/* RIEN À REPIOCHER SOUS UNE RECHERCHE : le bouton changerait la main
            qui est justement cachée derrière les trouvailles, et on ne le
            verrait qu'en effaçant le champ. Même raison que pour la question,
            qu'il n'accompagnait déjà pas. */}
        {aDemander.length || recherche ? null : (
          <button
            className="btn btn-ghost"
            onClick={() =>
              void poserReglage(cleRepioche(creneau.jour, creneau.repas), repioches + 1)
            }
          >
            Repiocher ⟳
          </button>
        )}
      </div>
    </Corps>
  );
}

/** Les points de progression. Des boutons vers une destination NOMMÉE — pas une
 *  jauge, pas un « précédent ». */
function Points({ points }: { points: ReturnType<typeof pointsDuFil> }) {
  return (
    <nav className="co-points" aria-label="Progression du fil">
      {points.map((p) =>
        p.creneau ? (
          <a
            key={p.cle}
            className={`pt ${p.etat}`}
            href={chemin({ ecran: "fil", creneau: p.creneau })}
            aria-current={p.etat === "courant" ? "step" : undefined}
          >
            {p.label}
          </a>
        ) : (
          <span key={p.cle} className={`pt question ${p.etat}`}>
            {p.label} ?
          </span>
        ),
      )}
    </nav>
  );
}
