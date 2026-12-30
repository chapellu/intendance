// « Ce qu'on sait faire » : s'ouvre depuis le répertoire, se déplie, mène aux
// fiches, ne compte rien — et un doigt y déclare ce qu'on a.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, aujourdhuiISO, ouvrirLeGuide, passerLaMiseEnPlace } from "./parcours";

const VRAI = JSON.parse(readFileSync("public/cuisine-data.json", "utf8"));

async function ouvrir(page: Page) {
  await page.goto("/#/cuisine/repertoire");
  await attendreLApp(page);
  await page.getByRole("link", { name: "Ce qu’on sait faire" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ce qu’on sait faire" })).toBeVisible({
    timeout: 30_000,
  });
}

/** Ses deux sections, et la carte d'une ligne. */
const sections = (page: Page) => ({
  onA: page.locator("section", { has: page.getByRole("heading", { name: "On a, on sait faire" }) }),
  pasEncore: page.locator("section", { has: page.getByRole("heading", { name: "Pas encore" }) }),
});
const carte = (page: Page, titre: string) =>
  page.locator(".k-depliant", { has: page.getByRole("button", { name: new RegExp(`^On .* : ${titre}$`) }) });

const enBase = (page: Page, ecrire: { store: string; ligne: object }[]) =>
  page.evaluate(
    (ecrire) =>
      new Promise<void>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction(ecrire.map((e) => e.store), "readwrite");
          for (const e of ecrire) t.objectStore(e.store).put(e.ligne);
          t.oncomplete = () => {
            r.result.close();
            ok();
          };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
    ecrire,
  );
const lire = (page: Page, store: string) =>
  page.evaluate(
    (store) =>
      new Promise<Record<string, unknown>[]>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const q = r.result.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => {
            r.result.close();
            ok(q.result as Record<string, unknown>[]);
          };
          q.onerror = () => ko(q.error);
        };
        r.onerror = () => ko(r.error);
      }),
    store,
  );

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
  await expect(ligne).toContainText(/ouvre|pour conserver|rend meilleure/);
  await ligne.getByRole("button").first().click();
  await expect(ligne.locator(".k-depliant-corps")).toBeVisible();
  await rienQuiSeCompte(page);
});

test("un outil qui n'ouvre rien seul se déclare, et ouvre le savoir-faire qui l'attendait", async ({ page }) => {
  await ouvrir(page);
  const sf = page.getByRole("button", { name: "On sait faire : Lacto-fermenter un légume" });
  await expect(sf).toBeDisabled();
  await expect(page.getByText("D'abord : Bocaux à joint caoutchouc.")).toBeVisible();

  await page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" }).click();
  // Ce qu'on vient de toucher d'abord, puis ce que cela ouvre.
  await expect(page.getByRole("status")).toHaveText(
    "Bocaux à joint caoutchouc : noté. Se déclare maintenant : Lacto-fermenter un légume.",
  );
  await expect(sf).toBeEnabled();
  await rienQuiSeCompte(page);
  // Un savoir-faire de conservation ne change rien ailleurs : il est noté, c'est tout.
  await sf.click();
  await expect(carte(page, "Lacto-fermenter un légume").getByRole("status")).toHaveText("Lacto-fermenter un légume : noté.");

  // En revenant, les deux sont rangés dans « On a ».
  await ouvrir(page);
  const { onA, pasEncore } = sections(page);
  await expect(onA).toContainText("Bocaux à joint caoutchouc");
  await expect(onA).toContainText("Lacto-fermenter un légume");
  await expect(pasEncore.getByRole("button", { name: /: (Bocaux|Lacto)/ })).toHaveCount(0);

  // RENDRE L'OUTIL NOMME CE QU'IL EMPORTE, et « Annuler » rend les deux.
  await expect(page.getByRole("button", { name: "On ne le fait plus : Lacto-fermenter un légume" })).toBeEnabled();
  await page.getByRole("button", { name: "On ne l’a plus : Bocaux à joint caoutchouc" }).click();
  await expect(carte(page, "Bocaux à joint caoutchouc").getByRole("status")).toHaveText(
    "Bocaux à joint caoutchouc : retiré. Retiré aussi, car cela en dépend : Lacto-fermenter un légume.",
  );
  await expect.poll(() => declares(page)).toEqual([]);
  await page.getByRole("button", { name: "Annuler : Bocaux à joint caoutchouc" }).click();
  await expect.poll(() => declares(page)).toEqual(["bocaux-a-joint", "lacto-fermentation"]);
});

