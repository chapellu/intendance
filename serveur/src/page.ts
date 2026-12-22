// LA PAGE DE CONNEXION — ce que le foyer voit quand il ajoute le connecteur.
//
// Elle dit QUI demande (le nom que le client s'est donné, et le site où la
// connexion revient) et demande la clé de l'appareil. Rien d'autre à charger :
// pas de script, une feuille de style en ligne, une politique de contenu qui
// interdit tout le reste et l'encadrement par un autre site (le détournement de
// clic). `form-action` permet la page elle-même ET le site de retour : Chrome
// applique `form-action` aux redirections qui suivent l'envoi du formulaire.

import type { Response } from "express";

const echapper = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function pageDeConnexion(
  res: Response,
  { demande, client, redirection }: { demande: string; client: string; redirection: string },
  erreur?: string,
): void {
  const retour = new URL(redirection);
  res.status(erreur ? 401 : 200);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader(
    "Content-Security-Policy",
    `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${retour.origin}; frame-ancestors 'none'; base-uri 'none'`,
  );
  res.type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ouvrir la boîte aux lettres</title>
<style>
  body { font: 17px/1.45 system-ui, sans-serif; max-width: 26rem; margin: 3rem auto; padding: 0 1.2rem; color: #222; }
  h1 { font-size: 1.3rem; }
  .qui { background: #f4f1ea; padding: .7rem .9rem; border-radius: .5rem; }
  label { display: block; margin-top: 1.2rem; font-weight: 600; }
  input[type=password] { width: 100%; box-sizing: border-box; font-size: 1rem; padding: .6rem; margin-top: .3rem; }
  .erreur { color: #a00; font-weight: 600; }
  .boutons { display: flex; gap: .8rem; margin-top: 1.2rem; }
  button { font-size: 1rem; padding: .6rem 1.1rem; border-radius: .4rem; border: 1px solid #888; background: #fff; }
  button[name=ouvrir] { background: #2d5b3c; color: #fff; border-color: #2d5b3c; }
  small { color: #666; }
</style>
</head>
<body>
<h1>Ouvrir la boîte aux lettres de l'intendance</h1>
<p class="qui"><strong>${echapper(client)}</strong> demande à lire la liste de courses et à déposer des propositions — rien n'entre au journal sans un doigt dans l'app.<br><small>Retour vers ${echapper(retour.host)}</small></p>
<form method="post" action="/oauth/connexion">
  <input type="hidden" name="demande" value="${echapper(demande)}">
  <label for="cle">La clé de l'appareil</label>
  <input id="cle" name="cle" type="password" autocomplete="current-password" required autofocus>
  ${erreur ? `<p class="erreur">${echapper(erreur)}</p>` : ""}
  <div class="boutons">
    <button type="submit" name="ouvrir">Ouvrir</button>
    <button type="submit" name="refuser" value="1" formnovalidate>Refuser</button>
  </div>
</form>
<p><small>La clé est celle collée dans l'app, sur l'écran des courses. La changer coupe toutes les connexions qu'elle a ouvertes.</small></p>
</body>
</html>`);
}
