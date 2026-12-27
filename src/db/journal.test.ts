// L'événement cuisiné, côté base : les trois effets, ou aucun.
//
// Ce qui est vérifié ici ne l'est pas dans `model/journal.test.ts` : le modèle
// rejoue un journal qu'on lui donne, la base l'ÉCRIT et engage en même temps ce
// que la cuisson change au dépôt. C'est cette simultanéité qui est le ticket.

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test } from "vitest";
import { Base, type LotStock } from "./schema";
import { auModele } from "./stock";
import { Depot } from "../model/depot";
import { annulerCuisson, annulerEvenement, dejaCuisine, direLeDevenir, journaliserCuisson, journaliserEntree, lireJournal, poidsConnu, releverDepot } from "./journal";
import type { Catalogue, Plat } from "../model/types";

let base: Base;
let n = 0;

const plat = (p: Partial<Plat> & { id: string }): Plat =>
  ({ titre: p.id, portions: 4, minutes: 30, ingredients: [], accepts: [], emits: [], ...p }) as Plat;

const bolognaise = plat({
  id: "sauce-bolognaise",
  portions: 4,
  emits: [
    {
      type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" },
      band: "2-repas", espace: "congelo", congelo: true, gardeFrigo: 3,
    },
  ],
} as Partial<Plat> & { id: string });

const pates = plat({
  id: "pates-bolo",
  portions: 4,
  accepts: [{ type: "sauce-bolognaise", kind: null, qty: { amount: 300, unit: "g" } }],
} as Partial<Plat> & { id: string });

const lot = (o: Partial<LotStock> & { type: string }): LotStock =>
  ({
    kind: "base", qty: null, unite: null, band: "2-repas", espace: "congelo",
    born: "2026-08-01", origine: null, maj: 1, ...o,
  }) as LotStock;

beforeEach(async () => {
  n += 1;
  base = new Base(`test-journal-${n}`);
  await base.open();
});

describe("T26 — trois effets, une seule transaction", () => {
  test("EFFET 3 : cuisiner une bolognaise en PRODUIT une", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4,
    });
    const stock = await base.stock.toArray();
    expect(stock).toHaveLength(1);
    expect(stock[0]!.type).toBe("sauce-bolognaise");
    expect(stock[0]!.qty).toBe(700);
    expect(stock[0]!.origine).toBe("sauce-bolognaise");
    // C'est CE test qui rend vraie la phrase qui a lancé la carte : « si je
    // déstocke la dernière bolognaise, il faut encourager d'en refaire ».
  });

  test("T108 — sans sortie, la base range ce que l'écran aurait montré", async () => {
    // AVANT : `qty × parts / portions` sur la bande brute, soit 350 g pour
    // deux parts d'une bolognaise qui se cuisine EN LOT ENTIER (elle se
    // congèle) — l'écran, lui, disait 700. Maintenant les deux lisent
    // `restesApresTable` : un lot de 4, 2 à table pour un foyer de 2,5, il
    // reste plus que ce que le foyer laisse — 700 × 2 / 1,5.
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 2,
      foyer: { parts: 2.5, mangeurs: [] },
    });
    const [l] = await base.stock.toArray();
    expect(l!.qty).toBeCloseTo((700 * 2) / 1.5);
    expect(l!.band).toBe("3-repas");
  });

  test("T108 — des invités qui vident la cocotte ne laissent rien en base", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 8,
      foyer: { parts: 2.5, mangeurs: [] },
    });
    expect(await base.stock.count()).toBe(0);
  });

  test("EFFET 2 : le bocal quitte VRAIMENT la base", async () => {
    await base.stock.add(lot({ type: "sauce-bolognaise", qty: 700, unite: "g" }));
    await journaliserCuisson(base, { jour: "2026-09-02", repas: "diner", plat: pates, parts: 4 });
    // 700 − 300 = 400 : le lot reste, entamé. C'est la différence entre une
    // prévision (qui recalculait 700 à chaque rendu) et un fait.
    expect((await base.stock.toArray())[0]!.qty).toBe(400);
  });

  test("un lot épuisé disparaît au lieu de tomber à zéro", async () => {
    await base.stock.add(lot({ type: "sauce-bolognaise", qty: 300, unite: "g" }));
    await journaliserCuisson(base, { jour: "2026-09-02", repas: "diner", plat: pates, parts: 4 });
    expect(await base.stock.count()).toBe(0);
  });

  test("UN SEUL BOCAL NE SERT PAS DEUX `accepts` — le bug de jeton reste mort", async () => {
    await base.stock.add(lot({ type: "sauce-bolognaise", qty: 700, unite: "g" }));
    const gourmand = plat({
      id: "gourmand", portions: 4,
      accepts: [
        { type: "sauce-bolognaise", kind: null, qty: { amount: 300, unit: "g" } },
        { type: "sauce-bolognaise", kind: null, qty: { amount: 300, unit: "g" } },
      ],
    } as Partial<Plat> & { id: string });
    await journaliserCuisson(base, { jour: "2026-09-02", repas: "diner", plat: gourmand, parts: 4 });
    // Le second `accepts` ne retrouve rien : un seul lot, déjà servi.
    expect((await base.stock.toArray())[0]!.qty).toBe(400);
  });

  test("EFFET 1 : l'événement porte deux dates et les parts figées", async () => {
    await journaliserCuisson(
      base,
      { jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 3 },
      new Date(2026, 8, 3),
    );
    const [e] = await lireJournal(base);
    expect(e!.sorte).toBe("cuisine");
    expect(e!.jour).toBe("2026-09-01");
    // Saisi deux jours plus tard : c'est `saisi` qui pourra dire « je n'ai rien
    // vu depuis », jamais `jour`.
    expect(e!.saisi).toBe("2026-09-03");
    expect(e!.sorte === "cuisine" && e!.parts).toBe(3);
  });
});

