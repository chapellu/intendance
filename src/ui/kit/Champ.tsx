/** Un champ d'une ligne. `nom` est ce qu'un lecteur d'écran annonce. */
export function Champ({
  nom,
  invite,
  valeur,
  secret = false,
  onChange,
}: {
  nom: string;
  invite?: string;
  valeur: string;
  /** Une clé : masquée, et jamais proposée par le navigateur. */
  secret?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <input
      className="k-champ"
      type={secret ? "password" : "text"}
      autoComplete="off"
      aria-label={nom}
      placeholder={invite}
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
