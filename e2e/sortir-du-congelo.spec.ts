// A3 — « SORTIR DU CONGÉLO » DÉPLACE LA BOÎTE, ET L'APP LA SUIT.
//
// L'année simulée (T204) : le « Fait » du cockpit posait un drapeau, la boîte
// restait au congélateur de l'app. On changeait d'avis le lendemain ; la boîte
// dégelée tournait au frigo, l'app gardait un repas congelé pour des mois.
// Les tests unitaires disent que la transaction déplace le lot et que le dépôt
// lui donne l'horloge d'un décongelé ; ce parcours dit que le bouton ATTEINT la
// base, que l'inventaire la montre au frigo, que le midi du lendemain la laisse
// au dîner pour lequel on l'a sortie, et qu'elle ne survit pas au surlendemain.
//
// LE LOT EST SEMÉ : l'amorce du catalogue n'a au congélateur qu'une sauce, qui
// va du bloc au feu et ne se sort jamais la veille.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

const jourISO = (decalage: number): string => {
  const d = new Date();
  d.setDate(d.getDate() + decalage);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const J = jourISO(0);

/** Une boîte de lasagnes au congélateur, au bout de sa fenêtre : elle presse,
 *  et elle ne se réchauffe pas depuis le bloc. Dexie ne voit pas une écriture
 *  faite hors de lui — d'où le rechargement. */
async function semerLesLasagnes(page: Page): Promise<void> {
  await page.evaluate(
    (born) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction("stock", "readwrite");
          t.objectStore("stock").add({
            type: "lasagnes", kind: "reste-plat", qty: null, unite: null, band: "3-repas",
            espace: "congelo", location: "congelo", born, origine: "lasagnes", maj: Date.now(),
          });
          t.oncomplete = () => {
            r.result.close();
            ok();
          };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
    jourISO(-80),
  );
  await page.reload();
  await attendreLApp(page);
}

const lesLasagnes = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ location: string; sortiLe?: string }[]>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const q = r.result.transaction("stock").objectStore("stock").getAll();
          q.onsuccess = () => {
            r.result.close();
            ok((q.result as { type: string; location: string; sortiLe?: string }[]).filter((l) => l.type === "lasagnes"));
          };
          q.onerror = () => ko(q.error);
        };
        r.onerror = () => ko(r.error);
      }),
  );

/** Le jour et l'écran. Rechargé : une navigation vers le même `#/…` ne
 *  recharge rien, et l'écran garderait le jour d'avant. */
async function a(page: Page, jour: string, route = "/") {
  await page.clock.setFixedTime(new Date(`${jour}T17:00:00`));
  await page.goto(route);
  await page.reload();
  await attendreLApp(page);
}

test("« Fait » passe la boîte au frigo : elle attend le dîner du lendemain, puis le midi la finit", async ({ page }) => {
  await a(page, J);
  await semerLesLasagnes(page);

  const geste = page.locator(".co-tache").filter({ hasText: "Sortir lasagnes du congélo" });
  await expect(geste).toHaveCount(1, { timeout: 30_000 });
  await geste.getByRole("button", { name: "Fait" }).click();
  // Le progrès explicite : la tâche s'en va, et le cockpit n'en réclame pas une autre.
  await expect(geste).toHaveCount(0);
  await expect(page.locator(".co-tache").filter({ hasText: /^.*Sortir .* du congélo/ })).toHaveCount(0);
  expect(await lesLasagnes(page)).toEqual([expect.objectContaining({ location: "frigo", sortiLe: J })]);

  await a(page, J, "/#/cuisine/stock");
  const lot = page.locator(".co-lot").filter({ hasText: "lasagnes" });
  await expect(lot).toContainText("sorti du congélo aujourd’hui");

  // Le lendemain, elle a dégelé, et le midi ne l'a pas mangée : elle est au
  // dîner pour lequel on l'a sortie.
  await a(page, jourISO(1), "/#/cuisine/stock");
  await expect(page.locator(".co-lot").filter({ hasText: "lasagnes" })).toContainText("sorti du congélo hier");

  // Le dîner s'est fait autrement : le midi du surlendemain la finit. Elle
  // n'attend plus au congélateur de l'app pour des mois.
  // Les midis passés se règlent au démarrage, sans attendre l'écran.
  await a(page, jourISO(3), "/#/cuisine/stock");
  await expect.poll(() => lesLasagnes(page), { timeout: 15_000 }).toEqual([]);
  await expect(page.locator(".co-lot").filter({ hasText: "lasagnes" })).toHaveCount(0);
});
