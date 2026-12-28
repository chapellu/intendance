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
import { useLiveQuery } from "dexie-react-hooks";
import {
  annulerRangement,
  base,
  cocher,
  jourISO,
  remettreCourses,
  rentrer,
  rentrerLesCoches,
  viderCourses,
} from "../db";
import { annulerEvenement, observerIngredient } from "../db/journal";
import { ajouterALaListe, redemander, remettreALaListe } from "../db/aAcheter";
import { cesserDeGarder, remettreArticle, retirerArticle } from "../db/retires";
import { lireAchatsTickets } from "../db/achatsTickets";
import { useBudget } from "../db/budget";
import { useCatalogue, useSemaine } from "../db/hooks";
import { useClaude } from "../db/boite";
import { chemin } from "../nav/routes";
import type { LigneAAcheter } from "../model/aAcheter";
import { useListeDeCourses } from "./useListe";
import { useProposeesMaison } from "./useMaison";
import { ajouteJours, dureeDite, joursDeReport, type Proposition } from "../model/rythmeMaison";
import { annulerReport, reporterMaison } from "../db/reportsMaison";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";
import { CleDuTelephone } from "../ui/CleDuTelephone";
import { Corps } from "../ui/Coquille";
import { BoutonFacture, BoutonScanner, RevueDuTicket } from "./Ticket";
import { listeParIngredient, produitsDeLaMaison } from "./ticket.vue";
import { candidatsDu } from "../model/ticketCorrespondance";
import { ligneDesCourses } from "./budget.vue";
import {
  aVerifierParRaison,
  quantiteDeLArticle,
  raisonDeLArticle,
  texteDeLaListe,
  type Article,
  type VueCourses,
} from "./courses.vue";
import { correspond, pluriel } from "./stock.vue";
import { nomLisibleDe } from "../ui/noms";
import { AjouterAuStock } from "../ui/Ajouter";
import {
  Annulable,
  BarreDAction,
  Bouton,
  Depliant,
  LienBouton,
  Ligne as LigneDuKit,
  Note,
  Partage,
  Pile,
  Rangee,
  Recherche,
  Section,
  TexteACopier,
  Titre,
  Vide,
  type Fait,
} from "../ui/kit";
import { UNITE_PLANCHER } from "../model/plancherGardeManger";
import { ageDuReleve, phraseDeReference, referenceDe, type References } from "../model/references";
import { phraseDIssue, poserCle, rafraichirReferences, useReferences, type Issue } from "../db/references";

export function Courses() {
  const { catalogue } = useCatalogue();
  const { jeu, calc } = useSemaine(catalogue);
  // T216 — la liste est calculée là où la boîte aux lettres la prend aussi.
  const liste = useListeDeCourses(jeu ?? null, calc ?? null);
  if (!jeu || !calc || !liste) return null;
  return <Contenu jeu={jeu} calc={calc} {...liste} />;
}

