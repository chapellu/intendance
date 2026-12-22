import { Bouton } from "./Bouton";

/** Le champ de recherche : une liste s'amincit à la frappe. */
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
      <input type="search" value={valeur} onChange={(e) => onChange(e.target.value)} placeholder={invite} aria-label={nom} />
      {valeur ? (
        <Bouton variante="discret" onClick={() => onChange("")}>
          Effacer
        </Bouton>
      ) : null}
    </div>
  );
}
