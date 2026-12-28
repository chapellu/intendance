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

test("toute la cuisine : le stock, le menu et la cuisson s'écrivent d'un doigt, et la boîte les relit", async ({ page }) => {
  const DAHL = "dahl-riz-lentilles-corail-carottes";
  const iso = (dans: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + dans);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const tete = { par: "Claude", creeeLe: Date.now(), statut: "en-attente" };
  const propositions = [
    { ...tete, id: "p-stock", type: "stock", constats: [{ nom: "œufs", quantite: 3, ingredient: "oeufs" }], dit: "il reste trois œufs" },
    {
      ...tete,
      id: "p-menu",
      type: "menu",
      repas: [
        { jour: iso(1), repas: "diner", geste: "poser", recette: DAHL, plat: "Dahl", parts: 4 },
        { jour: iso(2), repas: "diner", geste: "dehors" },
      ],
      dit: "demain soir le dahl, et après-demain on sort",
    },
    { ...tete, id: "p-cuit", type: "cuisson", plat: "dahl", recette: DAHL, jour: iso(0), repas: "diner", parts: 2, reste: "frigo", dit: "on a fait le dahl ce soir, le reste est au frigo" },
    { ...tete, id: "p-raclette", type: "cuisson", plat: "raclette", jour: iso(0), repas: "dejeuner", dit: "raclette à midi" },
  ];
  type Cuisine = {
    stock: { id: string; reste: string; ou: string }[];
    prets: { nom: string; ou: string }[];
    menu: { jour: string; repas: string; etat: string; recette?: string; parts?: number }[];
    plats: unknown[];
  };
  const cuisines: Cuisine[] = [];
  const accuses: string[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (chemin === "/api/boite/cuisine") {
      cuisines.push(req.postDataJSON());
      return r.fulfill({ json: { ok: true } });
    }
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(chemin);
    if (m) {
      accuses.push(m[1]!);
      return r.fulfill({ json: {} });
    }
    return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !accuses.includes(p.id)) } });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();

  const carte = (titre: string) => page.getByTestId("claude-carte").filter({ hasText: titre });
  await expect(page.getByTestId("claude-carte")).toHaveCount(4);
  await page.screenshot({ path: "/tmp/claude-cuisine.png" });
  await carte("Cuisiné : Dahl").screenshot({ path: "/tmp/claude-cuisson.png" });

  await expect(carte("Il reste")).toContainText("→ 3 œufs");
  await carte("Il reste").getByRole("button", { name: "Corriger le stock" }).click();
  await expect(carte("Il reste")).toHaveCount(0);

  await expect(carte("Au menu")).toContainText("demain soir : Dahl");
  await expect(carte("Au menu")).toContainText("personne à la maison");
  await carte("Au menu").getByRole("button", { name: "Mettre au menu" }).click();
  await expect(carte("Au menu")).toHaveCount(0);

  // Le reste dit part au frigo ; un autre choix reste sous le doigt.
  const cuit = carte("Cuisiné : Dahl");
  await expect(cuit.getByRole("radio", { name: "Frigo" })).toBeChecked();
  await expect(cuit).toContainText(/Le reste : .+ au frigo/);
  await cuit.getByRole("button", { name: "Noter la cuisson" }).click();
  await expect(cuit).toHaveCount(0);

  // Hors catalogue : la carte demande ce qui a servi ; sans rien toucher, le
  // repas se note quand même, sans rien débiter.
  await expect(carte("raclette")).toContainText("Qu’est-ce qui a servi ?");
  await expect(carte("raclette")).toContainText("Rien ne sortira du stock");
  await carte("raclette").getByRole("button", { name: "Noter le repas" }).click();
  await expect(page.getByText("Rien en attente.")).toBeVisible();

  // La boîte relit ce que les doigts viennent d'écrire.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect
    .poll(() => {
      const c = cuisines.at(-1);
      return c && {
        oeufs: c.stock.find((x) => x.id === "oeufs"),
        soirs: [0, 1, 2].map((n) => c.menu.find((x) => x.jour === iso(n) && x.repas === "diner")?.etat),
        dahl: c.prets.find((x) => /dahl/i.test(x.nom))?.ou,
      };
    })
    .toMatchObject({ oeufs: { reste: "3 œufs", ou: "au frigo" }, soirs: ["cuisine", "a-cuisiner", "dehors"], dahl: "au frigo" });
});

