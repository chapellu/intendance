// T199 — « Copier pour Carrefour » : la liste qui reste à acheter part dans le
// presse-papiers, avec l'EAN du relevé, à coller à un assistant qui remplit le
// panier du drive. Le relevé est simulé comme dans `references.spec.ts`.

import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { attendreLApp, poserUnPlat } from "./parcours";

const catalogue = JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as {
  rayons: { rayons: Record<string, string[]> };
};
const ids = Object.values(catalogue.rayons.rayons).flat();
const fichier = {
  releve: "2026-11-09",
  magasin: "drive",
  articles: Object.fromEntries(
    ids.map((id) => [id, { statut: "ok", produit: `Produit ${id}`, ean: "1234567890123", conditionnement: "500 g", prix: 1.5 }]),
  ),
};

test("la liste se copie pour le drive, et un article dans le sac n'y est plus", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/prive/references.json", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fichier) }),
  );

  await poserUnPlat(page);
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await page.getByRole("button", { name: "Ticket, magasin et réglages" }).click();
  await page.getByLabel("Clé du magasin").fill("une-cle");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("button.co-art .co-ref").first()).toBeVisible();

  const bouton = page.getByRole("button", { name: /Copier pour Carrefour — \d+ articles?/ });
  const avant = Number(/— (\d+)/.exec((await bouton.textContent()) ?? "")![1]);
  await bouton.click();
  await expect(page.getByRole("status")).toContainText("Copié");
  const texte = await page.evaluate(() => navigator.clipboard.readText());
  expect(texte).toMatch(/^Panier Carrefour — liste de courses du \d\d\/\d\d\/\d{4}/);
  expect(texte).toContain("relevé du 09/11/2026 (drive)");
  expect(texte).toMatch(/\| Produit [^|]+ \| EAN 1234567890123 \| 500 g \| ×(\d+|à juger) \| besoin /);

  // Ce qui est déjà dans le sac ne se recommande pas.
  await page.locator("button.co-art").first().click();
  await expect(page.getByRole("button", { name: new RegExp(`Copier pour Carrefour — ${avant - 1} article`) })).toBeVisible();
});
