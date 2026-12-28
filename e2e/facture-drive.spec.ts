// T160 — une facture Carrefour Drive en PDF, du fichier à la revue, avec le
// VRAI pdf.js.
//
// Le PDF est fabriqué par Chromium (`page.pdf()`) depuis une page à chasse
// fixe, en colonnes comme la facture : un libellé replié autour de son EAN,
// deux plaquettes de beurre, un liquide vaisselle au rayon DROGUERIE, le pied
// de page et le récapitulatif. Il passe par le champ « facture » de l'écran
// Courses, puis par pdf.js servi depuis l'app — aucun réseau tiers.
// Pas de `.click()` : `dispatchEvent("click")` (voir `parcours.ts`).

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

/** Avant-hier, écrit comme la facture : la livraison est passée. */
function avantHier(): string {
  const d = new Date(Date.now() - 2 * 864e5);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/** Une rangée à colonnes fixes : chaque cellule commence à sa colonne. */
const rangee = (cellules: [number, string][]): string =>
  cellules.reduce((l, [col, t]) => `${l.padEnd(Math.max(col, l.length + 2))}${t}`, "");
const COLS = [0, 18, 70, 76, 82, 89, 96, 103, 110] as const;
const article = (ean: string, libelle: string, n: string[]): string =>
  rangee([[COLS[0], ean], ...(libelle ? ([[COLS[1], libelle]] as [number, string][]) : []), ...n.map((t, i): [number, string] => [COLS[i + 2]!, t])]);
const texte = (l: string): string => rangee([[COLS[1], l]]);

function lignesDeLaFacture(): string[] {
  return [
    "CARREFOUR DRIVE",
    "",
    `Date de commande : ${avantHier()}`,
    `Date de livraison : ${avantHier()}`,
    "",
    rangee([[70, "Qté"], [76, "Qté"]]),
    rangee([[0, "Code EAN13"], [30, "Libellé"], [70, "Cdée"], [76, "Livrée"], [110, "Montant"]]),
    "",
    "EPICERIE",
    "",
    texte("Haricots lingots Blancs Engagé auprès des"),
    article("3560071463311", "", ["1", "1", "5.5", "2.57", "2.71", "2.71"]),
    texte("producteurs partenaires CARREFOUR BIO"),
    "",
    "P.L.S.",
    "",
    article("3155251205500", "Beurre Gastronomique Doux PRESIDENT", ["2", "2", "5.5", "2.70", "2.85", "5.70"]),
    "",
    "DROGUERIE",
    "",
    article("3450601047190", "Liquide vaisselle L'ARBRE VERT", ["1", "1", "20.0", "1.83", "2.19", "2.19"]),
    "",
    "La présente facture simplifiée sera payable à l'échéance figurant sur la facture.",
    "RCS : CAEN 519514574 - Code TVA : FR17519514574",
    "",
    "Récapitulatif de votre facture - 4 articles",
    rangee([[60, "Frais de livraison"], [100, "0.00 €"]]),
    rangee([[60, "Montant Net payé (en euros)"], [100, "10.60 €"]]),
  ];
}

async function pdfDeLaFacture(page: Page): Promise<Buffer> {
  const p = await page.context().newPage();
  const echappe = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  await p.setContent(
    `<pre style="font: 7px/1.2 'DejaVu Sans Mono', 'Courier New', monospace; margin: 0">${lignesDeLaFacture().map(echappe).join("\n")}</pre>`,
  );
  const pdf = await p.pdf({ format: "A4", margin: { top: "20px", left: "20px" } });
  await p.close();
  return pdf;
}

async function deposer(page: Page, pdf: Buffer) {
  // Ticket et facture sont repliés sous « Importer » depuis T163.
  if (!(await page.getByTestId("facture-pdf").count())) await page.getByRole("button", { name: "Ticket, magasin et réglages" }).click();
  await page.getByTestId("facture-pdf").setInputFiles({ name: "facture.pdf", mimeType: "application/pdf", buffer: pdf });
  await expect(page.getByTestId("ticket-revue")).toBeVisible({ timeout: 60_000 });
}

test("une facture drive en PDF arrive à la revue, puis rentre au stock", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  const pdf = await pdfDeLaFacture(page);
  await deposer(page, pdf);

  await expect(page.getByTestId("ticket-sans-date")).toHaveCount(0);
  await expect(page.getByTestId("ticket-rangee")).toHaveCount(3);
  await expect(page.getByTestId("ticket-total")).toContainText("comme la facture");
  // Le libellé replié est recollé ; le rayon DROGUERIE propose « pas pour la cuisine ».
  await expect(page.getByTestId("ticket-rangee").filter({ hasText: "Haricots lingots Blancs Engagé auprès des producteurs partenaires CARREFOUR BIO" })).toHaveCount(1);
  const vaisselle = page.getByTestId("ticket-rangee").filter({ hasText: "Liquide vaisselle" });
  await expect(vaisselle.getByRole("button", { name: "pas pour la cuisine" })).toHaveAttribute("aria-pressed", "true");
  // Deux plaquettes livrées : deux unités.
  const beurre = page.getByTestId("ticket-rangee").filter({ hasText: "Beurre Gastronomique" });
  // T202 — l'« autre ingrédient » se cherche, il ne se fait plus défiler.
  await beurre.getByLabel("Autre ingrédient").fill("beurre");
  await beurre.locator(".tk-autre").getByRole("button", { name: "beurre", exact: true }).dispatchEvent("click");
  await expect(beurre.getByRole("button", { name: "beurre", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(beurre.getByLabel("Unités")).toHaveValue("2");
  await page.screenshot({ path: "/tmp/facture-revue.png", fullPage: true });

  await expect(page.getByTestId("ticket-rentrer")).toBeEnabled();
  await page.getByTestId("ticket-rentrer").dispatchEvent("click");
  await expect(page.getByTestId("ticket-fait")).toContainText("rentrée");

  // La fois suivante, la table apprise reconnaît l'EAN.
  await page.getByRole("button", { name: "Retour à la liste" }).dispatchEvent("click");
  await deposer(page, pdf);
  await expect(page.getByTestId("ticket-rangee").filter({ hasText: "Beurre Gastronomique" })).toContainText("reconnu");
  await expect(page.getByTestId("ticket-rangee").filter({ hasText: "Liquide vaisselle" })).toContainText("reconnu · pas pour la cuisine");
});

/** Met un produit inconnu du catalogue sur la liste, à la main. */
async function mettreALaMain(page: Page, nom: string) {
  await page.getByRole("button", { name: "+ À acheter" }).click();
  const feuille = page.getByRole("dialog", { name: "Ajouter à la liste" });
  await feuille.getByLabel("Quoi ?").fill(nom);
  await feuille.getByRole("button", { name: /Nouveau produit/ }).click();
  await feuille.getByRole("button", { name: "Mettre 1 sur la liste" }).click();
  await expect(page.locator("button.co-art", { hasText: nom })).toBeVisible();
}

test("la ligne DROGUERIE raye le produit de la maison mis à la main, et s'en souvient", async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await mettreALaMain(page, "produit vaisselle");
  const pdf = await pdfDeLaFacture(page);
  await deposer(page, pdf);

  // « pas pour la cuisine » propose, d'un doigt, la ligne à la main.
  const vaisselle = page.getByTestId("ticket-rangee").filter({ hasText: "Liquide vaisselle" });
  await expect(vaisselle.getByRole("button", { name: "pas pour la cuisine" })).toHaveAttribute("aria-pressed", "true");
  const maison = vaisselle.getByRole("radiogroup", { name: "Produit de la maison" });
  await maison.getByRole("radio", { name: "produit vaisselle" }).dispatchEvent("click");
  await expect(maison.getByRole("radio", { name: "produit vaisselle" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("ticket-rentrer")).toContainText("+ 1 de la maison");
  await page.getByTestId("ticket-rentrer").dispatchEvent("click");
  await expect(page.getByTestId("ticket-fait")).toContainText("1 article de la liste coché");

  // Rayée, rechargement compris.
  await page.getByRole("button", { name: "Retour à la liste" }).dispatchEvent("click");
  await page.reload();
  await attendreLApp(page);
  await expect(page.locator("button.co-art:not(.rentre)", { hasText: "produit vaisselle" })).toHaveCount(0);

  // Sans ligne sur la liste : reconnu, mais rien ne s'ajoute nulle part.
  await deposer(page, pdf);
  await expect(page.getByTestId("ticket-rangee").filter({ hasText: "Liquide vaisselle" })).toContainText("(maison)");
  await page.getByTestId("ticket-rentrer").dispatchEvent("click");
  await expect(page.getByTestId("ticket-fait")).not.toContainText("de la liste coché");
  await page.getByRole("button", { name: "Retour à la liste" }).dispatchEvent("click");
  await expect(page.locator("button.co-art:not(.rentre)", { hasText: "produit vaisselle" })).toHaveCount(0);

  // De nouveau sur la liste : le ticket suivant la raye d'office.
  await mettreALaMain(page, "produit vaisselle");
  await deposer(page, pdf);
  await expect(page.getByTestId("ticket-rangee").filter({ hasText: "Liquide vaisselle" })).toContainText("reconnu · produit vaisselle (maison)");
  await page.getByTestId("ticket-rentrer").dispatchEvent("click");
  await expect(page.getByTestId("ticket-fait")).toContainText("1 article de la liste coché");
  await page.getByRole("button", { name: "Retour à la liste" }).dispatchEvent("click");
  await page.reload();
  await attendreLApp(page);
  await expect(page.locator("button.co-art:not(.rentre)", { hasText: "produit vaisselle" })).toHaveCount(0);
});
