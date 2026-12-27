import type { ReactNode } from "react";

export type EtatDeLigne = "a-prendre" | "dans-le-sac" | "range";

/**
 * Une ligne de liste qui se touche pour la cocher : une puce, ce qu'elle dit,
 * sa quantité. `onRetirer` ajoute un ✕ à côté, jamais dedans.
 */
export function LigneACocher({
  etat,
  nom,
  detail,
  quantite,
  nomDuRetrait,
  onClick,
  onRetirer,
}: {
  etat: EtatDeLigne;
  /** Ce que la ligne nomme, sortes comprises. */
  nom: string;
  /** Ce qui l'explique, sous le nom. */
  detail?: ReactNode;
  quantite: string;
  /** Le nom annoncé du ✕. */
  nomDuRetrait?: string;
  onClick: () => void;
  onRetirer?: () => void;
}) {
  const classe = { "a-prendre": "", "dans-le-sac": " coche", range: " rentre" }[etat];
  const bouton = (
    <button type="button" className={`co-art${classe}`} aria-pressed={etat !== "a-prendre"} onClick={onClick}>
      <span className="puce">{etat === "range" ? "↓" : etat === "dans-le-sac" ? "✓" : ""}</span>
      <span className="texte">
        <span className="nom">{nom}</span>
        {detail}
      </span>
      <span className="q">{quantite}</span>
    </button>
  );
  if (!onRetirer) return bouton;
  return (
    <div className="co-main">
      {bouton}
      <button type="button" className="co-retirer" aria-label={nomDuRetrait} onClick={onRetirer}>
        ✕
      </button>
    </div>
  );
}
