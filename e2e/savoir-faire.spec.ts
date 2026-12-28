// « Ce qu'on sait faire » : s'ouvre depuis le répertoire, se déplie, mène aux
// fiches, et ne compte rien.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, aujourdhuiISO, passerLaMiseEnPlace } from "./parcours";

const VRAI = JSON.parse(readFileSync("public/cuisine-data.json", "utf8"));

async function ouvrir(page: Page) {
  await page.goto("/#/cuisine/repertoire");
  await attendreLApp(page);
  await page.getByRole("link", { name: "Ce qu’on sait faire" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ce qu’on sait faire" })).toBeVisible({
    timeout: 30_000,
  });
}

async function rienQuiSeCompte(page: Page) {
  await expect(page.getByRole("link", { name: /acheter|boutique/i })).toHaveCount(0);
  await expect(page.locator("progress, [role=progressbar]")).toHaveCount(0);
  await expect(page.locator(".co-pastille")).toHaveCount(0);
}

test("le répertoire mène à ce qu'on sait faire : ce qu'on a, puis ce qui manque", async ({ page }) => {
  await ouvrir(page);
  const onA = page.locator("section", { has: page.getByRole("heading", { name: "On a, on sait faire" }) });
  // Les outils du foyer en sont, pas seulement les nœuds.
  await expect(onA).toContainText(/cocotte/i);
  await expect(onA).toContainText(/congélateur/i);
  await expect(page.getByRole("heading", { name: "Pas encore" })).toBeVisible();

  const ligne = page.locator(".k-depliant").first();
  await expect(ligne).toContainText(/un outil|un savoir-faire/);
  await expect(ligne).toContainText(/ouvre|garde|rend meilleure/);
  await ligne.getByRole("button").click();
  await expect(ligne.locator(".k-depliant-corps")).toBeVisible();
  await rienQuiSeCompte(page);
});

test("la pastille que porte le répertoire se tait ici", async ({ page }) => {
  // Le répertoire montre celle du cockpit (des tâches l'attendent) : sans elle,
  // le « aucun badge » de l'écran ne prouverait rien.
  await page.goto("/#/cuisine/repertoire");
  await attendreLApp(page);
  await expect(page.locator(".co-pastille").first()).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Ce qu’on sait faire" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ce qu’on sait faire" })).toBeVisible();
  await expect(page.locator(".co-pastille")).toHaveCount(0);
});

test.describe("un outil qu'on n'a pas encore", () => {
  // LE CATALOGUE EST TRUQUÉ : le foyer a son gaufrier, et plus aucun nœud fermé
  // n'ouvre de recette. Pour traverser « déplier → recette → fiche », on rend
  // le même catalogue où le gaufrier n'est pas acquis. Sans service worker, qui
  // servirait le vrai par-dessus l'interception (voir `sans-recette.spec.ts`).
  test.use({ serviceWorkers: "block" });
  const SANS_GAUFRIER = {
    ...VRAI,
    noeuds: VRAI.noeuds.map((n: { id: string }) => (n.id === "gaufrier" ? { ...n, acquis: false } : n)),
  };
  test.beforeEach(async ({ page }) => {
    await page.route("**/cuisine-data.json", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(SANS_GAUFRIER) }),
    );
  });

  test("il se déplie sur ses recettes, et chacune ouvre sa fiche", async ({ page }) => {
    await ouvrir(page);
    const ligne = page.locator(".k-depliant", { hasText: "Gaufrier" });
    await expect(ligne).toContainText("un outil");
    await expect(ligne).toContainText(/ouvre \d+ recettes?/);
    await expect(ligne).toContainText(/environ \d+–\d+ €/);
    await ligne.getByRole("button").click();

    const recette = ligne.locator(".k-depliant-corps").getByRole("link").first();
    const titre = (await recette.innerText()).trim();
    await recette.click();
    await expect(page.locator(".co-fiche-tete .t")).toHaveText(titre, { timeout: 30_000 });
  });

  test("rien ne se compte, rien ne s'achète", async ({ page }) => {
    await ouvrir(page);
    await rienQuiSeCompte(page);
  });
});

test("un savoir-faire qui améliore le dit, et sans lui la fiche ne propose rien de plus", async ({ page }) => {
  await ouvrir(page);
  const ligne = page.locator(".k-depliant", { hasText: "Bouillon maison" });
  await expect(ligne).toContainText(/rend meilleures \d+ recettes/);
  await ligne.getByRole("button").click();
  const recette = ligne.locator(".k-depliant-corps").getByRole("link").first();
  const titre = (await recette.innerText()).trim();
  await recette.click();
  await expect(page.locator(".co-fiche-tete .t")).toHaveText(titre, { timeout: 30_000 });
  // Le savoir-faire n'est pas acquis : la fiche est celle d'avant.
  await expect(page.locator(".co-ing")).toBeVisible();
  await expect(page.getByRole("radiogroup", { name: /d’où/ })).toHaveCount(0);
  await expect(page.getByText("fait maison")).toHaveCount(0);
});

