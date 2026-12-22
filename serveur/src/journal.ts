// LES JOURNAUX — une ligne JSON par événement, sur la sortie standard.
//
// Ce qui s'y écrit : la méthode, le chemin, le statut, la durée ; les
// événements de la connexion (enregistrement, clé refusée, révocation) avec
// l'id du client et le nom de l'appareil. Ce qui ne s'y écrit JAMAIS : un
// corps de requête, un jeton, une clé, le texte d'une proposition ou de la
// liste. `champs` ne reçoit que des identifiants — c'est à l'appelant de s'y
// tenir, et les tests le vérifient (`test/journal.test.ts`).

import type { NextFunction, Request, Response } from "express";

let sortie: (ligne: string) => void = (l) => process.stdout.write(l + "\n");

/** Pour les tests : capter les lignes. */
export function capterLeJournal(f: (ligne: string) => void): () => void {
  const avant = sortie;
  sortie = f;
  return () => {
    sortie = avant;
  };
}

export function journaliser(ev: string, champs: Record<string, string | number | boolean | undefined> = {}): void {
  sortie(JSON.stringify({ t: new Date().toISOString(), ev, ...champs }));
}

/** La ligne d'accès : jamais la requête (le `code` OAuth voyage en paramètre). */
export function journalDesAcces(req: Request, res: Response, next: NextFunction): void {
  const debut = performance.now();
  // `req.path` est relatif au routeur qui l'a pris ; le chemin complet, lui,
  // sans la requête (le `code` OAuth y voyage).
  const chemin = req.originalUrl.split("?")[0]!.slice(0, 120);
  res.on("finish", () => {
    journaliser("http", {
      m: req.method,
      chemin,
      statut: res.statusCode,
      ms: Math.round(performance.now() - debut),
    });
  });
  next();
}
