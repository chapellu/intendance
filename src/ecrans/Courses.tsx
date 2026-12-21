// Écran « Courses » — T13 du backlog.
//
// DEUX GESTES, ET PLUS DE MODE À DEVINER. Toucher un article le met dans le
// sac ; « Ranger au stock », en bas, fait entrer d'un coup ce qui est dans le
// sac. L'ancien interrupteur « Au magasin / À la maison » obligeait à savoir
// qu'au magasin un toucher ne changeait PAS le stock — et c'est exactement là
// qu'on se perdait. « + J'ai acheté » couvre ce qui n'est pas sur la liste.
// « + À acheter » (T215) y met ce qu'aucun calcul ne pouvait y mettre.
//
// C'EST LE PREMIER ÉCRAN QUI VIT VRAIMENT SUR LA PERSISTANCE. Une liste de
// courses qu'on ouvre au magasin, qu'on met en poche entre deux rayons et qui
// se vide au retour n'est pas une liste : c'est une farce. Rien ici n'est
// gardé en mémoire.
//
// Port de `apps/proto-shell/comptoir.js` (`ecranCourses`).

import { useEffect, useMemo, useState } from "react";
import { base, cocher, jourISO, rentrer, rentrerLesCoches, viderCourses } from "../db";
import { redemander, remettreALaListe, retirerDeLaListe } from "../db/aAcheter";
import { useAAcheter, useCatalogue, useCourses, useJournal, usePlacard, usePlanchersDenrees, useSemaine } from "../db/hooks";
import { encoreAAcheter, type LigneAAcheter } from "../model/aAcheter";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";
import { fruitsDeLaSemaine, sousLeurPlancher } from "../model/plancherGardeManger";
import { Corps } from "../ui/Coquille";
import { BoutonFacture, BoutonScanner, RevueDuTicket } from "./Ticket";
import { listeParIngredient } from "./ticket.vue";
import {
  aLaMainVisibles,
  aVerifierParRaison,
  quantiteDeLArticle,
  raisonDeLArticle,
  vueDesCourses,
  type Article,
} from "./courses.vue";
import { correspond, pluriel } from "./stock.vue";
import { nomLisibleDe } from "../ui/noms";
import { AjouterAuStock, type Ajout } from "../ui/Ajouter";
import { UNITE_PLANCHER } from "../model/plancherGardeManger";
import { ageDuReleve, phraseDeReference, referenceDe, type References } from "../model/references";
import { phraseDIssue, poserCle, rafraichirReferences, useReferences, type Issue } from "../db/references";
import { panierCarrefour, texteCarrefour } from "../model/panierCarrefour";

export function Courses() {
  const { catalogue } = useCatalogue();
  const { jeu, calc } = useSemaine(catalogue);
  const etats = useCourses();
  // LE PLACARD ET LES PLANCHERS — T41. La liste ne vient plus seulement de la
  // semaine : ce qui est sous son plancher EST la liste Carrefour. On attend les
  // deux, comme on attend `etats` : une liste affichée puis complétée d'une
  // ligne un instant plus tard est une liste dans laquelle on ne peut pas avoir
  // confiance, et c'est le seul écran qu'on lit debout dans un rayon.
  const placard = usePlacard(catalogue);
  const planchers = usePlanchersDenrees();
  // T215 — les lignes à la main, et le journal qui dit lesquelles sont déjà
  // achetées. Attendues comme le reste, pour la même raison.
  const aLaMain = useAAcheter();
  const journal = useJournal();
  const ouvertes = useMemo(
    () => (aLaMain && journal && catalogue ? encoreAAcheter(aLaMain, journal, catalogue.rayons.aliases) : null),
    [aLaMain, journal, catalogue],
  );
  if (!jeu || !calc || !etats || !placard || !planchers || !aLaMain || !ouvertes) return null;
  return (
    <Contenu
      jeu={jeu}
      calc={calc}
      etats={etats}
      aLaMain={aLaMain}
      ouvertes={ouvertes}
      sous={avecLesFruits(
        sousLeurPlancher(jeu.catalogue, placard, planchers),
        fruitsDeLaSemaine(jeu.catalogue, placard, new Date().getMonth() + 1),
      )}
    />
  );
}

