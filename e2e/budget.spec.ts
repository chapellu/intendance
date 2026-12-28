// La facette budget — ce qu'un doigt saisit se retrouve dans les trois vues.
//
// AUCUN MONTANT QUI DÉPEND DU JOUR N'EST AFFIRMÉ. Ce qui devrait être de côté
// pour une provision est une fonction de (échéance, aujourd'hui) : vrai ce
// matin, faux demain — le piège que `jardin.spec.ts` décrit déjà. Les promesses
// tenues ici sont donc celles du mois TYPE, qui ne bouge pas avec la date, et
// des faits structurels (une charge mensuelle n'est pas une provision).

import { expect, test, type Page } from "@playwright/test";
import { attendreLApp } from "./parcours";

const enregistrer = async (page: Page) => {
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".aj-fond")).toHaveCount(0);
};

test("revenus, échéances et enveloppes font le reste à épargner", async ({ page }) => {
  await page.goto("/#/budget");
  await attendreLApp(page);
  await expect(page.locator("[data-test=capacite]")).toHaveText("0 €");

  await page.getByRole("button", { name: "+ Revenu" }).click();
  await page.getByPlaceholder(/Salaire/).fill("Revenu A");
  await page.getByPlaceholder("0").fill("3000");
  await enregistrer(page);

  await page.getByRole("link", { name: "Provisions" }).click();
  // Une provision : 1 200 € par an, soit 100 € par mois au mois type.
  await page.getByRole("button", { name: "+ Échéance" }).click();
  await page.getByPlaceholder(/Eau, taxe/).fill("Provision annuelle");
  await page.getByPlaceholder("0").fill("1200");
  await page.locator("input[type=date]").fill("2027-10-15");
  await expect(page.getByText(/100 € à mettre de côté par mois/)).toBeVisible();
  await enregistrer(page);

  // Une charge mensuelle : elle compte au mois type, pas dans les provisions.
  await page.getByRole("button", { name: "+ Échéance" }).click();
  await page.getByPlaceholder(/Eau, taxe/).fill("Charge fixe");
  await page.getByPlaceholder("0").fill("500");
  await page.locator(".bu-champ select").first().selectOption("1");
  await page.locator("input[type=date]").fill("2026-11-05");
  await enregistrer(page);
  await expect(page.locator(".bu-provision")).toHaveCount(1);
  await expect(page.locator(".bu-ligne").filter({ hasText: "Charge fixe" })).toContainText(/500\s€\/mois/);

  await page.getByRole("link", { name: "Enveloppes" }).click();
  await page.getByRole("button", { name: "+ Enveloppe" }).click();
  await page.getByPlaceholder(/Courses/).fill("Enveloppe A");
  await page.getByPlaceholder("0").fill("400,50");
  await enregistrer(page);

  await page.getByRole("link", { name: "Le mois" }).click();
  // 3 000 − 500 − 100 − 400,50
  await expect(page.locator("[data-test=capacite]")).toHaveText(/1\s999,50\s€/);

  // Et ça survit au rechargement : c'est la base, pas la mémoire de l'écran.
  await page.reload();
  await attendreLApp(page);
  await expect(page.locator("[data-test=capacite]")).toHaveText(/1\s999,50\s€/);
});

