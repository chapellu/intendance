// Ce que le catalogue de composants promet à l'écran — T217.

import { expect, test } from "@playwright/test";
import { attendreLApp, jourDeCoursesISO } from "./parcours";

test("une feuille prend le focus, se ferme à Échap et rend le focus au bouton", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const ouvrir = page.locator(".st-tete").getByRole("button", { name: "+ Ajouter" });
  await ouvrir.click();

  const feuille = page.getByRole("dialog", { name: "Ajouter au stock" });
  await expect(page.getByRole("searchbox", { name: "Quoi ?" })).toBeFocused();
  // Le tour complet des arrêts de tabulation : aucun ne tombe derrière la feuille.
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    expect(await feuille.evaluate((f) => f.contains(document.activeElement) || !document.activeElement?.closest("#racine"))).toBe(true);
  }

  await page.keyboard.press("Escape");
  await expect(feuille).toHaveCount(0);
  await expect(ouvrir).toBeFocused();
});

test("le répertoire se feuillette par quarante, et retrouve sa place au retour", async ({ page }) => {
  await page.goto("/#/cuisine/repertoire");
  await attendreLApp(page);
  const lignes = page.locator(".co-rep");
  await expect(lignes).toHaveCount(40);
  await page.getByRole("button", { name: /Voir la suite/ }).click();
  await expect(lignes).toHaveCount(80);

  const loin = lignes.nth(70);
  const titre = await loin.locator(".nom").innerText();
  await loin.click();
  await expect(page.locator(".co-fiche-tete .t")).toHaveText(titre);
  await page.getByRole("button", { name: "‹ Revenir" }).dispatchEvent("click");
  await expect(lignes).toHaveCount(80);
  await expect(lignes.nth(70)).toBeInViewport();
});

test("tout ce qui se touche sur les écrans du quotidien fait la taille d'un pouce", async ({ page }) => {
  for (const ecran of ["cockpit", "cuisine/poses", "cuisine/stock", "cuisine/courses", "budget"]) {
    await page.goto(`/#/${ecran}`);
    await attendreLApp(page);
    await expect
      .poll(() =>
        page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea")]
            .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 43.5)
            .map((e) => `${e.className} « ${e.innerText.slice(0, 30)} »`),
        ),
      )
      .toEqual([]);
  }
});

// Le déjeuner proposé arrive une ou deux secondes APRÈS l'écran : le tour
// ci-dessus, content dès qu'il ne voit rien de petit, passait le plus souvent
// avant lui. Ici l'heure est posée, le stock est vide, et on attend le lien.
test("le lien du déjeuner, qui arrive après les autres, fait aussi la taille d'un pouce", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${jourDeCoursesISO()}T08:00:00`));
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await page.evaluate(
    () =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction("stock", "readwrite");
          t.objectStore("stock").clear();
          t.oncomplete = () => { r.result.close(); ok(); };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
  );
  await page.reload();
  await attendreLApp(page);
  const lien = page.locator('.co-note[data-repas="dejeuner"] a');
  await expect(lien).toBeVisible({ timeout: 30_000 });
  // Ligne par ligne : un titre long se plie en deux, et la boîte entière ferait
  // passer une ligne trop basse.
  const lignes = await lien.evaluate((a) => [...a.getClientRects()].map((r) => r.height));
  expect(Math.min(...lignes)).toBeGreaterThanOrEqual(44);
});
