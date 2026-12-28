// T215 — « + À acheter » : mettre sur la liste ce qu'aucun calcul n'y mettrait.
//
// Le parcours entier, sans plat posé : la liste vit sans plan. Un produit que
// le catalogue ne connaît pas, mis sur la liste, rangé au retour — c'est un
// produit de la maison : il quitte la liste comme si un ticket l'avait rayé,
// son achat est retenu, et il n'entre PAS au stock de la cuisine.

import { expect, test } from "@playwright/test";
import { attendreLApp } from "./parcours";

test("un produit inconnu mis sur la liste, rangé au retour, ne se redemande pas", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  await page.getByRole("button", { name: "+ À acheter" }).click();
  const feuille = page.getByRole("dialog", { name: "Ajouter à la liste" });
  await feuille.getByLabel("Quoi ?").fill("papier toilette");
  await feuille.getByRole("button", { name: /Nouveau produit/ }).click();
  await feuille.getByRole("button", { name: "+", exact: true }).click();
  await feuille.getByRole("button", { name: "Mettre 2 sur la liste" }).click();
  await expect(page.getByRole("status")).toContainText("papier toilette × 2 sur la liste");

  const ligne = page.locator("button.co-art", { hasText: "papier toilette" });
  await expect(ligne).toBeVisible();
  await expect(ligne).toContainText("ajouté à la main");
  await expect(ligne).toContainText("2 unités");
  await page.screenshot({ path: "/tmp/a-la-main.png" });

  // Le rouvrir sur le même produit part de la quantité déjà demandée.
  await page.getByRole("button", { name: "+ À acheter" }).click();
  await feuille.getByLabel("Quoi ?").fill("papier toilette");
  await feuille.locator(".aj-ligne", { hasText: "papier toilette" }).first().click();
  await expect(feuille).toContainText("Déjà sur la liste : 2.");
  await feuille.getByRole("button", { name: "Fermer" }).click();

  // Dans le sac, puis rangé.
  await ligne.click();
  await expect(ligne).toHaveClass(/coche/);
  await page.getByRole("button", { name: /Ranger au stock/ }).click();
  await expect(page.locator("button.co-art.coche")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Déjà rangés \(1\)/ })).toBeVisible();

  // Rayé, rien à racheter au prochain passage — et rien au stock de la cuisine.
  await page.reload();
  await attendreLApp(page);
  await expect(page.locator("button.co-art:not(.rentre)", { hasText: "papier toilette" })).toHaveCount(0);
  await page.getByRole("button", { name: "+ J’ai acheté" }).click();
  const stock = page.getByRole("dialog", { name: "Ajouter au stock" });
  await stock.getByLabel("Quoi ?").fill("papier toilette");
  await stock.locator(".aj-ligne", { hasText: "papier toilette" }).first().click();
  await expect(stock).toContainText("Vous n’en avez pas en ce moment.");
  await stock.getByRole("button", { name: "Fermer" }).click();

  // Le jour d'achat est retenu, comme avec un ticket.
  const achats = await page.evaluate(async () => {
    const ouvrir = indexedDB.open("intendance");
    const db = await new Promise<IDBDatabase>((ok, ko) => { ouvrir.onsuccess = () => ok(ouvrir.result); ouvrir.onerror = () => ko(ouvrir.error); });
    const tout = db.transaction("reglages").objectStore("reglages").getAll();
    const lignes = await new Promise<{ cle: string; valeur: { jours?: string[] } }[]>((ok) => { tout.onsuccess = () => ok(tout.result); });
    return lignes.filter((l) => l.cle.startsWith("achat-maison|")).map((l) => l.valeur.jours?.length ?? 0);
  });
  expect(achats).toEqual([1]);
});

test("le ✕ retire une ligne à la main, et « Annuler » la remet", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  await page.getByRole("button", { name: "+ À acheter" }).click();
  const feuille = page.getByRole("dialog", { name: "Ajouter à la liste" });
  await feuille.getByLabel("Quoi ?").fill("éponges vaisselle");
  await feuille.getByRole("button", { name: /Nouveau produit/ }).click();
  await feuille.getByRole("button", { name: "Mettre 1 sur la liste" }).click();

  const ligne = page.locator("button.co-art", { hasText: "éponges vaisselle" });
  await expect(ligne).toBeVisible();
  await page.getByRole("button", { name: "retirer éponges vaisselle de la liste" }).click();
  await expect(ligne).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(ligne).toBeVisible();
});
