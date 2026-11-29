// LE MATIN, « PROPOSER » PROPOSE AUSSI LE MIDI.
//
// Capture du 29/11 à 9 h 55 : l'écran ne parlait que du dîner de 18 h, alors
// que le déjeuner était à préparer. Le midi passe donc en tête le matin, avec
// les mêmes cartes ; « Je lance ça » le pose sur le déjeuner d'aujourd'hui.
// Après l'heure de table, il disparaît.

import { expect, test } from "@playwright/test";
import { LIBELLE_LANCER } from "../src/ui/phrases";
import { attendreLApp, jourDeCoursesISO } from "./parcours";

test("à 9 h 30, le midi se propose avant le dîner, et se lance sur le déjeuner", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${jourDeCoursesISO()}T09:30:00`));
  await page.goto("/#/cuisine");
  await attendreLApp(page);

  const midi = page.locator('section[aria-label="ce midi"]');
  await expect(midi).toBeVisible({ timeout: 30_000 });
  await expect(midi.getByText("Ce midi, à 12 h 30")).toBeVisible();
  await expect(page.getByText("Ce soir, à 18 h")).toBeVisible();
  // Le midi d'abord.
  const yMidi = (await midi.boundingBox())!.y;
  const ySoir = (await page.locator('section[aria-label="ce soir"]').boundingBox())!.y;
  expect(yMidi).toBeLessThan(ySoir);

  // Un reste au frigo nourrit peut-être déjà le midi : on demande à cuisiner.
  const autre = midi.getByRole("button", { name: "Cuisiner autre chose" });
  if (await autre.isVisible()) await autre.dispatchEvent("click");
  const cartes = midi.locator(".co-soir:not(.pose)");
  await expect(cartes.first()).toBeVisible();
  await expect(cartes.first().locator(".heure").first()).toContainText(/à lancer avant 1[012]h|prêt vers/);
  await page.screenshot({ path: process.env["CAPTURE"] ?? "/tmp/midi-le-matin.png", fullPage: true });

  await cartes.first().getByRole("button", { name: LIBELLE_LANCER }).dispatchEvent("click");
  await expect(page).toHaveURL(new RegExp(`#/cuisine/cuisiner/${jourDeCoursesISO()}/dejeuner$`));
});

test("à 15 h, plus de midi : le dîner reprend la tête", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${jourDeCoursesISO()}T15:00:00`));
  await page.goto("/#/cuisine");
  await attendreLApp(page);
  await expect(page.getByText("Ce soir, à 18 h")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('section[aria-label="ce midi"]')).toHaveCount(0);
});
