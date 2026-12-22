// « JE N'EN AI PLUS », LÀ OÙ ON LE DÉCOUVRE — T207.
//
// L'année simulée bousculée (T204) l'a lu dans le monde parfait déjà : la carte
// du soir disait « rien à acheter » devant un bac vide, et revenait le
// lendemain à l'identique. La correction existait (T139), au garde-manger,
// trois écrans plus loin. Ce parcours traverse les deux endroits où le manque
// se voit — la carte de 15 h, la fiche ouverte — et vérifie que le doigt y est
// entendu : la carte se recalcule, la ligne de la fiche change d'étiquette.
//
// Même horloge que `a-la-pause.spec.ts` : 15 h, le prochain jour de courses.

import { expect, test } from "@playwright/test";
import { attendreLApp, jourDeCoursesISO } from "./parcours";

const A_15H = (): Date => new Date(`${jourDeCoursesISO()}T15:00:00`);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(A_15H());
});

test("la carte du soir : « il en manque ? », un doigt sur la denrée, et la carte ne compte plus dessus", async ({
  page,
}) => {
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  const cartes = page.locator(".co-soir:not(.pose)");
  await expect(cartes.first()).toBeVisible({ timeout: 30_000 });

  const titre = (
    await cartes.filter({ has: page.getByRole("button", { name: "il en manque ?" }) }).first().locator(".nom").innerText()
  ).trim();
  // PAR SON TITRE : le bouton devient « fermer » sous le doigt.
  const carte = page.locator(".co-soir", { has: page.locator(".nom", { hasText: titre }) }).first();
  await carte.getByRole("button", { name: "il en manque ?" }).click();
  const puces = carte.getByRole("group", { name: "Ce qui n’est plus là" }).getByRole("button");
  await expect(puces.first()).toBeVisible();
  const nom = (await puces.first().innerText()).trim();
  await page.screenshot({ path: "/tmp/je-nen-ai-plus-carte.png", fullPage: true });

  await puces.first().click();

  // La carte se recalcule sous le doigt : elle ne compte plus sur la denrée.
  // Elle peut sortir de la main (le manque est central) ; si elle reste, elle
  // le réclame.
  await expect(carte.getByRole("button", { name: `${nom} : je n’en ai plus` })).toHaveCount(0);
  if (await carte.count()) await expect(carte.locator(".achats")).toContainText(nom);
});

test("la fiche : « en stock » se touche, « plus du tout », et la ligne repasse à acheter", async ({ page }) => {
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  const fiche = page.locator(".co-soir:not(.pose)").first().getByRole("link", { name: "Fiche" });
  await expect(fiche).toBeVisible({ timeout: 30_000 });
  await fiche.click();
  await expect(page.locator(".co-ing")).toBeVisible({ timeout: 30_000 });

  const ligne = page.locator(".co-ing .l").filter({ has: page.getByRole("button", { name: /: en stock — il en reste \?$/ }) }).first();
  const etiquette = ligne.getByRole("button", { name: /: en stock — il en reste \?$/ });
  const nom = (await ligne.locator(".nom").innerText()).split("\n")[0]!.trim();
  await etiquette.click();
  await ligne.getByRole("button", { name: "plus du tout" }).click();
  await page.screenshot({ path: "/tmp/je-nen-ai-plus-fiche.png", fullPage: true });

  // La même ligne (par son nom) ne dit plus « en stock » : elle passe « à
  // acheter », ou prend son remplaçant s'il est là.
  const apres = page.locator(".co-ing .l").filter({ hasText: nom }).first();
  await expect(apres.getByRole("button", { name: /: en stock — il en reste \?$/ })).toHaveCount(0);
});
