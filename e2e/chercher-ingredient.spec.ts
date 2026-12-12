// T202 — CHERCHER PAR INGRÉDIENT, deux fois.
//
// Dans les courses : au retour, on ne fait plus défiler toute la liste pour
// trouver l'article qu'on range — on le tape. Dans le répertoire : « j'ai des
// butternuts, qu'est-ce que j'en fais ».

import { expect, test } from "@playwright/test";
import { attendreLApp, poserUnPlat } from "./parcours";

test("la liste de courses s'amincit à la frappe, et l'article trouvé se coche", async ({ page }) => {
  await poserUnPlat(page);
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  const articles = page.locator("button.co-art");
  await expect(articles.first()).toBeVisible();
  const avant = await articles.count();
  const nom = (await articles.last().locator(".nom").innerText()).trim();

  await page.getByLabel("chercher un article de la liste").fill(nom);
  const trouve = articles.filter({ hasText: nom }).first();
  await expect(trouve).toBeVisible();
  expect(await articles.count()).toBeLessThanOrEqual(avant);
  await trouve.click();
  await expect(trouve).toHaveClass(/coche/);

  await page.getByLabel("chercher un article de la liste").fill("zzzz");
  await expect(articles).toHaveCount(0);
  await expect(page.getByTestId("courses-rien")).toBeVisible();

  await page.getByRole("button", { name: "Effacer" }).click();
  await expect(articles).toHaveCount(avant);
});

test("le répertoire trouve les recettes d'un ingrédient : la butternut", async ({ page }) => {
  await page.goto("/#/cuisine");
  await attendreLApp(page);
  await page.locator(".co-sousnav a", { hasText: "Recettes" }).dispatchEvent("click");

  await page.getByRole("button", { name: "Par ingrédient" }).click();
  await page.getByLabel("chercher un plat par ingrédient").fill("butternut");
  const lignes = page.locator(".co-rep");
  await expect(lignes.first()).toBeVisible({ timeout: 30_000 });
  expect(await lignes.count()).toBeGreaterThan(10);
  await expect(page.locator(".co-rep", { hasText: "Gratin de courge au riz" }).locator(".co-rep-avec")).toContainText("courge musquée");
  await page.screenshot({ path: "/tmp/repertoire-butternut.png" });
});
