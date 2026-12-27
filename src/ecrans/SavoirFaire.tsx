// Écran « Ce qu'on sait faire » — lecture seule. Ce que le foyer possède, et ce
// que chaque nœud encore fermé ouvrirait. Voir `savoirFaire.vue.ts`.
//
// RIEN NE S'ENREGISTRE ICI, ET RIEN NE S'ACHÈTE : aucun lien vers une boutique,
// aucun ajout à la liste de courses.

import { useCatalogue, useSemaine } from "../db/hooks";
import { chemin } from "../nav/routes";
import { Corps } from "../ui/Coquille";
import { Depliant, LienBouton, Note, Pile, Section, Titre, Vide } from "../ui/kit";
import { creneauDeLaFiche, vueSavoirFaire, type LignePasEncore } from "./savoirFaire.vue";
import type { Jeu } from "../model/jeu";

export function SavoirFaire() {
  const { catalogue } = useCatalogue();
  const { jeu } = useSemaine(catalogue);
  if (!catalogue || !jeu) return null;
  const vue = vueSavoirFaire(catalogue);
  return (
    <Corps plat>
      <Pile>
        <Titre>Ce qu’on sait faire</Titre>
        <Section titre="On a, on sait faire">
          {vue.acquis.length ? (
            <ul className="k-pile" data-espace="s">
              {vue.acquis.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <Vide>Rien de noté pour l’instant.</Vide>
          )}
        </Section>
        <Section titre="Pas encore">
          {vue.pasEncore.length ? (
            vue.pasEncore.map((l) => <Ligne key={l.id} l={l} jeu={jeu} />)
          ) : (
            <Vide>Rien de plus à ouvrir pour le moment.</Vide>
          )}
        </Section>
      </Pile>
    </Corps>
  );
}

function Ligne({ l, jeu }: { l: LignePasEncore; jeu: Jeu }) {
  const detail = [l.genre, l.ouvre, l.cout].filter(Boolean).join(" · ");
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
        {l.dAbord ? <Note>{l.dAbord}</Note> : null}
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
