import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";

/** Deux à quatre façons de voir LA MÊME chose. Pour changer d'écran, c'est un lien. */
export function Segments<V extends string>({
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
    <ToggleGroup
      className="co-seg k-segments"
      aria-label={nom}
      value={[valeur]}
      // Retoucher le choix actif ne le retire pas : il y en a toujours un.
      onValueChange={([v]) => (v ? onChange(v as V) : undefined)}
    >
      {choix.map((c) => (
        <Toggle key={c.valeur} value={c.valeur} className={c.valeur === valeur ? "on" : ""}>
          {c.nom}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}
