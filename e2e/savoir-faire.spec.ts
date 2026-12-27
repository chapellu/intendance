// « Ce qu'on sait faire » : s'ouvre depuis le répertoire, se déplie, mène aux
// fiches, et ne compte rien.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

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