describe("marquer deux fois « fait » ne décrémente pas deux fois", () => {
  test("le créneau se sait cuisiné", async () => {
    expect(await dejaCuisine(base, "2026-09-01", "diner")).toBe(false);
    await journaliserCuisson(base, { jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4 });
    expect(await dejaCuisine(base, "2026-09-01", "diner")).toBe(true);
    // Un autre repas du même jour reste libre.
    expect(await dejaCuisine(base, "2026-09-01", "midi")).toBe(false);
  });
});

describe("une cuisson hors créneau (un plat lu dans Recettes) n'occupe aucun repas", () => {
  test("l'apéro du vendredi ne fait pas « déjà noté » le dîner : il se note, et le dîner aussi", async () => {
    await journaliserCuisson(base, { jour: "2026-09-04", repas: "diner", plat: pates, parts: 4, horsCreneau: true });
    expect(await dejaCuisine(base, "2026-09-04", "diner")).toBe(false);
    await journaliserCuisson(base, { jour: "2026-09-04", repas: "diner", plat: bolognaise, parts: 4 });
    expect(await dejaCuisine(base, "2026-09-04", "diner")).toBe(true);
    const cuissons = (await lireJournal(base)).filter((e) => e.sorte === "cuisine");
    expect(cuissons).toHaveLength(2);
    expect(cuissons.filter((e) => e.sorte === "cuisine" && e.horsCreneau)).toHaveLength(1);
  });
});

describe("T87 — ce qu'on vient de cuisiner refroidit au frigo", () => {
  // LE COMMENTAIRE DISAIT VRAI, LE CODE ÉCRIVAIT FAUX, ET PERSONNE NE LES
  // COMPARAIT. `journaliserCuisson` annonçait depuis T26 « `location: "frigo"`
  // et pas l'espace de destination » — mais `LotStock` n'avait qu'un champ, et
  // c'est la destination qui y allait. Mesuré : 81 des 126 emits du corpus
  // déclarent `espace: congelo`, donc près des deux tiers de ce qu'on cuisine
  // se rangeait au congélateur d'un clic sur « fait ».

  test("la bolognaise sort au frigo, même si sa place est au congélo", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4,
    });
    const [l] = await base.stock.toArray();
    // Les deux champs, et ils ne disent pas la même chose : `espace` est la
    // DESTINATION (le budget du congélateur la compte), `location` est où le
    // bocal se trouve ce soir.
    expect(l!.espace).toBe("congelo");
    expect(l!.location).toBe("frigo");
  });

  test("le lot vieillit donc sur l'horloge du frigo, pas sur les 90 jours", async () => {
    // C'EST LA CONSÉQUENCE QUI COÛTAIT LE PLUS CHER. Un lot cru congelé court
    // sur le forfait du congélateur ; la médiane des `gardeFrigo` de ces 81
    // emits est de 3 jours. Un reste de trois jours qui en vit quatre-vingt-dix
    // ne remonte jamais comme urgent, donc ne se mange jamais à temps.
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4,
    });
    const [l] = await base.stock.toArray();
    const depot = new Depot(
      { frigo: 4, congelo: 90, parType: new Map([["sauce-bolognaise", 3]]) },
      [auModele(l!)],
    );
    const vie = depot.vie(depot.lignes[0]!, new Date("2026-09-05T12:00:00"));
    expect(vie?.source).toBe("type");
    expect(vie?.fenetre).toBe(3);
    expect(vie?.depasse).toBe(true);
  });

  test("un relevé du congélo ne balaye plus ce qui refroidit au frigo", async () => {
    // Le relevé interrogeait l'index `espace`. Un bocal cuisiné le matin y
    // figurait comme congelé : relever le congélateur le soir l'aurait effacé
    // sans jamais l'avoir vu.
    await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4,
    });
    await releverDepot(base, "congelo", []);
    expect(await base.stock.count()).toBe(1);
  });
});

