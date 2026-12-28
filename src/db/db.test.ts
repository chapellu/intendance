import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, SAUTE, type Jeu } from "../model/jeu";
import type { Catalogue } from "../model/types";
import { Base, VERSION, cleCreneau, jourISO, schemaDeclare } from "./schema";
import type { LignePanier } from "../model/calcul";
import { ajouterALaListe, lireAAcheter, redemander } from "./aAcheter";
import { lireAchatsMaison, retenirAchatMaison } from "./achatsMaison";
import { encoreAAcheter } from "../model/aAcheter";
import { annulerRangement, cocher, lireCourses, remettreCourses, rentrer, rentrerLesCoches, viderCourses } from "./courses";
import { hydrater, lireSemaine, oublier, poser, reglerParts } from "./semaine";
import { ajouterLot, amorcer, auModele, corrigerLot, hydraterStock, lireStock, reamorcer, retirerLot } from "./stock";
import {
  clePlancher,
  clePlancherDenree,
  lireDecisions,
  lirePlanchersDenrees,
  poserPlancher,
  poserPlancherDenree,
  poserPlanchersDenrees,
  retirerPlancherDenree,
  validesParmi,
} from "./planchers";
import { calculer } from "../model/calcul";
import { contexte, rejouer } from "../model/journal";
import { hydraterGardeManger } from "./gardeManger";
import { corrigerLigne, jeNenAiPlus, lireJournal, releverZone } from "./journal";

const catalogue: Catalogue = lireCatalogue(
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown,
);
const MARDI = new Date(2026, 7, 18, 12, 0, 0); // 18 août 2026, en heure locale
const JEUDI = new Date(2026, 7, 20, 12, 0, 0);

let base: Base;
let jeu: Jeu;
let n = 0;

beforeEach(async () => {
  base = new Base(`test-${++n}`);
  await base.open();
  jeu = creerJeu(catalogue, 7, MARDI);
});
afterEach(async () => {
  await base.delete();
});

const creneau = (j: Jeu, jour: number, repas: string): number => {
  const i = j.creneaux.findIndex((c) => c.jour === jour && c.repas === repas);
  if (i < 0) throw new Error(`pas de créneau ${repas} le jour ${jour}`);
  return i;
};
const recharger = async (depuis: Date): Promise<Jeu> => {
  const j = creerJeu(catalogue, 7, depuis);
  return hydrater(j, await lireSemaine(base, j));
};

describe("le schéma", () => {
  test("déclare sa version et ses tables, et un test les épingle", () => {
    // Ce test n'a l'air de rien : sa seule raison d'être est de rougir le jour
    // où quelqu'un ajoute une table sans monter la version. C'est à ce
    // moment-là qu'il faut se souvenir d'écrire la migration.
    expect(VERSION).toBe(7);
    // `schemaDeclare()` rend le schéma CUMULÉ, pas le delta de la dernière
    // version : la v2 n'ajoute que `evenements`, mais la base porte les cinq.
    expect(Object.keys(schemaDeclare()).sort()).toEqual([
      "acquisitions", "classements", "comptes", "courses", "creneaux", "echeances", "enveloppes", "evenements", "exceptions", "libelles", "operations", "reglages", "stock",
    ]);
  });

  test("le jour se calcule en local, pas en UTC", () => {
    // Minuit un mardi à Paris (UTC+2) se raconte « lundi 22 h » en UTC. Une
    // décision posée sur mardi serait rangée sous lundi, une nuit sur deux.
    const minuit = new Date(2026, 7, 18, 0, 30, 0);
    expect(jourISO(minuit)).toBe("2026-08-18");
    expect(jourISO(new Date(2026, 0, 1, 23, 59, 0))).toBe("2026-01-01");
  });
});

