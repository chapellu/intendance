import { Bouton } from "./Bouton";

/** Le champ de recherche : une liste s'amincit à la frappe. Y revenir sélectionne
 *  ce qui y est : on cherche la chose suivante, pas la suite de la précédente. */
export function Recherche({
  nom,
  invite,
  valeur,
  onChange,
}: {
  nom: string;
  invite: string;
  valeur: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="co-chercher">
      <input
        type="search"
        value={valeur}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        placeholder={invite}
        aria-label={nom}
      />
      {valeur ? (
        <Bouton variante="discret" onClick={() => onChange("")}>
          Effacer
        </Bouton>
      ) : null}
    </div>
  );
}