describe("annuler un « fait » touché par erreur", () => {
  test("les lots produits repartent avec l'événement", async () => {
    const id = await journaliserCuisson(base, {
      jour: "2026-09-01", repas: "diner", plat: bolognaise, parts: 4,
    });
    expect(await base.stock.count()).toBe(1);
    await annulerCuisson(base, id);
    expect(await base.stock.count()).toBe(0);
    expect(await base.evenements.count()).toBe(0);
  });
});

describe("T32 — le relevé du dépôt referme le trou du hors-plan", () => {
  test("ce qui n'est pas gardé n'est plus là", async () => {
    const a = await base.stock.add(lot({ type: "ratatouille", espace: "congelo", location: "congelo" }));
    const b = await base.stock.add(lot({ type: "fantome", espace: "congelo", location: "congelo" }));
    await base.stock.add(lot({ type: "reste-frigo", espace: "frigo", location: "frigo" }));
    await releverDepot(base, "congelo", [a as number]);
    const restants = (await base.stock.toArray()).map((l) => l.type).sort();
    // `fantome` est parti, `reste-frigo` n'a pas été touché : un relevé est
    // exhaustif SUR SA ZONE, et pas au-delà.
    expect(restants).toEqual(["ratatouille", "reste-frigo"]);
    void b;
  });
});

describe("T27 — le poids se dérive, il ne se saisit pas", () => {
  const catalogue = {
    gardeManger: {
      denrees: [{ ingredient: "thon-boite", parUnite: { amount: 140, unit: "g" } }],
    },
  } as unknown as Catalogue;

  test("le dernier poids rentré l'emporte sur celui du relevé", async () => {
    await journaliserEntree(base, [
      { ingredient: "thon-boite", unites: 1, parUnite: { amount: 160, unit: "g" }, zone: null, etat: "conserve" },
    ]);
    const evts = await lireJournal(base);
    expect(poidsConnu(catalogue, evts, "thon-boite")).toEqual({ amount: 160, unit: "g" });
  });

  test("sans entrée, le relevé fait foi", () => {
    expect(poidsConnu(catalogue, [], "thon-boite")).toEqual({ amount: 140, unit: "g" });
  });

  test("un id qu'on n'a jamais pesé ne rend rien — on n'invente pas", () => {
    expect(poidsConnu(catalogue, [], "pates")).toBeNull();
  });
});

