import type { ReactNode } from "react";

/** Le bas d'un écran plein, sans la barre de l'app : son geste reste en vue
 *  sous la zone qui défile. */
export const Pied = ({ children }: { children: ReactNode }) => <div className="k-pied">{children}</div>;