/** T145 — un fruit qui a déjà un plancher validé ne fait pas deux lignes. */
const avecLesFruits = <L extends { ingredient: string }>(planchers: L[], fruits: L[]): L[] => [
  ...planchers,
  ...fruits.filter((f) => !planchers.some((p) => p.ingredient === f.ingredient)),
];

function Contenu({
  jeu,
  calc,
  etats,
  aLaMain,
  ouvertes,
  sous,
}: {
  jeu: Jeu;
  calc: Calcul;
  etats: NonNullable<ReturnType<typeof useCourses>>;
  aLaMain: readonly LigneAAcheter[];
  ouvertes: LigneAAcheter[];
  sous: ReturnType<typeof sousLeurPlancher>;
}) {
  // T138 — la photo du ticket vit ici, en mémoire, le temps de la revue.
  // T160 — ou la facture PDF du drive, au même titre.
  const [photo, setPhoto] = useState<File | null>(null);
  const [importer, setImporter] = useState(false);
  const [voirRanges, setVoirRanges] = useState(false);
  // CHERCHER DANS LA LISTE — demandé le 12/12 : au retour des courses, ranger
  // vingt articles voulait dire défiler vingt fois dans tous les rayons. La
  // frappe AMINCIT la liste, rayons gardés, sans rien réordonner ; elle passe
  // aussi dans « Déjà rangés », pour défaire un rangement trop vite fait.
  const [cherche, setCherche] = useState("");
  const vue = useMemo(() => {
    const depuis = new Date().setHours(0, 0, 0, 0);
    const visibles = aLaMainVisibles(aLaMain, ouvertes, etats, depuis, jeu.catalogue.rayons.aliases);
    return vueDesCourses(jeu.catalogue, calc.panier, etats, sous, depuis, visibles);
  }, [jeu.catalogue, calc.panier, etats, sous, aLaMain, ouvertes]);
  // UN SEUL « ANNULER » POUR L'ÉCRAN : ce qu'on vient d'acheter, de mettre
  // sur la liste ou d'en retirer. Deux toasts se poseraient au même endroit.
  const [dernier, setDernier] = useState<Ajout | null>(null);
  useEffect(() => {
    if (!dernier) return;
    const t = setTimeout(() => setDernier(null), 6000);
    return () => clearTimeout(t);
  }, [dernier]);
  const aVerifier = useMemo(() => aVerifierParRaison(calc.aVerifier), [calc.aVerifier]);
  // T179 — LES RÉFÉRENCES DU MAGASIN, quand le téléphone en a une copie. Elles
  // annotent la ligne ; elles ne la font ni n'en retirent aucune.
  const refs = useReferences()?.copie?.refs ?? null;

  // UN SEUL GESTE SUR LA LISTE : toucher = dans le sac. Le stock ne bouge qu'au
  // bouton « Ranger », en rentrant — il n'y a plus de mode à deviner. Toucher
  // un article déjà rangé le remet sur la liste.
  const toucher = (a: Article) => {
    // `vue.panier` ET NON `calc.panier` : c'est la semaine PLUS les lignes de
    // plancher, et c'est elle qui porte la quantité au moment où un article
    // rentre au stock (T27).
    if (a.rentre && a.aLaMain && a.ligne.n === 0) {
      // T215 — L'ENTRÉE AU STOCK RESTE, LA DEMANDE REVIENT. Dérentrer ne
      // retire rien du placard (c'est vrai de toutes les lignes) ; une ligne à
      // la main, elle, est satisfaite par cette entrée et sortirait de la
      // liste au lieu d'y revenir. On la redemande, à partir de maintenant.
      void redemander(base, a.cle, a.aLaMain);
      return;
    }
    void (a.rentre ? rentrer(base, a.cle, false) : cocher(base, a.cle, !a.coche));
  };
  const retirer = (m: LigneAAcheter) => {
    void retirerDeLaListe(base, m.ingredient);
    setDernier({ texte: `${m.nom} retiré de la liste`, annuler: () => remettreALaListe(base, m.ingredient, m) });
  };

  const restants = vue.articles.filter((a) => !a.rentre);
  const ranges = vue.articles.filter((a) => a.rentre);
  const filtre = cherche.trim().length > 0;
  const garde = (a: Article) => correspond([a.ligne.nom, nomLisibleDe(a.ligne.id)], cherche);
  const rangesVus = ranges.filter(garde);
  const trouves = restants.filter(garde).length;
  const suggestions = restants.map((a) => ({
    id: a.ligne.id,
    ...(a.ligne.unit === UNITE_PLANCHER ? { unites: Math.max(1, Math.round(a.ligne.qty)) } : {}),
  }));

  if (photo) {
    return (
      <Corps>
        <RevueDuTicket
          image={photo}
          catalogue={jeu.catalogue}
          liste={listeParIngredient(vue.articles)}
          onFermer={() => setPhoto(null)}
          onReprendre={setPhoto}
        />
      </Corps>
    );
  }

  return (
    <Corps plat>
      <div className="st-tete">
        <div className="co-h">Courses</div>
      </div>
      <div className="co-gestes">
        <AjouterAuStock
          catalogue={jeu.catalogue}
          vers="liste"
          aLaMain={ouvertes}
          voulues={aLaMain}
          libelle="+ À acheter"
          className="btn btn-secondary"
          onAjoute={setDernier}
        />
        <AjouterAuStock
          catalogue={jeu.catalogue}
          panier={vue.panier}
          suggestions={suggestions}
          libelle="+ J’ai acheté"
          className="btn btn-secondary"
          onAjoute={setDernier}
        />
      </div>
      <div className="co-note" style={{ margin: "0 var(--space-1) var(--space-3)" }}>
        {restants.length
          ? `${pluriel(restants.length, "article")} à acheter${vue.coches ? ` · ${vue.coches} dans le sac` : ""}`
          : "Rien à acheter."}
      </div>

      {restants.length + ranges.length > 0 ? (
        <div className="co-chercher">
          <input
            type="search"
            value={cherche}
            onChange={(e) => setCherche(e.target.value)}
            // Taper un deuxième nom remplace le premier : pas d'« Effacer »
            // entre chaque article qu'on range.
            onFocus={(e) => e.currentTarget.select()}
            placeholder="Chercher dans la liste…"
            aria-label="chercher un article de la liste"
          />
          {cherche ? (
            <button className="btn btn-ghost" onClick={() => setCherche("")}>
              Effacer
            </button>
          ) : null}
        </div>
      ) : null}
      {filtre && trouves + rangesVus.length === 0 ? (
        <div className="co-vide" data-testid="courses-rien">
          Rien de tel sur la liste. Il en faut ? « + À acheter ». Déjà acheté ? « + J’ai acheté ».
        </div>
      ) : null}

      {restants.length === 0 && ranges.length === 0 ? (
        <div className="co-vide">Les plats posés tiennent avec ce qu’il y a déjà.</div>
      ) : null}

      {vue.rayons.map((r) => {
        const arts = r.articles.filter((a) => !a.rentre && garde(a));
        if (!arts.length) return null;
        return (
          <div key={r.nom} style={{ marginBottom: "var(--space-3)" }}>
            <div className="co-kicker" style={{ marginBottom: "var(--space-1)" }}>
              {r.nom}
            </div>
            {arts.map((a) => (
              <Ligne
                key={a.cle}
                a={a}
                refs={refs}
                onClick={() => toucher(a)}
                // Le ✕ seulement sur ce qui n'existe QUE par la main : sur une
                // ligne que la semaine ou le plancher portent, il mentirait.
                {...(a.aLaMain && a.ligne.n === 0 && !a.plancher ? { onRetirer: () => retirer(a.aLaMain!) } : {})}
              />
            ))}
          </div>
        );
      })}

      {/* DEUX RAISONS DE NE PAS ACHETER : on en a sûrement (va voir combien),
          ou c'est du fond de placard qu'on a toujours. */}
      {!filtre && (aVerifier.stock.length || aVerifier.fond.length) ? (
        <div className="co-vide" style={{ marginBottom: "var(--space-3)" }}>
          {aVerifier.stock.length ? (
            <>
              <b>Vous en avez sûrement — jetez un œil</b>
              <br />
              {aVerifier.stock.join(" · ")}
            </>
          ) : null}
          {aVerifier.stock.length && aVerifier.fond.length ? <div style={{ height: "var(--space-2)" }} /> : null}
          {aVerifier.fond.length ? (
            <>
              <b>Normalement au placard</b>
              <br />
              {aVerifier.fond.join(" · ")}
            </>
          ) : null}
        </div>
      ) : null}

      {rangesVus.length ? (
        <div style={{ marginBottom: "var(--space-3)" }}>
          <button
            className="btn btn-ghost"
            aria-expanded={voirRanges || filtre}
            onClick={() => setVoirRanges(!voirRanges)}
          >
            {voirRanges || filtre ? "▾" : "▸"} Déjà rangés ({rangesVus.length})
          </button>
          {voirRanges || filtre ? rangesVus.map((a) => <Ligne key={a.cle} a={a} refs={refs} onClick={() => toucher(a)} />) : null}
        </div>
      ) : null}

      {/* T199 — LE PANIER DU DRIVE, REMPLI PAR UN ASSISTANT. L'app ne parle pas
          au magasin ; elle copie la liste sous une forme qu'on colle sans
          retoucher : EAN du relevé, paquets, et ce qui s'achète ailleurs. */}
      <CopierPourCarrefour articles={restants.filter((a) => !a.coche)} refs={refs} />

      {/* T138 / T160 — le ticket photographié ou la facture du drive : l'autre
          façon de vider le sac, pour les grosses courses. */}
      <div style={{ marginTop: "var(--space-4)" }}>
        <button className="btn btn-ghost" aria-expanded={importer} onClick={() => setImporter(!importer)}>
          {importer ? "▾" : "▸"} Importer un ticket ou une facture drive
        </button>
        {importer ? (
          <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
            <BoutonScanner onImage={setPhoto} />
            <BoutonFacture onFichier={setPhoto} />
          </div>
        ) : null}
      </div>

      <ReferencesDuMagasin />

      {vue.orphelins > 0 || vue.coches + vue.rentres > 0 ? (
        <div className="co-note" style={{ marginTop: "var(--space-3)" }}>
          <button
            className="btn btn-ghost st-petit"
            onClick={() => void viderCourses(base)}
          >
            Remettre la liste à zéro
          </button>
        </div>
      ) : null}

      {dernier ? (
        <div className="aj-toast" role="status">
          <span>{dernier.texte}</span>
          <button
            className="btn btn-ghost"
            onClick={() => {
              void dernier.annuler();
              setDernier(null);
            }}
          >
            Annuler
          </button>
        </div>
      ) : null}

      {/* LE GESTE DE VIDER LE SAC, toujours au même endroit, sous le pouce. */}
      {vue.coches > 0 ? (
        <div className="cs-barre">
          <button className="btn btn-primary btn-block" onClick={() => void rentrerLesCoches(base, vue.panier)}>
            Ranger au stock — {pluriel(vue.coches, "article")}
          </button>
        </div>
      ) : null}
    </Corps>
  );
}

