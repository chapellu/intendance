// T216 — la boîte aux lettres vue du téléphone, la boîte simulée.
//
// Le serveur (T214) a ses propres tests ; ici, on vérifie ce que l'app en
// fait : la clé part, la liste part, les propositions se relèvent, et un doigt
// les accepte ou les refuse — une seule fois.

import { expect, test, type Route } from "@playwright/test";
import { attendreLApp } from "./parcours";

const CLE = "cle-e2e-assez-longue-pour-passer";

test("allumer Claude, relever, accepter « à la liste », refuser « pas ce midi »", async ({ page }) => {
  const aujourdhui = new Date();
  const jour = `${aujourdhui.getFullYear()}-${String(aujourdhui.getMonth() + 1).padStart(2, "0")}-${String(aujourdhui.getDate()).padStart(2, "0")}`;
  const propositions = [
    {
      id: "p-liste",
      type: "a-la-liste",
      articles: [{ nom: "papier toilette", quantite: 2 }],
      dit: "ajoute deux paquets de papier toilette",
      par: "Claude",
      creeeLe: Date.now() - 60_000,
      statut: "en-attente",
    },
    { id: "p-midi", type: "pas-ce-midi", jour, dit: "on ne mange pas là ce midi", par: "Claude", creeeLe: Date.now(), statut: "en-attente" },
  ];
  const accuses: { id: string; statut: string }[] = [];
  const listes: { lignes: { nom: string }[]; version: string }[] = [];
  const cles = new Set<string | undefined>();

  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    cles.add(req.headers()["x-intendance-cle"]);
    const url = new URL(req.url());
    if (req.method() === "GET" && url.pathname === "/api/boite/propositions") {
      const traitees = new Set(accuses.map((a) => a.id));
      return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !traitees.has(p.id)) } });
    }
    if (req.method() === "PUT" && url.pathname === "/api/boite/liste") {
      listes.push(req.postDataJSON());
      return r.fulfill({ json: { version: req.postDataJSON().version, envoyeeLe: Date.now() } });
    }
    if (req.method() === "GET" && url.pathname === "/api/boite/etat") return r.fulfill({ json: { maintenant: Date.now() } });
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(url.pathname);
    if (req.method() === "POST" && m) {
      accuses.push({ id: decodeURIComponent(m[1]!), statut: req.postDataJSON().statut });
      return r.fulfill({ json: { id: m[1], statut: req.postDataJSON().statut } });
    }
    return r.fulfill({ status: 404, json: {} });
  });

  // Un téléphone neuf : la clé se colle ici même (T227).
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await expect(page.getByText("Une seule boîte pour le foyer :")).toBeVisible();
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();

  const cartes = page.getByTestId("claude-carte");
  await expect(cartes).toHaveCount(2);
  await expect(cartes.first()).toContainText("À la liste : papier toilette");
  await expect(cartes.first()).toContainText("« ajoute deux paquets de papier toilette »");
  await expect(cartes.first()).toContainText("nouveau produit");
  await page.screenshot({ path: "/tmp/claude-cartes.png" });

  // Le cockpit le dit.
  await page.goto("/#/cockpit");
  await attendreLApp(page);
  await expect(page.locator(".co-tache", { hasText: "Claude propose : 2" })).toBeVisible();
  await page.locator(".co-tache", { hasText: "Claude propose : 2" }).click();

  await cartes.first().getByRole("button", { name: "Ajouter à la liste" }).click();
  await expect(cartes).toHaveCount(1);
  await cartes.first().getByRole("button", { name: "Non" }).click();
  await expect(cartes).toHaveCount(0);
  await expect(page.getByText("Rien en attente.")).toBeVisible();
  await expect.poll(() => accuses).toEqual([
    { id: "p-liste", statut: "acceptee" },
    { id: "p-midi", statut: "refusee" },
  ]);
  expect([...cles]).toEqual([CLE]);

  // La liste a la ligne, signée.
  await page.goto("/#/cuisine/courses");
  await attendreLApp(page);
  const ligne = page.locator("button.co-art", { hasText: "papier toilette" });
  await expect(ligne).toContainText("ajouté par Claude");
  await expect(ligne).toContainText("2 unités");

  // Et la liste envoyée la porte, au retour au premier plan.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => listes.some((l) => l.lignes.some((x) => x.nom === "papier toilette"))).toBe(true);
});

test("une clé refusée ne s'allume pas ; la bonne, collée au même endroit, si", async ({ page }) => {
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  let bonne = CLE;
  await page.route("**/api/boite/**", (r) =>
    r.request().headers()["x-intendance-cle"] === bonne
      ? r.fulfill({ json: { maintenant: Date.now(), propositions: [] } })
      : r.fulfill({ status: 401, json: {} }),
  );
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  const champ = page.getByLabel("Clé de ce téléphone");
  await expect(page.getByRole("button", { name: "Allumer Claude" })).toBeDisabled();

  await champ.fill("une-mauvaise-cle");
  await page.getByRole("button", { name: "Allumer Claude" }).click();
  await expect(page.getByText("La boîte refuse la clé de ce téléphone.")).toBeVisible();
  // Rien de perdu : on corrige ce qu'on a collé.
  await expect(champ).toHaveValue("une-mauvaise-cle");

  await champ.fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();
  await expect(page.getByTestId("claude-etat")).toContainText("Relevé à");

  // La clé change sur le serveur : l'écran la redemande, là aussi.
  bonne = "la-nouvelle-cle";
  await page.getByRole("button", { name: "Relever" }).click();
  await expect(page.getByRole("alert")).toContainText("La boîte refuse la clé de ce téléphone. Rien ne se relève.");
  await champ.fill(bonne);
  await page.getByRole("button", { name: "Enregistrer la clé" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});
