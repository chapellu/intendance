// LE MIDI SANS RESTE — T206.
//
// Le frigo vide, rien de cuisiné : le foyer fait une omelette et des tartines,
// et ne le dit pas. L'année simulée (T204) l'a compté dans le monde parfait
// déjà — l'app croyait des œufs qu'il n'y avait plus. Ce parcours traverse ce
// qu'aucun test unitaire ne peut dire : la ligne « Midi » du cockpit annonce la
// ration le matin, « pas ce midi » l'éteint et se remet, et après le déjeuner
// la ration est comptée, une fois, au démarrage.
//
// LE JOUR : le prochain jour de courses, jamais avant `midi_sans_reste.depuis`
// — un jour codé en dur pourrit pendant la nuit (`fiche-provenance.spec.ts`).

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, jourDeCoursesISO } from "./parcours";

const DEPUIS: string = JSON.parse(readFileSync("public/cuisine-data.json", "utf8")).creneaux.midi_sans_reste.depuis;
const JOUR = (): string => [jourDeCoursesISO(), DEPUIS].sort().at(-1)!;

const ligneDuMidi = (page: Page) => page.locator('.co-note[data-repas="dejeuner"]');

/** Le frigo de la démo peut porter un reste : le midi le mangerait. On le
 *  retire comme le doigt le ferait, pour que le midi soit sans reste. */
async function cockpit(page: Page, heure: string) {
  await page.clock.setFixedTime(new Date(`${JOUR()}T${heure}`));
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await expect(ligneDuMidi(page)).toBeVisible({ timeout: 30_000 });
}

test("le matin, la ligne « Midi » annonce l'omelette ; « pas ce midi » l'éteint, « remettre » la rallume", async ({ page }) => {
  await cockpit(page, "10:00:00");
  const midi = ligneDuMidi(page);
  test.skip(/le reste au frigo/.test(await midi.innerText()), "la démo porte un reste au frigo ce jour-là");
  // Soit le stock fait un midi, et la ligne dit ce qui se comptera sinon ;
  // soit il n'en fait pas, et elle dit l'omelette et ses œufs.
  await expect(midi).toContainText(/sinon, omelette et tartines|omelette et tartines — 4 œufs, comptés après le déjeuner/);
  const avant = await midi.innerText();
  await page.locator(".co-repas").screenshot({ path: "/tmp/midi-sans-reste-matin.png" });

  await midi.getByRole("button", { name: "pas ce midi" }).click();
  await expect(midi).toContainText("Midi : pas à la maison — rien de compté");
  await midi.getByRole("button", { name: "remettre" }).click();
  await expect(midi).toHaveText(avant);
});

test("après le déjeuner, la ration est comptée — et « pas ce midi » la retire", async ({ page }) => {
  await cockpit(page, "15:00:00");
  const midi = ligneDuMidi(page);
  test.skip(/le reste au frigo/.test(await midi.innerText()), "la démo porte un reste au frigo ce jour-là");
  await expect(midi).toContainText("Midi : omelette et tartines, comptée — 4 œufs");
  await page.locator(".co-repas").screenshot({ path: "/tmp/midi-sans-reste-apres.png" });

  await midi.getByRole("button", { name: "pas ce midi" }).click();
  await expect(midi).toContainText("Midi : pas à la maison — rien de compté");
  // Rouvrir l'app ne la recompte pas.
  await page.reload();
  await attendreLApp(page);
  await expect(ligneDuMidi(page)).toContainText("Midi : pas à la maison — rien de compté", { timeout: 30_000 });
  await ligneDuMidi(page).getByRole("button", { name: "remettre" }).click();
  await expect(ligneDuMidi(page)).toContainText("Midi : omelette et tartines, comptée — 4 œufs");
});