test("un montant illisible ne s'enregistre pas en zéro", async ({ page }) => {
  await page.goto("/#/budget/enveloppes");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Enveloppe" }).click();
  await page.getByPlaceholder(/Courses/).fill("Essence");
  await page.getByPlaceholder("0").fill("douze");
  await expect(page.getByText(/Un montant en euros/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
});

test("la facette a sa place dans la barre du bas", async ({ page }) => {
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await page.getByRole("navigation", { name: "Rubriques" }).getByRole("button", { name: /Budget/ }).click();
  await expect(page).toHaveURL(/#\/budget$/);
  await expect(page.getByRole("navigation", { name: "Vues du budget" })).toBeVisible();
});

test("la nature suit la catégorie, jusqu'à ce qu'on la choisisse soi-même", async ({ page }) => {
  await page.goto("/#/budget/enveloppes");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Enveloppe" }).click();
  const nature = (n: string) => page.getByRole("dialog").getByRole("button", { name: n, exact: true });
  await expect(nature("Essentiel")).toHaveAttribute("aria-pressed", "true");
  await page.locator(".bu-champ select").selectOption("cadeaux");
  await expect(nature("Plaisir")).toHaveAttribute("aria-pressed", "true");
  // Choisie à la main, elle ne bouge plus.
  await nature("Essentiel").click();
  await page.locator(".bu-champ select").selectOption("loisirs");
  await expect(nature("Essentiel")).toHaveAttribute("aria-pressed", "true");
});

test("les provisions sur le compte courant : rien à virer, une part réservée, le reste disponible", async ({ page }) => {
  await page.goto("/#/budget/provisions");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Échéance" }).click();
  await page.getByPlaceholder(/Eau, taxe/).fill("Provision annuelle");
  await page.getByPlaceholder("0").fill("1200");
  await page.locator("input[type=date]").fill("2027-10-15");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".aj-fond")).toHaveCount(0);

  // Pas encore commencé : un mode d'emploi, et rien « à rattraper ».
  const mode = page.locator("[data-test=mode-emploi]");
  await expect(mode).toBeVisible();
  await expect(page.locator(".bu-provision.a-rattraper")).toHaveCount(0);
  await mode.getByRole("button", { name: "Sur mon compte courant" }).click();
  await mode.getByRole("button", { name: /Commencer/ }).click();

  // Le relevé : le solde du compte courant, aujourd'hui pour départ.
  await page.getByRole("dialog").getByPlaceholder("0").fill("2500");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator(".aj-fond")).toHaveCount(0);

  await expect(page.locator("[data-test=mode-emploi]")).toHaveCount(0);
  await expect(page.getByText("Vraiment disponible", { exact: true })).toBeVisible();
  // Le jour du départ, rien n'est encore réservé : tout est disponible.
  await expect(page.locator("[data-test=reserve]")).toHaveText("0 €");
  await expect(page.locator("[data-test=disponible]")).toHaveText(/2\s500\s€/);
});

