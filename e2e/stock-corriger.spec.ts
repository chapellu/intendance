// CORRIGER UNE LIGNE DU GARDE-MANGER, SUR PLACE — T139.
//
// Le signalement, au téléphone, dans Cuisine → Stock : « je mets à jour le
// stock mais je ne peux ni retirer ni corriger ». Les cartes « À manger en
// premier » n'avaient aucun geste, et une ligne de zone ne se corrigeait que par
// le relevé de la zone entière. Ici on traverse la carte, Dexie, le rejeu et la
// requête vive : la correction d'UNE ligne doit se relire partout, et ne toucher
// qu'elle.

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, ouvrirRangement } from "./parcours";

/** Une carte des paquets ouverts : le nom d'abord. */
const carte = (page: Page, nom: string) =>
  page.locator(".st-ouverts .co-lot").filter({ hasText: new RegExp(`^${nom}`) });

/** La carte d'une zone — touchée sur le plan depuis T141. */
const zone = (page: Page, nom: string) => ouvrirRangement(page, nom);

test("corriger puis retirer une ligne des paquets ouverts", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  // Rien ne presse : les paquets simplement ouverts tiennent en une ligne,
  // qu'on déplie pour les corriger.
  await expect(page.getByText("À finir en premier")).toHaveCount(0);
  await page.getByRole("button", { name: /paquets ouverts/ }).click();

  // T139 (3) — les légumes de garde et les pignons ne « pressent » plus.
  await expect(page.locator(".co-lot").filter({ hasText: "pressé" })).toHaveCount(0);

  // CORRIGER : un tap ouvre le compte, prérempli de ce que le rejeu croit.
  const pates = carte(page, "pâtes");
  await pates.getByRole("button", { name: "corriger : pâtes" }).click();
  // Relevé du 21/10 (T143) : un paquet neuf, deux entamés.
  await expect(pates.getByRole("textbox")).toHaveValue("3");
  await pates.getByRole("button", { name: "−" }).click();
  await pates.getByRole("button", { name: "OK" }).click();
  await pates.getByRole("button", { name: "corriger : pâtes" }).click();
  await expect(pates.getByRole("textbox")).toHaveValue("2");
  // Toucher la ligne la referme, sans rien écrire.
  await pates.getByRole("button", { name: "corriger : pâtes" }).click();
  await expect(pates.getByRole("textbox")).toHaveCount(0);

  // T222 — UN DOIGT DE TROP SE RATTRAPE : « Annuler » rend le compte d'avant.
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await pates.getByRole("button", { name: "corriger : pâtes" }).click();
  await expect(pates.getByRole("textbox")).toHaveValue("3");
  await carte(page, "biscottes").getByRole("button", { name: "je n’en ai plus : biscottes" }).click();
  await expect(carte(page, "biscottes")).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(carte(page, "biscottes")).toHaveCount(1);

  // JE N'EN AI PLUS : un seul tap, et la ligne sort — de la carte comme de sa
  // zone. Les autres denrées de la zone restent : ce n'est pas un relevé.
  await carte(page, "biscottes").getByRole("button", { name: "je n’en ai plus : biscottes" }).click();
  await expect(carte(page, "biscottes")).toHaveCount(0);
  const dessus = await zone(page, "dessus de l");
  await expect(dessus.locator(".co-lot").filter({ hasText: /^biscottes/ })).toHaveCount(0);
  // T224 — deux paquets de cracottes au relevé, UNE ligne qui les compte.
  await expect(dessus.locator(".co-lot").filter({ hasText: /^cracotte/ })).toHaveCount(1);
  await expect(dessus.locator(".co-lot").filter({ hasText: /^cracotte/ }).locator(".q")).toHaveText("2");
  // T142 — on finit ce qu'on a, on ne le rachète pas.
  await expect(dessus.locator(".co-lot").filter({ hasText: /^cracotte/ }).first()).toContainText("industriel — à ne pas racheter");
});

test("ajouter à une zone ce que le relevé ne connaît pas", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const dessus = await zone(page, "dessus de l");
  await dessus.getByRole("button", { name: "Tout recompter" }).click();
  await dessus.getByRole("searchbox").fill("lentilles cor");
  await dessus.getByRole("button", { name: "+ lentilles corail" }).click();
  await dessus.getByRole("button", { name: /^Valider/ }).click();
  const ligne = dessus.locator(".co-lot").filter({ hasText: /^lentilles corail/ });
  await expect(ligne).toHaveCount(1);

  // T222 — le relevé entier se rattrape aussi.
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(ligne).toHaveCount(0);
});
