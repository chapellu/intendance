// UN PLACARD PLEIN NOURRIT TOUJOURS QUELQU'UN — T229.
//
// Le 27/12, un jour sans courses, « Repas » disait « Aucun dîner ne se fait »
// devant une cuisine fournie : il manquait un oignon. Ce parcours pose ce
// stock-là et regarde ce que l'écran répond.
//
// LE STOCK S'ÉCRIT EN BASE, par exception à la règle de `parcours.ts` : quinze
// denrées rentrées au doigt testeraient « Ajouter », pas cet écran.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, ouvrirRangement } from "./parcours";

const ZONES: string[] = (
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as { gardeManger: { zones: { label: string }[] } }
).gardeManger.zones.map((z) => z.label);

const DIMANCHE = "2026-12-27";
const STOCK = [
  "beurre", "carottes", "creme", "colin-surgele", "courgettes-surgelees", "haricots-verts-surgeles",
  "maquereaux-boite", "ratatouille-boite", "sauce-bolognaise-bocal", "pates", "couscous", "riz", "lentilles-corail",
  "ail", "pomme-de-terre",
];

async function poserLeStock(page: Page, bocaux = 1, stock: readonly string[] = STOCK, fromage = false, pesees: Record<string, number> = {}): Promise<void> {
  await page.evaluate(
    async ({ jour, stock, bocaux, fromage, pesees }) => {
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
        lignes: stock.map((ingredient) => ({
          ingredient, unites: ingredient === "sauce-bolognaise-bocal" ? bocaux : 1,
          parUnite: fromage && ingredient === "fromage-rape" ? { amount: 400, unit: "g" } : pesees[ingredient] ? { amount: pesees[ingredient], unit: "g" } : null, zone: null, etat: "sec",
        })),
      });
      await new Promise((ok) => (tx.oncomplete = ok));
      db.close();
    },
    { jour: DIMANCHE, stock: [...stock], bocaux, fromage, pesees },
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

// « ON MANGE ÇA » — T229. Un doigt sur la carte écrit le repas : le bocal perd
// une unité au stock, le dîner est fait, et « Annuler » rend tout.
test("« On mange ça » : un bocal de moins au stock, le dîner fait, et « Annuler » le rend", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DIMANCHE}T15:00:00`));
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await poserLeStock(page, 2);

  const sans = page.locator(".co-soir.sans-recette");
  await expect(sans).toHaveCount(3, { timeout: 30_000 });
  // Le compte que le stock affiche pour la sauce : on fait le tour des rangements,
  // comme un doigt, jusqu'à la ligne « corriger : sauce bolognaise en bocal, 2 paquets ».
  const stock = async (): Promise<number> => {
    await page.goto("/#/cuisine/stock");
    await attendreLApp(page);
    for (const nom of ZONES) {
      const panneau = await ouvrirRangement(page, nom);
      const ligne = panneau.getByRole("button", { name: /^corriger : sauce bolognaise en bocal, / }).first();
      if (await ligne.count()) return Number(/, (\d+)/.exec((await ligne.getAttribute("aria-label")) ?? "")?.[1] ?? NaN);
    }
    return 0;
  };
  expect(await stock()).toBe(2);

  await page.goto("/#/cuisine/ce-soir");
  await expect(sans.first()).toContainText("Pâtes et sauce bolognaise", { timeout: 30_000 });
  // Rien ne se débite avant le toucher : le dîner reste à faire.
  await expect(page.getByText("Le dîner de ce soir est fait.")).toHaveCount(0);
  await sans.first().getByRole("button", { name: "On mange ça" }).click();

  await expect(page.getByText("Le dîner de ce soir est fait.")).toBeVisible();
  await expect(page.getByRole("status")).toContainText("on mange ça");
  await page.screenshot({ path: "/tmp/on-mange-ca.png", fullPage: true });
  expect(await stock()).toBe(1);

  // Plus tard, depuis l'écran : le même geste, sans l'annonce.
  await page.goto("/#/cuisine/ce-soir");
  await page.getByRole("button", { name: "Annuler « On mange ça »" }).click();
  await expect(page.locator(".co-soir.sans-recette")).toHaveCount(3, { timeout: 30_000 });
  expect(await stock()).toBe(2);
});

// « ON MANGE ÇA » NE VIDE PAS LE BLOC DE FROMAGE. Des pâtes, des courgettes
// surgelées et un morceau pesé : le repas retire une portion, le bloc reste au
// stock, entamé, et la liste de courses ne le redemande pas.
test("« On mange ça » : le fromage pesé reste au stock, entamé, et ne repasse pas sur la liste", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DIMANCHE}T15:00:00`));
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await poserLeStock(page, 1, ["pates", "courgettes-surgelees", "fromage-rape"], true);

  const idee = page.locator(".co-soir.sans-recette", { hasText: "fromage râpé" });
  await expect(idee.first()).toContainText("Pâtes, courgettes", { timeout: 30_000 });
  await idee.first().getByRole("button", { name: "On mange ça" }).click();
  await expect(page.getByText("Le dîner de ce soir est fait.")).toBeVisible();

  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  // 400 g − une portion pour la table : le bloc est là, entamé, moins lourd.
  const bloc = page.locator(".st-ligne", { hasText: "fromage râpé" });
  await expect(bloc).toHaveCount(1);
  await expect(bloc).toContainText(/≈ 3\d\d g/);
  await expect(bloc).not.toContainText("400 g");

  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await expect(page.getByText("fromage râpé")).toHaveCount(0);
});

