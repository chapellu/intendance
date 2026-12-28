/** Une barre découpée en parts, pour donner la proportion d'un tout d'un coup
 *  d'œil. Les parts se lisent aussi en chiffres : la barre est décorative. */
export type TonDePart = "obligatoire" | "essentiel" | "plaisir" | "epargne" | "paye" | "devis";

export function Barre({ parts }: { parts: readonly { ton: TonDePart; pct: number }[] }) {
  return (
    <div className="bu-barre" aria-hidden="true">
      {parts.map((p) => (
        <span key={p.ton} className={p.ton} style={{ width: `${Math.max(0, Math.min(100, p.pct))}%` }} />
      ))}
    </div>
  );
}

/** Une jauge de progression avec un repère : `pct` est rempli, `repere` marque
 *  où l'on devrait en être, `puis` prolonge le remplissage, plus pâle (ce qui est
 *  fait, puis ce qui est à faire). De 0 à 100 ; la jauge est décorative. */
export function Jauge({ pct, repere, puis }: { pct: number; repere?: number; puis?: number }) {
  const borne = (x: number) => Math.max(0, Math.min(100, x));
  return (
    <div className="jauge" aria-hidden="true">
      <span style={{ width: `${borne(pct)}%` }} />
      {puis === undefined || puis <= 0 ? null : <span className="puis" style={{ width: `${borne(puis)}%` }} />}
      {repere === undefined ? null : <i style={{ left: `${borne(repere)}%` }} />}
    </div>
  );
}
