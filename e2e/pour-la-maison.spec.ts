// « Pour la maison » — la lessive revient quand c'est son heure.
//
// Deux achats retenus par le ticket, à six semaines d'écart, le dernier il y a
// sept semaines : la liste la propose, sans la mettre. Le doigt l'y met,
// « Annuler » la retire, et la proposition revient.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, aujourdhuiISO } from "./parcours";

const decale = (iso: string, n: number): string =>
  new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** La mémoire des achats, telle que le ticket l'écrit. Dexie ne voit pas une
 *  écriture faite hors de lui — d'où le rechargement. */
async function semerDesAchats(page: Page, jours: string[]): Promise<void> {
  await page.evaluate(
    (jours) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction("reglages", "readwrite");
          t.objectStore("reglages").put({
            cle: "achat-maison|lessive",
            valeur: { ingredient: "lessive", nom: "Lessive", jours },
            maj: Date.now(),
          });
          t.oncomplete = () => {
            r.result.close();
            ok();
          };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
    jours,
  );
  await page.reload();
  await attendreLApp(page);
}

test("la lessive due est proposée, un doigt la met sur la liste, « Annuler » l'en retire", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await expect(page.getByTestId("pour-la-maison")).toHaveCount(0);

  const auj = aujourdhuiISO();
  await semerDesAchats(page, [decale(auj, -91), decale(auj, -49)]);

  const proposition = page.getByTestId("pour-la-maison");
  await expect(proposition).toHaveCount(1);
  await expect(proposition).toContainText("Lessive — achetée il y a 7 semaines, d'habitude toutes les 6");
  // Rien n'entre sur la liste sans le doigt.
  const ligne = page.locator("button.co-art", { hasText: "Lessive" });
  await expect(ligne).toHaveCount(0);

  await proposition.getByRole("button", { name: "Sur la liste" }).click();
  await expect(ligne).toBeVisible();
  await expect(page.getByTestId("pour-la-maison")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Lessive sur la liste");

  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(ligne).toHaveCount(0);
  await expect(page.getByTestId("pour-la-maison")).toHaveCount(1);
});

test("« Il en reste » fait taire la rangée sans rien écrire sur la liste, « Annuler » la rend", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  const auj = aujourdhuiISO();
  await semerDesAchats(page, [decale(auj, -91), decale(auj, -49)]);

  const proposition = page.getByTestId("pour-la-maison");
  await expect(proposition).toHaveCount(1);
  await proposition.getByRole("button", { name: "Il en reste" }).click();
  await expect(proposition).toHaveCount(0);
  await expect(page.locator("button.co-art", { hasText: "Lessive" })).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("Lessive : pas avant 3 semaines");

  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(proposition).toHaveCount(1);

  // Le report tient après un rechargement.
  await proposition.getByRole("button", { name: "Il en reste" }).click();
  await expect(proposition).toHaveCount(0);
  await page.reload();
  await attendreLApp(page);
  await expect(page.getByTestId("pour-la-maison")).toHaveCount(0);
});
