// Écran « Ce qu'on sait faire ». Ce que le foyer possède, et ce que chaque nœud
// encore fermé ouvrirait. Voir `savoirFaire.vue.ts`.
//
// UNE SEULE CHOSE S'ENREGISTRE ICI : « On l'a », « On sait faire », et leur
// contraire (`db/acquisitions.ts`). Le catalogue relu par `useCatalogue` porte
// aussitôt la déclaration ; la LIGNE, elle, reste où elle est jusqu'à ce qu'on
// quitte l'écran (`enPlace`), avec ce qui vient de s'ouvrir et de quoi annuler.
// RIEN NE S'ACHÈTE : aucun lien vers une boutique, aucun ajout à la liste de
// courses — et pas de félicitations : une ligne dit ce qui vient de s'ouvrir.

import { useState, type ReactNode } from "react";
import { declarer, remettre, rendre } from "../db/acquisitions";
import { useCatalogue, useSemaine } from "../db/hooks";
import type { Jeu } from "../model/jeu";
import { chemin } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { Bouton, Depliant, LienBouton, Note, Pile, Rangee, Section, Titre, Vide } from "../ui/kit";
import { creneauDeLaFiche, enPlace, phraseNote, vueSavoirFaire, type LigneAcquise, type LignePasEncore, type VueSavoirFaire } from "./savoirFaire.vue";

/** Ce que l'écran répond sous une ligne, et de quoi défaire un retrait. */
interface Reponse {
  texte: string;
  remettre?: () => Promise<void>;
}

export function SavoirFaire() {
  const { catalogue } = useCatalogue();
  const { jeu } = useSemaine(catalogue);
  const [depart, setDepart] = useState<VueSavoirFaire | null>(null);
  const [reponses, setReponses] = useState<Readonly<Record<string, Reponse>>>({});
  if (!catalogue || !jeu) return null;
  const vue = vueSavoirFaire(catalogue);
  if (!depart) setDepart(vue);
  const { acquis, pasEncore } = enPlace(depart ?? vue, vue);

  /** `ids` se taisent, `id` répond. */
  const repondre = (id: string, reponse: Reponse | null, ids: readonly string[] = []) =>
    setReponses((r) => ({
      ...Object.fromEntries(Object.entries(r).filter(([k]) => k !== id && !ids.includes(k))),
      ...(reponse ? { [id]: reponse } : {}),
    }));
  const acquerir = async (l: LignePasEncore) => {
    await declarer(l.id);
    repondre(l.id, { texte: l.apresGeste });
  };
  const retirer = async (l: LigneAcquise) => {
    const rendues = await rendre(l.emporte);
    // Le deuxième toucher d'un double ne trouve plus rien : garder de quoi annuler le premier.
    if (rendues.length) repondre(l.id, { texte: l.apresGeste ?? "", remettre: () => remettre(rendues) }, l.emporte);
  };
  /** « Annuler » un « On l'a » : muet, sauf s'il emporte ce qu'on a déclaré depuis. */
  const reprendre = async (l: LigneAcquise) => {
    await rendre(l.emporte);
    repondre(l.id, l.emporte.length > 1 ? { texte: l.apresGeste ?? "" } : null, l.emporte);
  };
  const rendables = acquis.filter((a) => a.ligne.rendable);

  return (
    <Corps plat>
      <Pile>
        <Titre>Ce qu’on sait faire</Titre>
        <Section titre="On a, on sait faire">
          {acquis.length ? null : <Vide>Rien de noté pour l’instant.</Vide>}
          {acquis.length > rendables.length ? (
            <ul className="k-pile" data-espace="s">
              {acquis.map(({ ligne }) => (ligne.rendable ? null : <li key={ligne.id}>{ditAcquis(ligne)}</li>))}
            </ul>
          ) : null}
          {rendables.map(({ ligne, rendue, raison }) => {
            const reponse = reponses[ligne.id];
            return (
              <Carte
                key={ligne.id}
                titre={ligne.titre}
                detail={ligne.mieux}
                geste={ligne.geste ?? ""}
                raison={rendue ? raison : null}
                fait={rendue}
                dit={rendue ? (reponse?.texte ?? ligne.apresGeste) : undefined}
                agir={() => retirer(ligne)}
                annuler={
                  rendue && !raison && reponse?.remettre
                    ? () => reponse.remettre!().then(() => repondre(ligne.id, null))
                    : undefined
                }
              />
            );
          })}
        </Section>
        <Section titre="Pas encore">
          {pasEncore.map(({ ligne, notee }) => (
            <Carte
              key={ligne.id}
              titre={ligne.titre}
              detail={[ligne.genre, ligne.ouvre, ligne.cout].filter(Boolean).join(" · ")}
              geste={ligne.geste}
              raison={notee ? null : ligne.raison}
              fait={!!notee}
              dit={reponses[ligne.id]?.texte ?? (notee ? phraseNote(ligne.titre, "") : undefined)}
              agir={() => acquerir(ligne)}
              annuler={notee?.rendable ? () => reprendre(notee) : undefined}
            >
              {contenu(ligne, jeu)}
            </Carte>
          ))}
          {pasEncore.length ? null : <Vide>Rien de plus à ouvrir pour le moment.</Vide>}
        </Section>
      </Pile>
    </Corps>
  );
}