test("l'épargne : ce qui dort, une réserve d'abord, puis une somme chaque mois", async ({ page }) => {
  await page.goto("/#/budget");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Revenu" }).click();
  await page.getByPlaceholder(/Salaire/).fill("Revenu A");
  await page.getByPlaceholder("0").fill("3000");
  await enregistrer(page);
  await page.getByRole("link", { name: "Enveloppes" }).click();
  await page.getByRole("button", { name: "+ Enveloppe" }).click();
  await page.getByPlaceholder(/Courses/).fill("Enveloppe A");
  await page.getByPlaceholder("0").fill("500");
  await enregistrer(page);

  await page.getByRole("link", { name: "Épargne" }).click();
  await expect(page).toHaveURL(/#\/budget\/epargne$/);
  // Sans relevés importés, on planifie sur le mois type : 3 000 − 500.
  await expect(page.locator("[data-test=capacite-retenue]")).toHaveText(/2\s500\s€/);

  // Le compte courant : il garde un mois de dépenses, le reste dort.
  await page.getByRole("button", { name: /Sur le compte/ }).click();
  await page.getByRole("dialog").getByPlaceholder("0").fill("10000");
  await enregistrer(page);
  await expect(page.locator("[data-test=a-garder]")).toHaveText("500 €");
  await expect(page.locator("[data-test=a-placer]")).toHaveText(/9\s500\s€/);

  // La réserve de précaution, proposée : trois mois d'essentiel.
  await page.getByRole("button", { name: /Commencer par une réserve de précaution/ }).click();
  await expect(page.getByRole("dialog").getByLabel("Montant à réunir")).toHaveValue("1500");
  await enregistrer(page);
  const aFaire = page.locator("[data-test=a-faire]");
  await expect(aFaire).toContainText(/1\s500\s€ vers « Réserve de précaution »/);
  await expect(aFaire).toContainText(/8\s000\s€ dorment encore/);
  await expect(aFaire).toContainText(/2\s500\s€ par mois restent sans destination/);

  // Une somme chaque mois : elle passe après la réserve, déjà pleine.
  await page.getByRole("button", { name: "+ Projet" }).click();
  const feuille = page.getByRole("dialog");
  await feuille.getByPlaceholder(/précaution/).fill("Projet A");
  await feuille.getByRole("button", { name: "Chaque mois", exact: true }).click();
  await feuille.getByLabel("Chaque mois", { exact: true }).fill("200");
  await enregistrer(page);
  await expect(aFaire).toContainText(/200\s€ vers « Projet A »/);
  await expect(aFaire).toContainText(/2\s300\s€ par mois restent sans destination/);

  await page.reload();
  await attendreLApp(page);
  await expect(page.locator(".bu-projet")).toHaveCount(2);
  await expect(page.locator(".bu-projet").first()).toContainText("1. Réserve de précaution");
});

test("un projet détaillé en postes : une liste collée, un prêt déduit, la cible suit", async ({ page }) => {
  await page.goto("/#/budget/epargne");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Projet" }).click();
  const feuille = page.getByRole("dialog");
  await feuille.getByPlaceholder(/précaution/).fill("Projet A");
  await feuille.getByRole("button", { name: "Dès que possible", exact: true }).click();
  await feuille.getByLabel("Montant à réunir").fill("1000");
  await enregistrer(page);

  // Pas encore détaillé : la carte ouvre sa fiche, et la fiche mène aux postes.
  await page.locator(".bu-projet").click();
  await page.getByRole("button", { name: /Détailler en postes/ }).click();
  await expect(page).toHaveURL(/#\/budget\/epargne\/[\w-]+$/);
  await expect(page.getByRole("navigation", { name: "Vues du budget" }).getByRole("link", { name: "Épargne" })).toHaveAttribute("aria-current", "page");

  // Une liste collée : trois postes, dont une part d'un autre.
  await page.getByRole("button", { name: "Coller une liste de postes" }).click();
  await page.getByRole("dialog").locator("textarea").fill(
    ["Travaux / Sol : 40 × 60", "Équipement / Électroménager : 3000", "Marge / Imprévus : 10 % de Sol"].join("\n"),
  );
  await expect(page.locator("[data-test=apercu]")).toContainText(/3 postes compris, 5\s640\s€ au total/);
  await page.getByRole("button", { name: "Ajouter 3 postes" }).click();
  await expect(page.locator(".aj-fond")).toHaveCount(0);
  await expect(page.locator("[data-test=total]")).toHaveText(/5\s640\s€/);
  await expect(page.locator(".bu-groupe-tete")).toHaveText([/Travaux/, /Équipement/, /Marge/]);

  // Un prêt se déduit de ce qu'il faut épargner.
  await page.getByRole("button", { name: "+ Financement" }).click();
  await page.getByRole("dialog").getByPlaceholder("0").fill("2000");
  await enregistrer(page);
  await expect(page.locator("[data-test=a-epargner]")).toHaveText(/3\s640\s€/);

  // Corriger la quantité d'un poste : la part qui le suit bouge avec lui.
  await page.getByRole("button", { name: /^Sol 40/ }).click();
  await page.getByRole("dialog").getByLabel("Quantité").fill("50");
  await enregistrer(page);
  await expect(page.locator("[data-test=total]")).toHaveText(/6\s300\s€/);
  await expect(page.locator(".bu-ligne", { hasText: "Imprévus" })).toContainText(/300\s€/);

  // De retour à l'épargne, la cible du projet est ce qu'il reste à épargner.
  await page.getByRole("link", { name: "‹ Épargne" }).click();
  const carte = page.locator(".bu-projet");
  await expect(carte).toContainText(/3 postes · 6\s300\s€ au total/);
  await expect(carte).toContainText(/4\s300\s€, dès que possible/);
  await carte.click();
  await expect(page).toHaveURL(/#\/budget\/epargne\/[\w-]+$/);
});

test("sur 375 px, chaque zone du budget se touche du pouce et rien ne déborde", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.goto("/#/budget");
  await attendreLApp(page);
  await page.getByRole("button", { name: "+ Revenu" }).click();
  await page.getByPlaceholder(/Salaire/).fill("Revenu A");
  await page.getByPlaceholder("0").fill("3000");
  await enregistrer(page);
  await page.getByRole("link", { name: "Provisions" }).click();
  await page.getByRole("button", { name: "+ Échéance" }).click();
  await page.getByPlaceholder(/Eau, taxe/).fill("Provision annuelle");
  await page.getByPlaceholder("0").fill("1200");
  await page.locator("input[type=date]").fill("2027-10-15");
  await enregistrer(page);

  const verifie = async () => {
    const trop = await page.evaluate(() => {
      const touches = [...document.querySelectorAll<HTMLElement>(".co-corps button, .co-corps a, .co-corps select, .co-corps input")];
      return {
        petits: touches.filter((e) => e.getBoundingClientRect().height < 43.5 && e.getBoundingClientRect().height > 0).map((e) => e.textContent?.trim().slice(0, 30)),
        deborde: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    });
    expect(trop.petits).toEqual([]);
    expect(trop.deborde).toBe(false);
  };
  await verifie();
  await page.getByRole("link", { name: "Enveloppes" }).click();
  await verifie();
  await page.getByRole("link", { name: "Le mois" }).click();
  await verifie();
});