// LE TEST QUI JUSTIFIE TOUTE LA CONCEPTION DE LA CLÉ.
describe("une décision appartient à un jour, pas à un index", () => {
  test("elle reste sur son jour quand la semaine roule", async () => {
    // Mardi : on pose un gratin sur le dîner de MERCREDI.
    const mercrediSoir = creneau(jeu, 1, "diner");
    await poser(base, jeu, mercrediSoir, "sauce-bolognaise");
    expect(jeu.jours[1]?.nom).toBe("mercredi");

    // Jeudi : la semaine recommence à jeudi. L'index 1 ne désigne plus le même
    // jour du tout — et le plat, lui, n'a pas bougé de mercredi… donc il est
    // sorti de la fenêtre, et aucun créneau ne le porte.
    const depuisJeudi = await recharger(JEUDI);
    expect(depuisJeudi.jours[0]?.nom).toBe("jeudi");
    expect(depuisJeudi.choix.filter(Boolean)).toHaveLength(0);

    // La preuve qu'il n'est pas perdu : il est toujours en base, sous son jour.
    const garde = await base.creneaux.get(cleCreneau("2026-08-19", "diner"));
    expect(garde?.plat).toBe("sauce-bolognaise");
  });

  test("et se retrouve intacte quand on rouvre le même jour", async () => {
    const soir = creneau(jeu, 0, "diner");
    await poser(base, jeu, soir, "pates-bolognaise");
    await reglerParts(base, jeu, soir, 4.5);

    const relu = await recharger(MARDI);
    expect(relu.choix[soir]).toBe("pates-bolognaise");
    expect(relu.parts[soir]).toBe(4.5);
  });

  test("un décalage d'un jour retrouve la décision au bon endroit", async () => {
    // Posé mardi sur le dîner de jeudi (index 5) ; relu jeudi, c'est le dîner
    // du jour (index bien plus petit) qui doit le porter.
    const jeudiSoirDepuisMardi = creneau(jeu, 2, "diner");
    await poser(base, jeu, jeudiSoirDepuisMardi, "poulet-roti-du-dimanche");

    const depuisJeudi = await recharger(JEUDI);
    const jeudiSoir = creneau(depuisJeudi, 0, "diner");
    expect(jeudiSoir).not.toBe(jeudiSoirDepuisMardi);
    expect(depuisJeudi.choix[jeudiSoir]).toBe("poulet-roti-du-dimanche");
  });
});