test("un repas hors catalogue se note en touchant ce qui a servi, et se défait", async ({ page }) => {
  const tete = { par: "Claude", creeeLe: Date.now(), statut: "en-attente" };
  const jour = new Date();
  const iso = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
  const propositions = [
    { ...tete, id: "p-libre", type: "cuisson", plat: "ratatouille au thon", jour: iso, repas: "diner", dit: "on a fait une ratatouille au thon" },
  ];
  type Cuisine = { stock: { id: string; reste: string }[]; menu: { jour: string; repas: string; etat: string }[] };
  const cuisines: Cuisine[] = [];
  const accuses: string[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (chemin === "/api/boite/cuisine") {
      cuisines.push(req.postDataJSON());
      return r.fulfill({ json: { ok: true } });
    }
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(chemin);
    if (m) {
      accuses.push(m[1]!);
      return r.fulfill({ json: {} });
    }
    return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !accuses.includes(p.id)) } });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();

  const carte = page.getByTestId("claude-carte");
  await expect(carte).toContainText("Qu’est-ce qui a servi ?");
  await expect(carte).not.toContainText("rien ne sort du stock");
  // Proposées d'après les mots du plat, jamais cochées d'office.
  const ratatouille = carte.getByRole("button", { name: "ratatouille en boîte" });
  const thon = carte.getByRole("button", { name: "thon en boîte" });
  await expect(ratatouille).toHaveAttribute("aria-pressed", "false");
  await expect(thon).toHaveAttribute("aria-pressed", "false");
  await expect(carte).toContainText("Rien ne sortira du stock");

  const avant = () => cuisines.at(-1)?.stock;
  await expect.poll(avant).toBeTruthy();
  const reste = (id: string) => avant()!.find((x) => x.id === id)?.reste;
  const [r0, t0] = [reste("ratatouille-boite"), reste("thon-boite")];

  await ratatouille.click();
  await thon.click();
  await carte.getByRole("button", { name: "Noter le repas" }).click();
  await expect(page.getByTestId("claude-carte")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("1 ratatouille en boîte, 1 thon en boîte");

  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => [reste("ratatouille-boite"), reste("thon-boite")]).not.toEqual([r0, t0]);

  // Le dîner du jour passe pour fait (dans un autre onglet : celui-ci garde son « Annuler »).
  const ailleurs = await page.context().newPage();
  await ailleurs.goto("/#/cuisine/ce-soir");
  await expect(ailleurs.getByText("Le dîner de ce soir est fait.")).toBeVisible();

  // Se défait comme « On mange ça » : le stock revient, le dîner redevient libre.
  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await ailleurs.reload();
  await expect(ailleurs.getByText("Le dîner de ce soir est fait.")).toHaveCount(0);
  await ailleurs.close();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => [reste("ratatouille-boite"), reste("thon-boite")]).toEqual([r0, t0]);
});

test("un repas hors catalogue dit avec ses denrées arrive coché, et celle qui manque est dite", async ({ page }) => {
  const tete = { par: "Claude", creeeLe: Date.now(), statut: "en-attente" };
  const jour = new Date();
  const iso = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
  const propositions = [
    { ...tete, id: "p-libre", type: "cuisson", plat: "ratatouille au thon", avec: ["thon en boîte", "caviar"], jour: iso, repas: "diner", dit: "on a fait une ratatouille au thon" },
  ];
  type Cuisine = { stock: { id: string; reste: string }[]; menu: { jour: string; repas: string; etat: string }[] };
  const cuisines: Cuisine[] = [];
  const accuses: string[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (chemin === "/api/boite/cuisine") {
      cuisines.push(req.postDataJSON());
      return r.fulfill({ json: { ok: true } });
    }
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(chemin);
    if (m) {
      accuses.push(m[1]!);
      return r.fulfill({ json: {} });
    }
    return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !accuses.includes(p.id)) } });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();

  const carte = page.getByTestId("claude-carte");
  await expect(carte).toContainText("Qu’est-ce qui a servi ?");
  await expect(carte).not.toContainText("rien ne sort du stock");
  // Dites par le foyer : cochées d'office ; l'inconnue est dite, sans rien sortir.
  const thon = carte.getByRole("button", { name: "thon en boîte" });
  await expect(thon).toHaveAttribute("aria-pressed", "true");
  await expect(carte).toContainText("Pas au stock : caviar.");
  await expect(carte.getByRole("button", { name: "ratatouille en boîte" })).toHaveCount(0);
  await expect(carte).toContainText("thon en boîte sortent du stock");

  const avant = () => cuisines.at(-1)?.stock;
  await expect.poll(avant).toBeTruthy();
  const thons = () => avant()!.filter((x) => x.id === "thon-boite").map((x) => x.reste);
  const t0 = thons();

  // Un doigt pour décocher.
  await thon.click();
  await expect(thon).toHaveAttribute("aria-pressed", "false");
  await expect(carte).toContainText("Rien ne sortira du stock");
  await thon.click();
  await carte.getByRole("button", { name: "Noter le repas" }).click();
  await expect(page.getByTestId("claude-carte")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText("1 thon en boîte");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(thons).not.toEqual(t0);
});

