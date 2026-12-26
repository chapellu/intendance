import { Bouton } from "./Bouton";

/** − n + : un petit nombre entier, réglé au doigt. */
export function Compteur({
  nom,
  valeur,
  min = 0,
  max = Infinity,
  onChange,
}: {
  /** Ce qu'on compte, pour un lecteur d'écran : « paquets de riz ». */
  nom: string;
  valeur: number;
  min?: number;
  max?: number;
  onChange: (n: number) => void;
}) {
  return (
    <span className="k-compteur" role="group" aria-label={nom}>
      <Bouton onClick={() => onChange(Math.max(min, valeur - 1))}>−</Bouton>
      <b aria-live="polite">{valeur}</b>
      <Bouton onClick={() => onChange(Math.min(max, valeur + 1))}>+</Bouton>
    </span>
  );
}
