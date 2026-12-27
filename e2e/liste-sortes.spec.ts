// T225 — la liste de courses dit la sorte et l'unité, comme le stock (T224).
//
// Le parcours entier : deux sortes de pâtes et seize pots de yaourt voulus,
// rangés au retour, et le stock les a tels qu'ils ont été demandés.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

const feuille = (page: Page) => page.getByRole("dialog", { name: "Ajouter à la liste" });
async function chercher(page: Page, quoi: string, ligne: RegExp) {
  await page.getByRole("button", { name: "+ À acheter" }).click();
  await feuille(page).getByLabel("Quoi ?").fill(quoi);
  await feuille(page).locator(".aj-ligne", { hasText: ligne }).first().click();
}
const article = (page: Page, nom: RegExp) => page.locator("button.co-art", { hasText: nom });

test("deux sortes de pâtes et seize pots, de la liste au stock", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  await chercher(page, "spaghetti", /spaghetti/);
  await expect(feuille(page).getByRole("radio", { name: "spaghetti" })).toBeChecked();
  await page.screenshot({ path: "/tmp/ux/liste-spaghetti.png" });
  await feuille(page).getByRole("button", { name: "Mettre 1 sur la liste" }).click();
  await chercher(page, "penne", /penne/);
  await feuille(page).getByRole("button", { name: "+", exact: true }).click();
  await feuille(page).getByRole("button", { name: "Mettre 2 sur la liste" }).click();
  await expect(article(page, /pâtes \(spaghetti\)/)).toContainText("1 paquet");
  await expect(article(page, /pâtes \(penne\)/)).toContainText("2 paquets");

  await chercher(page, "yaourt nature", /^yaourt nature$/);
  await feuille(page).getByRole("group", { name: "combien" }).locator("input").fill("16");
  await page.screenshot({ path: "/tmp/ux/liste-yaourt.png" });
  await feuille(page).getByRole("button", { name: "Mettre 16 sur la liste" }).click();
  await expect(article(page, /yaourt nature/)).toContainText("16 pots");

  // La même sorte redemandée part de ce qu'on avait dit ; l'autre n'en sait rien.
  await chercher(page, "penne", /penne/);
  await expect(feuille(page)).toContainText("Déjà sur la liste : 2.");
  await feuille(page).getByRole("button", { name: "Fermer" }).click();
  await page.screenshot({ path: "/tmp/ux/liste-sortes.png", fullPage: true });

  // Les penne seules, rangées : les spaghetti restent à acheter.
  await article(page, /pâtes \(penne\)/).click();
  await article(page, /yaourt nature/).click();
  await page.getByRole("button", { name: /Ranger au stock/ }).click();
  await expect(article(page, /pâtes \(penne\)/)).toHaveCount(0);
  await expect(article(page, /pâtes \(spaghetti\)/)).toBeVisible();

  await page.getByRole("button", { name: "+ J’ai acheté" }).click();
  const stock = page.getByRole("dialog", { name: "Ajouter au stock" });
  await stock.getByLabel("Quoi ?").fill("yaourt nature");
  await stock.locator(".aj-ligne", { hasText: /^yaourt nature$/ }).first().click();
  await expect(stock).toContainText(/Vous en avez déjà : \d+ pots/);
});
