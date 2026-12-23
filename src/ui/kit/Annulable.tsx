import { useEffect } from "react";
import { Bouton } from "./Bouton";

/** Ce qui vient d'être fait, et de quoi le défaire exactement. */
export interface Fait {
  texte: string;
  annuler: () => Promise<unknown>;
}

const DUREE = 8000;

/** « C'est fait — Annuler », quelques secondes au-dessus de la barre. Un par
 *  écran : le suivant remplace le précédent, sans quoi deux se superposent. */
export function Annulable({ fait, onFini }: { fait: Fait | null; onFini: () => void }) {
  useEffect(() => {
    if (!fait) return;
    const t = setTimeout(onFini, DUREE);
    return () => clearTimeout(t);
    // `onFini` change à chaque rendu ; c'est un nouveau geste qui relance le temps.
  }, [fait]);
  if (!fait) return null;
  return (
    <div className="aj-toast" role="status">
      <span>{fait.texte}</span>
      <Bouton
        variante="discret"
        onClick={() => {
          void fait.annuler();
          onFini();
        }}
      >
        Annuler
      </Bouton>
    </div>
  );
}
