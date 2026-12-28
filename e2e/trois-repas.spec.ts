// LES TROIS AUTRES REPAS — T142 (décision du 21/10).
//
// « Je lance ça » nourrit aussi demain midi quand les boîtes le permettent : la
// carte le dit avant le tap (« + le déjeuner de demain, 2 boîtes »), et le
// cockpit le redit après (« Demain midi : le reste de … »). Quand les boîtes
// sont pleines, la carte le dit aussi, et le dîner reste à sa taille.
//
// T145 — UNE BOÎTE DE 0,8 L PORTE DEUX PARTS : le midi des quatre (trois
// parts) en prend deux, et l'amorce du catalogue (la bolognaise, 700 g) n'en
// tient plus qu'une. Le premier cas remplit donc trois boîtes de restes du
// jour ; le second vide la table `stock` — une base neuve par test, rien ne
// fuit vers les autres parcours.

import { expect, test, type Page } from "@playwright/test";
import { LIBELLE_LANCER } from "../src/ui/phrases";
import { attendreLApp, jourDeCoursesISO } from "./parcours";

const A_15H = (): Date => new Date(`${jourDeCoursesISO()}T15:00:00`);

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(A_15H());
});

/** Vide le dépôt, puis y range `restes` restes du jour d'un repas chacun (une
 *  boîte chacun). Dexie ne voit pas une écriture faite hors de lui — d'où le
 *  rechargement. */
async function viderLeDepot(page: Page, restes = 0, sorte: { type: string; kind: string } = { type: "dahl-riz-lentilles-corail-carottes", kind: "reste-plat" }): Promise<void> {
  await page.evaluate(
    ({ n, jour, sorte }) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction("stock", "readwrite");
          const st = t.objectStore("stock");
          st.clear();
          for (let i = 0; i < n; i++)
            st.add({
              type: sorte.type, kind: sorte.kind, qty: null, unite: null, band: "1-repas",
              espace: "frigo", location: "frigo", born: jour, origine: sorte.type, maj: Date.now(),
            });
          t.oncomplete = () => {
            r.result.close();
            ok();
          };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
    { n: restes, jour: jourDeCoursesISO(), sorte },
  );
  await page.reload();
  await attendreLApp(page);
}

test("trois boîtes prises par des restes : la carte du soir dit les boîtes pleines", async ({ page }) => {
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  // T155 — des BASES (des lentilles cuites), pas des restes de plat : trois
  // parts de dahl au frigo feraient le midi de demain à elles seules, et la
  // carte n'agrandirait rien — boîtes ou pas.
  await viderLeDepot(page, 3, { type: "lentilles-vertes-cuites", kind: "base" });
  await expect(page.locator(".co-soir:not(.pose)").first()).toBeVisible({ timeout: 30_000 });
  // Une carte peut se taire (les pâtes : la casserole ne prend pas trois parts
  // de plus) ; celles qui parlent du midi disent les boîtes pleines.
  const midis = page.locator(".co-soir .midi");
  await expect(midis.first()).toContainText("ce soir seulement");
  await expect(page.getByText("+ le déjeuner de demain")).toHaveCount(0);
});

test("« Je lance ça » prend aussi demain midi, et le cockpit le redit", async ({ page }) => {
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await viderLeDepot(page);

  // T165 — le dépôt vidé, rien ne se fait avec ce qui est là : les plats qui
  // prennent demain midi (poulet, omelette) manquent de leur ingrédient central
  // et attendent derrière « Avec des courses » (T232).
  const plus = page.getByRole("button", { name: "Avec des courses" });
  await expect(plus).toBeVisible({ timeout: 30_000 });
  await plus.dispatchEvent("click");
  const cartes = page.locator(".co-soir:not(.pose)");
  await expect(cartes.first()).toBeVisible({ timeout: 30_000 });
  const carte = cartes.filter({ has: page.locator(".midi", { hasText: "+ le déjeuner de demain" }) }).first();
  await expect(carte.locator(".midi")).toHaveText("+ le déjeuner de demain, 2 boîtes");
  await page.screenshot({ path: "/tmp/trois-repas-carte.png", fullPage: true });
  const titre = (await carte.locator(".nom").innerText()).trim();
  await carte.getByRole("button", { name: LIBELLE_LANCER }).dispatchEvent("click");
  await expect(page).toHaveURL(new RegExp(`#/cuisine/cuisiner/${jourDeCoursesISO()}/diner$`));

  // T232 — la table et demain midi se disent à part ; un autre plat, lu sur le
  // même dîner, n'hérite pas des trois parts de demain.
  await expect(page.getByText("2,5 à table, 3 pour demain midi")).toBeVisible({ timeout: 30_000 });
  await page.goto(`/#/cuisine/cuisiner/${jourDeCoursesISO()}/diner/mitonnee-lentilles`);
  await expect(page.getByText(/2,5 à table( ;|\.)/)).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: "/tmp/fiche-parts.png" });

  await page.goto("/#/cockpit");
  const repas = page.locator('[aria-label="les autres repas"]');
  await expect(repas).toBeVisible({ timeout: 30_000 });
  await expect(repas.locator('[data-repas="demain"]')).toHaveText(
    `Demain midi : le reste de ${titre}, mis de côté ce soir (3 parts)`,
  );
  // Les routines, en une ligne calme chacune ; la fournée, puisque le
  // congélateur n'a aucun goûter.
  await expect(repas.locator('[data-repas="petit-dejeuner"]')).toContainText("Petit-déj : porridge");
  await expect(repas.locator('[data-repas="gouter"]')).toContainText("Goûter :");
  await expect(repas.locator('[data-repas="fournee"]')).toContainText("Fournée :");
  await page.screenshot({ path: "/tmp/trois-repas-cockpit.png", fullPage: true });
});