/** Ce que la base tient pour déclaré. */
const declares = async (page: Page) => (await lire(page, "acquisitions")).map((a) => a["noeud"]).sort();

test("d'abord ce qui sert aux repas ; le geste est dans la carte, et une carte vide ne s'ouvre pas", async ({ page }) => {
  await ouvrir(page);
  const cartes = sections(page).pasEncore.locator(".k-depliant");
  const gestes = page.getByRole("button", { name: /^(On l’a|On sait faire) : / });
  // Les deux premières lignes sont « fait maison », et leur bouton répond.
  await expect(cartes.nth(0)).toContainText("Bouillon maison");
  await expect(cartes.nth(1)).toContainText("Pâte feuilletée maison");
  for (const n of [0, 1, 2]) await expect(gestes.nth(n)).toBeEnabled();
  // Chaque carte porte son geste ; ce qui attend dit pourquoi, juste sous son préalable.
  await expect(cartes.getByRole("button", { name: /^(On l’a|On sait faire) : / })).toHaveCount(await cartes.count());
  await expect(cartes.nth(2)).toContainText("Bocaux à joint caoutchouc");
  await expect(cartes.nth(3)).toContainText("D'abord : Bocaux à joint caoutchouc.");

  for (const titre of ["Bocaux à joint caoutchouc", "Autocuiseur", "Machine sous vide", "Déshydrateur"]) {
    await expect(carte(page, titre).getByRole("button")).toHaveCount(1);
    await expect(carte(page, titre).locator(".k-chevron")).toHaveCount(0);
  }
  await expect(cartes.nth(0).locator(".k-chevron")).toHaveCount(1);
});

