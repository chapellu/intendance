// « ON EN JETTE SOUVENT. EN PRENDRE MOINS ? » — du bouton du cockpit à la liste.
//
// Le bouton répondait « Noté », et pour les fruits la liste ne bougeait pas :
// leur ligne ne vient pas d'un plancher, et l'écran des courses oubliait de lui
// donner le réglage. Chaque écran passait ses tests ; c'est la couture qui
// manquait, donc c'est elle que ce parcours traverse.
//
// LE STOCK ET LES RÉPONSES S'ÉCRIVENT EN BASE, par exception à la règle de
// `parcours.ts` : deux semaines de fruits qui se perdent testeraient l'âge des
// lots. LA DATE EST FIXÉE en novembre : la pomme n'est pas de toutes les saisons.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, ouvrirReglages } from "./parcours";

const JOUR = "2026-11-18";

/** Une cuisine vide, et deux « jetés » de suite pour chaque denrée. */
async function semer(page: Page, denrees: string[]): Promise<void> {
  await page.evaluate(
    async ({ jour, denrees }) => {
      const db = await new Promise<IDBDatabase>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => ok(r.result);
        r.onerror = () => ko(r.error);
      });
      const zones = ((await (await fetch("/cuisine-data.json")).json()) as { gardeManger: { zones: { id: string }[] } }).gardeManger.zones;
      const tx = db.transaction("evenements", "readwrite");
      const t = tx.objectStore("evenements");
      for (const z of zones) t.add({ sorte: "observation", portee: "zone", zone: z.id, jour, saisi: jour, constats: [], maj: 1 });
      for (const ingredient of denrees)
        for (const j of ["2026-11-04", "2026-11-11"]) t.add({ sorte: "devenir", ingredient, devenu: "jete", jour: j, saisi: j, maj: 1 });
      await new Promise((ok) => (tx.oncomplete = ok));
      db.close();
    },
    { jour: JOUR, denrees },
  );
  await page.reload();
  await attendreLApp(page);
}

const proposition = (page: Page, nom: string) =>
  page.locator(".co-tache.question").filter({ hasText: `${nom} : on en jette souvent` });

async function aLaListe(page: Page, nom: string, combien: string): Promise<void> {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await expect(page.locator("button.co-art", { hasText: nom })).toContainText(combien);
}

const auCockpit = async (page: Page): Promise<void> => {
  await page.goto("/#/");
  await attendreLApp(page);
};

for (const [nom, id, avant, apres] of [
  // Neuf packs de quatre, puis six : l'écran les dit en pots.
  ["yaourt nature", "yaourt-nature", "36 pots", "24 pots"],
  ["pommes", "pommes", "3 kg", "2 kg"],
  ["banane", "banane", "7 pièces", "4 pièces"],
] as const)
  test(`${nom} : « En prendre moins » baisse la ligne, « Annuler » et les réglages la rendent`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${JOUR}T10:00:00`));
    await page.goto("/#/cuisine/stock");
    await attendreLApp(page);
    await semer(page, [id]);
    // Le yaourt attend un plancher posé d'un doigt ; le fruit, non.
    if (id === "yaourt-nature") {
      await ouvrirReglages(page);
      await page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ }).click();
      await expect(page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ })).toHaveCount(0);
    }
    await aLaListe(page, nom, avant);

    await auCockpit(page);
    await proposition(page, nom).getByRole("button", { name: "En prendre moins" }).click();
    await expect(proposition(page, nom)).toHaveCount(0);
    await page.getByRole("button", { name: "Annuler" }).click();
    await expect(proposition(page, nom)).toHaveCount(1);
    await aLaListe(page, nom, avant);

    await auCockpit(page);
    await proposition(page, nom).getByRole("button", { name: "En prendre moins" }).click();
    await expect(proposition(page, nom)).toHaveCount(0);
    await aLaListe(page, nom, apres);

    await page.goto("/#/cuisine/stock");
    await attendreLApp(page);
    await ouvrirReglages(page);
    await page.getByRole("button", { name: "Racheter comme avant" }).click();
    await expect(page.getByRole("button", { name: "Racheter comme avant" })).toHaveCount(0);
    await aLaListe(page, nom, avant);
  });

// Le fond ne lui donne qu'un minimum : la liste en prend déjà le moins possible.
test("poires : rien à baisser, donc pas de bouton", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${JOUR}T10:00:00`));
  await page.goto("/");
  await attendreLApp(page);
  await semer(page, ["poires", "pommes"]);
  await expect(proposition(page, "pommes")).toHaveCount(1);
  await expect(proposition(page, "poires")).toHaveCount(0);
});
