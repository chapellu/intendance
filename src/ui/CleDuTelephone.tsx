// T227 — La clé de ce téléphone, à saisir là où l'on en a besoin.
//
// UNE SEULE CLÉ, DEUX ENDROITS. Les références du magasin (T179) et la boîte
// aux lettres (T216) prennent la même. Tant qu'elle ne se collait que dans les
// courses, l'écran « Claude » d'un téléphone neuf renvoyait ailleurs, derrière
// un bloc replié : le branchement s'arrêtait là.

import { useState } from "react";
import { Bouton, Champ, Note, Pile, Rangee } from "./kit";

export function CleDuTelephone({
  nom,
  geste,
  invite = "Coller la clé",
  primaire = false,
  onCle,
}: {
  nom: string;
  geste: string;
  invite?: string;
  /** Le geste de l'écran, ou un réglage parmi d'autres. */
  primaire?: boolean;
  /** Rend `true` quand la clé est gardée : le champ se vide alors. */
  onCle: (cle: string) => Promise<boolean>;
}) {
  const [saisie, setSaisie] = useState("");
  const [occupe, setOccupe] = useState(false);
  const [echec, setEchec] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (occupe || !saisie.trim()) return;
        setOccupe(true);
        setEchec(false);
        void onCle(saisie)
          .then((gardee) => (gardee ? setSaisie("") : undefined))
          // Le stockage du téléphone peut refuser d'écrire (plein, privé).
          .catch(() => setEchec(true))
          .finally(() => setOccupe(false));
      }}
    >
      <Pile espace="s">
        <Rangee>
          <Champ nom={nom} valeur={saisie} onChange={setSaisie} invite={invite} secret />
          <Bouton variante={primaire ? "primaire" : "secondaire"} envoie inactif={occupe || !saisie.trim()}>
            {geste}
          </Bouton>
        </Rangee>
        {echec ? (
          <div role="alert">
            <Note>La clé n’a pas pu s’enregistrer sur cet appareil.</Note>
          </div>
        ) : null}
      </Pile>
    </form>
  );
}
