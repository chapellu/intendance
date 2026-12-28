// Écran « Le cockpit » — T16 du backlog.
//
// La journée d'abord, les cartes de facette ensuite. C'est l'écran d'ouverture
// de l'app (voir `ROUTE_DEFAUT`) : ce qu'on voit en la lançant n'est pas une
// facette, c'est la journée — la promesse du shell multi-facettes de
// Workspace#36. Une app qui s'ouvrirait sur la cuisine ferait de la cuisine la
// seule chose qui compte, et le jour où le jardin existera, il faudrait la
// rouvrir ailleurs.
//
// Tout ce que l'écran DIT vit dans `cockpit.vue.ts` ; ce fichier ne fait que
// le dessiner, et brancher les deux lectures de base qui manquent au modèle :
// l'état des courses, et le geste du jour coché.
//
// Port de `apps/proto-shell/comptoir.js` (`ecranCockpit`).

import { useMemo, useState } from "react";
import { base, jourISO, poserCeSoir, retirerLots } from "../db";
import { useCatalogue, useCourses, useCuisines, useJournal, useMoins, usePlacard, useRetraits, useSemaine } from "../db/hooks";
import { accepterMoins, refuserMoins } from "../db/planchers";
import { aProposerMoins } from "../model/moinsRacheter";
import { annulerEvenement, direLeDevenir } from "../db/journal";
import { sortirDuCongelo } from "../db/congelo";
import { cleGeste, poserReglage, useDrapeau } from "../db/reglages";
import { pasCeMidi, remettreLeMidi, useMidiCompte } from "../db/routines";
import { useClaude } from "../db/boite";
import { titreDe } from "../model/boite";
import { soirDe } from "../model/pause";
import { aller } from "../nav/useRoute";
import { LIBELLE_LANCER } from "../ui/phrases";
import { useJournee } from "./CeSoir";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";
import { chemin, ENTREE_CUISINE } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { majuscule } from "../ui/format";
import { Annulable, Bouton, LienBouton, Note, Partage, Pile, Section, Titre, type Fait } from "../ui/kit";
import { gesteDuJour } from "./aujourdhui.vue";
import { lignesDuJour, type LigneDuJour } from "./repas.vue";
import { typeDuGeste, vueDuCockpit, type CarteFacette, type Tache, type VueCockpit } from "./cockpit.vue";
import { entree as entreeDuJardin, vueDeLaTerrasse } from "./jardin.vue";
import { Sauvegarde } from "./Sauvegarde";

/**
 * La vue du cockpit, montée sur la base.
 *
 * `null` tant que la base n'a pas répondu — et c'est ce que `App` attend pour
 * la pastille de la barre du bas. Un compte provisoire à zéro, remplacé une
 * fraction de seconde plus tard par un trois, se lit comme un bug : mieux vaut
 * une pastille qui apparaît qu'une pastille qui se corrige.
 */
export function useCockpit(jeu: Jeu, calc: Calcul): (VueCockpit & { repas: LigneDuJour[] }) | null {
  const courses = useCourses();
  const retraits = useRetraits();
  const geste = gesteDuJour(jeu, calc);
  const jour0 = jeu.jours[0];
  // La clé porte le jour : « sortir la sauce du congélo » est fait pour
  // aujourd'hui, pas pour toujours. `null` quand il n'y a pas de geste — le
  // hook doit s'appeler à tous les rendus, même ceux où il n'a rien à lire.
  // LA PROPOSITION DE 15 H — T129. On l'attend comme le reste : une ligne
  // « Ce soir » qui dirait « Poser le dîner » une frame, puis le nom d'un plat,
  // serait une ligne qui se corrige sous les yeux.
  const soir = useJournee(jeu);
  // Sans plat posé demain, le geste vient du bloc à sortir ce soir.
  const type = typeDuGeste(geste, soir);
  const fait = useDrapeau(type && jour0 ? cleGeste(jourISO(jour0.date), type) : null);
  const cuisines = useCuisines(jour0 ? jourISO(jour0.date) : "", jour0 ? jourISO(jour0.date) : "");
  // T206 — ce que la base a compté du midi sans reste, et « pas ce midi ».
  const midi = useMidiCompte(jeu.catalogue, jour0 ? jourISO(jour0.date) : "");
  const rejeu = usePlacard(jeu.catalogue);
  const journal = useJournal();
  const reglages = useMoins();
  // T230 — deux « jetés » de suite : la proposition d'en racheter moins.
  const moins = useMemo(
    () => (journal && reglages ? aProposerMoins(jeu.catalogue, journal, reglages.actifs, reglages.refus) : null),
    [jeu.catalogue, journal, reglages],
  );
  if (!courses || !retraits || fait === undefined || !soir || !cuisines || !midi || !rejeu || !moins) return null;
  return { ...vueDuCockpit(jeu, calc, { courses, retraits, gesteFait: fait, soir, cuisines, rejeu, moins }), repas: lignesDuJour(jeu, soir, midi) };
}

