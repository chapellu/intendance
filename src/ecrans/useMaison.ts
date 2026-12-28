// « Pour la maison » — les produits dont c'est l'heure de reprendre.
//
// UN HOOK À PART : `useListeDeCourses` calcule la liste, et celle-ci ne la
// change pas. Une proposition n'est pas une ligne ; elle n'en devient une que
// par le doigt (`ajouterALaListe`).

import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { base, jourISO } from "../db";
import { lireAchatsMaison } from "../db/achatsMaison";
import { lireReports } from "../db/reportsMaison";
import type { LigneAAcheter } from "../model/aAcheter";
import { proposees, type Proposition } from "../model/rythmeMaison";

export function useProposeesMaison(ouvertes: readonly LigneAAcheter[], aujourdhui = new Date()): Proposition[] {
  const achats = useLiveQuery(() => lireAchatsMaison(base), []);
  const reports = useLiveQuery(() => lireReports(base), []);
  const jour = jourISO(aujourdhui);
  return useMemo(
    () => (achats ? proposees(achats, new Set(ouvertes.map((l) => l.ingredient)), jour, reports ?? []) : []),
    [achats, reports, ouvertes, jour],
  );
}