test("riz, deux œufs et une boîte de thon : les bonnes quantités sortent, et l'annulation les remet", async ({ page }) => {
  const tete = { par: "Claude", creeeLe: Date.now(), statut: "en-attente" };
  const jour = new Date();
  const iso = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, "0")}-${String(jour.getDate()).padStart(2, "0")}`;
  const propositions = [
    { ...tete, id: "p-achats", type: "achats", articles: [{ nom: "œufs", quantite: 6, ingredient: "oeufs" }] },
    {
      ...tete, id: "p-libre", type: "cuisson", plat: "riz aux œufs et au thon", jour: iso, repas: "diner",
      avec: [{ nom: "riz" }, { nom: "œufs", quantite: 2 }, { nom: "thon", quantite: 1, unite: "boîte" }, { nom: "pomme" }],
      dit: "ce soir on a mangé du riz avec deux œufs, une boîte de thon et une pomme",
    },
  ];
  type Cuisine = { stock: { id: string; reste: string }[] };
  const cuisines: Cuisine[] = [];
  const accuses: string[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (chemin === "/api/boite/cuisine") {
      cuisines.push(req.postDataJSON());
      return r.fulfill({ json: { ok: true } });
    }
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(chemin);
    if (m) {
      accuses.push(m[1]!);
      return r.fulfill({ json: {} });
    }
    return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !accuses.includes(p.id)) } });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();
  await page.getByRole("button", { name: "Noter au stock" }).click();

  // La carte dit la quantité retenue ; tout ce qui a été reconnu est coché.
  const carte = page.getByTestId("claude-carte");
  await expect(carte).toHaveCount(1);
  for (const nom of ["riz", "œufs × 2", "thon en boîte × 1"])
    await expect(carte.getByRole("button", { name: nom, exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(carte).toContainText("œufs × 2, riz, thon en boîte × 1 sortent du stock");
  await expect(carte).toContainText("Pas au stock : pomme.");
  await expect(carte.getByRole("button", { name: /pomme de terre/ })).toHaveCount(0);

  const stock = () => cuisines.at(-1)?.stock ?? [];
  const reste = (id: string) => stock().filter((x) => x.id === id).map((x) => x.reste);
  // L'app n'envoie qu'une fois par minute, sauf au retour au premier plan : on y
  // revient jusqu'à ce que l'écriture soit partie.
  const oeufsRelus = async () => {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    return reste("oeufs");
  };
  await expect.poll(oeufsRelus).toEqual(["6 œufs"]);
  const avant = stock();
  const [riz, thons] = [reste("riz"), reste("thon-boite")];
  expect(thons).toEqual(["1 boîte", "1 boîte"]);

  // Décocher puis recocher garde la quantité.
  const oeufs = carte.getByRole("button", { name: "œufs × 2" });
  await oeufs.click();
  await expect(carte).toContainText("riz, thon en boîte × 1 sortent du stock");
  await oeufs.click();
  await carte.getByRole("button", { name: "Noter le repas" }).click();
  await expect(page.getByTestId("claude-carte")).toHaveCount(0);
  await expect(page.getByRole("status")).toContainText(/œufs × 2, .*riz, thon en boîte × 1/);

  await expect.poll(oeufsRelus).toEqual(["4 œufs"]);
  expect(reste("thon-boite")).toEqual(["1 boîte"]);
  expect(reste("riz")).not.toEqual(riz);

  await page.getByRole("status").getByRole("button", { name: "Annuler" }).click();
  await expect.poll(oeufsRelus).toEqual(["6 œufs"]);
  expect(stock()).toEqual(avant);
});

test("un envoi raté repart la minute d'après, sans qu'on touche à rien", async ({ page }) => {
  let essais = 0;
  await page.clock.install();
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    if (!new URL(r.request().url()).pathname.endsWith("/cuisine")) return r.fulfill({ json: { maintenant: Date.now(), propositions: [] } });
    essais += 1;
    if (essais > 1) return r.fulfill({ json: { ok: true } });
    await new Promise((ok) => setTimeout(ok, 400));
    return r.fulfill({ status: 503, json: {} });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();
  await expect(page.getByTestId("claude-etat")).toBeVisible();
  await page.clock.runFor(5_000);
  await expect.poll(() => essais).toBe(1);
  // Par pas : la minute court à partir de la RÉPONSE, pas de l'envoi. Un seul
  // saut de 61 s la dépassait quand la page n'avait pas encore lu le 503.
  await expect
    .poll(async () => {
      await page.clock.runFor(20_000);
      return essais;
    }, { timeout: 15_000 })
    .toBe(2);
  // Passé : il ne repart plus.
  await page.clock.runFor(130_000);
  expect(essais).toBe(2);
});

test("« plus de » et « pas ce midi » font le vrai geste, d'un doigt ; l'absent et l'inconnu se disent", async ({ page }) => {
  const d = new Date();
  const jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const tete = { par: "Claude", creeeLe: Date.now(), statut: "en-attente" };
  const propositions = [
    {
      ...tete,
      id: "p-plus",
      type: "plus-de",
      ingredients: [{ nom: "riz", ingredient: "riz" }, { nom: "lait", ingredient: "lait" }, { nom: "truc" }],
      dit: "il n'y a plus de riz, de lait ni de truc",
    },
    { ...tete, id: "p-midi", type: "pas-ce-midi", jour, dit: "on n'a pas mangé ici ce midi" },
  ];
  const accuses: string[] = [];
  const cuisines: { stock: { id: string }[] }[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", async (r: Route) => {
    const req = r.request();
    const chemin = new URL(req.url()).pathname;
    if (chemin === "/api/boite/cuisine") {
      cuisines.push(req.postDataJSON());
      return r.fulfill({ json: { ok: true } });
    }
    const m = /^\/api\/boite\/propositions\/(.+)$/.exec(chemin);
    if (m) {
      accuses.push(m[1]!);
      return r.fulfill({ json: {} });
    }
    return r.fulfill({ json: { maintenant: Date.now(), propositions: propositions.filter((p) => !accuses.includes(p.id)) } });
  });
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();

  const carte = (titre: string) => page.getByTestId("claude-carte").filter({ hasText: titre });
  const plus = carte("Plus de riz");
  await expect(plus).toContainText("L’app ne connaît pas : truc");
  await expect(plus).toContainText("Déjà absent du stock : lait");
  await plus.getByRole("button", { name: "Plus au stock" }).click();
  await expect(plus).toHaveCount(0);

  const midi = carte("Pas de déjeuner à la maison");
  await expect(midi).toContainText("aujourd’hui");
  await expect(midi).not.toContainText("À dire dans l’app");
  await midi.getByRole("button", { name: "Pas ce midi" }).click();
  await expect(page.getByText("Rien en attente.")).toBeVisible();
  expect(accuses).toEqual(["p-plus", "p-midi"]);

  // Le stock le reflète, sans recharger.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => cuisines.at(-1)?.stock.some((x) => x.id === "riz")).toBe(false);
});

test("deux restes au congélateur : le repas garde celui qui a été nommé, jusqu'au rappel de le sortir", async ({ page }) => {
  const iso = (dans: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + dans);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  let propositions: object[] = [];
  await page.route("**/prive/references.json", (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("**/api/boite/**", (r: Route) =>
    r.fulfill({ json: r.request().method() === "GET" ? { maintenant: Date.now(), propositions } : { ok: true } }),
  );
  await page.goto("/#/cuisine/claude");
  await attendreLApp(page);
  // Les lasagnes d'abord au dépôt, le dahl ensuite : c'est le dahl qu'on nomme.
  const dahl = await page.evaluate(
    (born) =>
      new Promise<number>((ok, ko) => {
        const r = indexedDB.open("intendance");
        r.onsuccess = () => {
          const t = r.result.transaction("stock", "readwrite");
          const lot = (type: string) => ({
            type, kind: "reste-plat", qty: null, unite: null, band: "3-repas",
            espace: "congelo", location: "congelo", born, origine: null, maj: Date.now(),
          });
          t.objectStore("stock").add(lot("lasagnes"));
          const q = t.objectStore("stock").add(lot("dahl"));
          t.oncomplete = () => {
            r.result.close();
            ok(q.result as number);
          };
          t.onerror = () => ko(t.error);
        };
        r.onerror = () => ko(r.error);
      }),
    iso(-3),
  );
  propositions = [
    {
      id: "p-pret", type: "menu", par: "Claude", creeeLe: Date.now(), statut: "en-attente", dit: "demain soir on sort le dahl du congélo",
      repas: [{ jour: iso(1), repas: "diner", geste: "poser", pret: `lot-${dahl}` }],
    },
  ];
  await page.reload();
  await attendreLApp(page);
  await page.getByLabel("Clé de ce téléphone").fill(CLE);
  await page.getByRole("button", { name: "Allumer Claude" }).click();
  const carte = page.getByTestId("claude-carte").filter({ hasText: "Au menu" });
  await expect(carte).toContainText("la boîte du congélo");
  await carte.getByRole("button", { name: "Mettre au menu" }).click();
  await expect(carte).toHaveCount(0);

  await page.goto("/");
  await page.reload();
  await attendreLApp(page);
  const geste = page.locator(".co-tache").filter({ hasText: /Sortir .* du congélo/ });
  await expect(geste).toHaveCount(1, { timeout: 30_000 });
  await expect(geste).toContainText(/dahl/i);
  await page.goto("/#/cuisine/poses");
  await expect(page.locator(".co-lot").filter({ hasText: /Reste réchauffé : .*dahl/i })).toHaveCount(1);
});
