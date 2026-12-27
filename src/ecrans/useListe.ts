// La liste de courses, vivante — T216.
//
// SORTIE DE L'ÉCRAN DES COURSES POUR ÊTRE LA MÊME PARTOUT. La boîte aux lettres
// envoie à Claude la liste que l'écran montre ; deux calculs finiraient par
// envoyer une autre liste que celle qu'on lit dans le rayon. L'écran et le
// relais appellent donc ce hook, et rien d'autre ne recalcule la liste.

import { useMemo } from "react";
import { useAAcheter, useCourses, useJournal, usePlacard, usePlanchersDenrees } from "../db/hooks";
import { encoreAAcheter, type LigneAAcheter } from "../model/aAcheter";
import type { Calcul } from "../model/calcul";
import type { Jeu } from "../model/jeu";
import { fruitsDeLaSemaine, sousLeurPlancher } from "../model/plancherGardeManger";
import { sortesDeLaLigne } from "./stock.vue";
import { aLaMainVisibles, vueDesCourses, type VueCourses } from "./courses.vue";

export interface ListeVivante {
  vue: VueCourses;
  /** Toutes les lignes posées à la main, achetées comprises. */
  aLaMain: LigneAAcheter[];
  /** Celles qui restent à acheter. */
  ouvertes: LigneAAcheter[];
}

/** T145 — un fruit qui a déjà un plancher validé ne fait pas deux lignes. */
const avecLesFruits = <L extends { ingredient: string }>(planchers: L[], fruits: L[]): L[] => [
  ...planchers,
  ...fruits.filter((f) => !planchers.some((p) => p.ingredient === f.ingredient)),
];

/**
 * `null` tant qu'une seule source n'a pas répondu.
 *
 * LE PLACARD ET LES PLANCHERS — T41. La liste ne vient pas seulement de la
 * semaine : ce qui est sous son plancher EST la liste Carrefour. On attend
 * tout : une liste affichée puis complétée d'une ligne un instant plus tard
 * est une liste dans laquelle on ne peut pas avoir confiance, et c'est le seul
 * écran qu'on lit debout dans un rayon. T215 : les lignes à la main, et le
 * journal qui dit lesquelles sont déjà achetées, pour la même raison.
 */
export function useListeDeCourses(jeu: Jeu | null, calc: Calcul | null): ListeVivante | null {
  const catalogue = jeu?.catalogue ?? null;
  const etats = useCourses();
  const placard = usePlacard(catalogue);
  const planchers = usePlanchersDenrees();
  const aLaMain = useAAcheter();
  const journal = useJournal();
  const ouvertes = useMemo(
    () => (aLaMain && journal && catalogue ? encoreAAcheter(aLaMain, journal, catalogue.rayons.aliases) : null),
    [aLaMain, journal, catalogue],
  );
  const sous = useMemo(
    () =>
      catalogue && placard && planchers
        ? avecLesFruits(
            sousLeurPlancher(catalogue, placard, planchers),
            fruitsDeLaSemaine(catalogue, placard, new Date().getMonth() + 1),
          )
        : null,
    [catalogue, placard, planchers],
  );
  const vue = useMemo(() => {
    if (!catalogue || !calc || !etats || !sous || !aLaMain || !ouvertes) return null;
    const depuis = new Date().setHours(0, 0, 0, 0);
    const visibles = aLaMainVisibles(aLaMain, ouvertes, etats, depuis, catalogue.rayons.aliases);
    return vueDesCourses(catalogue, calc.panier, etats, sous, depuis, visibles, (id) =>
      sortesDeLaLigne(catalogue, journal ?? [], id),
    );
  }, [catalogue, calc, etats, sous, aLaMain, ouvertes, journal]);
  if (!vue || !aLaMain || !ouvertes) return null;
  return { vue, aLaMain, ouvertes };
}
