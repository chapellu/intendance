/** Une ligne d'une liste : un nom (et ce qu'il est, en petit), un montant à droite.
 *  Avec `onClick`, toute la ligne se touche ; sans, elle se lit seulement. */
export function Ligne({ nom, sous, montant, onClick }: { nom: string; sous?: string; montant: string; onClick?: () => void }) {
  const corps = (
    <>
      <span className="nom">
        {nom}
        {sous ? <span className="sous">{sous}</span> : null}
      </span>
      <span className="v">{montant}</span>
    </>
  );
  return onClick ? (
    <button type="button" className="k-ligne bu-ligne" onClick={onClick}>
      {corps}
    </button>
  ) : (
    <div className="k-ligne bu-ligne">{corps}</div>
  );
}