describe("poser, régler, oublier", () => {
  test("un repas sauté se persiste comme une décision, pas comme un vide", async () => {
    const soir = creneau(jeu, 0, "diner");
    await poser(base, jeu, soir, SAUTE);
    const relu = await recharger(MARDI);
    expect(relu.choix[soir]).toBe(SAUTE);
  });

  test("changer de plat ne fait pas oublier les parts qu'on avait réglées", async () => {
    const soir = creneau(jeu, 0, "diner");
    await reglerParts(base, jeu, soir, 5);
    await poser(base, jeu, soir, "poulet-roti-du-dimanche");
    const relu = await recharger(MARDI);
    expect(relu.parts[soir]).toBe(5);
    expect(relu.choix[soir]).toBe("poulet-roti-du-dimanche");
  });

  test("ce que la carte de 15 h disait là se garde avec le plat, et tombe avec lui", async () => {
    const soir = creneau(jeu, 0, "diner");
    await poser(base, jeu, soir, "dahl-riz-lentilles-corail-carottes", ["lentilles-corail", "oignon"]);
    let relu = await recharger(MARDI);
    expect(relu.dejaLa[soir]).toEqual({ plat: "dahl-riz-lentilles-corail-carottes", ids: ["lentilles-corail", "oignon"] });

    // Régler les parts ne change pas ce que la carte disait.
    await reglerParts(base, jeu, soir, 4);
    relu = await recharger(MARDI);
    expect(relu.dejaLa[soir]?.ids).toEqual(["lentilles-corail", "oignon"]);

    // Un autre plat, posé d'ailleurs, n'hérite pas de l'instantané.
    await poser(base, jeu, soir, "poulet-roti-du-dimanche");
    relu = await recharger(MARDI);
    expect(relu.dejaLa[soir]).toBeNull();
    expect(jeu.dejaLa[soir]).toBeNull();
  });

  test("effacer le plat garde les parts, oublier le créneau efface tout", async () => {
    const soir = creneau(jeu, 0, "diner");
    await poser(base, jeu, soir, "poulet-roti-du-dimanche");
    await reglerParts(base, jeu, soir, 5);

    await poser(base, jeu, soir, null);
    let relu = await recharger(MARDI);
    expect(relu.choix[soir]).toBeNull();
    expect(relu.parts[soir]).toBe(5);

    await oublier(base, jeu, soir);
    relu = await recharger(MARDI);
    expect(relu.choix[soir]).toBeNull();
    expect(relu.parts[soir]).toBe(catalogue.foyer.parts);
  });

  test("des parts à null valent « comme le foyer », pas zéro", async () => {
    const soir = creneau(jeu, 0, "diner");
    await reglerParts(base, jeu, soir, 6);
    await reglerParts(base, jeu, soir, null);
    const relu = await recharger(MARDI);
    expect(relu.parts[soir]).toBe(catalogue.foyer.parts);
  });

  test("zéro part est refusé — « personne ne mange » se dit en sautant", async () => {
    const soir = creneau(jeu, 0, "diner");
    await expect(reglerParts(base, jeu, soir, 0)).rejects.toThrow(/sautant/);
  });

  test("un créneau hors de la semaine est une erreur, pas un silence", async () => {
    await expect(poser(base, jeu, 999, "poulet-roti-du-dimanche")).rejects.toThrow(/hors de la semaine/);
  });

  test("la semaine ne lit que sa fenêtre, pas toute la base", async () => {
    await poser(base, jeu, creneau(jeu, 0, "diner"), "poulet-roti-du-dimanche");
    // Une décision très ancienne, qui ne doit pas remonter.
    await base.creneaux.put({
      cle: cleCreneau("2020-01-01", "diner"), jour: "2020-01-01",
      repas: "diner", plat: "lasagnes", parts: null, maj: Date.now(),
    });
    const lues = await lireSemaine(base, jeu);
    expect(lues.size).toBe(1);
  });
});

