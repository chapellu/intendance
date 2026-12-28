// T237 — une ligne de la liste se glisse vers la gauche et se retire.
import { expect, test } from "@playwright/test";
import { attendreLApp, ouvrirReglages } from "./parcours";

test("glisser une ligne, la retirer, la remettre, puis ne plus en garder d'avance", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await ouvrirReglages(page);
  await page.getByRole("button", { name: /^Suivre ces \d+ essentiels/ }).dispatchEvent("click");
  await expect(page.getByRole("button", { name: "Ne plus suivre" }).first()).toBeVisible();
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);

  const ligne = page.locator(".co-main").filter({ hasText: "oignon rouge" });
  await ligne.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const bouton = ligne.getByRole("button", { name: "retirer oignon rouge de la liste" });
  await expect(bouton).not.toBeInViewport();

  // Le vrai doigt, de droite à gauche.
  const b = (await ligne.boundingBox())!;
  const [x, y] = [b.x + b.width - 40, b.y + b.height / 2];
  const doigt = await page.context().newCDPSession(page);
  await doigt.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 12; i++) {
    await doigt.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x - i * 12, y }] });
    await page.waitForTimeout(16);
  }
  await doigt.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(bouton).toBeInViewport({ ratio: 0.9 });
  if (process.env["CAPTURE"]) await page.screenshot({ path: `${process.env["CAPTURE"]}/glisse.png` });

  await bouton.click();
  await expect(ligne).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect(ligne).toBeVisible();

  await bouton.click();
  await expect(ligne).toHaveCount(0);
  await page.reload();
  await attendreLApp(page);
  await page.getByRole("button", { name: /Retirés de la liste \(1\)/ }).click();
  const retire = page.getByTestId("retire");
  await expect(retire).toContainText("oignon rouge");
  if (process.env["CAPTURE"]) await page.screenshot({ path: `${process.env["CAPTURE"]}/retires.png` });
  await retire.getByRole("button", { name: "Remettre" }).click();
  await expect(ligne).toBeVisible();

  await bouton.click();
  await page.getByRole("button", { name: /Retirés de la liste \(1\)/ }).click();
  await retire.getByRole("button", { name: "Ne plus en garder d’avance" }).click();
  await expect(retire).toHaveCount(0);
  await expect(ligne).toHaveCount(0);
});
