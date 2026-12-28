import type { ReactNode } from "react";

/** Une réponse qui s'allume au doigt, posée parmi d'autres qui ne sont pas
 *  toutes connues d'avance (des suggestions, puis « autre chose »). Quand les
 *  réponses sont toutes à vue et fixes, c'est `Choix`. Sans `onClick`, elle
 *  montre un choix fait ailleurs. */
export function Puce({ allumee, onClick, children }: { allumee: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" className="aj-puce k-puce" aria-pressed={allumee} onClick={onClick}>
      {children}
    </button>
  );
}