describe("les courses : cocher n'est pas rentrer", () => {
  test("cocher met dans le caddie et rien d'autre", async () => {
    await cocher(base, "comte|g", true);
    const e = (await lireCourses(base)).get("comte|g")!;
    expect(e.coche).toBe(true);
    expect(e.rentre).toBe(false);
  });

  test("rentrer sort du caddie et entre au stock", async () => {
    await cocher(base, "comte|g", true);
    await rentrer(base, "comte|g", true);
    const e = (await lireCourses(base)).get("comte|g")!;
    expect(e.coche).toBe(false);
    expect(e.rentre).toBe(true);
  });

  test("vider le sac rentre tout ce qui est coché, et rien de plus", async () => {
    await cocher(base, "a|g", true);
    await cocher(base, "b|g", true);
    await cocher(base, "c|g", false);
    expect((await rentrerLesCoches(base)).avant).toHaveLength(2);
    const etats = await lireCourses(base);
    expect(etats.get("a|g")?.rentre).toBe(true);
    expect(etats.get("b|g")?.rentre).toBe(true);
    expect(etats.get("c|g")?.rentre).toBe(false);
  });

  test("ranger se défait : le sac se remplit, et l'entrée au stock disparaît", async () => {
    await cocher(base, "a|g", true);
    const ligne = { id: "a", nom: "a", qty: 200, unit: "g", n: 1 } as unknown as LignePanier;
    const fait = await rentrerLesCoches(base, new Map([["a|g", ligne]]));
    expect(await base.evenements.count()).toBe(1);
    await annulerRangement(base, fait);
    expect(await base.evenements.count()).toBe(0);
    const e = (await lireCourses(base)).get("a|g");
    expect([e?.coche, e?.rentre]).toEqual([true, false]);
  });

  describe("ranger un produit de la maison", () => {
    const lessive = { ingredient: "lessive", nom: "lessive", unites: 1, ajouteLe: 1000 };
    const pates = { id: "a", nom: "a", qty: 200, unit: "g", n: 1 } as unknown as LignePanier;
    const jourDuGeste = () => jourISO(new Date());

    test("un ingrédient et une lessive : seul l'ingrédient entre au journal, la lessive est rayée et retenue", async () => {
      await ajouterALaListe(base, lessive, 1000);
      await cocher(base, "a|g", true);
      await cocher(base, "lessive|u", true);
      const fait = await rentrerLesCoches(base, new Map([["a|g", pates]]), new Map([["lessive|u", lessive]]));
      expect(fait.avant).toHaveLength(2);
      const journal = await lireJournal(base);
      expect(journal.flatMap((e) => (e.sorte === "entree" ? e.lignes.map((l) => l.ingredient) : []))).toEqual(["a"]);
      expect(await lireAchatsMaison(base)).toEqual([{ ingredient: "lessive", nom: "lessive", jours: [jourDuGeste()] }]);
      expect(encoreAAcheter(await lireAAcheter(base), journal)).toEqual([]);
      expect((await lireCourses(base)).get("lessive|u")?.rentre).toBe(true);
    });

    test("seule, elle n'écrit rien au journal", async () => {
      await ajouterALaListe(base, lessive, 1000);
      await cocher(base, "lessive|u", true);
      const fait = await rentrerLesCoches(base, new Map(), new Map([["lessive|u", lessive]]));
      expect(fait.evenement).toBeNull();
      expect(await base.evenements.count()).toBe(0);
    });

    test("annuler remet la ligne à acheter et retire le jour ajouté", async () => {
      await ajouterALaListe(base, lessive, 1000);
      await cocher(base, "a|g", true);
      await cocher(base, "lessive|u", true);
      const fait = await rentrerLesCoches(base, new Map([["a|g", pates]]), new Map([["lessive|u", lessive]]));
      await annulerRangement(base, fait);
      expect(await base.evenements.count()).toBe(0);
      expect(encoreAAcheter(await lireAAcheter(base), await lireJournal(base)).map((l) => l.ingredient)).toEqual(["lessive"]);
      expect(await lireAchatsMaison(base)).toEqual([]);
      expect((await lireCourses(base)).get("lessive|u")).toMatchObject({ coche: true, rentre: false });
    });

    test("un jour déjà connu par un ticket n'est pas compté deux fois, et survit à l'annulation", async () => {
      await ajouterALaListe(base, lessive, 1000);
      await retenirAchatMaison(base, "lessive", "lessive", jourDuGeste());
      await cocher(base, "lessive|u", true);
      const fait = await rentrerLesCoches(base, new Map(), new Map([["lessive|u", lessive]]));
      expect((await lireAchatsMaison(base))[0]?.jours).toEqual([jourDuGeste()]);
      await annulerRangement(base, fait);
      expect((await lireAchatsMaison(base))[0]?.jours).toEqual([jourDuGeste()]);
    });

    test("la redemander après rangement la remet à acheter sans effacer le jour", async () => {
      await ajouterALaListe(base, lessive, 1000);
      await cocher(base, "lessive|u", true);
      await rentrerLesCoches(base, new Map(), new Map([["lessive|u", lessive]]));
      const [rangee] = await lireAAcheter(base);
      await redemander(base, "lessive|u", rangee!);
      expect(encoreAAcheter(await lireAAcheter(base), await lireJournal(base)).map((l) => l.ingredient)).toEqual(["lessive"]);
      expect((await lireAchatsMaison(base))[0]?.jours).toEqual([jourDuGeste()]);
    });
  });

  test("la remise à zéro se défait aussi, sans écraser ce qu'on a touché depuis", async () => {
    await cocher(base, "a|g", true);
    await rentrer(base, "b|g", true);
    await cocher(base, "c|g", true);
    const avant = await viderCourses(base);
    await cocher(base, "c|g", false);
    await remettreCourses(base, avant);
    const etats = await lireCourses(base);
    expect(etats.get("a|g")?.coche).toBe(true);
    expect(etats.get("b|g")?.rentre).toBe(true);
    expect(etats.get("c|g")?.coche).toBe(false);
  });

  test("l'état survit au rechargement — c'est tout l'enjeu au milieu d'un rayon", async () => {
    await cocher(base, "comte|g", true);
    await base.close();
    const rouvert = new Base(base.name);
    await rouvert.open();
    expect((await lireCourses(rouvert)).get("comte|g")?.coche).toBe(true);
    await rouvert.close();
    await base.open();
  });

  test("vider les courses efface l'état, pas la liste — la liste est un calcul", async () => {
    await cocher(base, "comte|g", true);
    await viderCourses(base);
    expect((await lireCourses(base)).size).toBe(0);
  });
});

