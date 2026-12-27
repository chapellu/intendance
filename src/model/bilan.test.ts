import { describe, expect, test } from "vitest";
import { bilan, lotsQuiServent, REPAS_MINIMUM } from "./bilan";
import type { Evenement } from "./journal";
import type { Catalogue } from "./types";

const AUJOURDHUI = "2026-12-27";

const catalogue = {
  plats: [
    { id: "gratin", accepts: [] },
    { id: "reste-rechauffe", accepts: [{ type: null, kind: "reste-plat", requis: true, qty: null, mere: null }] },
    { id: "sur-base", accepts: [{ type: "sauce", kind: null, requis: true, qty: null, mere: null }] },
    { id: "avec-option", accepts: [{ type: "sauce", kind: null, requis: false, qty: null, mere: null }] },
  ],
} as unknown as Catalogue;

/** Le jour `n` jours avant aujourd'hui. */
const avant = (n: number): string => {
  const d = new Date(Date.UTC(2026, 11, 27 - n));
  return d.toISOString().slice(0, 10);
};

const cuisine = (n: number, plat = "gratin", extra: object = {}): Evenement =>
  ({ sorte: "cuisine", jour: avant(n), saisi: avant(n), maj: 0, repas: "diner", plat, parts: 2, ...extra }) as Evenement;
const jete = (n: number, ingredient = "poireau"): Evenement =>
  ({ sorte: "devenir", jour: avant(n), saisi: avant(n), maj: 0, ingredient, devenu: "jete" }) as Evenement;
const mange = (n: number, ingredient = "poireau"): Evenement =>
  ({ sorte: "devenir", jour: avant(n), saisi: avant(n), maj: 0, ingredient, devenu: "mange" }) as Evenement;

/** Assez de repas notés dans chaque période pour que la comparaison se lise. */
const repasSuffisants = (): Evenement[] =>
  Array.from({ length: REPAS_MINIMUM }, (_, i) => [cuisine(i), cuisine(30 + i)]).flat();

describe("les bornes de la fenêtre", () => {
  test("J-29 est dans la période courante, J-30 dans la précédente", () => {
    const b = bilan([jete(29), jete(30)], catalogue, AUJOURDHUI);
    expect(b.courante.jetes).toBe(1);
    expect(b.precedente.jetes).toBe(1);
  });
  test("aujourd'hui est inclus ; J-59 est la dernière journée de la précédente, J-60 est dehors", () => {
    const b = bilan([jete(0), jete(59), jete(60)], catalogue, AUJOURDHUI);
    expect(b.courante.jetes).toBe(1);
    expect(b.precedente.jetes).toBe(1);
  });
  test("un événement à venir ne compte pour personne", () => {
    expect(bilan([jete(-1)], catalogue, AUJOURDHUI).courante.jetes).toBe(0);
  });
});

describe("ce qui compte", () => {
  test("le jeté liste les ingrédients, le plus souvent jeté d'abord ; « mangé » ne compte pas", () => {
    const b = bilan([jete(1, "poireau"), jete(2, "poireau"), jete(3, "carotte"), mange(4, "chou")], catalogue, AUJOURDHUI);
    expect(b.courante.jetes).toBe(3);
    expect(b.courante.ingredientsJetes).toEqual([
      { ingredient: "poireau", fois: 2 },
      { ingredient: "carotte", fois: 1 },
    ]);
  });
  test("un repas servi par un reste ou une boîte requise compte ; un accepts facultatif non", () => {
    const b = bilan(
      [cuisine(1, "reste-rechauffe"), cuisine(2, "sur-base"), cuisine(3, "avec-option"), cuisine(4, "gratin")],
      catalogue,
      AUJOURDHUI,
    );
    expect(b.courante.repasNotes).toBe(4);
    expect(b.courante.servisParUnReste).toBe(2);
  });
  test("les routines ne comptent ni comme repas noté ni comme reste", () => {
    const b = bilan([cuisine(1, "reste-rechauffe", { routine: true }), cuisine(2, "gratin", { routine: true })], catalogue, AUJOURDHUI);
    expect(b.courante.repasNotes).toBe(0);
    expect(b.courante.servisParUnReste).toBe(0);
  });
});

