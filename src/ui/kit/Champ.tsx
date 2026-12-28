/** Un champ d'une ligne. `nom` est ce qu'un lecteur d'écran annonce. */
export function Champ({
  nom,
  invite,
  valeur,
  secret = false,
  decimal = false,
  date = false,
  max,
  invalide = false,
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
  max?: string;
  /** Ce qui est saisi n'est pas lisible : le champ le dit, sans bloquer la frappe. */
  invalide?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <input
      className="k-champ"
      type={secret ? "password" : date ? "date" : "text"}
      inputMode={decimal ? "decimal" : undefined}
      max={max}
      aria-invalid={invalide || undefined}
      autoComplete="off"
      aria-label={nom}
      placeholder={invite}
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