describe("T99 — la sortie range, et la base l'apprend", () => {
  // LE SEUL ENDROIT DE L'APP QUI PUISSE ÉCRIRE UN `location: "congelo"`.
  // `journaliserCuisson` refroidit tout au frigo depuis T87, sous un commentaire
  // qui dit pourquoi : congeler est un geste que personne n'avait jamais pu
  // déclarer. La sortie le déclare.

  test("la sortie suivie coupe l'emit en deux lots, et le congélateur en reçoit un", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4,
      sortie: "suivie",
      rangement: [
        { emit: 0, location: "frigo", band: "1-repas", qty: 350 },
        { emit: 0, location: "congelo", band: "1-repas", qty: 350 },
      ],
    });
    const stock = await base.stock.toArray();
    expect(stock.map((l) => [l.location, l.qty, l.band])).toEqual([
      ["frigo", 350, "1-repas"],
      ["congelo", 350, "1-repas"],
    ]);
    // La DESTINATION ne bouge pas pour autant : les deux lots se rangent au
    // congélateur, c'est le budget qui le dit, et l'un des deux n'y est pas
    // encore. Les deux champs, et ils ne disent pas la même chose.
    expect(stock.every((l) => l.espace === "congelo")).toBe(true);
    expect(stock.every((l) => l.type === "sauce-bolognaise" && l.origine === "sauce-bolognaise")).toBe(true);
  });

  test("sans sortie, rien ne change — un lot par emit, au frigo", async () => {
    // LA PROMESSE QUI PROTÈGE LE RESTE DE L'APP. Le paramètre est arrivé après
    // dix-huit écrans ; s'il changeait quoi que ce soit quand personne ne le
    // passe, il casserait des chemins que rien ici ne traverse.
    await journaliserCuisson(base, { jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4 });
    const stock = await base.stock.toArray();
    expect(stock).toHaveLength(1);
    expect(stock[0]!.location).toBe("frigo");
    expect(stock[0]!.band).toBe("2-repas");
    expect(stock[0]!.qty).toBe(700);
  });

  test("un rangement vide vaut « personne n'a répondu », pas « rien à ranger »", async () => {
    // Une liste vide est ce que rend un écran qui n'a pas fini de calculer.
    // La lire comme un rangement ferait disparaître les bocaux en silence.
    await journaliserCuisson(base, {
      jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4, rangement: [],
    });
    expect(await base.stock.count()).toBe(1);
  });

  test("la réponse se garde sur l'événement, et son absence en est une", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4, sortie: "autre",
    });
    await journaliserCuisson(base, {
      jour: "2026-09-23", repas: "diner", plat: bolognaise, parts: 4,
    });
    const evts = (await lireJournal(base)).filter((e) => e.sorte === "cuisine");
    expect(evts.map((e) => (e as { sortie?: string }).sortie)).toEqual([undefined, "autre"]);
  });

  test("annuler une cuisson rend les DEUX lots qu'elle a posés", async () => {
    // `annulerCuisson` retrouve ses lots par (origine, born) : couper un emit
    // en deux ne lui fait pas en oublier un.
    const id = await journaliserCuisson(base, {
      jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4,
      sortie: "suivie",
      rangement: [
        { emit: 0, location: "frigo", band: "1-repas", qty: 350 },
        { emit: 0, location: "congelo", band: "1-repas", qty: 350 },
      ],
    });
    expect(await base.stock.count()).toBe(2);
    await annulerCuisson(base, id);
    expect(await base.stock.count()).toBe(0);
  });

  test("un emit qui n'existe pas ne fabrique pas de lot fantôme", async () => {
    await journaliserCuisson(base, {
      jour: "2026-09-24", repas: "diner", plat: bolognaise, parts: 4,
      rangement: [{ emit: 7, location: "congelo", band: "1-repas", qty: 100 }],
    });
    expect(await base.stock.count()).toBe(0);
  });
});

// T153 — LES LENTILLES CUITES DU CONGÉLO RESTAIENT DANS L'APP (T146 ouvert).
describe("T153 — un accepts prend ce que la fiche cuisine, sur plusieurs lots, et finit les fonds", () => {
  const burgers = plat({
    id: "burgers-test",
    portions: 4,
    emits: [{ type: "burgers", kind: "reste-plat", qty: null, band: "1-repas", espace: "frigo", congelo: true, gardeFrigo: 3 }],
    accepts: [{ type: "lentilles-vertes-cuites", kind: null, qty: { amount: 400, unit: "g" } }],
  } as Partial<Plat> & { id: string });
  const lentilles = (o: Partial<LotStock>) =>
    lot({ type: "lentilles-vertes-cuites", qty: 300, unite: "g", band: "2-repas", ...o });

  test("150 g au frigo et 300 g au congélo : les burgers prennent les deux", async () => {
    await base.stock.bulkAdd([lentilles({ location: "congelo", born: "2026-10-03" }), lentilles({ qty: 150, band: "1-repas", location: "frigo", born: "2026-10-20" })]);
    await journaliserCuisson(base, { jour: "2026-10-21", repas: "diner", plat: burgers, parts: 2.5 });
    expect((await base.stock.toArray()).filter((l) => l.type === "lentilles-vertes-cuites")).toEqual([]);
  });

  test("un lot de 1,2 kg en garde 800 g, et sa bande suit", async () => {
    await base.stock.add(lentilles({ qty: 1200, band: "3-repas", location: "frigo" }));
    await journaliserCuisson(base, { jour: "2026-10-21", repas: "diner", plat: burgers, parts: 2.5 });
    const [l] = (await base.stock.toArray()).filter((x) => x.type === "lentilles-vertes-cuites");
    expect(l).toMatchObject({ qty: 800, band: "2-repas" });
  });
});

describe("« jetés, ou mangés ? » — la réponse au journal", () => {
  test("elle s'écrit datée, se relit, et s'annule en retirant l'observation", async () => {
    const id = await direLeDevenir(base, "banane", "jete", new Date("2026-10-19T12:00:00"));
    const [e] = await lireJournal(base);
    expect(e).toMatchObject({ sorte: "devenir", ingredient: "banane", devenu: "jete", jour: "2026-10-19", saisi: "2026-10-19" });
    await annulerEvenement(base, id);
    expect(await lireJournal(base)).toEqual([]);
  });
});
