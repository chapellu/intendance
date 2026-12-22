// T219 — La page de connexion de Claude n'est pas un écran de l'app.
//
// LE 22/12, « CONNECT » OUVRAIT L'APP. claude.ai envoie le navigateur sur
// `/oauth/authorize`, sur le même hôte que l'app ; là où l'app est installée,
// son service worker répondait à toute navigation par `/index.html`, et la page
// qui demande la clé n'était jamais demandée au serveur.
//
// AVEC LE WORKER, SINON CE PARCOURS NE PROUVE RIEN. `page.route` ne voit que ce
// que le worker laisse passer : si la réponse simulée s'affiche, c'est que la
// requête est bien partie au réseau.

import { expect, test } from "@playwright/test";
import { attendreLApp, attendreLeWorker } from "./parcours";

test("les chemins du serveur passent au réseau, même app installée", async ({ page }) => {
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await attendreLeWorker(page);

  const chemins = [
    "/oauth/authorize?response_type=code&scope=boite+offline_access",
    "/mcp",
    "/.well-known/oauth-authorization-server",
  ];
  for (const chemin of chemins) {
    await page.route(`**${chemin.split("?")[0]}*`, (r) =>
      r.fulfill({ contentType: "text/html", body: "<h1>La page du serveur</h1>" }),
    );
    await page.goto(chemin);
    await expect(page.getByRole("heading", { name: "La page du serveur" }), chemin).toBeVisible();
  }

  // Et l'app, elle, vient toujours du worker.
  await page.goto("/#/cockpit");
  await attendreLApp(page);
});
