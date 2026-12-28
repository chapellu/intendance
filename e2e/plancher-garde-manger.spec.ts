// LE PARCOURS QUI PROUVE LA PROMESSE DE T41 : la liste vit sans plan.
//
// « Ce qui est sous son plancher EST la liste Carrefour. » Aucun test unitaire
// ne peut dire ça : il faudrait traverser l'inventaire, Dexie, la requête vive,
// le rejeu du placard et l'écran des courses — c'est-à-dire exactement les
// coutures qu'un test unitaire ne traverse pas. `courses.vue.test.ts` vérifie
// que la vue sait fabriquer la ligne ; ici on vérifie qu'un DOIGT la fabrique.
//
// LA SEMAINE RESTE VIDE, ET C'EST LE POINT. Aucun plat n'est posé, donc la liste
// n'a aucune raison d'exister — sauf le placard. Et la denrée choisie
// (`tomates-sechees`, `usage: apero`) est citée par zéro des recettes : il
// n'existe littéralement aucun chemin par lequel la semaine puisse la faire
// apparaître. Si elle est dans la liste, c'est le plancher, et rien d'autre.
// (Jusqu'à T196 c'étaient les graines de courge ; les crackers du blog en
// mettent, et le bocal de tomates séchées à l'huile a pris le relais. Les
// tomates séchées « nature » des crackers sont un autre produit, d'où le nom
// exact ci-dessous.)
const APERO = /^tomates séchées(?! nature)/;

import { expect, test } from "@playwright/test";
import { attendreLApp, ouvrirReglages } from "./parcours";

/** La ligne d'un plancher posé, désignée par le seul bouton qui n'existe que
 *  là. Le NOM ne suffirait pas : la même denrée paraît aussi dans le relevé de
 *  sa zone, quelques centimètres plus bas. */
const posee = (page: import("@playwright/test").Page, nom: string | RegExp) =>
  page
    .locator(".co-lot")
    .filter({ hasText: nom })
    .filter({ has: page.getByRole("button", { name: "Ne plus suivre" }) });

test("un plancher posé au placard part tout seul dans les courses", async ({ page }) => {
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  // On part d'une liste que la semaine ne remplit pas : seul le fruit de la
  // semaine y est (T144), sans plancher.
  await expect(page.locator(".co-art").filter({ hasText: "pour la semaine" }).first()).toBeVisible();
  await expect(page.locator(".co-art").filter({ hasNotText: "pour la semaine" })).toHaveCount(0);

  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await ouvrirReglages(page);

  // La section existe et ne propose rien d'elle-même — T39 : ici l'app ne
  // devine aucune habitude, contrairement au congélateur.
  await expect(page.getByText("À toujours avoir au placard")).toBeVisible();
  await expect(page.getByRole("button", { name: "Ne plus suivre" })).toHaveCount(0);

  // LE BOUTON SE DÉSIGNE PAR SON RANGEMENT DEPUIS T89 : le congélateur a gagné
  // le même « En ajouter » quelques centimètres plus haut, et un nom partagé par
  // deux boutons ne désigne plus rien.
  await page
    .getByRole("button", { name: "en ajouter un au placard" })
    .dispatchEvent("click");

  // T46 REFUSAIT L'OIGNON ; DEPUIS LE 2026-10-18 IL SE GARDE DES SEMAINES et
  // porte son bouton, comme les lentilles corail du fond de roulement, qu'aucun
  // relevé n'avait jamais vues.
  await expect(
    page.locator(".co-lot").filter({ hasText: /^oignon(?! rouge)/ }).getByRole("button", { name: /En garder/ }),
  ).toBeVisible();
  await expect(
    page.locator(".co-lot").filter({ hasText: "lentilles corail" }).getByRole("button", { name: /En garder/ }),
  ).toBeVisible();
  await expect(page.getByText(/Pas de plancher sur/)).toHaveCount(0);

  const candidat = page.locator(".co-lot").filter({ hasText: APERO });
  await candidat.getByRole("button", { name: "En garder 1" }).dispatchEvent("click");
  await expect(page.getByRole("dialog").getByRole("status")).toContainText("suivi");
  await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).click();

  // ON ATTEND UN PROGRÈS EXPLICITE, jamais la disparition d'un texte : la ligne
  // change de section sous nous à chaque écriture, et `not.toHaveText` passerait
  // aussi si l'écran s'était simplement vidé.
  await expect(posee(page, APERO)).toBeVisible();

  // Un plancher à 1 sur un bocal qu'on a déjà est TENU : rien à acheter. C'est
  // la moitié de la promesse — un plancher est un seuil, il ne réclame pas tant
  // qu'on est au-dessus.
  await expect(posee(page, APERO)).toContainText("ok");

  // On monte le niveau d'un cran : le placard passe sous son plancher.
  await posee(page, APERO).getByRole("button", { name: "+" }).dispatchEvent("click");
  await expect(posee(page, APERO)).toContainText("1 / 2");

  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  // LA LIGNE EST LÀ, DANS SON RAYON, ET ELLE DIT POURQUOI. Aucun plat ne la
  // réclame — « 0 plat » aurait été exact et incompréhensible, donc la phrase
  // parle du placard.
  const article = page.locator(".co-art").filter({ hasText: APERO });
  await expect(article).toBeVisible();
  await expect(article).toContainText("il en reste 1 sur 2");
  await expect(article).toContainText("pour l’apéro");
  await expect(article).toContainText("1 unité");

  // ET ÇA SURVIT AU RECHARGEMENT. Le plancher est une décision, donc il est en
  // base ; la ligne, elle, est recalculée — c'est la règle de tête de
  // `db/schema.ts`, et c'est ce qui distingue une liste d'une farce.
  await page.reload();
  await attendreLApp(page);
  await expect(page.locator(".co-art").filter({ hasText: APERO })).toBeVisible();
});