describe("le stock", () => {
  test("s'amorce depuis le catalogue, une seule fois", async () => {
    expect(await amorcer(base, catalogue)).toBe(true);
    const apres = await lireStock(base);
    expect(apres).toHaveLength(catalogue.stock.length);

    // Une seconde amorce ne doit rien dupliquer : un ré-export du catalogue ne
    // doit pas écraser ce que le foyer a constaté de ses propres yeux.
    expect(await amorcer(base, catalogue)).toBe(false);
    expect(await lireStock(base)).toHaveLength(catalogue.stock.length);
  });

  test("un lot corrigé le reste après une nouvelle amorce", async () => {
    await amorcer(base, catalogue);
    const lot = (await lireStock(base))[0]!;
    await corrigerLot(base, lot.id!, { qty: 42 });
    await amorcer(base, catalogue);
    expect((await base.stock.get(lot.id!))?.qty).toBe(42);
  });

  test("on ajoute et on retire des lots constatés", async () => {
    const id = await ajouterLot(base, {
      type: "comte", kind: "base", qty: 200, unite: "g",
      band: "1-repas", espace: "frigo", origine: null,
    });
    const lot = await base.stock.get(id);
    expect(lot?.qty).toBe(200);
    // La date de naissance par défaut est aujourd'hui : la fraîcheur se compte
    // depuis l'arrivée, pas depuis un jour qu'on aurait oublié de saisir.
    expect(lot?.born).toBe(jourISO(new Date()));

    await retirerLot(base, id);
    expect(await base.stock.get(id)).toBeUndefined();
  });

  test("un lot de la base arrive au modèle avec de quoi le retrouver", async () => {
    await amorcer(base, catalogue);
    const lot = (await lireStock(base))[0]!;
    const vu = auModele(lot);
    expect(vu).toMatchObject({
      type: lot.type,
      kind: lot.kind,
      qty_band: lot.band,
      born: lot.born,
      location: lot.espace,
      ref: String(lot.id),
    });
    expect(vu.qty).toEqual({ amount: lot.qty, unit: lot.unite });
  });

  test("le modèle reçoit OÙ EST le lot, pas où il devrait aller — T87", async () => {
    // `espace` et `location` répondent à deux questions différentes, et c'est
    // `location` qui décide de l'horloge. Un lot déclaré rangé au placard et
    // dont la place est au congélateur ne doit pas arriver au modèle congelé.
    const id = await ajouterLot(base, {
      type: "sauce-bolognaise", kind: "base", qty: 700, unite: "g",
      band: "2-repas", espace: "congelo", location: "placard", origine: null,
    });
    const lot = (await lireStock(base)).find((l) => l.id === id)!;
    expect(auModele(lot).location).toBe("placard");
  });

  test("un lot écrit avant que `location` existe retombe sur son espace", async () => {
    // LE REPLI EST POUR LES LOTS D'AVANT, ET POUR EUX SEULS. Le champ s'ajoute
    // sans migration (voir `LotStock.location`) : une base déjà remplie porte
    // des lots qui n'en ont pas. Les lire `undefined` les ferait sortir du
    // dépôt en silence, ce qui est pire que de les ranger là où leur amorce
    // disait déjà qu'ils étaient.
    const id = await ajouterLot(base, {
      type: "reste-gratin", kind: "reste-plat", qty: null, unite: null,
      band: "1-repas", espace: "frigo", origine: null,
    });
    const lot = (await lireStock(base)).find((l) => l.id === id)!;
    expect(lot.location).toBeUndefined();
    expect(auModele(lot).location).toBe("frigo");
  });

  test("une quantité sans unité ne chiffre rien — le lot part en bloc", async () => {
    // « 3 » face à « 400 g » n'est pas une comparaison. Le dépôt le sait faire
    // (il sert la ligne entière) à condition qu'on ne lui mente pas sur ce
    // qu'on connaît.
    const id = await ajouterLot(base, {
      type: "bocal-mystere", kind: "base", qty: 3, unite: null,
      band: "1-repas", espace: "placard", origine: null,
    });
    expect(auModele((await base.stock.get(id))!).qty).toBeNull();
  });

  test("retirer un lot le retire du calcul, pas seulement de l'écran", async () => {
    // LE FIL DE T15, DE BOUT EN BOUT. La table est semée, le jeu l'emporte, le
    // dépôt la sert ; un lot retiré cesse d'exister pour le chaînage. Tant que
    // `calculer` lisait `catalogue.stock`, ce test passait au vert sans que
    // rien ne marche.
    await amorcer(base, catalogue);
    const i = creneau(jeu, 0, "diner");
    jeu.choix[i] = "pates-bolognaise";

    hydraterStock(jeu, await lireStock(base));
    expect(calculer(jeu).chaine).toHaveLength(1);

    const bocal = (await lireStock(base)).find((l) => l.type === "sauce-bolognaise")!;
    await retirerLot(base, bocal.id!);
    hydraterStock(jeu, await lireStock(base));
    expect(calculer(jeu).chaine).toHaveLength(0);
  });

  test("ré-amorcer jette ce que le foyer a constaté, et le dit en le faisant", async () => {
    await amorcer(base, catalogue);
    await ajouterLot(base, {
      type: "trouvé au fond du placard", kind: "base", qty: 1, unite: "pièce",
      band: "1-repas", espace: "placard", origine: null,
    });
    expect(await lireStock(base)).toHaveLength(catalogue.stock.length + 1);

    await reamorcer(base, catalogue);
    expect(await lireStock(base)).toHaveLength(catalogue.stock.length);
  });
});

