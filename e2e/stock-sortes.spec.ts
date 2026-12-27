// LA SORTE, L'UNITÉ, ET L'ÉTAGÈRE OUVERTE — T224.
//
// Dit le 27/12, téléphone en main devant le placard : « j'ai ajouté des
// spaghetti et je me retrouve avec des doublons, je ne peux choisir ni l'unité
// ni la sorte, et je voudrais que l'étagère ouverte soit celle où j'ajoute ».

import { expect, test, type Locator, type Page } from "@playwright/test";
import { attendreLApp, ouvrirRangement } from "./parcours";

const lignes = (panneau: Locator, nom: RegExp) => panneau.locator(".co-lot").filter({ has: panneau.page().locator(".nom", { hasText: nom }) });

async function chercherIci(page: Page, panneau: Locator, cherche: string, ligne: RegExp): Promise<Locator> {
  await panneau.getByRole("button", { name: "+ Ajouter ici" }).click();
  await page.getByRole("searchbox", { name: "Quoi ?" }).fill(cherche);
  await page.locator(".aj-ligne", { hasText: ligne }).click();
  return page.getByRole("dialog");
}

test("des spaghetti de plus rejoignent les spaghetti, sur l'étagère ouverte", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const etagere = await ouvrirRangement(page, "étagère en bois, 2e");

  // « Spaghetti » trouve les pâtes ; l'étagère ouverte est déjà choisie, pas
  // celle où le relevé range les pâtes.
  let feuille = await chercherIci(page, etagere, "spaghetti", /^pâtes · spaghetti$/);
  await expect(feuille.getByRole("radio", { name: "spaghetti" })).toHaveAttribute("aria-checked", "true");
  await expect(feuille.getByRole("button", { name: /^étagère en bois, 2e niveau/ })).toBeVisible();
  await feuille.getByRole("button", { name: /^Ajouter 1 au stock/ }).click();
  await expect(lignes(etagere, /^pâtes$/)).toHaveCount(1);
  await expect(lignes(etagere, /^pâtes$/)).toContainText("spaghetti");

  feuille = await chercherIci(page, etagere, "spaghetti", /^pâtes · spaghetti$/);
  await feuille.getByRole("button", { name: /^Ajouter 1 au stock/ }).click();
  await expect(lignes(etagere, /^pâtes$/)).toHaveCount(1);
  await expect(lignes(etagere, /^pâtes$/).locator(".q")).toHaveText("2 paquets");
});

test("choisir l'unité à l'ajout, puis la changer sur la ligne", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const etagere = await ouvrirRangement(page, "étagère en bois, 2e");

  const feuille = await chercherIci(page, etagere, "pâtes", /^pâtes$/);
  await feuille.getByRole("radio", { name: "penne" }).click();
  await feuille.getByRole("button", { name: /Changer d’unité/ }).click();
  await feuille.getByRole("radio", { name: "bocal" }).click();
  await feuille.getByRole("textbox", { name: "le contenu" }).fill("une poignée");
  await expect(feuille.getByRole("button", { name: /^Ajouter 1 au stock/ })).toBeDisabled();
  await feuille.getByRole("textbox", { name: "le contenu" }).fill("750 g");
  await feuille.getByRole("button", { name: /^Ajouter 1 au stock/ }).click();
  const penne = lignes(etagere, /^pâtes$/);
  await expect(penne.locator(".q")).toHaveText("1 bocal de 750 g");

  await penne.getByRole("button", { name: /^corriger : pâtes \(penne\)/ }).click();
  await penne.getByRole("button", { name: "préciser : pâtes (penne)" }).click();
  const precis = page.getByRole("dialog");
  await precis.getByRole("button", { name: /Changer d’unité/ }).click();
  await precis.getByRole("radio", { name: "vrac (kg, L)" }).click();
  await precis.getByRole("textbox", { name: "le poids en tout" }).fill("400 g");
  await precis.getByRole("button", { name: "Enregistrer" }).click();
  await expect(penne.locator(".q")).toHaveText("400 g");

  // Ça tient au rechargement, et ça s'annulait avant.
  await page.reload();
  await attendreLApp(page);
  await expect(lignes(await ouvrirRangement(page, "étagère en bois, 2e"), /^pâtes$/).locator(".q")).toHaveText("400 g");
});

test("seize yaourts se tapent, et se comptent en pots", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const frigo = page.locator(".st-panneau");
  const feuille = await chercherIci(page, frigo, "yaourt nature", /^yaourt nature$/);
  await feuille.getByRole("textbox", { name: "combien, à taper" }).fill("16");
  await feuille.getByRole("button", { name: "Ajouter 16 au stock" }).click();
  await expect(lignes(frigo, /^yaourt nature$/).locator(".q")).toHaveText("16 pots");
});

test("partager son stock : le texte dit les étagères", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: async (d: { text: string }) => void ((window as any).parti = d.text) });
  });
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await page.getByRole("button", { name: "Partager mon stock avec Claude" }).click();
  await expect.poll(() => page.evaluate(() => (window as any).parti)).toContain("- pâtes (spaghetti) : ");
});
