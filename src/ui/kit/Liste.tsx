/** Un choix parmi beaucoup, derrière un seul champ : le sélecteur du téléphone.
 *  Pour quelques réponses toutes à vue, c'est `Choix`. */
export function Liste<V extends string | number>({
  nom,
  valeur,
  choix,
  onChange,
}: {
  nom: string;
  valeur: V;
  choix: readonly { valeur: V; nom: string }[];
  onChange: (v: V) => void;
}) {
  return (
    <select
      className="k-champ k-liste"
      aria-label={nom}
      value={String(valeur)}
      onChange={(e) => {
        const c = choix.find((x) => String(x.valeur) === e.target.value);
        if (c) onChange(c.valeur);
      }}
    >
      {choix.map((c) => (
        <option key={c.valeur} value={String(c.valeur)}>
          {c.nom}
        </option>
      ))}
    </select>
  );
}