/* ══════════════════════ les planchers, persistés — T37 ═══════════════════ */

describe("un plancher est une décision, donc il survit", () => {
  test("une base neuve n'en porte aucun", async () => {
    expect((await lireDecisions(base)).size).toBe(0);
    expect(validesParmi(await lireDecisions(base))).toEqual([]);
  });

  test("posé, il se relit — et le score ne voit que ce qui a été accepté", async () => {
    await poserPlancher(base, "sauce-bolognaise", 2);
    await poserPlancher(base, "lasagnes", null);
    const d = await lireDecisions(base);
    expect(d.get("sauce-bolognaise")).toBe(2);
    expect(d.get("lasagnes")).toBe(null);
    expect(validesParmi(d)).toEqual([{ type: "sauce-bolognaise", niveau: 2 }]);
  });

  test("un refus s'écrit, il ne s'efface pas", async () => {
    // LA MOITIÉ QUI COMPTE. Effacer la clé transformerait « non merci » en
    // « jamais demandé », donc en proposition qui revient indéfiniment.
    await poserPlancher(base, "lasagnes", null);
    expect(await base.reglages.get(clePlancher("lasagnes"))).toBeDefined();
  });

  test("redécider écrase, ça ne s'empile pas", async () => {
    await poserPlancher(base, "sauce-bolognaise", 1);
    await poserPlancher(base, "sauce-bolognaise", 3);
    const d = await lireDecisions(base);
    expect(d.size).toBe(1);
    expect(d.get("sauce-bolognaise")).toBe(3);
  });

  test("les planchers ne se mélangent pas aux autres réglages", async () => {
    // La table est un clé-valeur partagé : le préfixe est ce qui tient les
    // lecteurs séparés, et une lecture qui ramasserait le drapeau d'amorce
    // fabriquerait un plancher sur un type qui n'existe pas.
    await base.reglages.put({ cle: "stock.amorce", valeur: 1, maj: 1 });
    await poserPlancher(base, "sauce-bolognaise", 2);
    expect([...(await lireDecisions(base)).keys()]).toEqual(["sauce-bolognaise"]);
  });
});