function Ligne({
  a,
  refs,
  onClick,
  onRetirer,
}: {
  a: Article;
  refs: References | null;
  onClick: () => void;
  onRetirer?: () => void;
}) {
  const etat = a.rentre ? " rentre" : a.coche ? " coche" : "";
  const raison = raisonDeLArticle(a);
  const bouton = (
    <button className={`co-art${etat}`} aria-pressed={a.coche || a.rentre} onClick={onClick}>
      <span className="puce">{a.rentre ? "↓" : a.coche ? "✓" : ""}</span>
      <span style={{ flex: 1 }}>
        <span className="nom">{a.ligne.nom}</span>
        {raison ? <div className="pour">{raison}</div> : null}
        {refs ? <PhraseDeReference refs={refs} id={a.ligne.id} /> : null}
      </span>
      <span className="q">{quantiteDeLArticle(a.ligne)}</span>
    </button>
  );
  if (!onRetirer) return bouton;
  return (
    <div className="co-main">
      {bouton}
      <button className="co-retirer" aria-label={`retirer ${a.ligne.nom} de la liste`} onClick={onRetirer}>
        ✕
      </button>
    </div>
  );
}

function PhraseDeReference({ refs, id }: { refs: References; id: string }) {
  const phrase = phraseDeReference(referenceDe(refs, id), refs.magasin);
  return phrase ? <div className="pour co-ref">{phrase}</div> : null;
}

