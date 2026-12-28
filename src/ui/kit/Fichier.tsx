import type { ReactNode } from "react";
import type { VarianteBouton } from "./Bouton";

const CLASSE: Record<VarianteBouton, string> = { primaire: "btn-primary", secondaire: "btn-secondary", discret: "btn-ghost" };

/**
 * Choisir un ou plusieurs fichiers (un PDF, une photo). Il a l'allure d'un
 * bouton, et c'est le champ lui-même qui reçoit le toucher.
 *
 * `occupe` : la lecture est en cours — le geste est désactivé et le libellé
 * devient `libelleOccupe`. Le champ est vidé après chaque choix : le même
 * fichier repris doit pouvoir repartir.
 */
export function Fichier({
  variante = "secondaire",
  accepte,
  plusieurs = false,
  capture,
  occupe = false,
  libelleOccupe,
  repere,
  onChoisis,
  children,
}: {
  variante?: VarianteBouton;
  /** Les types acceptés, comme l'attribut `accept` : `application/pdf,.pdf`, `image/*`. */
  accepte: string;
  /** Plusieurs fichiers d'un coup. */
  plusieurs?: boolean;
  /** Ouvrir l'appareil photo plutôt que la photothèque : `environment` (arrière) ou `user`. */
  capture?: "environment" | "user";
  occupe?: boolean;
  /** Le libellé pendant que `occupe`. */
  libelleOccupe?: string;
  /** Le repère des parcours de bout en bout : c'est lui qui reçoit `setInputFiles`. */
  repere?: string;
  onChoisis: (fichiers: File[]) => void;
  children: ReactNode;
}) {
  return (
    <label className={`btn ${CLASSE[variante]} btn-block tk-scanner k-fichier${occupe ? " occupe" : ""}`}>
      {occupe && libelleOccupe ? libelleOccupe : children}
      <input
        type="file"
        accept={accepte}
        multiple={plusieurs}
        capture={capture}
        data-testid={repere}
        disabled={occupe}
        onChange={(e) => {
          const fichiers = [...(e.currentTarget.files ?? [])];
          // Vider le champ : le navigateur ne garde pas de référence au fichier.
          e.currentTarget.value = "";
          if (fichiers.length) onChoisis(fichiers);
        }}
      />
    </label>
  );
}