/* ═══════════ les planchers du garde-manger, persistés — T39 ══════════════ */

describe("un plancher de denrée est une décision à part", () => {
  test("une base neuve n'en porte aucun", async () => {
    expect(await lirePlanchersDenrees(base)).toEqual([]);
  });

  test("le fond se pose d'un geste, au minimum de chaque denrée (T158)", async () => {
    await poserPlanchersDenrees(base, [
      { ingredient: "tomates-pelees", niveau: 3 },
      { ingredient: "beurre", niveau: 2 },
      { ingredient: "mais", niveau: 0 },
    ]);
    expect(await lirePlanchersDenrees(base)).toEqual([
      { ingredient: "beurre", niveau: 2 },
      { ingredient: "tomates-pelees", niveau: 3 },
    ]);
  });

  test("posé, il se relit en unités d'achat", async () => {
    await poserPlancherDenree(base, "mais", 3);
    expect(await lirePlanchersDenrees(base)).toEqual([{ ingredient: "mais", niveau: 3 }]);
  });

  test("les deux vocabulaires ne se marchent pas dessus", async () => {
    // LE CAS QUE T41 NOMME. `sauce-bolognaise` est une base cuisinée du dépôt ;
    // `sauce-bolognaise-bocal` est un bocal du garde-manger. Deux espaces de
    // clés, donc aucune décision ne peut en écraser une autre — et `plancher|`
    // n'est pas un préfixe de `plancher-denree|`.
    await poserPlancher(base, "sauce-bolognaise", 2);
    await poserPlancherDenree(base, "sauce-bolognaise", 5);

    expect((await lireDecisions(base)).get("sauce-bolognaise")).toBe(2);
    expect(await lirePlanchersDenrees(base)).toEqual([
      { ingredient: "sauce-bolognaise", niveau: 5 },
    ]);
    // Et la lecture du congélateur ne ramasse pas celle du placard.
    expect([...(await lireDecisions(base)).keys()]).toEqual(["sauce-bolognaise"]);
  });

  test("retirer efface vraiment — il n'y a aucune proposition à faire taire", async () => {
    // L'ASYMÉTRIE AVEC LE CONGÉLATEUR EST VOULUE. Là-bas un refus s'écrit, sinon
    // la proposition revient ; ici rien ne propose, donc garder la trace d'un
    // plancher retiré ne servirait qu'à empêcher de le reposer.
    await poserPlancherDenree(base, "mais", 3);
    await retirerPlancherDenree(base, "mais");
    expect(await lirePlanchersDenrees(base)).toEqual([]);
    expect(await base.reglages.get(clePlancherDenree("mais"))).toBeUndefined();
  });

  test("un plancher à zéro est un retrait, pas un plancher", async () => {
    // « J'en veux toujours zéro » est la façon compliquée de dire qu'on n'en
    // veut pas — et un zéro persisté produirait une ligne de courses de 0.
    await poserPlancherDenree(base, "mais", 2);
    await poserPlancherDenree(base, "mais", 0);
    expect(await lirePlanchersDenrees(base)).toEqual([]);
  });
});

/* ═══════════════ le placard relevé commande la liste de courses ═══════════ */

