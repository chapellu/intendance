// LE PARCOURS QUI PROUVE LA PROMESSE DE T25–T32 : le stock descend.
//
// Tout le reste de cette livraison — le journal, les deux modes de décrément,
// les classes, la confiance — n'existe que pour rendre cette phrase vraie.
// Aucun test unitaire ne peut la dire : il faudrait traverser le routeur, la
// fiche recette, Dexie, la requête vive et deux écrans, c'est-à-dire exactement
// ce qu'un test unitaire ne traverse pas.
//
// LE PARCOURS EST CELUI D'UN DOIGT, jamais une écriture semée en base. Semer un
// événement cuisiné gagnerait quinze secondes et prouverait que `rejouer()`
// fonctionne — ce que `model/journal.test.ts` dit déjà. Ce qu'on veut savoir
// ici, c'est que TERMINER UNE RECETTE journalise, ce qui est une tout autre
// affirmation.

import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { attendreLApp, creneauPose, ouvrirRangement, passerLaMiseEnPlace, poserUnPlat, ouvrirReglages } from "./parcours";

/** Les zones du garde-manger, par leur nom à l'écran — dans l'ordre du relevé. */
const ZONES: string[] = (
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as any
).gardeManger.zones.map((z: any) => z.label);

/**
 * Ce que disent les lignes de TOUTES les zones — « vu », « estimé »… T141 :
 * l'écran ne montre plus qu'un rangement à la fois, touché sur le plan ; on
 * fait donc le tour de la cuisine, comme on le ferait du doigt.
 */
async function confiances(page: Page): Promise<string[]> {
  const dits: string[] = [];
  for (const nom of ZONES) {
    const panneau = await ouvrirRangement(page, nom);
    // Une ligne par denrée : « à vérifier » quand le chiffre n'est que déduit,
    // rien quand il a été vu (T163).
    for (const l of await panneau.locator(".co-lot").all())
      dits.push(((await l.locator(".src").allInnerTexts()).join(" ")).trim() || "vu");
  }
  return dits;
}
const depense = (dits: string[]): boolean => dits.some((d) => /estimé|à vérifier/i.test(d));

/**
 * Les plats qui consomment vraiment quelque chose du garde-manger.
 *
 * DÉRIVÉ DU CORPUS, JAMAIS ÉNUMÉRÉ À LA MAIN. Une liste de titres recopiée ici
 * vieillirait à côté du catalogue et personne ne le verrait ; ce calcul, lui,
 * suit la recette qu'on ajoutera demain. C'est le même parti que
 * `mise-a-jour.spec.ts`, seul autre parcours à lire un fichier du dépôt.
 *
 * Le `placard` des rayons est exclu : le sel et l'huile sont une appartenance —
 * « on en a toujours » — et ils ne portent aucune confiance à dépenser.
 */
function platsQuiTouchentLePlacard(): Set<string> {
  const c = JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as any;
  const alias = (id: string): string => c.rayons.aliases[id] ?? id;
  const gm = new Set<string>(c.gardeManger.denrees.map((d: any) => alias(d.ingredient)));
  const toujours = new Set<string>(c.rayons.placard);
  return new Set(
    c.plats
      .filter((p: any) =>
        p.ingredients.some(
          (i: any) => !i.base && gm.has(alias(i.id)) && !toujours.has(alias(i.id)),
        ),
      )
      .map((p: any) => p.titre),
  );
}