/** « Bouillon maison — rend meilleures 9 recettes ». */
const ditAcquis = (a: LigneAcquise): string => (a.mieux ? `${a.titre} — ${a.mieux}` : a.titre);

/**
 * Une ligne et son geste, dans le même cadre.
 *
 * LE BOUTON NE CHANGE NI DE PLACE NI DE LARGEUR une fois touché : il se grise, et
 * « Annuler » vient après lui. Un deuxième toucher, même rapide, tombe sur un bouton
 * qui ne fait plus rien — ni sur la ligne suivante, ni sur « Annuler ».
 */
function Carte({
  titre,
  detail,
  geste,
  raison,
  fait,
  dit,
  agir,
  annuler,
  children,
}: {
  titre: string;
  detail: string | undefined;
  geste: string;
  /** Pourquoi le geste est inactif. */
  raison: string | null;
  fait: boolean;
  /** La réponse au geste. */
  dit: string | undefined;
  agir: () => Promise<void>;
  annuler: (() => Promise<void>) | undefined;
  children?: ReactNode;
}) {
  return (
    <Depliant
      titre={titre}
      {...(detail ? { detail } : {})}
      geste={
        <>
          <Rangee>
            <Bouton inactif={fait || !!raison} nom={`${geste} : ${titre}`} onClick={() => void agir()}>
              {geste}
            </Bouton>
            {annuler ? (
              <Bouton variante="discret" nom={`Annuler : ${titre}`} onClick={() => void annuler()}>
                Annuler
              </Bouton>
            ) : null}
            {raison ? <Note>{raison}</Note> : null}
          </Rangee>
          {dit ? <Note annonce>{dit}</Note> : null}
        </>
      }
    >
      {children}
    </Depliant>
  );
}

/** Ce qu'on lit en ouvrant la ligne, ou rien : elle ne s'ouvre alors pas. */
function contenu(l: LignePasEncore, jeu: Jeu): ReactNode {
  // Une recette, un lien vers sa fiche. Une fenêtre sans aucun créneau n'a pas de
  // fiche à ouvrir : la recette ne s'y affiche pas plutôt que de s'y lire sans lien.
  const liens = (rs: { id: string; titre: string }[]) =>
    rs.flatMap((r) => {
      const creneau = creneauDeLaFiche(jeu, r.id);
      return creneau
        ? [
            <LienBouton key={r.id} variante="discret" href={chemin({ ecran: "cuisiner", creneau, plat: r.id })}>
              {r.titre}
            </LienBouton>,
          ]
        : [];
    });
  const ouvertes = liens(l.recettes);
  const meilleures = liens(l.ameliore);
  if (!l.acte && !ouvertes.length && !meilleures.length) return null;
  return (
    <Pile espace="s">
      {l.acte ? <Note>On sait le faire quand on sait : {l.acte}.</Note> : null}
      {ouvertes.length ? <Section titre="Recettes ouvertes">{ouvertes}</Section> : null}
      {meilleures.length ? <Section titre="Recettes rendues meilleures">{meilleures}</Section> : null}
    </Pile>
  );
}
