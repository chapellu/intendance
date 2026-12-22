// LES CLÉS DES APPAREILS — le Secret `intendance-cle`, monté en lecture seule.
//
// Kubernetes présente chaque entrée du Secret comme un fichier portant son nom
// (`/cles/telephone`), derrière des liens `..data` qu'on ignore. On relit le
// dossier au plus toutes les dix secondes : une clé changée ou retirée doit
// couper les connexions qu'elle avait ouvertes (CONCEPTION, « le jeton est lié
// à la clé »), et kubelet met déjà une minute à rafraîchir le volume.
//
// On ne garde en mémoire que l'EMPREINTE de chaque clé (SHA-256). Comparer deux
// empreintes de même longueur avec `timingSafeEqual` est une comparaison en
// temps constant, quelle que soit la longueur de la clé essayée.

import { createHash, timingSafeEqual } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type Appareil = { appareil: string; empreinte: string };

const empreinte = (cle: string): Buffer => createHash("sha256").update(cle, "utf8").digest();

export class Cles {
  private lues = new Map<string, Buffer>();
  private luesLe = 0;

  constructor(
    private readonly dossier: string,
    private readonly fraicheurMs = 10_000,
    private readonly maintenant: () => number = Date.now,
  ) {}

  private relire(): Map<string, Buffer> {
    if (this.maintenant() - this.luesLe < this.fraicheurMs) return this.lues;
    const lues = new Map<string, Buffer>();
    try {
      for (const nom of readdirSync(this.dossier)) {
        if (nom.startsWith(".")) continue;
        const cle = readFileSync(join(this.dossier, nom), "utf8").trim();
        // Une clé courte ne protège rien : on ne la prend pas.
        if (cle.length >= 16) lues.set(nom, empreinte(cle));
      }
    } catch {
      // Pas de dossier : aucune clé, tout est refusé. Fermé par défaut.
    }
    this.lues = lues;
    this.luesLe = this.maintenant();
    return lues;
  }

  /** L'appareil dont c'est la clé, ou rien. Parcourt TOUTES les entrées. */
  verifier(cle: string | undefined): Appareil | null {
    if (!cle || cle.length > 512) return null;
    const essai = empreinte(cle.trim());
    let trouve: Appareil | null = null;
    for (const [appareil, e] of this.relire()) {
      if (timingSafeEqual(essai, e) && !trouve) trouve = { appareil, empreinte: e.toString("hex") };
    }
    return trouve;
  }

  /** La clé qui a ouvert une connexion est-elle toujours celle du Secret ? */
  toujoursValide(a: Appareil): boolean {
    const e = this.relire().get(a.appareil);
    const garde = Buffer.from(a.empreinte, "hex");
    return !!e && garde.length === e.length && timingSafeEqual(e, garde);
  }

  /** Pour forcer la relecture (tests). */
  oublier(): void {
    this.luesLe = 0;
  }
}
