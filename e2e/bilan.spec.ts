// « Le mois » s'ouvre depuis le cockpit et, journal vide, dit qu'il se remplira.

import { expect, test } from "@playwright/test";
import { attendreLApp } from "./parcours";

test("le cockpit mène à « Le mois », qui dit sans zéro qu'il se remplira", async ({ page }) => {
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await page.getByRole("link", { name: /Le mois/ }).click();
  await expect(page).toHaveURL(/#\/bilan$/);
  await expect(page.getByRole("heading", { level: 1, name: "Le mois" })).toBeVisible();
  await expect(page.getByText("se remplira à mesure que des repas seront notés")).toBeVisible();
});

test("« Le mois » ne porte aucune pastille, la barre du bas comprise", async ({ page }) => {
  // Le répertoire montre celle du cockpit (des tâches l'attendent) : sans elle,
  // le « aucun badge » de l'écran ne prouverait rien.
  await page.goto("/#/cuisine/repertoire");
  await attendreLApp(page);
  await expect(page.locator(".co-pastille").first()).toBeVisible({ timeout: 30_000 });
  await page.goto("/#/bilan");
  await expect(page.getByRole("heading", { level: 1, name: "Le mois" })).toBeVisible();
  await expect(page.locator(".co-pastille")).toHaveCount(0);
});