test.describe("le bouillon qu'on sait faire", () => {
  // Le catalogue rend le savoir-faire acquis ; sans service worker, comme plus haut.
  test.use({ serviceWorkers: "block" });
  const ACQUIS = {
    ...VRAI,
    noeuds: VRAI.noeuds.map((n: { id: string }) => (n.id === "bouillon-maison" ? { ...n, acquis: true } : n)),
  };

  /** Le velouté au dîner d'aujourd'hui, et un litre et demi de bouillon au
   *  congélateur. SEMÉS : aucune main ne propose un plat voulu. Dexie ne voit pas
   *  une écriture faite hors de lui — d'où le rechargement. */
  const semer = async (page: Page, jour: string) => {
    await page.evaluate(
      (jour) =>
        new Promise<void>((ok, ko) => {
          const r = indexedDB.open("intendance");
          r.onsuccess = () => {
            const t = r.result.transaction(["stock", "creneaux"], "readwrite");
            const lot = "bouillon-legumes-maison";
            t.objectStore("stock").add({
              type: lot, kind: "base", qty: 150, unite: "cl", band: "3-repas",
              espace: "congelo", location: "congelo", born: jour, origine: lot, maj: Date.now(),
            });
            t.objectStore("creneaux").put({
              cle: `${jour}|diner`, jour, repas: "diner", plat: "veloute-de-courgettes", parts: 4, maj: Date.now(),
            });
            t.oncomplete = () => {
              r.result.close();
              ok();
            };
            t.onerror = () => ko(t.error);
          };
          r.onerror = () => ko(r.error);
        }),
      jour,
    );
    await page.reload();
    await attendreLApp(page);
  };
  const bouillon = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<number[]>((ok, ko) => {
          const r = indexedDB.open("intendance");
          r.onsuccess = () => {
            const q = r.result.transaction("stock").objectStore("stock").getAll();
            q.onsuccess = () => {
              r.result.close();
              ok((q.result as { type: string; qty: number }[]).filter((l) => l.type === "bouillon-legumes-maison").map((l) => l.qty));
            };
            q.onerror = () => ko(q.error);
          };
          r.onerror = () => ko(r.error);
        }),
    );

  /** Le velouté pour quatre à table, « fait maison », cuisiné jusqu'au bout. `parts` :
   *  combien on en cuisine, réglé sur la fiche. */
  const cuisiner = async (page: Page, parts: number | null, cl: number) => {
    test.setTimeout(120_000);
    await page.route("**/cuisine-data.json", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(ACQUIS) }),
    );
    const jour = aujourdhuiISO();
    await page.goto("/#/cuisine/stock");
    await attendreLApp(page);
    await semer(page, jour);
    expect(await bouillon(page)).toEqual([150]);

    await page.goto(`/#/cuisine/cuisiner/${jour}/diner`);
    const dou = page.getByRole("radiogroup", { name: /cube de bouillon.* : d’où/ });
    await dou.getByRole("radio", { name: "fait maison" }).dispatchEvent("click");
    await expect(page.locator(".co-ing")).toContainText("fait maison · du stock");
    await expect(page.locator(".co-ing")).toContainText("Bouillon de légumes maison : 50 cl");
    if (parts !== null) {
      await page.getByRole("group", { name: "parts à cuisiner" }).getByRole("textbox").fill(String(parts));
      await expect(page.locator(".co-ing")).toContainText(`Bouillon de légumes maison : ${cl} cl`);
      await expect(page.getByText(`On cuisine ${parts} parts.`)).toBeVisible();
      await expect(page.locator(".co-ing")).toContainText("fait maison · du stock");
    }

    // Un clic par étape, sans réessai, comme `stock-descend.spec.ts`.
    await passerLaMiseEnPlace(page);
    const etape = page.locator(".co-kicker.accent");
    for (let i = 0; i < 10; i += 1) {
      const suiv = page.getByRole("button", { name: /C’est fait|Terminer/ });
      await expect(suiv).toBeVisible();
      const fini = (await suiv.innerText()).includes("Terminer");
      const avant = await etape.innerText();
      await suiv.dispatchEvent("click");
      if (fini) break;
      await expect(etape).not.toHaveText(avant, { timeout: 15_000 });
    }
    const ranger = page.getByRole("button", { name: /C’est rangé comme ça|C’est fait/ });
    await expect(ranger).toBeVisible({ timeout: 15_000 });
    expect(await bouillon(page)).toEqual([150]);
    await ranger.dispatchEvent("click");
    await expect.poll(() => bouillon(page), { timeout: 15_000 }).toEqual([150 - cl]);
  };

  test("« fait maison » sur la fiche, le velouté terminé : la boîte a donné ses 50 cl", ({ page }) => cuisiner(page, null, 50));

  test("six parts à cuisiner pour quatre à table : la boîte en a donné 75", ({ page }) => cuisiner(page, 6, 75));
});