// T158 — LE FOND EN UN GESTE. Le 24/10, le téléphone du foyer n'avait aucun
// plancher : trente-huit « En garder 1 » suivis de leurs « + », personne ne
// les fait. Un doigt pose tout le fond, chaque denrée à son minimum.
test("le fond de roulement se prend d'un doigt", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await ouvrirReglages(page);

  await page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ }).dispatchEvent("click");

  await expect(posee(page, "tomates pel")).toContainText("/ 3");
  await expect(posee(page, "beurre")).toContainText("/ 2");
  await expect(page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ })).toHaveCount(0);

  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  await expect(page.locator(".co-art").filter({ hasText: /lentilles corail/i }).first()).toBeVisible();
});

// T238 — la liste s'ouvrait sous tout ce qui est déjà suivi, hors de vue.
test("« En ajouter » s'ouvre sous les yeux, même avec tous les essentiels suivis", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await ouvrirReglages(page);
  await page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ }).dispatchEvent("click");
  await expect(posee(page, "beurre")).toContainText("/ 2");
  await page.getByRole("button", { name: "en ajouter un au placard" }).click();
  const feuille = page.getByRole("dialog", { name: "À garder au placard" });
  await feuille.getByLabel("chercher quoi suivre").fill("tomates sechees");
  const choix = feuille.locator(".co-lot").filter({ hasText: APERO });
  if (process.env["CAPTURE"]) await page.screenshot({ path: `${process.env["CAPTURE"]}/ajouter.png` });
  await expect(choix.getByRole("button", { name: "En garder 1" })).toBeInViewport();
  await choix.getByRole("button", { name: "En garder 1" }).click();
  await expect(feuille.getByRole("status")).toContainText("suivi");
  await feuille.getByRole("button", { name: "Fermer" }).click();
  await expect(posee(page, APERO)).toContainText("/ 1");
});

// T233 — CE QUE L'APP N'A JAMAIS COMPTÉ EST UNE QUESTION, PAS UN ACHAT.
test("à vérifier : « J'en ai » retire la ligne, « Il en faut » la met à acheter", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await ouvrirReglages(page);
  await page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ }).dispatchEvent("click");
  await expect(posee(page, "beurre")).toContainText("/ 2");
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  const question = (nom: string) => page.getByTestId("a-verifier").filter({ hasText: nom });
  await expect(question("miso blanc")).toContainText("jamais compté");
  await question("miso blanc").scrollIntoViewIfNeeded();

  await question("miso blanc").getByRole("button", { name: "J’en ai" }).click();
  await expect(page.locator("button.co-art", { hasText: "miso blanc" })).toHaveCount(0);

  await question("cèpes").getByRole("button", { name: "Il en faut" }).click();
  await expect(question("cèpes")).toHaveCount(0);
  await expect(page.locator("button.co-art", { hasText: "cèpes" })).toContainText("il n’y en a plus");

  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(question("cèpes")).toBeVisible();
});
