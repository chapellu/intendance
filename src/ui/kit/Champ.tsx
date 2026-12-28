import { useId } from "react";

/** Un champ à saisir. `nom` est ce qu'un lecteur d'écran annonce.
 *  Une ligne par défaut ; `lignes` en fait une saisie sur plusieurs lignes. */
export function Champ({
  nom,
  invite,
  valeur,
  secret = false,
  decimal = false,
  date = false,
  mois = false,
  max,
  min,
  lignes,
  suggestions,
  invalide = false,
  court = false,
  repere,
  onChange,
}: {
  nom: string;
  invite?: string;
  valeur: string;
  /** Une clé : masquée, et jamais proposée par le navigateur. */
  secret?: boolean;
  /** Un nombre : le clavier du téléphone n'offre que les chiffres et la virgule. */
  decimal?: boolean;
  /** Une date : le sélecteur de date du téléphone. `max` en est la borne haute (AAAA-MM-JJ). */
  date?: boolean;
  /** Un mois (AAAA-MM) : le sélecteur de mois du téléphone. `min` et `max` en sont les bornes. */
  mois?: boolean;
  max?: string;
  min?: string;
  /** Une saisie sur plusieurs lignes (une liste collée) : le nombre de lignes visibles. */
  lignes?: number;
  /** Des propositions pour un texte libre : on peut les prendre, ou écrire autre chose. */
  suggestions?: readonly string[];
  /** Ce qui est saisi n'est pas lisible : le champ le dit, sans bloquer la frappe. */
  invalide?: boolean;
  /** Quelques chiffres (une quantité) : le champ est étroit, et garde ses 44 px de haut. */
  court?: boolean;
  /** Le repère des parcours de bout en bout (`data-testid`). */
  repere?: string;
  onChange: (v: string) => void;
}) {
  const idListe = useId();
  if (lignes) {
    return (
      <textarea
        className="k-champ k-champ-lignes"
        rows={lignes}
        aria-invalid={invalide || undefined}
        aria-label={nom}
        placeholder={invite}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  }
  const propose = suggestions?.length ? suggestions : null;
  return (
    <>
      <input
        className={court ? "k-champ k-champ-court" : "k-champ"}
        type={secret ? "password" : date ? "date" : mois ? "month" : "text"}
        inputMode={decimal ? "decimal" : undefined}
        max={max}
        min={min}
        list={propose ? idListe : undefined}
        aria-invalid={invalide || undefined}
        autoComplete="off"
        aria-label={nom}
        data-testid={repere}
        placeholder={invite}
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
      />
      {propose ? (
        <datalist id={idListe}>
          {propose.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      ) : null}
    </>
  );
}
