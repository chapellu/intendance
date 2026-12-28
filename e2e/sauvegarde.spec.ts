// La sauvegarde : un plat posé part dans le fichier, la base est vidée, et le
// fichier le ramène — après un second doigt qui dit ce qu'il va remplacer.
//
// Chromium de bureau ne partage pas de fichier (`navigator.canShare` absent) :
// c'est le téléchargement qui sert ici, comme sur un ordinateur.

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { attendreLApp, poserUnPlat } from "./parcours";

test("sauvegarder, tout perdre, restaurer", async ({ page }) => {
  const plat = await poserUnPlat(page);
  await page.goto("/#/cockpit");
  await attendreLApp(page);

  const section = page.getByRole("region", { name: "sauvegarde" });
  await expect(section).toContainText("Dernière sauvegarde : jamais.");

  const telechargement = page.waitForEvent("download");
  await section.getByRole("button", { name: "Sauvegarder" }).click();
  const d = await telechargement;
  expect(d.suggestedFilename()).toMatch(/^intendance-\d{4}-\d{2}-\d{2}\.json$/);
  const chemin = await d.path();
  const fichier = JSON.parse(readFileSync(chemin, "utf8"));
  expect(fichier.app).toBe("intendance");
  await expect(section).toContainText("Dernière sauvegarde : aujourd’hui.");

  // Tout perdre : la base vidée, comme un téléphone neuf.
  await page.evaluate(() => new Promise((ok) => { const r = indexedDB.deleteDatabase("intendance"); r.onsuccess = r.onerror = r.onblocked = () => ok(null); }));
  await page.reload();
  await attendreLApp(page);
  await page.goto("/#/cuisine/poses");
  await attendreLApp(page);
  await expect(page.getByText(plat)).toHaveCount(0);

  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await page.getByTestId("sauvegarde-fichier").setInputFiles(chemin);
  const confirmer = page.getByRole("alertdialog", { name: "restaurer la sauvegarde" });
  await expect(confirmer).toContainText(/plat prévu/);
  await confirmer.getByRole("button", { name: "Remplacer" }).click();
  await expect(page.getByRole("region", { name: "sauvegarde" })).toContainText("Restauré");

  await page.goto("/#/cuisine/poses");
  await attendreLApp(page);
  await expect(page.getByText(plat).first()).toBeVisible();
});

test("un fichier qui n'est pas une sauvegarde est refusé, rien n'est touché", async ({ page }) => {
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await page.getByTestId("sauvegarde-fichier").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from('{"app":"autre"}') });
  await expect(page.getByRole("region", { name: "sauvegarde" })).toContainText("n’est pas une sauvegarde d’intendance");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("rien ne s'écrit sans le second geste : Annuler laisse la base telle quelle", async ({ page }) => {
  const plat = await poserUnPlat(page);
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  const section = page.getByRole("region", { name: "sauvegarde" });
  const telechargement = page.waitForEvent("download");
  await section.getByRole("button", { name: "Sauvegarder" }).click();
  const chemin = await (await telechargement).path();

  await page.getByTestId("sauvegarde-fichier").setInputFiles(chemin);
  const confirmer = page.getByRole("alertdialog", { name: "restaurer la sauvegarde" });
  await expect(confirmer).toBeVisible();
  await expect(section).not.toContainText("Restauré");
  await confirmer.getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(section).not.toContainText("Restauré");

  await page.goto("/#/cuisine/poses");
  await attendreLApp(page);
  await expect(page.getByText(plat).first()).toBeVisible();
});
