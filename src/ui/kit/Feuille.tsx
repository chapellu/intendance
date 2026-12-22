import type { ReactNode, RefObject } from "react";
import { Dialog } from "@base-ui/react/dialog";

/**
 * Le panneau qui monte du bas. Il se monte quand il s'ouvre, et `onFerme` le
 * démonte : pas de prop `ouvert` à tenir en accord avec un état.
 *
 * Le piège du focus, Échap, le fond inerte et le focus rendu au bouton d'origine
 * viennent de Base UI. Les deux feuilles écrites à la main disaient
 * `aria-modal` sans rien en tenir.
 */
export function Feuille({
  titre,
  nom = titre,
  focus,
  onFerme,
  children,
}: {
  titre: string;
  /** Le nom annoncé, quand le titre visible change en cours de route. */
  nom?: string;
  /** Le champ qui prend le focus à l'ouverture. */
  focus?: RefObject<HTMLElement | null>;
  onFerme: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(ouvert) => (ouvert ? undefined : onFerme())}>
      <Dialog.Portal>
        <Dialog.Backdrop className="aj-fond" />
        <Dialog.Popup className="aj-feuille" aria-label={nom} {...(focus ? { initialFocus: focus } : {})}>
          <div className="aj-tete">
            <h2 className="aj-titre">{titre}</h2>
            <Dialog.Close className="btn btn-ghost">Fermer</Dialog.Close>
          </div>
          {children}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
