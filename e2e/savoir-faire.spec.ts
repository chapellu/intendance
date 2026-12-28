// « Ce qu'on sait faire » : s'ouvre depuis le répertoire, se déplie, mène aux
// fiches, ne compte rien — et un doigt y déclare ce qu'on a.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, aujourdhuiISO, ouvrirLeGuide } from "./parcours";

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
  await expect(ligne).toContainText(/ouvre|garde/);
  await ligne.getByRole("button").click();
  await expect(ligne.locator(".k-depliant-corps")).toBeVisible();
  await rienQuiSeCompte(page);
});

test("un outil qui n'ouvre rien seul se déclare, et ouvre le savoir-faire qui l'attendait", async ({ page }) => {
  await ouvrir(page);
  const sf = page.getByRole("button", { name: "On sait faire : Lacto-fermenter un légume" });
  await expect(sf).toBeDisabled();
  await expect(page.getByText("D'abord : Bocaux à joint caoutchouc.")).toBeVisible();

  await page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" }).click();
  await expect(page.getByRole("status")).toHaveText(/Se déclare maintenant : Lacto-fermenter un légume/);
  await expect(page.locator("section", { has: page.getByRole("heading", { name: "On a, on sait faire" }) })).toContainText(
    "Bocaux à joint caoutchouc",
  );
  await expect(sf).toBeEnabled();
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
  // n'ouvre de recette. On rend donc le même catalogue d'un foyer SANS
  // gaufrier, et pas seulement d'un nœud décoché : l'export dit aussi quel outil
  // porte la capacité (`foyer.outils.gaufrier`), et le laisser ferait les
  // gaufres cuisinables avant tout geste — le parcours passerait sans rien
  // prouver. Sans service worker, qui servirait le vrai par-dessus
  // l'interception (voir `sans-recette.spec.ts`).
  test.use({ serviceWorkers: "block" });
  const SANS_GAUFRIER = {
    ...VRAI,
    noeuds: VRAI.noeuds.map((n: { id: string }) => (n.id === "gaufrier" ? { ...n, acquis: false } : n)),
    foyer: {
      ...VRAI.foyer,
      outils: { ...VRAI.foyer.outils, gaufrier: { id: null, label: null, reecrit: null, deltaMin: 0 } },
    },
  };
  // Une recette où le gaufrier sert, et l'étape où il sert : dérivées du corpus.
  const PLAT = (VRAI.plats as { id: string; titre: string; steps: { needs: string[]; action: string }[] }[]).find(
    (p) => p.steps.some((e) => e.needs.includes("gaufrier")) && VRAI.plats.filter((q: { titre: string }) => q.titre.includes(p.titre)).length === 1,
  )!;
  const ETAPE = PLAT.steps.findIndex((e) => e.needs.includes("gaufrier"));

  test.beforeEach(async ({ page }) => {
    await page.route("**/cuisine-data.json", (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify(SANS_GAUFRIER) }),
    );
  });

  /** L'étape du gaufrier, dans le guide : ce qu'elle nomme comme outil. La
   *  première fois on y avance ; ensuite le guide la reprend où on l'a laissé. */
  let avance = false;
  async function etapeDuGaufrier(page: Page) {
    if (!avance) {
      await ouvrirLeGuide(page, PLAT.id);
      for (let i = 0; i < ETAPE; i++) {
        await page.getByRole("button", { name: /C’est fait/ }).dispatchEvent("click");
        await expect(page.locator(".co-etape .geste")).toHaveText(PLAT.steps[i + 1]!.action);
      }
      avance = true;
    } else {
      await page.goto(`/#/cuisine/cuisiner/${aujourdhuiISO()}/diner/${PLAT.id}`);
      await page.getByRole("button", { name: `Reprendre à l’étape ${ETAPE + 1}` }).dispatchEvent("click");
    }
    await expect(page.locator(".co-etape .geste")).toHaveText(PLAT.steps[ETAPE]!.action, { timeout: 30_000 });
    return page.locator(".co-outil");
  }

  /** Ce que la ligne du répertoire dit de la recette. */
  async function ligneDuRepertoire(page: Page) {
    await page.goto("/#/cuisine/repertoire");
    await attendreLApp(page);
    await page.getByLabel("chercher un plat par son nom").fill(PLAT.titre);
    const l = page.locator("a.co-rep", { has: page.locator(".nom", { hasText: PLAT.titre }) });
    await expect(l).toHaveCount(1, { timeout: 30_000 });
    return l;
  }

  const sections = (page: Page) => ({
    onA: page.locator("section", { has: page.getByRole("heading", { name: "On a, on sait faire" }) }),
    pasEncore: page.locator("section", { has: page.getByRole("heading", { name: "Pas encore" }) }),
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

  test("« On l’a » ouvre ses recettes partout, « On ne l’a plus » les referme", async ({ page }) => {
    avance = false;
    // AVANT : la recette n'a pas son outil — le guide et le répertoire le disent.
    await expect(await etapeDuGaufrier(page)).toHaveText(/aucune solution avec l’équipement du foyer/);
    await expect(await ligneDuRepertoire(page)).toContainText("il faut : gaufrier");

    await ouvrir(page);
    const { onA, pasEncore } = sections(page);
    await expect(onA).not.toContainText("Gaufrier");
    await page.getByRole("button", { name: "On l’a : Gaufrier" }).click();
    // Sans rechargement : la ligne change de section, une ligne dit ce qui s'ouvre.
    await expect(onA).toContainText("Gaufrier");
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(0);
    await expect(page.getByRole("status")).toHaveText(/^\d+ recettes? de plus(, dont | : )/);
    await expect(page.getByRole("status")).not.toHaveText(/bravo|félicit|!/i);

    // APRÈS : le guide nomme le gaufrier, le répertoire ne dit plus rien.
    const outil = await etapeDuGaufrier(page);
    await expect(outil).toContainText("gaufrier");
    await expect(outil).not.toContainText("aucune solution");
    await expect(await ligneDuRepertoire(page)).not.toContainText("il faut");

    // ET LE RETRAIT LA REND NON CUISINABLE, comme avant le geste.
    await ouvrir(page);
    await page.getByRole("button", { name: "On ne l’a plus : Gaufrier" }).click();
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(1);
    await expect(onA).not.toContainText("Gaufrier");
    await expect(await etapeDuGaufrier(page)).toHaveText(/aucune solution avec l’équipement du foyer/);
    await expect(await ligneDuRepertoire(page)).toContainText("il faut : gaufrier");
  });

  test("« Annuler » défait le geste", async ({ page }) => {
    await ouvrir(page);
    const { onA, pasEncore } = sections(page);
    await page.getByRole("button", { name: "On l’a : Gaufrier" }).click();
    await expect(onA).toContainText("Gaufrier");
    await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(1);
    await expect(onA).not.toContainText("Gaufrier");
  });

  test("rien ne se compte, rien ne s'achète", async ({ page }) => {
    await ouvrir(page);
    await rienQuiSeCompte(page);
  });
});
