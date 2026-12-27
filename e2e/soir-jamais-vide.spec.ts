// UN PLACARD PLEIN NOURRIT TOUJOURS QUELQU'UN — T229.
//
// Le 27/12, un jour sans courses, « Repas » disait « Aucun dîner ne se fait »
// devant une cuisine fournie : il manquait un oignon. Ce parcours pose ce
// stock-là et regarde ce que l'écran répond.
//
// LE STOCK S'ÉCRIT EN BASE, par exception à la règle de `parcours.ts` : quinze
// denrées rentrées au doigt testeraient « Ajouter », pas cet écran.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

const DIMANCHE = "2026-12-27";
const STOCK = [
  "beurre", "carottes", "creme", "colin-surgele", "courgettes-surgelees", "haricots-verts-surgeles",
  "maquereaux-boite", "ratatouille-boite", "sauce-bolognaise-bocal", "pates", "couscous", "riz", "lentilles-corail",
  "ail", "pomme-de-terre",
];

async function poserLeStock(page: Page): Promise<void> {
  await page.evaluate(
    async ({ jour, stock }) => {
      const db = await new Promise<IDBDatabase>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      });
      const zones = ((await (await fetch("/cuisine-data.json")).json()) as { gardeManger: { zones: { id: string }[] } }).gardeManger.zones;
      const tx = db.transaction(["evenements", "stock"], "readwrite");
      // L'amorce met des restes au congélateur : cette cuisine-ci n'en a pas.
      tx.objectStore("stock").clear();
      const t = tx.objectStore("evenements");
      for (const z of zones) t.add({ sorte: "observation", portee: "zone", zone: z.id, jour, saisi: jour, constats: [], maj: 1 });
      t.add({
        sorte: "entree", jour, saisi: jour, maj: 2,
        lignes: stock.map((ingredient) => ({ ingredient, unites: 1, parUnite: null, zone: null, etat: "sec" })),
      });
      await new Promise((ok) => (tx.oncomplete = ok));
      db.close();
    },
    { jour: DIMANCHE, stock: STOCK },
  );
  await page.reload();
  await attendreLApp(page);
}

test("il ne manque qu'un oignon : l'écran propose quand même de quoi dîner", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DIMANCHE}T15:00:00`));
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await poserLeStock(page);

  const sans = page.locator(".co-soir.sans-recette");
  await expect(sans).toHaveCount(3, { timeout: 30_000 });
  await expect(sans.first()).toContainText("Pâtes et sauce bolognaise");
  await expect(page.getByText("Aucun dîner ne se fait")).toHaveCount(0);

  const dahl = page.locator(".co-soir", { has: page.locator(".nom", { hasText: "Dahl de riz" }) });
  await expect(dahl.locator(".achats")).toContainText("il manque : gros oignon");
  await expect(dahl.getByRole("button", { name: "Je lance ça" })).toBeVisible();
  await page.screenshot({ path: "/tmp/soir-jamais-vide.png", fullPage: true });

  // Le bocal fini se dit sur la carte, et l'idée s'en va.
  await sans.first().getByRole("button", { name: "il en manque ?" }).click();
  await sans.first().getByRole("button", { name: "sauce bolognaise : je n’en ai plus" }).click();
  await expect(page.locator(".co-soir.sans-recette .nom", { hasText: "bolognaise" })).toHaveCount(0);

  // Le cockpit dit la même chose que l'écran qu'il ouvre.
  await page.goto("/#/");
  await expect(page.getByText("sans recette, rien à acheter").first()).toBeVisible();
  await page.screenshot({ path: "/tmp/soir-cockpit.png", fullPage: true });
});