export function Cockpit() {
  const { catalogue } = useCatalogue();
  const { jeu, calc } = useSemaine(catalogue);
  if (!jeu || !calc) return null;
  return <Contenu jeu={jeu} calc={calc} />;
}

function Contenu({ jeu, calc }: { jeu: Jeu; calc: Calcul }) {
  const vue = useCockpit(jeu, calc);
  const jour0 = jeu.jours[0]!;
  const [dernier, setDernier] = useState<Fait | null>(null);

  return (
    <Corps plat>
      <Pile espace="l">
      <Pile espace="s">
        <Titre>
          {majuscule(jour0.nom)} {jour0.date.getDate()}{" "}
          {jour0.date.toLocaleDateString("fr-FR", { month: "long" })}
        </Titre>
        {/* Rien tant que la base n'a pas répondu : « Rien ne vous attend
            aujourd'hui » suivi d'une liste de trois lignes est un mensonge
            court, mais c'en est un. */}
        <Note>{vue ? vue.entree : "…"}</Note>
        <ClaudePropose />
        {vue?.taches.map((t) => (
          <Ligne key={t.cle} tache={t} annoncer={setDernier} />
        ))}
      </Pile>

      {/* LES TROIS AUTRES REPAS — T142. Des routines et un midi : une ligne
          calme chacun, pas une tâche. Elles ne comptent pas dans la phrase du
          haut et n'ont pas de bouton. */}
      {vue?.repas.length ? (
        <div className="co-repas" aria-label="les autres repas">
          {vue.repas.map((l) => (
            <div key={l.cle} className="co-note" data-repas={l.cle}>
              <span>
                {l.route ? <a href={chemin(l.route)}>{l.texte}</a> : l.texte}
                {l.suite ? ` · ${l.suite}` : null}
                {l.geste ? " · " : null}
              </span>
              {/* T206 — « pas ce midi » : la ration du midi sans reste ne se
                  compte pas, ou se remet. */}
              {l.geste ? (
                <Bouton
                  variante="discret"
                  onClick={() => {
                    const jour = jourISO(jour0.date);
                    void (l.geste!.faire === "pas-ce-midi"
                      ? pasCeMidi(base, jeu.catalogue, jour)
                      : remettreLeMidi(base, jeu.catalogue, jour));
                  }}
                >
                  {l.geste.libelle}
                </Bouton>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}

      <Section titre="Vos rubriques">
      {/* L'ENTRÉE, PAS « AUJOURD'HUI » EN DUR — T110 : sans les jours, la carte
          de la facette ouvrait un écran éteint. */}
      <Facette nom="Cuisine" classe="cuisine" href={chemin(ENTREE_CUISINE)} carte={vue?.cuisine} />

      {/* Le jardin a maintenant un modèle (T95/T96) et sa carte le dit — mais
          il ne produit TOUJOURS AUCUNE TÂCHE, et ce n'est pas un reste à
          faire. Un verdict est une réponse à une question qu'on pose, pas une
          échéance : « le kale est en arbitrage avec les tomates » est vrai
          tous les jours de septembre, et une ligne vraie tous les jours
          apprend à ne plus lire le cockpit (T16). Le chiffre, lui, se calcule
          — aucune base à lire, `vueDeLaTerrasse` est une fonction pure. */}
      <Facette nom="Jardin" classe="jardin" href={chemin({ ecran: "jardin" })} carte={carteDuJardin()} />

      </Section>

      <LienBouton variante="discret" large href={chemin({ ecran: "bilan" })}>
        Le mois : jeté et restes
      </LienBouton>

      <Sauvegarde />
      </Pile>
      <Annulable fait={dernier} onFini={() => setDernier(null)} />
    </Corps>
  );
}

/** L'état de la facette jardin, en une ligne. Il compte des EMPLACEMENTS, pas
 *  des cultures : c'est ce qu'un jardinier compte devant sa terrasse. */
function carteDuJardin(): CarteFacette {
  const vues = vueDeLaTerrasse(new Date());
  const ouvertes = vues.filter((v) => v.ouvertes > 0).length;
  return {
    etat: `${vues.length} emplacements`,
    resume: entreeDuJardin(vues),
    // Un zéro n'est pas un chiffre à afficher — même règle que pour la cuisine.
    chiffres: ouvertes ? [`${ouvertes} ouvertes`] : [],
  };
}

/** Une chose qui vous attend. C'est une ANCRE : une tâche qui ne s'ouvre pas
 *  est une plainte, et le pouce n'a pas à chercher l'onglet correspondant. */
function Ligne({ tache, annoncer }: { tache: Tache; annoncer: (f: Fait) => void }) {
  // UNE TÂCHE QUI SE RÈGLE SUR PLACE N'EST PAS UNE ANCRE — T103. Un bouton dans
  // un lien est un HTML que le navigateur résout à sa façon (le clic part sur
  // les deux) ; la ligne devient donc un bloc, et le texte reste un lien vers
  // l'inventaire pour qui veut voir lesquels avant de jeter. Même forme pour le
  // geste du jour sans les jours : le texte ouvre la fiche du plat, « Fait » le
  // coche.
  const jeter = tache.jeter;
  const cocher = tache.cocher;
  const lancer = tache.lancer;
  // La facette ne se dit que si ce n'est pas la cuisine : répétée sur chaque
  // ligne, elle prenait au texte un quart de sa largeur.
  const facette = tache.facette === "Cuisine" ? null : <span className="p jardin">{tache.facette}</span>;
  const quoi = (
    <>
      <span className="t">{tache.titre}</span>
      <span className="d">{tache.detail}</span>
    </>
  );
  // « JETÉS, OU MANGÉS ? » : deux boutons sous le texte, comme « Ce soir ». Le
  // texte ouvre l'inventaire, pour qui veut voir avant de répondre.
  const devenir = tache.devenir;
  if (devenir)
    return (
      <div className="co-tache question">
        <a className="quoi" href={chemin(tache.route)}>
          {quoi}
        </a>
        <Partage>
          {(["jete", "mange"] as const).map((devenu) => (
            <Bouton
              key={devenu}
              onClick={() =>
                void direLeDevenir(base, devenir, devenu).then((id) =>
                  annoncer({
                    texte: devenu === "jete" ? "Noté : jetés" : "Noté : mangés",
                    annuler: () => annulerEvenement(base, id),
                  }),
                )
              }
            >
              {devenu === "jete" ? "Jetés" : "Mangés"}
            </Bouton>
          ))}
        </Partage>
      </div>
    );
  // « ON EN JETTE SOUVENT. EN PRENDRE MOINS ? » : deux boutons, les deux
  // s'annulent. Le texte ouvre le stock, pour qui veut voir avant de répondre.
  const moins = tache.moins;
  if (moins)
    return (
      <div className="co-tache question">
        <a className="quoi" href={chemin(tache.route)}>
          {quoi}
        </a>
        <Partage>
          <Bouton
            onClick={() =>
              void accepterMoins(base, moins.ingredient).then((defaire) =>
                annoncer({ texte: `Noté : moins de ${moins.nom}`, annuler: defaire }),
              )
            }
          >
            En prendre moins
          </Bouton>
          <Bouton
            onClick={() =>
              void refuserMoins(base, moins.ingredient, moins.reponses).then((defaire) =>
                annoncer({ texte: `Noté : ${moins.nom} comme avant`, annuler: defaire }),
              )
            }
          >
            Non, garder
          </Bouton>
        </Partage>
      </div>
    );
  if (jeter?.length || cocher || lancer)
    return (
      <div className={`co-tache${lancer ? " soir" : ""}`}>
        {facette}
        <a className="quoi" href={chemin(tache.route)}>
          {quoi}
        </a>
        {/* PAS DE CONFIRMATION, ET C'EST LA DIFFÉRENCE AVEC « TOUT EST PERDU »
            (T105). Ce qu'on retire ici est déjà sorti du jeu : rien ne le sert,
            rien ne le compte. Se tromper coûte une ligne d'inventaire, pas un
            plat — et une question de plus sur un geste quotidien apprend à
            répondre « oui » sans lire. */}
        {jeter?.length ? (
          <Bouton onClick={() => void retirerLots(base, jeter.map(Number))}>C’est jeté</Bouton>
        ) : lancer ? (
          <Lancer plat={lancer} ici={tache.ici} midi={tache.midi} />
        ) : cocher ? (
          // Le même drapeau que le « Fait » d'« Aujourd'hui » : cocher ici ou
          // là-bas est un seul geste, et la clé porte le jour.
          <Bouton onClick={() => void (tache.sortir ? sortirDuCongelo(base, tache.sortir) : poserReglage(cocher, true))}>
            Fait
          </Bouton>
        ) : null}
      </div>
    );
  return (
    <a className="co-tache" href={chemin(tache.route)}>
      {facette}
      <span className="quoi">{quoi}</span>
      <span aria-hidden>›</span>
    </a>
  );
}

function Facette({
  nom,
  classe,
  href,
  carte,
}: {
  nom: string;
  classe: string;
  href: string;
  carte: CarteFacette | undefined;
}) {
  return (
    <a className={`co-facette ${classe}`} href={href}>
      <span className="tete">
        <span className="nom">{nom}</span>
        <span className="etat">{carte?.etat ?? ""}</span>
      </span>
      <span className="resume">{carte?.resume ?? ""}</span>
      {carte?.chiffres.length ? (
        <span className="chiffres">
          {carte.chiffres.map((c) => (
            <span key={c}>{c}</span>
          ))}
        </span>
      ) : null}
    </a>
  );
}

/**
 * « Je lance ça », depuis le cockpit — T129.
 *
 * LE MÊME GESTE QUE LA CARTE DU SOIR, ET IL PASSE PAR LA MÊME ÉCRITURE : poser
 * sur le dîner de ce soir (`poserPlat`, qui sait la clé `(jour, repas)`), puis
 * ouvrir la fiche du créneau — qui, le plat posé, s'ouvre sur sa mise en place
 * et non sur un résumé de lecture.
 */
function Lancer({ plat, ici, midi }: { plat: string; ici?: readonly string[] | undefined; midi?: number | undefined }) {
  const { catalogue } = useCatalogue();
  const { jeu } = useSemaine(catalogue);
  const [enCours, setEnCours] = useState(false);
  const soir = jeu ? soirDe(jeu) : -1;
  return (
    <Bouton
      variante="primaire"
      large
      inactif={!jeu || soir < 0 || enCours}
      onClick={() => {
        if (!jeu || soir < 0 || enCours) return;
        setEnCours(true);
        // L'horloge au doigt, pas la fenêtre en cache (T134, `poserCeSoir`).
        void poserCeSoir(base, jeu.catalogue, plat, ici, new Date(), midi)
          .then((creneau) => aller({ ecran: "cuisiner", creneau }))
          .finally(() => setEnCours(false));
      }}
    >
      {LIBELLE_LANCER}
    </Bouton>
  );
}

/**
 * T216 — « Claude propose : N ». Rien quand Claude est éteint ou que la boîte
 * est vide : une ligne vraie tous les jours apprend à ne plus lire le cockpit.
 */
function ClaudePropose() {
  const etat = useClaude();
  const n = etat?.enAttente.length ?? 0;
  if (!n) return null;
  const premiere = etat!.enAttente[0]!;
  return (
    <a className="co-tache" href={chemin({ ecran: "claude" })}>
      <span className="quoi">
        <span className="t">Claude propose : {n}</span>
        <span className="d">
          {titreDe(premiere, jourISO(new Date()))}
          {n > 1 ? "…" : ""}
        </span>
      </span>
      <span aria-hidden>›</span>
    </a>
  );
}