function Contenu({
  jeu,
  calc,
  vue,
  aLaMain,
  ouvertes,
}: {
  jeu: Jeu;
  calc: Calcul;
  vue: VueCourses;
  aLaMain: readonly LigneAAcheter[];
  ouvertes: LigneAAcheter[];
}) {
  // T138 — la photo du ticket vit ici, en mémoire, le temps de la revue.
  // T160 — ou la facture PDF du drive, au même titre.
  const [photo, setPhoto] = useState<File | null>(null);
  // CHERCHER DANS LA LISTE — demandé le 12/12 : au retour des courses, ranger
  // vingt articles voulait dire défiler vingt fois dans tous les rayons. La
  // frappe AMINCIT la liste, rayons gardés, sans rien réordonner ; elle passe
  // aussi dans « Déjà rangés », pour défaire un rangement trop vite fait.
  const [cherche, setCherche] = useState("");
  // UN SEUL « ANNULER » POUR L'ÉCRAN : ce qu'on vient d'acheter, de mettre
  // sur la liste ou d'en retirer. Deux toasts se poseraient au même endroit.
  const [dernier, setDernier] = useState<Fait | null>(null);
  // LE MOIS FACE À L'ENVELOPPE, en une ligne : la décision d'acheter se prend ici.
  const budget = useBudget();
  const achats = useLiveQuery(() => lireAchatsTickets(base), []);
  const ligneDuMois = budget && achats ? ligneDesCourses(budget.enveloppes, achats, jourISO(new Date())) : null;
  const aVerifier = useMemo(() => aVerifierParRaison(calc.aVerifier), [calc.aVerifier]);
  // T179 — LES RÉFÉRENCES DU MAGASIN, quand le téléphone en a une copie. Elles
  // annotent la ligne ; elles ne la font ni n'en retirent aucune.
  const references = useReferences();
  const refs = references?.copie?.refs ?? null;
  // À L'OUVERTURE DE L'ÉCRAN, pas du dépliant : les prix se rafraîchissent même
  // si personne ne va voir les réglages.
  const [issue, setIssue] = useState<Issue | null>(null);
  const aUneCle = references?.aUneCle ?? false;
  useEffect(() => {
    if (aUneCle) void rafraichirReferences().then(setIssue);
  }, [aUneCle]);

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
  // T237 — TOUTE LIGNE SE RETIRE. Un plat qui en a besoin ne l'interdit
  // plus, il se dit : on peut en avoir sans que l'app le sache, ou s'en passer.
  const retirer = (a: Article) => {
    const n = a.ligne.n;
    const defaire = retirerArticle(base, {
      ingredient: a.ligne.id,
      mains: a.mains ?? (a.aLaMain ? [a.aLaMain] : []),
      ...(n > 0 ? { ligne: { cle: a.cle, qty: a.ligne.qty } } : {}),
    });
    setDernier({
      texte: `${a.ligne.nom} : retiré de la liste${n > 0 ? `, ${pluriel(n, "plat")} en demande${n > 1 ? "nt" : ""}` : ""}`,
      annuler: async () => (await defaire)(),
    });
  };
  const nePlusGarder = (a: Article) => {
    const defaire = cesserDeGarder(base, a.ligne.id);
    setDernier({ texte: `${a.ligne.nom} : seulement quand un plat en demande`, annuler: async () => (await defaire)() });
  };

  // LES DEUX GESTES QUI EMPORTENT PLUSIEURS LIGNES D'UN COUP SE DÉFONT (T220) :
  // un pouce de trop faisait entrer tout le sac au stock, ou oubliait la liste.
  // UN PRODUIT DE LA MAISON SE RANGE COMME AVEC UN TICKET : rayé, retenu, jamais
  // au stock. La règle est celle de `produitsDeLaMaison`.
  const maisonDuSac = useMemo(() => {
    const ids = new Set(produitsDeLaMaison(ouvertes, candidatsDu(jeu.catalogue), jeu.catalogue).map((p) => p.id));
    return new Map(
      vue.articles.flatMap((a) => (a.aLaMain && a.ligne.n === 0 && ids.has(a.aLaMain.ingredient) ? [[a.cle, a.aLaMain] as const] : [])),
    );
  }, [vue, ouvertes, jeu.catalogue]);
  const ranger = async () => {
    const fait = await rentrerLesCoches(base, vue.panier, maisonDuSac);
    const n = fait.avant.length;
    setDernier({
      texte: `${pluriel(n, "article")} rangé${n > 1 ? "s" : ""} au stock`,
      annuler: () => annulerRangement(base, fait),
    });
  };
  const remettreAZero = async () => {
    const avant = await viderCourses(base);
    setDernier({ texte: "Liste remise à zéro", annuler: () => remettreCourses(base, avant) });
  };

  // « POUR LA MAISON » : ce que le rythme dit dû, jamais mis sur la liste sans le doigt.
  const dues = useProposeesMaison(ouvertes);
  // LE « ANNULER » SE POSE AU DOIGT, pas après l'écriture : la rangée disparaît
  // dès que la ligne est en base, et le toast ne doit pas dépendre de ce rendu.
  const remettre = (p: Proposition) => {
    const quoi = { ingredient: p.ingredient, nom: p.nom, unites: 1 };
    const avant = ajouterALaListe(base, quoi);
    setDernier({ texte: `${p.nom} sur la liste`, annuler: async () => remettreALaListe(base, quoi, await avant) });
  };

  // « IL EN RESTE » : le rythme s'est trompé ; la rangée se tait un temps, la liste
  // et la mémoire des achats n'y changent rien.
  const reporter = (p: Proposition) => {
    const jours = joursDeReport(p.rythme);
    const report = { ingredient: p.ingredient, jusquau: ajouteJours(jourISO(new Date()), jours), dernier: p.dernier };
    void reporterMaison(base, report);
    setDernier({ texte: `${p.nom} : pas avant ${dureeDite(jours)}`, annuler: () => annulerReport(base, p.ingredient) });
  };

  const restants = vue.articles.filter((a) => !a.rentre);
  const nonPris = restants.filter((a) => !a.coche);
  const aPrendre = nonPris.filter((a) => !a.aVerifier);
  // T233 — LES DEUX RÉPONSES SONT DEUX CONSTATS. « J'en ai » compte le minimum au
  // stock, et la ligne s'en va ; « Il en faut » dit zéro, et elle rejoint son rayon.
  const repondre = (a: Article, unites: number) => {
    const evt = observerIngredient(base, a.ligne.id, unites);
    setDernier({
      texte: unites ? `${a.ligne.nom} : noté au stock` : `${a.ligne.nom} : à acheter`,
      annuler: async () => annulerEvenement(base, await evt),
    });
  };
  const ranges = vue.articles.filter((a) => a.rentre);
  const filtre = cherche.trim().length > 0;
  const garde = (a: Article) => correspond([a.ligne.nom, nomLisibleDe(a.ligne.id)], cherche);
  const rangesVus = ranges.filter(garde);
  const retiresVus = vue.retires.filter(garde);
  const aRegarder = restants.filter((a) => a.aVerifier && garde(a));
  const trouves = restants.filter(garde).length;
  const suggestions = restants.map((a) => ({
    id: a.ligne.id,
    ...(a.ligne.variete ? { variete: a.ligne.variete } : {}),
    ...(a.ligne.compte ? { compte: a.ligne.compte } : {}),
    ...(a.ligne.unit === UNITE_PLANCHER ? { unites: Math.max(1, Math.round(a.ligne.qty)) } : {}),
  }));

  if (photo) {
    return (
      <Corps>
        <RevueDuTicket
          image={photo}
          catalogue={jeu.catalogue}
          liste={listeParIngredient(vue.articles)}
          aLaMain={ouvertes}
          onFermer={() => setPhoto(null)}
          onReprendre={setPhoto}
        />
      </Corps>
    );
  }

  return (
    <Corps plat>
      <Pile>
        <Titre>Courses</Titre>
        <Partage>
          {/* T215 — LES DEUX GESTES, et le verbe dit lequel : mettre sur la liste
              ce qui manque, ou rentrer ce qui est déjà acheté. */}
          <AjouterAuStock
            catalogue={jeu.catalogue}
            vers="liste"
            aLaMain={ouvertes}
            voulues={aLaMain}
            libelle="+ À acheter"
            variante="secondaire"
            onAjoute={setDernier}
          />
          <AjouterAuStock
            catalogue={jeu.catalogue}
            panier={vue.panier}
            suggestions={suggestions}
            libelle="+ J’ai acheté"
            variante="secondaire"
            onAjoute={setDernier}
          />
        </Partage>
        {ligneDuMois ? (
          <LienBouton variante="discret" large href={chemin({ ecran: "enveloppes" })}>
            {ligneDuMois}
          </LienBouton>
        ) : null}
        {/* CE QUI RESTE À PRENDRE, sans ce qui est déjà dans le sac : c'est le
            compte qu'on lit en marchant, et celui que « Copier » emporte. */}
        <Note>
          {restants.length === 0
            ? "Rien à acheter."
            : aPrendre.length === 0
              ? nonPris.length
                ? "Rien de sûr à acheter"
                : `Tout est pris · ${vue.coches} dans le sac`
              : `${pluriel(aPrendre.length, "article")} à acheter${vue.coches ? ` · ${vue.coches} dans le sac` : ""}`}
          {nonPris.length > aPrendre.length ? ` · ${nonPris.length - aPrendre.length} à vérifier, en bas` : ""}
          {nonPris.length && !vue.retires.length ? ". Glissez une ligne vers la gauche pour la retirer." : ""}
        </Note>

        {restants.length + ranges.length + vue.retires.length > 0 ? (
          <Recherche
            nom="chercher un article de la liste"
            invite="Chercher dans la liste…"
            valeur={cherche}
            onChange={setCherche}
          />
        ) : null}
        {filtre && trouves + rangesVus.length + retiresVus.length === 0 ? (
          <div data-testid="courses-rien">
            <Vide>Rien de tel sur la liste. Il en faut ? « + À acheter ». Déjà acheté ? « + J’ai acheté ».</Vide>
          </div>
        ) : null}

        {restants.length + ranges.length + vue.retires.length === 0 ? (
          <Vide>Les plats prévus tiennent avec ce qu’il y a déjà.</Vide>
        ) : null}

        {vue.rayons.map((r) => {
          const arts = r.articles.filter((a) => !a.rentre && !a.aVerifier && garde(a));
          if (!arts.length) return null;
          return (
            <Section key={r.nom} titre={r.nom}>
              <div>
                {arts.map((a) => (
                  <Ligne
                    key={a.cle}
                    a={a}
                    refs={refs}
                    onClick={() => toucher(a)}
                    // Dans le sac, on le repose d'abord : un toucher suffit.
                    {...(a.coche ? {} : { onRetirer: () => retirer(a) })}
                  />
                ))}
              </div>
            </Section>
          );
        })}

        {/* T233 — CE QUE L'APP NE SAIT PAS N'EST PAS UN MANQUE. Mêlées aux rayons,
            ces lignes faisaient acheter ce qu'il y a déjà. */}
        {aRegarder.length ? (
          <Section titre="À vérifier avant de partir">
            <Note>À toujours avoir, mais jamais comptés ou plus revus. En reste-t-il ?</Note>
            <Pile espace="m">
              {aRegarder.map((a) => (
                <div key={a.cle} data-testid="a-verifier">
                  <Ligne a={a} refs={refs} onClick={() => toucher(a)} {...(a.coche ? {} : { onRetirer: () => retirer(a) })} />
                  {a.coche ? null : (
                    <Partage>
                      <Bouton variante="secondaire" onClick={() => repondre(a, Math.max(1, Math.ceil(a.plancher!.niveau)))}>J’en ai</Bouton>
                      <Bouton variante="secondaire" onClick={() => repondre(a, 0)}>Il en faut</Bouton>
                    </Partage>
                  )}
                </div>
              ))}
            </Pile>
          </Section>
        ) : null}

        {/* T237 — RETIRÉ N'EST PAS PERDU : ce qui manque à un plat se retrouve ici.
            Et ce que le fond redemanderait chaque semaine se tait pour de bon. */}
        {retiresVus.length ? (
          <Depliant discret titre={`Retirés de la liste (${retiresVus.length})`} force={filtre}>
            <Note>Ils peuvent revenir dans une semaine, ou avant si un plat en demande plus.</Note>
            <Pile espace="m">
              {retiresVus.map((a) => (
                <div key={a.cle} data-testid="retire">
                  <LigneDuKit nom={a.ligne.nom} sous={raisonDeLArticle(a)} montant={quantiteDeLArticle(a.ligne)} />
                  <Rangee>
                    <Bouton variante="secondaire" onClick={() => void remettreArticle(base, a.ligne.id)}>Remettre</Bouton>
                    {a.plancher && !a.plancher.sansPlancher ? (
                      <Bouton variante="discret" onClick={() => nePlusGarder(a)}>Ne plus en garder d’avance</Bouton>
                    ) : null}
                  </Rangee>
                </div>
              ))}
            </Pile>
          </Depliant>
        ) : null}

        {rangesVus.length ? (
          <Depliant discret titre={`Déjà rangés (${rangesVus.length})`} force={filtre}>
            {rangesVus.map((a) => (
              <Ligne key={a.cle} a={a} refs={refs} onClick={() => toucher(a)} />
            ))}
          </Depliant>
        ) : null}

        {!filtre && dues.length ? (
          <Section titre="Pour la maison">
            {dues.map((p) => (
              <div key={p.ingredient} data-testid="pour-la-maison">
                <Note>{p.texte}</Note>
                <Bouton variante="secondaire" onClick={() => remettre(p)}>Sur la liste</Bouton>
                <Bouton variante="secondaire" onClick={() => reporter(p)}>Il en reste</Bouton>
              </div>
            ))}
          </Section>
        ) : null}

        {/* DEUX RAISONS DE NE PAS ACHETER : on en a sûrement (va voir combien),
            ou c'est du fond de placard qu'on a toujours. */}
        {!filtre && aVerifier.stock.length ? (
          <Section titre="Vous en avez sûrement — jetez un œil">
            <Note>{aVerifier.stock.join(" · ")}</Note>
          </Section>
        ) : null}
        {!filtre && aVerifier.fond.length ? (
          <Section titre="Normalement au placard">
            <Note>{aVerifier.fond.join(" · ")}</Note>
          </Section>
        ) : null}

        {/* T199 — LE PANIER DU DRIVE, REMPLI PAR UN ASSISTANT. L'app ne parle pas
            au magasin ; elle copie la liste sous une forme qu'on colle sans
            retoucher : EAN du relevé, paquets, et ce qui s'achète ailleurs.
            Il reste à vue : c'est le geste des grosses courses. */}
        <CopierPourCarrefour articles={nonPris} refs={refs} />

        {/* T220 — LE RESTE DERRIÈRE UNE SEULE LIGNE. Le ticket, la clé du magasin,
            Claude et la remise à zéro servent une fois par course au plus ;
            quatre lignes pareilles, sous la liste, se lisaient comme quatre
            choses à faire. */}
        <Depliant discret titre="Ticket, magasin et réglages">
          <Pile espace="l">
            {/* T138 / T160 — le ticket photographié ou la facture du drive :
                l'autre façon de vider le sac, pour les grosses courses. */}
            <Section titre="Importer un ticket ou une facture">
              <BoutonScanner onImage={setPhoto} />
              <BoutonFacture onFichier={setPhoto} />
            </Section>
            <ReferencesDuMagasin issue={issue} setIssue={setIssue} />
            <LienClaude />
            {vue.orphelins > 0 || vue.coches + vue.rentres > 0 ? (
              <Section titre="Nouvelle liste">
                <Note>Oublie ce qui est coché ou rangé. Le stock ne bouge pas.</Note>
                <Bouton onClick={() => void remettreAZero()}>Remettre la liste à zéro</Bouton>
              </Section>
            ) : null}
          </Pile>
        </Depliant>
      </Pile>

      <Annulable fait={dernier} onFini={() => setDernier(null)} />

      {/* LE GESTE DE VIDER LE SAC, toujours au même endroit, sous le pouce. */}
      {vue.coches > 0 ? (
        <BarreDAction>
          <Bouton variante="primaire" large onClick={() => void ranger()}>
            Ranger au stock — {pluriel(vue.coches, "article")}
          </Bouton>
        </BarreDAction>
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
  // GLISSER VERS LA GAUCHE, comme un message du téléphone. C'est un défilement du
  // navigateur (`.co-main`), pas un geste écrit ici : la page défile toujours de
  // haut en bas, et le bouton s'atteint aussi au clavier et au lecteur d'écran.
  return (
    <div className="co-main">
      {bouton}
      <button className="co-retirer" aria-label={`retirer ${a.ligne.nom} de la liste`} onClick={onRetirer}>
        Retirer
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
function ReferencesDuMagasin({
  issue,
  setIssue,
}: {
  issue: Issue | null;
  setIssue: (i: Issue) => void;
}) {
  const etat = useReferences();
  const aUneCle = etat?.aUneCle ?? false;
  if (!etat) return null;
  const copie = etat.copie;
  const aujourdhui = jourISO(new Date());
  const age = copie ? ageDuReleve(copie.refs, aujourdhui) : null;
  return (
    <Section titre="Références du magasin">
      <Note>
        {copie
          ? `${pluriel(Object.keys(copie.refs.articles).length, "référence")} sur ce téléphone, relevées ${age === 0 ? "aujourd’hui" : `il y a ${pluriel(age ?? 0, "jour")}`}.`
          : "Aucune référence sur ce téléphone."}
        {issue ? ` ${phraseDIssue(issue)}` : ""}
      </Note>
      <CleDuTelephone
        nom="Clé du magasin"
        geste="Enregistrer"
        invite={aUneCle ? "Remplacer la clé" : "Coller la clé"}
        onCle={async (cle) => {
          await poserCle(cle);
          setIssue(await rafraichirReferences());
          return true;
        }}
      />
      {aUneCle ? (
        <Rangee>
          <Bouton variante="discret" onClick={() => void rafraichirReferences().then(setIssue)}>
            Actualiser
          </Bouton>
        </Rangee>
      ) : null}
    </Section>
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
  const texte = useMemo(() => texteDeLaListe(articles, refs, jourISO(new Date())), [articles, refs]);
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
    <Pile espace="s">
      <Bouton large onClick={() => void copier()}>
        Copier pour Carrefour — {pluriel(articles.length, "article")}
      </Bouton>
      {etat === "copie" ? (
        <div role="status">
          <Note>
            Copié. Colle-le à Claude pour remplir le panier
            {refs ? "" : " — sans relevé de références, il cherchera chaque article"}.
          </Note>
        </div>
      ) : null}
      {etat === "echec" ? (
        <TexteACopier nom="liste pour Carrefour" texte={texte} />
      ) : null}
    </Pile>
  );
}

/** T216 — la boîte aux lettres s'ouvre d'ici : c'est la liste qu'elle partage. */
function LienClaude() {
  const etat = useClaude();
  if (!etat) return null;
  const n = etat.enAttente.length;
  return (
    <Section titre="Claude">
      <LienBouton href={chemin({ ecran: "claude" })}>
        {etat.actif ? (n ? `${pluriel(n, "proposition")} à relire` : "Allumé — voir") : "Dicter la liste à Claude"}
      </LienBouton>
    </Section>
  );
}