test("terminer une recette journalise, et la confiance du placard se dépense", async ({ page }) => {
  // LE PLUS LONG PARCOURS DE LA SUITE, et il l'est pour une raison : il traverse
  // quatre écrans et autant d'étapes de recette qu'en porte le plat tiré.
  //
  // UN BUDGET EXPLICITE, PAS `test.slow()`. Les deux échecs CI de ce parcours
  // ont buté très exactement sur 90 s — c'est-à-dire sur le plafond que
  // `test.slow()` accorde (trois fois 30 s). Un test qui meurt pile sur son
  // budget dit d'abord qu'il est à l'étroit, avant de dire qu'il est cassé.
  // Le runner ARM du CI met environ deux minutes pour huit parcours là où
  // cette machine en met trente secondes ; le budget est donc posé pour lui,
  // pas pour ici.
  test.setTimeout(180_000);

  // ON DEMANDE UN PLAT QUI TOUCHE LE PLACARD, au lieu de l'espérer. La seconde
  // moitié de ce parcours — « la confiance du placard se dépense » — n'a
  // simplement pas de sens sur un plat qui n'y prend rien, et 24 des 86 plats du
  // corpus sont dans ce cas. Ça passait par un effet de bord du classement, que
  // T60 a supprimé : l'ancien bonus placard remontait les plats à oignon, donc
  // « le premier de la main » touchait presque toujours le garde-manger.
  const auPlacard = platsQuiTouchentLePlacard();
  const titre = await poserUnPlat(page, (t) => auPlacard.has(t));

  // Le créneau se lit sur le slot posé — voir `creneauPose`, qui dit pourquoi
  // là et pas ailleurs. Partagé avec `sans-recette` depuis T91.
  const { jour, repas } = await creneauPose(page, titre);

  // L'INVENTAIRE AVANT, ET CE QU'ON Y MESURE.
  //
  // Pas le nombre de lots : tous les plats n'`emit` pas — l'omelette du
  // potager s'en explique dans son propre fichier (« 4 portions pour un foyer
  // qui en pèse 2,75 ») — donc un parcours qui compte des lots dépend du plat
  // que « Poser » a tiré, et se met à rougir sans qu'aucun code ait changé.
  //
  // Ce qu'on mesure, c'est l'asymétrie de T30 : cuisiner n'est pas observer,
  // donc ça DÉPENSE la confiance. Journal vide, tout le garde-manger date du
  // relevé et se lit « vu » ; après une cuisson, ce que le plat a touché ne se
  // lit plus « vu ». ⚠ Cette phrase disait « QUEL QUE SOIT LE PLAT » et c'était
  // faux — voir le filtre passé à `poserUnPlat` plus haut.
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  const avant = await confiances(page);
  expect(avant.length).toBeGreaterThan(0);
  expect(depense(avant)).toBe(false);

  // LA FICHE DU CRÉNEAU S'OUVRE SUR SA MISE EN PLACE — T112 —, et on la passe
  // comme un doigt la passe. Tous les plats du corpus ont des étapes depuis
  // T76, donc « C'est parti » est toujours là.
  await page.goto(`/#/cuisine/cuisiner/${jour}/${repas}`);
  await passerLaMiseEnPlace(page);
  await expect(page.getByRole("button", { name: /C’est fait|Terminer/ })).toBeVisible({
    timeout: 30_000,
  });

  // Avancer jusqu'à la dernière étape, puis terminer.
  //
  // ON ATTEND QUE L'ÉTAPE AIT BOUGÉ AVANT DE RECLIQUER, et c'est le CI qui l'a
  // appris à ce parcours, deux fois.
  //
  // Un clic ici n'est pas synchrone : il écrit dans Dexie, la requête vive
  // repart, React re-rend, et le bouton se détache le temps du re-rendu.
  // Enchaîner les clics sans attendre marche sur une machine rapide — chaque
  // clic a le temps de se poser — et se met à empiler les clics sur un runner
  // lent. Ni `click()` (qui réessaie sur un élément détaché) ni
  // `dispatchEvent()` (qui ne réessaie pas) ne règlent ça : le problème n'est
  // pas COMMENT on clique, c'est qu'on clique trop tôt.
  //
  // L'indicateur « Étape N sur M » est le témoin fiable : tant qu'il n'a pas
  // changé, le clic précédent n'est pas arrivé au bout. C'est aussi ce qui
  // rendra un vrai blocage lisible — le test dira quelle étape n'avance pas,
  // au lieu de « bouton introuvable ».
  //
  // ET AUCUN CLIC N'EST RETENTÉ — pas seulement le dernier.
  //
  // C'est la chronologie de la troisième trace CI qui l'a montré : la boucle
  // avait parcouru toutes les étapes correctement avant de se bloquer sur
  // « Terminer ». Le seul scénario compatible est qu'un `click()` INTERMÉDIAIRE
  // soit parti deux fois — Playwright réessaie quand l'élément se détache sous
  // lui, ce que chaque re-rendu provoque — la seconde frappe tombant sur le
  // « Terminer » que la première venait de faire apparaître. L'app terminait
  // donc la recette pendant que le test se croyait au milieu.
  //
  // `dispatchEvent` envoie l'événement UNE fois, sans boucle de réessai. Un
  // clic, une étape, et l'attente ci-dessous vérifie que l'étape a bougé —
  // ce que `not.toHaveText` seul ne suffisait pas à garantir, puisqu'il passe
  // aussi quand l'élément a disparu.
  const etape = page.locator(".co-kicker.accent");
  for (let i = 0; i < 40; i += 1) {
    const suiv = page.getByRole("button", { name: /C’est fait|Terminer/ });
    await expect(suiv).toBeVisible();

    if ((await suiv.innerText()).includes("Terminer")) {
      await suiv.dispatchEvent("click");
      break;
    }

    const avant = await etape.innerText();
    await suiv.dispatchEvent("click");
    // « L'étape porte un texte, ET ce texte a changé » — deux affirmations, et
    // il faut les deux : la seconde seule est satisfaite par un écran vide.
    await expect(etape).toBeVisible({ timeout: 15_000 });
    await expect(etape).not.toHaveText(avant, { timeout: 15_000 });
  }

  // LA SORTIE S'OUVRE, ET C'EST ELLE QUI JOURNALISE — T99. « Terminer » ne
  // décompte plus rien tout seul : il montre ce qu'il reste à ranger et pose la
  // question. Le parcours passe donc par un écran de plus, et c'est très
  // exactement le ticket — jusqu'ici, la fiche se fermait sans un mot et rien à
  // l'écran ne distinguait une cuisson journalisée d'une cuisson refusée.
  const ranger = page.getByRole("button", { name: /C’est rangé comme ça|C’est fait/ });
  await expect(ranger).toBeVisible({ timeout: 15_000 });

  // LA PHRASE QUI DIT CE QUE LE BOUTON FAIT. Elle est la moitié de la demande
  // du 24/09 — « valider la réalisation, déduire les ingrédients, enlever la
  // recette de la liste » —, et ces trois effets partaient jusque-là en
  // silence. Vraie quel que soit le plat tiré, y compris ceux qui ne laissent
  // rien à ranger.
  await expect(page.getByText("quitte la liste des prévus")).toBeVisible();

  // ON ATTEND QUE LA FICHE SE FERME D'ELLE-MÊME. Répondre journalise, PUIS
  // sort — et la sortie est un `history.back()` asynchrone. Naviguer sans
  // attendre le ferait revenir en arrière par-dessus notre propre `goto`, ce qui
  // est exactement ce qui a fait échouer la première version de ce parcours.
  await ranger.dispatchEvent("click");
  await expect(page).not.toHaveURL(/cuisine\/cuisiner/, { timeout: 15_000 });

  // ET LE PLAT QUITTE « POSÉS » LE SOIR MÊME — T100. `db/report.ts` ne
  // l'effaçait qu'une fois son jour sorti de la fenêtre par le bas ; la liste
  // gardait donc jusqu'au lendemain une ligne qu'on venait de cuisiner, à côté
  // de celles qu'on n'a pas touchées.
  await page.goto("/#/cuisine/poses");
  await attendreLApp(page);
  await expect(page.locator(".co-lot").filter({ hasText: titre })).toHaveCount(0);
  await expect(page.getByText(/sorti de la liste/)).toBeVisible({ timeout: 15_000 });

  // L'INVENTAIRE APRÈS. Au moins une denrée a cessé d'être « vue » : le journal
  // a reçu la cuisson, le rejeu l'a décrémentée, et la confiance s'est
  // dépensée. C'est toute la chaîne, du doigt à l'écran.
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);
  await expect.poll(async () => depense(await confiances(page)), { timeout: 15_000 }).toBe(true);

  // ET ÇA SURVIT AU RECHARGEMENT — la différence entre une projection et un
  // fait. Le niveau n'est stocké nulle part : c'est le JOURNAL qui a survécu, et
  // le rejeu qui refait le chiffre.
  await page.reload();
  await attendreLApp(page);
  expect(depense(await confiances(page))).toBe(true);

  // T37 — UNE SEULE CUISSON NE PROPOSE AUCUN PLANCHER, et c'est la promesse la
  // plus facile à casser dans le mauvais sens : une app qui propose de suivre
  // le premier plat cuisiné produirait du bruit dès la semaine 1, sur des
  // habitudes que personne n'a encore. La section, elle, est là — le stock
  // d'urgence ne se décide pas, il vient du catalogue et vaut dès le premier
  // jour. Quel que soit le plat que « Poser » a tiré, ces deux phrases sont
  // vraies : c'est pour ça qu'elles sont testées ici plutôt qu'un compte.
  await ouvrirReglages(page);
  await expect(page.getByText("Plats d’avance au congélateur")).toBeVisible();
  await expect(page.getByText("au congélateur sur")).toBeVisible();
  await expect(page.getByRole("button", { name: /En garder/ })).toHaveCount(0);
});

