import type { ReactNode } from "react";

/** Le geste de l'écran, collé sous le pouce pendant que la liste défile. */
export const BarreDAction = ({ children }: { children: ReactNode }) => <div className="cs-barre">{children}</div>;
