import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";

/** Une réponse parmi quelques-unes, toutes à vue. Rien de précoché tant que
 *  `valeur` est `null` : une question ne répond pas à la place de la main. */
export function Choix<V extends string>({
  nom,
  valeur,
  choix,
  onChange,
}: {
  nom: string;
  valeur: V | null;
  choix: readonly { valeur: V; nom: string }[];
  onChange: (v: V) => void;
}) {
  return (
    <RadioGroup className="k-choix" aria-label={nom} value={valeur} onValueChange={(v) => onChange(v as V)}>
      {choix.map((c) => (
        <Radio.Root key={c.valeur} value={c.valeur} nativeButton render={<button type="button" className="aj-puce" />}>
          {c.nom}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
