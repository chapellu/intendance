import { useState } from "react";
import { Bouton } from "./Bouton";

/** − n + : un nombre entier, réglé au doigt ou tapé — seize pots ne se
 *  comptent pas en seize fois « + ». */
export function Compteur({
  nom,
  valeur,
  min = 0,
  max = Infinity,
  pas = 1,
  grand = false,
  onChange,
}: {
  /** Ce qu'on compte, pour un lecteur d'écran : « paquets de riz ». */
  nom: string;
  valeur: number;
  min?: number;
  max?: number;
  /** Un poulet se cuisine entier : de quatre parts en quatre. */
  pas?: number;
  /** Le compte est LA question de la feuille. */
  grand?: boolean;
  onChange: (n: number) => void;
}) {
  // Ce qui se tape, tant que ça se tape : un champ vidé pour y écrire « 16 »
  // passe par rien du tout, et rien n'est pas zéro.
  const [brouillon, setBrouillon] = useState<string | null>(null);
  const borner = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <span className={`k-compteur${grand ? " k-compteur-grand" : ""}`} role="group" aria-label={nom}>
      <Bouton onClick={() => onChange(borner(Math.ceil(valeur / pas - 1e-9) * pas - pas))}>−</Bouton>
      <input
        {...(grand ? { className: "aj-n" } : {})}
        inputMode="numeric"
        autoComplete="off"
        aria-label={`${nom}, à taper`}
        value={brouillon ?? String(valeur).replace(".", ",")}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          const t = e.target.value.replace(/\D/g, "").slice(0, 3);
          setBrouillon(t);
          if (t) onChange(borner(Number(t)));
        }}
        onBlur={() => setBrouillon(null)}
      />
      <Bouton onClick={() => onChange(borner(Math.floor(valeur / pas + 1e-9) * pas + pas))}>+</Bouton>
    </span>
  );
}
