// Écran « Ce qu'on sait faire ». Ce que le foyer possède, et ce que chaque nœud
// encore fermé ouvrirait. Voir `savoirFaire.vue.ts`.
//
// UNE SEULE CHOSE S'ENREGISTRE ICI : « On l'a », « On sait faire », « On ne
// l'a plus » (`db/acquisitions.ts`). Le catalogue relu par `useCatalogue` porte
// aussitôt la déclaration, donc la ligne change de section sans rechargement.
// RIEN NE S'ACHÈTE : aucun lien vers une boutique, aucun ajout à la liste de
// courses — et pas de félicitations : une ligne dit ce qui vient de s'ouvrir.

import { useState } from "react";
import { declarer, remettre, rendre } from "../db/acquisitions";
import { useCatalogue, useSemaine } from "../db/hooks";
import { chemin } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { Annulable, Bouton, Depliant, LienBouton, Note, Pile, Rangee, Section, Titre, Vide, type Fait } from "../ui/kit";
import { creneauDeLaFiche, GESTE_RENDRE, vueSavoirFaire, type LigneAcquise, type LignePasEncore } from "./savoirFaire.vue";
import type { Jeu } from "../model/jeu";

export function SavoirFaire() {
  const { catalogue } = useCatalogue();
  const { jeu } = useSemaine(catalogue);
  const [fait, setFait] = useState<Fait | null>(null);
  if (!catalogue || !jeu) return null;
  const vue = vueSavoirFaire(catalogue);

  const acquerir = async (l: LignePasEncore) => {
    await declarer(l.id);
    setFait({ texte: l.apresGeste, annuler: () => rendre([l.id]) });
  };
  const ne = async (l: LigneAcquise) => {
    const rendues = await rendre(l.emporte);
    setFait({ texte: `${l.titre} : plus compté.`, annuler: () => remettre(rendues) });
  };
  return (
    <Corps plat>
      <Pile>
        <Titre>Ce qu’on sait faire</Titre>
        <Section titre="On a, on sait faire">
          {vue.acquis.length ? (
            <ul className="k-pile" data-espace="s">
              {vue.acquis.map((a) => (
                <li key={a.id}>
                  {a.rendable ? (
                    <Rangee>
                      <span>{ditAcquis(a)}</span>
                      <Bouton variante="discret" nom={`${GESTE_RENDRE} : ${a.titre}`} onClick={() => void ne(a)}>
                        {GESTE_RENDRE}
                      </Bouton>
                    </Rangee>
                  ) : (
                    ditAcquis(a)
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Vide>Rien de noté pour l’instant.</Vide>
          )}
        </Section>
        <Section titre="Pas encore">
          {vue.pasEncore.length ? (
            vue.pasEncore.map((l) => <Ligne key={l.id} l={l} jeu={jeu} acquerir={() => void acquerir(l)} />)
          ) : (
            <Vide>Rien de plus à ouvrir pour le moment.</Vide>
          )}
        </Section>
      </Pile>
      <Annulable fait={fait} onFini={() => setFait(null)} />
    </Corps>
  );
}

/** « Bouillon maison — rend meilleures 9 recettes ». */
const ditAcquis = (a: LigneAcquise): string => (a.mieux ? `${a.titre} — ${a.mieux}` : a.titre);

/** Une ligne « Pas encore » : le dépliant d'avant, et sous lui le geste. */
function Ligne({ l, jeu, acquerir }: { l: LignePasEncore; jeu: Jeu; acquerir: () => void }) {
  const detail = [l.genre, l.ouvre, l.cout].filter(Boolean).join(" · ");
  return (
    <Pile espace="s">
      <CeQuIlOuvre l={l} jeu={jeu} detail={detail} />
      <Rangee>
        <Bouton inactif={!!l.raison} nom={`${l.geste} : ${l.titre}`} onClick={acquerir}>
          {l.geste}
        </Bouton>
        {l.raison ? <Note>{l.raison}</Note> : null}
      </Rangee>
    </Pile>
  );
}

function CeQuIlOuvre({ l, jeu, detail }: { l: LignePasEncore; jeu: Jeu; detail: string }) {
  // Une recette, un lien vers sa fiche. Une fenêtre sans aucun créneau n'a pas de
  // fiche à ouvrir : la recette ne s'y affiche pas plutôt que de s'y lire sans lien.
  const liens = (rs: { id: string; titre: string }[]) =>
    rs.map((r) => {
      const creneau = creneauDeLaFiche(jeu, r.id);
      return creneau ? (
        <LienBouton key={r.id} variante="discret" href={chemin({ ecran: "cuisiner", creneau, plat: r.id })}>
          {r.titre}
        </LienBouton>
      ) : null;
    });
  return (
    <Depliant titre={l.titre} detail={detail}>
      <Pile espace="s">
        {l.acte ? <Note>On sait le faire quand on sait : {l.acte}.</Note> : null}
        {l.recettes.length ? (
          <Section titre="Recettes ouvertes">{liens(l.recettes)}</Section>
        ) : null}
        {l.ameliore.length ? <Section titre="Recettes rendues meilleures">{liens(l.ameliore)}</Section> : null}
        {l.conservations.length ? <Note>Conservations : {l.conservations.join(", ")}.</Note> : null}
      </Pile>
    </Depliant>
  );
}