test("relever une zone remet le placard à ce que l'œil voit", async ({ page }) => {
  await page.goto("/#/cuisine/stock");
  await attendreLApp(page);

  // LA ZONE QU'ON RELÈVE, ET C'EST SUR ELLE QU'ON CONCLUT — T107. Ce parcours
  // attendait « Rien de relevé ici. » sur `.first()` des zones qui le disent ;
  // le tiroir à épices, qui n'a aucune denrée au relevé du 26/08, le dit
  // toujours, et le parcours passait sur une zone que personne n'avait touchée
  // pendant que la zone relevée affichait encore « mais · 4 × 285 g ». On
  // retient donc le NOM de la zone ouverte, et on revient à elle.
  //
  // T141 : une zone à la fois, touchée sur le plan. On fait le tour jusqu'à la
  // première qui porte quelque chose — sans ça, « vide » serait vrai d'avance.
  let nom = "";
  let zone = page.locator(".st-panneau");
  for (const z of ZONES) {
    zone = await ouvrirRangement(page, z);
    if ((await zone.locator(".co-lot").count()) > 0) {
      nom = z;
      break;
    }
  }
  expect(nom).not.toBe("");

  await zone.getByRole("button", { name: "Tout recompter" }).dispatchEvent("click");
  const valider = zone.getByRole("button", { name: /^Valider/ });
  await expect(valider).toBeVisible();

  // Tout descendre à zéro : la zone est déclarée vide, ce qui est le geste que
  // rien d'autre dans l'app ne sait faire — dire « il n'y en a plus » sans
  // énumérer les absents. UN CLIC, PUIS LE COMPTE QUI A BOUGÉ : deux lignes du
  // même ingrédient partagent un compteur, donc on relit le chiffre à chaque
  // ligne au lieu de le supposer.
  const lignes = zone.locator(".co-lot");
  const n = await lignes.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i += 1) {
    const compte = lignes.nth(i).getByRole("textbox");
    for (let reste = Number(await compte.inputValue()); reste > 0; reste -= 1) {
      await lignes.nth(i).getByRole("button", { name: "−" }).dispatchEvent("click");
      await expect(compte).toHaveValue(String(reste - 1));
    }
  }

  await valider.dispatchEvent("click");
  await expect(zone.getByRole("button", { name: "Tout recompter" })).toBeVisible();

  // LA ZONE RELEVÉE ne porte plus rien, et ça survit au rechargement.
  await page.reload();
  await attendreLApp(page);
  zone = await ouvrirRangement(page, nom);
  await expect(zone.getByText("Rien de relevé ici.")).toBeVisible({ timeout: 15_000 });
  await expect(zone.locator(".co-lot")).toHaveCount(0);
});
