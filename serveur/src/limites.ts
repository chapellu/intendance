// UN LIMITEUR À FENÊTRE FIXE, en mémoire : une réplique, quelques connexions.
// Un redémarrage remet les compteurs à zéro ; c'est acceptable pour des bornes
// qui protègent la boîte d'un emballement, pas d'un attaquant (la connexion,
// elle, a son propre limiteur par IP — `oauth.ts`).

export class Limiteur {
  private fenetres = new Map<string, { debut: number; n: number }>();
  constructor(private readonly maintenant: () => number = Date.now) {}

  /** Prend une place dans la fenêtre ; `false` si elle est pleine. */
  prendre(cle: string, max: number, fenetreMs: number): boolean {
    const t = this.maintenant();
    const f = this.fenetres.get(cle);
    if (!f || t - f.debut >= fenetreMs) {
      this.fenetres.set(cle, { debut: t, n: 1 });
      if (this.fenetres.size > 1000) this.oublierLesVieilles(t, fenetreMs);
      return true;
    }
    if (f.n >= max) return false;
    f.n++;
    return true;
  }

  private oublierLesVieilles(t: number, fenetreMs: number): void {
    for (const [k, f] of this.fenetres) if (t - f.debut >= fenetreMs) this.fenetres.delete(k);
  }
}