test("annuler un outil après avoir déclaré ce qui en dépend : les deux partent, et l'écran le dit", async ({ page }) => {
  await ouvrir(page);
  const sf = page.getByRole("button", { name: "On sait faire : Lacto-fermenter un légume" });
  await page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" }).click();
  await sf.click();
  await expect.poll(() => declares(page)).toEqual(["bocaux-a-joint", "lacto-fermentation"]);
  await page.getByRole("button", { name: "Annuler : Bocaux à joint caoutchouc" }).click();
  await expect.poll(() => declares(page)).toEqual([]);
  await expect(carte(page, "Bocaux à joint caoutchouc").getByRole("status")).toHaveText(
    "Bocaux à joint caoutchouc : retiré. Retiré aussi, car cela en dépend : Lacto-fermenter un légume.",
  );
  await expect(page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" })).toBeEnabled();
  // La ligne qui en dépendait attend de nouveau, et ne se dit plus notée.
  await expect(sf).toBeDisabled();
  await expect(carte(page, "Lacto-fermenter un légume")).toContainText("D'abord : Bocaux à joint caoutchouc.");
  await expect(carte(page, "Lacto-fermenter un légume").getByRole("status")).toHaveCount(0);
});

test("touchée tout en bas de l'écran, une ligne montre quand même sa réponse", async ({ page }) => {
  await ouvrir(page);
  const b = page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" });
  // Le bouton au ras de la barre : sa réponse tombe dessous.
  await b.evaluate((e) => e.scrollIntoView({ block: "end" }));
  await b.tap();
  const reponse = page.getByRole("status");
  await expect(reponse).toContainText("Bocaux à joint caoutchouc : noté.");
  await expect(reponse).toBeInViewport({ ratio: 1 });
  const bas = await page.locator(".co-corps").evaluate((e) => e.getBoundingClientRect().bottom);
  await expect.poll(() => reponse.evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(bas);
});

test.describe("un double toucher ne fait qu'une chose", () => {
  /** Deux touchers au même endroit de l'écran, comme un doigt qui rebondit. */
  async function deuxFois(page: Page, nom: string, ms: number) {
    const b = page.getByRole("button", { name: nom });
    await b.scrollIntoViewIfNeeded();
    const avant = (await b.boundingBox())!;
    const [x, y] = [avant.x + avant.width / 2, avant.y + avant.height / 2];
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(ms);
    // Le bouton n'a pas bougé d'un pixel, et s'est tu.
    expect(await b.boundingBox()).toEqual(avant);
    await page.touchscreen.tap(x, y);
    await page.waitForTimeout(800);
    await expect(b).toBeDisabled();
  }

  for (const ms of [80, 200, 400])
    test(`à ${ms} ms : un outil déclaré, un outil rendu`, async ({ page }) => {
      await ouvrir(page);
      await deuxFois(page, "On l’a : Bocaux à joint caoutchouc", ms);
      expect(await declares(page)).toEqual(["bocaux-a-joint"]);
      await page.getByRole("button", { name: "On l’a : Autocuiseur" }).click();
      await expect.poll(() => declares(page)).toEqual(["autocuiseur", "bocaux-a-joint"]);

      await ouvrir(page);
      await deuxFois(page, "On ne l’a plus : Bocaux à joint caoutchouc", ms);
      expect(await declares(page)).toEqual(["autocuiseur"]);
      // Le deuxième toucher n'a pas effacé de quoi annuler le premier.
      await page.getByRole("button", { name: "Annuler : Bocaux à joint caoutchouc" }).click();
      await expect.poll(() => declares(page)).toEqual(["autocuiseur", "bocaux-a-joint"]);
    });

  test("deux clics avant que l'écran ait répondu : un seul retrait, et il s'annule", async ({ page }) => {
    await ouvrir(page);
    await page.getByRole("button", { name: "On l’a : Bocaux à joint caoutchouc" }).click();
    await expect.poll(() => declares(page)).toEqual(["bocaux-a-joint"]);
    await ouvrir(page);
    // UN TÉLÉPHONE LENT : le bouton n'est pas encore grisé quand le second arrive.
    await page.getByRole("button", { name: "On ne l’a plus : Bocaux à joint caoutchouc" }).evaluate((e: HTMLElement) => {
      e.click();
      e.click();
    });
    await expect.poll(() => declares(page)).toEqual([]);
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Annuler : Bocaux à joint caoutchouc" }).click();
    await expect.poll(() => declares(page)).toEqual(["bocaux-a-joint"]);
  });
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

  test("il se déplie sur ses recettes, et chacune ouvre sa fiche", async ({ page }) => {
    await ouvrir(page);
    const ligne = page.locator(".k-depliant", { hasText: "Gaufrier" });
    await expect(ligne).toContainText("un outil");
    await expect(ligne).toContainText(/ouvre \d+ recettes?/);
    await expect(ligne).toContainText(/environ \d+–\u2060\d+\u00a0€/);
    await ligne.getByRole("button").first().click();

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
    // La ligne reste sous le doigt et répond ; en revenant, elle a changé de section.
    await expect(page.getByRole("status")).toHaveText(/^Gaufrier : noté\. \d+ recettes? de plus(, dont | : )/);
    await expect(page.getByRole("status")).not.toHaveText(/bravo|félicit|!/i);
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(1);
    await ouvrir(page);
    await expect(onA).toContainText("Gaufrier");
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(0);

    // APRÈS : le guide nomme le gaufrier, le répertoire ne dit plus rien.
    const outil = await etapeDuGaufrier(page);
    await expect(outil).toContainText("gaufrier");
    await expect(outil).not.toContainText("aucune solution");
    await expect(await ligneDuRepertoire(page)).not.toContainText("il faut");

    // ET LE RETRAIT LA REND NON CUISINABLE, comme avant le geste.
    await ouvrir(page);
    await page.getByRole("button", { name: "On ne l’a plus : Gaufrier" }).click();
    await expect(page.getByRole("status")).toHaveText("Gaufrier : retiré.");
    await ouvrir(page);
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(1);
    await expect(onA).not.toContainText("Gaufrier");
    await expect(await etapeDuGaufrier(page)).toHaveText(/aucune solution avec l’équipement du foyer/);
    await expect(await ligneDuRepertoire(page)).toContainText("il faut : gaufrier");
  });

  test("« Annuler » défait le geste", async ({ page }) => {
    await ouvrir(page);
    const { onA, pasEncore } = sections(page);
    const geste = page.getByRole("button", { name: "On l’a : Gaufrier" });
    await geste.click();
    await expect(geste).toBeDisabled();
    await expect.poll(() => declares(page)).toEqual(["gaufrier"]);
    await page.getByRole("button", { name: "Annuler : Gaufrier" }).click();
    await expect(geste).toBeEnabled();
    await expect(page.getByRole("status")).toHaveCount(0);
    expect(await declares(page)).toEqual([]);
    await ouvrir(page);
    await expect(pasEncore.locator(".k-depliant", { hasText: "Gaufrier" })).toHaveCount(1);
    await expect(onA).not.toContainText("Gaufrier");
  });

  test("un repas posé dont on rend l'outil : la fiche le dit avant le guide", async ({ page }) => {
    const jour = aujourdhuiISO();
    await ouvrir(page);
    await page.getByRole("button", { name: "On l’a : Gaufrier" }).click();
    await expect.poll(() => declares(page)).toEqual(["gaufrier"]);
    await enBase(page, [{ store: "creneaux", ligne: { cle: `${jour}|diner`, jour, repas: "diner", plat: PLAT.id, parts: 4, maj: Date.now() } }]);
    await page.reload();
    await attendreLApp(page);
    const fiche = async () => {
      await page.goto(`/#/cuisine/cuisiner/${jour}/diner`);
      await expect(page.locator(".co-fiche-tete .t")).toHaveText(PLAT.titre, { timeout: 30_000 });
      await expect(page.locator(".co-ing")).toBeVisible();
    };
    await fiche();
    await expect(page.getByText(/il faut :/i)).toHaveCount(0);

    await ouvrir(page);
    await page.getByRole("button", { name: "On ne l’a plus : Gaufrier" }).click();
    await expect.poll(() => declares(page)).toEqual([]);
    await fiche();
    await expect(page.getByText("Il faut : gaufrier.")).toBeVisible();
    // Le repas reste posé.
    expect(await lire(page, "creneaux")).toEqual([expect.objectContaining({ plat: PLAT.id, parts: 4 })]);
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
  await ligne.getByRole("button").first().click();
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

test.describe("« On sait faire » mène à « fait maison »", () => {
  // LE VRAI CATALOGUE, sans rien truquer : ni le bouillon ni la pâte n'y sont
  // acquis, et c'est le doigt sur « Ce qu'on sait faire » qui les ouvre.
  const CAS = [
    { nom: "Bouillon maison", plat: "veloute-de-courgettes", ligne: /cube de bouillon.* : d’où/, lot: "bouillon-legumes-maison", unite: "cl", boite: 150, parts: null, dit: "Bouillon de légumes maison : 50 cl", reste: 100, achat: /bouillon/i, frais: /courgette/i },
    { nom: "Pâte feuilletée maison", plat: "tarte-tomates-meme", ligne: /pâte.* : d’où/i, lot: "pate-feuilletee-maison", unite: "pièce", boite: 2, parts: 6, dit: /Pâte feuilletée.* : 1,5 pièce/, reste: 0.5, achat: /p[âa]te feuillet[ée]e/i, frais: /tomate/i },
  ];

  for (const c of CAS)
    test(`${c.nom} : le geste ouvre la ligne, la cuisson prend la boîte, « On ne l’a plus » referme`, async ({ page }) => {
      test.setTimeout(150_000);
      const jour = aujourdhuiISO();
      const titre = (VRAI.plats as { id: string; titre: string }[]).find((p) => p.id === c.plat)!.titre;
      const dou = page.getByRole("radiogroup", { name: c.ligne });
      const ing = page.locator(".co-ing");
      const fiche = async () => {
        await page.goto(`/#/cuisine/cuisiner/${jour}/diner`);
        await expect(page.locator(".co-fiche-tete .t")).toHaveText(titre, { timeout: 30_000 });
        await expect(ing).toBeVisible();
      };
      const auDepot = async () => (await lire(page, "stock")).filter((l) => l["type"] === c.lot).map((l) => l["qty"]);

      await page.goto("/#/cuisine/stock");
      await attendreLApp(page);
      await enBase(page, [
        { store: "stock", ligne: { type: c.lot, kind: "base", qty: c.boite, unite: c.unite, band: "3-repas", espace: "congelo", location: "congelo", born: jour, origine: c.lot, maj: Date.now() } },
        { store: "creneaux", ligne: { cle: `${jour}|diner`, jour, repas: "diner", plat: c.plat, parts: 4, maj: Date.now() } },
      ]);
      await page.reload();
      await attendreLApp(page);

      // AVANT LE GESTE : la fiche ne propose rien.
      await fiche();
      await expect(dou).toHaveCount(0);

      await ouvrir(page);
      await page.getByRole("button", { name: `On sait faire : ${c.nom}` }).click();
      await expect(page.getByRole("status")).toHaveText(new RegExp(`^${c.nom} : noté\\. Rend meilleures? \\d+ recettes?( :|, dont)`));
      const { onA } = sections(page);

      // APRÈS : « fait maison » d'un doigt, et les parts qu'on cuisine.
      await fiche();
      await dou.getByRole("radio", { name: "fait maison" }).dispatchEvent("click");
      await expect(ing).toContainText("fait maison · du stock");
      if (c.parts) await page.getByRole("group", { name: "parts à cuisiner" }).getByRole("textbox").fill(String(c.parts));
      await expect(ing).toContainText(c.dit);

      // La boîte est là : les courses n'achètent pas le produit tout prêt.
      const alaListe = async () => {
        await page.goto("/#/cuisine/courses");
        // Le frais du même repas : tant qu'il n'y est pas, la liste n'est pas calculée.
        await expect(page.locator(".co-corps").getByText(c.frais).first()).toBeVisible({ timeout: 30_000 });
        return page.locator(".co-corps").getByText(c.achat);
      };
      await expect(await alaListe()).toHaveCount(0);

      // RENDU : la ligne se referme, le repas posé reste entier.
      await ouvrir(page);
      await expect(carte(page, c.nom)).toContainText("rend meilleure");
      await page.getByRole("button", { name: `On ne le fait plus : ${c.nom}` }).click();
      await expect(carte(page, c.nom).getByRole("status")).toHaveText(`${c.nom} : retiré.`);
      await fiche();
      await expect(dou).toHaveCount(0);
      await expect(page.getByText("fait maison")).toHaveCount(0);
      expect(await lire(page, "creneaux")).toEqual([expect.objectContaining({ plat: c.plat, parts: 4 })]);
      // ET LA LIGNE REVIENT À L'ACHAT : la liste de courses la reprend.
      await expect((await alaListe()).first()).toBeVisible();

      // REPRIS : le repas se souvient de son choix, et la cuisson prend sa part.
      await ouvrir(page);
      await expect(onA).not.toContainText(c.nom);
      await page.getByRole("button", { name: `On sait faire : ${c.nom}` }).click();
      await expect(carte(page, c.nom).getByRole("status")).toContainText("noté");
      await fiche();
      await expect(dou.getByRole("radio", { name: "fait maison" })).toBeChecked();
      await expect(ing).toContainText(c.dit);
      expect(await auDepot()).toEqual([c.boite]);
      await passerLaMiseEnPlace(page);
      const etape = page.locator(".co-kicker.accent");
      for (let i = 0; i < 12; i += 1) {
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
      await ranger.dispatchEvent("click");
      await expect.poll(auDepot, { timeout: 15_000 }).toEqual([c.reste]);
    });
});