// LE FIL COMPLET DU CORRECTIF, DE BOUT EN BOUT, comme « retirer un lot le retire
// du calcul » le fait pour le dépôt. Le geste est celui de l'utilisateur : il
// ouvre le placard, il relève la zone à vide, et il veut voir l'ingrédient sur
// sa liste. Tant que `provenance()` lisait `catalogue.gardeManger.denrees`, ce
// parcours ne changeait RIEN — la ligne restait dans « Vous en avez ».
describe("relever une zone à vide met ses denrées sur la liste", () => {
  const aJour = async (j: Jeu): Promise<Jeu> =>
    hydraterGardeManger(j, rejouer(catalogue, await lireJournal(base), contexte(catalogue), jourISO(MARDI)));

  test("le maïs quitte « à vérifier » et entre au panier", async () => {
    jeu.choix[creneau(jeu, 0, "diner")] = "chili-sin-carne";

    // Avant : les quatre boîtes du relevé du 26/08 sont là, donc on ne les
    // achète pas — c'est la promesse de T24 et elle doit tenir.
    const avant = calculer(await aJour(jeu));
    expect([...avant.aVerifier.keys()]).toContain("mais");

    await releverZone(base, "etagere-basse", [], MARDI);

    const apres = calculer(await aJour(jeu));
    expect([...apres.aVerifier.keys()]).not.toContain("mais");
    expect([...apres.panier.values()].map((a) => a.id)).toContain("mais");
  });

  test("relever la zone à ce qu'on voit vraiment la laisse « à vérifier »", async () => {
    // LE CAS SYMÉTRIQUE, et c'est lui qui interdit la surcorrection : relever
    // n'est pas vider. Une zone relevée AVEC ses boîtes ne doit rien envoyer au
    // magasin, sinon le quart d'heure de relevé coûterait un caddie entier.
    jeu.choix[creneau(jeu, 0, "diner")] = "chili-sin-carne";
    await releverZone(base, "etagere-basse", [{ ingredient: "mais", unites: 2 }], MARDI);

    const c = calculer(await aJour(jeu));
    expect([...c.aVerifier.keys()]).toContain("mais");
    expect([...c.panier.values()].map((a) => a.id)).not.toContain("mais");
  });
  test("T139 — « je n'en ai plus » sur UNE ligne l'envoie au panier, sans toucher la zone", async () => {
    jeu.choix[creneau(jeu, 0, "diner")] = "chili-sin-carne";
    const avant = [...(await aJour(creerJeu(catalogue, 7, MARDI))).gardeManger];
    await corrigerLigne(base, "mais", 0, null, undefined, MARDI);

    const j = await aJour(jeu);
    expect([...calculer(j).panier.values()].map((a) => a.id)).toContain("mais");
    // Le reste de l'étagère ouverte est toujours là : seul le maïs est sorti.
    expect(j.gardeManger).toEqual(avant.filter((id) => id !== "mais"));
  });

  test("T207 — « je n'en ai plus » sur la fiche : au panier, et l'instantané « déjà là » l'oublie", async () => {
    const i = creneau(jeu, 0, "diner");
    // La carte de 15 h tenait le maïs pour là, et « Je lance ça » l'a écrit.
    await poser(base, jeu, i, "chili-sin-carne", ["mais", "oignon"]);
    const cle = cleCreneau(jourISO(MARDI), "diner");
    await jeNenAiPlus(base, "mais", cle, MARDI);

    expect((await base.creneaux.get(cle))?.ici).toEqual(["oignon"]);
    const j = await aJour(await recharger(MARDI));
    expect([...calculer(j).panier.values()].map((a) => a.id)).toContain("mais");
  });

  test("T207 — sans créneau (la carte du soir, pas encore lancée), seule l'observation s'écrit", async () => {
    await jeNenAiPlus(base, "mais", null, MARDI);
    const evts = await lireJournal(base);
    expect(evts.at(-1)).toMatchObject({ sorte: "observation", constats: [{ ingredient: "mais", unites: 0 }] });
    expect(await base.creneaux.count()).toBe(0);
  });

  test("T139 — une denrée ajoutée à une zone entre au garde-manger du jeu", async () => {
    const id = "noix-cajou-essai";
    await releverZone(base, "demi-lune-haute", [{ ingredient: id, unites: 1 }], MARDI);
    expect((await aJour(jeu)).gardeManger).toContain(id);
  });
});