/**
 * T179 — La clé, et l'état de la copie. Replié par défaut : on la colle une
 * fois. À l'ouverture de l'écran, la copie se rafraîchit d'elle-même si une
 * clé est là ; sans réseau, l'ancienne reste.
 */
function ReferencesDuMagasin() {
  const etat = useReferences();
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState("");
  const [issue, setIssue] = useState<Issue | null>(null);
  const aUneCle = etat?.aUneCle ?? false;
  useEffect(() => {
    if (aUneCle) void rafraichirReferences().then(setIssue);
  }, [aUneCle]);
  if (!etat) return null;
  const copie = etat.copie;
  const aujourdhui = jourISO(new Date());
  const age = copie ? ageDuReleve(copie.refs, aujourdhui) : null;
  return (
    <div style={{ marginTop: "var(--space-4)" }}>
      <button className="btn btn-ghost" aria-expanded={ouvert} onClick={() => setOuvert(!ouvert)}>
        {ouvert ? "▾" : "▸"} Références du magasin
        {copie ? ` · relevées ${age === 0 ? "aujourd’hui" : `il y a ${pluriel(age ?? 0, "jour")}`}` : ""}
      </button>
      {ouvert ? (
        <div style={{ display: "grid", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
          <div className="co-note">
            {copie
              ? `${pluriel(Object.keys(copie.refs.articles).length, "référence")} sur ce téléphone.`
              : "Aucune référence sur ce téléphone."}
            {issue ? ` ${phraseDIssue(issue)}` : ""}
          </div>
          <form
            style={{ display: "flex", gap: "var(--space-2)" }}
            onSubmit={(e) => {
              e.preventDefault();
              void poserCle(saisie)
                .then(() => rafraichirReferences())
                .then((i) => {
                  setIssue(i);
                  setSaisie("");
                });
            }}
          >
            <input
              type="password"
              autoComplete="off"
              aria-label="Clé du magasin"
              placeholder={aUneCle ? "Remplacer la clé" : "Coller la clé"}
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              style={{ flex: 1 }}
            />
            <button className="btn btn-secondary" type="submit" disabled={!saisie.trim()}>
              Enregistrer
            </button>
          </form>
          {aUneCle ? (
            <button className="btn btn-ghost st-petit" onClick={() => void rafraichirReferences().then(setIssue)}>
              Actualiser
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/**
 * T199 — « Copier pour Carrefour ». Ce qui reste à acheter (ni rangé, ni déjà
 * dans le sac), en texte, dans le presse-papiers.
 *
 * LE PRESSE-PAPIERS PEUT REFUSER (page non sécurisée, navigateur réticent) :
 * le texte s'affiche alors dans une zone qu'on sélectionne à la main. Un
 * bouton qui ne fait rien en silence est pire qu'un bouton absent.
 */
function CopierPourCarrefour({ articles, refs }: { articles: Article[]; refs: References | null }) {
  const [etat, setEtat] = useState<"copie" | "echec" | null>(null);
  const texte = useMemo(
    () =>
      texteCarrefour(
        panierCarrefour(
          articles.map((a) => ({ ligne: a.ligne, besoin: quantiteDeLArticle(a.ligne) })),
          refs,
        ),
        jourISO(new Date()),
        refs,
      ),
    [articles, refs],
  );
  useEffect(() => setEtat(null), [texte]);
  if (!articles.length) return null;
  const copier = async () => {
    try {
      if (!navigator.clipboard) throw new Error("pas de presse-papiers");
      await navigator.clipboard.writeText(texte);
      setEtat("copie");
    } catch {
      setEtat("echec");
    }
  };
  return (
    <div style={{ marginTop: "var(--space-4)" }}>
      <button className="btn btn-secondary btn-block" onClick={() => void copier()}>
        Copier pour Carrefour — {pluriel(articles.length, "article")}
      </button>
      {etat === "copie" ? (
        <div className="co-note" role="status" style={{ marginTop: "var(--space-1)" }}>
          Copié. Colle-le à Claude pour remplir le panier
          {refs ? "" : " — sans relevé de références, il cherchera chaque article"}.
        </div>
      ) : null}
      {etat === "echec" ? (
        <div style={{ marginTop: "var(--space-1)" }}>
          <div className="co-note">La copie a été refusée : sélectionne le texte ci-dessous.</div>
          <textarea
            aria-label="liste pour Carrefour"
            readOnly
            rows={8}
            value={texte}
            onFocus={(e) => e.currentTarget.select()}
            style={{ width: "100%", fontSize: "0.8em" }}
          />
        </div>
      ) : null}
    </div>
  );
}