// UN MORCEAU RENTRÉ SANS POIDS NE SE PÈSE PAS AU FOND. Le fond dit la taille du
// paquet ; le lot, lui, n'a pas été pesé : le premier repas l'ouvre, sans un
// gramme inventé.
test("« On mange ça » : un fromage rentré sans poids s'ouvre, sans gramme inventé", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DIMANCHE}T15:00:00`));
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await poserLeStock(page, 1, ["pates", "courgettes-surgelees", "fromage-rape"]);

  const idee = page.locator(".co-soir.sans-recette", { hasText: "fromage râpé" });
  await expect(idee.first()).toContainText("Pâtes, courgettes", { timeout: 30_000 });
  await idee.first().getByRole("button", { name: "On mange ça" }).click();
  await expect(page.getByText("Le dîner de ce soir est fait.")).toBeVisible();

  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const bloc = page.locator(".st-ligne", { hasText: "fromage râpé" });
  await expect(bloc).toHaveCount(1);
  await expect(bloc).not.toContainText(/\d+ g/);
});

// « ON MANGE ÇA » NE VIDE PAS LE SAC DE POMMES DE TERRE NI LE SACHET DE COLIN.
// Un sac de 2 kg et un sachet de 1 kg : le repas en retire une portion pour la
// table, et les deux restent au stock, entamés.
test("« On mange ça » : le sac de pommes de terre et le sachet de colin restent au stock, entamés", async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DIMANCHE}T15:00:00`));
  await page.goto("/#/cuisine/ce-soir");
  await attendreLApp(page);
  await poserLeStock(page, 1, ["pomme-de-terre", "haricots-verts-surgeles", "colin-surgele"], false, {
    "pomme-de-terre": 2000, "colin-surgele": 1000,
  });

  const idee = page.locator(".co-soir.sans-recette", { hasText: "pommes de terre" });
  await expect(idee.first()).toContainText("colin", { timeout: 30_000 });
  await idee.first().getByRole("button", { name: "On mange ça" }).click();
  await expect(page.getByText("Le dîner de ce soir est fait.")).toBeVisible();

  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  // Chaque denrée est rangée ailleurs : on fait le tour des rangements, comme un doigt.
  const ligneDe = async (nom: string): Promise<string> => {
    for (const zone of [...ZONES, "Frigo", "Congélateur"]) {
      const panneau = await ouvrirRangement(page, zone);
      const ligne = panneau.locator(".st-ligne", { hasText: nom });
      if (await ligne.count()) return (await ligne.first().innerText()).replace(/\s+/g, " ");
    }
    return "";
  };
  // 2 kg − une portion pour la table, 1 kg − une portion : entamés, moins lourds.
  expect(await ligneDe("pomme de terre")).toMatch(/1,8 kg/);
  expect(await ligneDe("colin")).toMatch(/7\d\d g|0,8 kg|750 g/);
  await page.screenshot({ path: "/tmp/on-mange-ca-pdt.png", fullPage: true });

  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await expect(page.getByText("pommes de terre")).toHaveCount(0);
  await expect(page.getByText("colin")).toHaveCount(0);
});