describe("les tendances", () => {
  test("le jeté qui monte se dégrade, et nomme l'ingrédient le plus jeté", () => {
    const b = bilan(
      [...repasSuffisants(), jete(1, "poireau"), jete(2, "poireau"), jete(3, "poireau"), jete(4, "carotte"), jete(35)],
      catalogue,
      AUJOURDHUI,
    );
    expect(b.jete.tendance).toBe("moins-bien");
    expect(b.suggestions).toEqual([{ sorte: "jete", ingredient: "poireau", fois: 3 }]);
  });
  test("le jeté qui baisse s'améliore, sans suggestion", () => {
    const b = bilan([...repasSuffisants(), jete(1), jete(35), jete(36)], catalogue, AUJOURDHUI);
    expect(b.jete.tendance).toBe("mieux");
    expect(b.suggestions).toEqual([]);
  });
  test("le même jeté des deux côtés : pareil, sans suggestion", () => {
    const b = bilan([...repasSuffisants(), jete(1), jete(35)], catalogue, AUJOURDHUI);
    expect(b.jete.tendance).toBe("pareil");
    expect(b.suggestions).toEqual([]);
  });
  test("les restes qui baissent alors que le dépôt en contient : on propose d'en mettre un au menu", () => {
    const evts = [...repasSuffisants(), cuisine(40, "reste-rechauffe"), cuisine(41, "reste-rechauffe")];
    expect(bilan(evts, catalogue, AUJOURDHUI, 2).restes.tendance).toBe("moins-bien");
    expect(bilan(evts, catalogue, AUJOURDHUI, 2).suggestions).toEqual([{ sorte: "reste", auDepot: 2 }]);
    expect(bilan(evts, catalogue, AUJOURDHUI, 0).suggestions).toEqual([]);
  });
  test("les restes qui montent s'améliorent, sans suggestion", () => {
    const evts = [...repasSuffisants(), cuisine(1, "reste-rechauffe"), cuisine(2, "reste-rechauffe"), cuisine(40, "reste-rechauffe")];
    const b = bilan(evts, catalogue, AUJOURDHUI, 3);
    expect(b.restes.tendance).toBe("mieux");
    expect(b.suggestions).toEqual([]);
  });
  test("moins de 5 repas notés d'un côté : pas encore assez, et aucune suggestion", () => {
    const peu = [cuisine(1), cuisine(2), cuisine(3), cuisine(4), ...Array.from({ length: 6 }, (_, i) => cuisine(31 + i))];
    const b = bilan([...peu, jete(1), jete(2), jete(3)], catalogue, AUJOURDHUI, 2);
    expect(b.jete.tendance).toBe("pas-assez");
    expect(b.restes.tendance).toBe("pas-assez");
    expect(b.suggestions).toEqual([]);
  });
});

describe("le journal vide", () => {
  test("est dit vide ; un journal avec des routines seules l'est aussi", () => {
    expect(bilan([], catalogue, AUJOURDHUI).vide).toBe(true);
    expect(bilan([cuisine(1, "gratin", { routine: true })], catalogue, AUJOURDHUI).vide).toBe(true);
    expect(bilan([cuisine(1)], catalogue, AUJOURDHUI).vide).toBe(false);
  });
});

describe("ce que le dépôt peut servir", () => {
  test("un reste de plat, et un lot d'un autre type quand un plat le requiert ; pas un lot qu'aucun plat ne vise", () => {
    expect(lotsQuiServent([{ type: "gratin", kind: "reste-plat" }], catalogue)).toBe(1);
    // La « sauce » est requise par `sur-base` : sa boîte sert un repas, comme le bilan le compte.
    expect(lotsQuiServent([{ type: "sauce", kind: "base" }], catalogue)).toBe(1);
    // Facultatif chez `avec-option` seulement : ne compte pas.
    const optionnel = { plats: [catalogue.plats[3]!] } as unknown as Catalogue;
    expect(lotsQuiServent([{ type: "sauce", kind: "base" }], optionnel)).toBe(0);
    expect(lotsQuiServent([{ type: "farine", kind: "base" }], catalogue)).toBe(0);
  });
  test("un dépôt sans reste de plat mais avec une boîte requise fait naître la suggestion", () => {
    const evts = [...repasSuffisants(), cuisine(40, "sur-base"), cuisine(41, "sur-base")];
    const auDepot = lotsQuiServent([{ type: "sauce", kind: "base" }], catalogue);
    expect(bilan(evts, catalogue, AUJOURDHUI, auDepot).suggestions).toEqual([{ sorte: "reste", auDepot: 1 }]);
  });
});
