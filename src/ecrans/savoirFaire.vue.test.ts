// Ce que « Ce qu'on sait faire » dit — les phrases, et ce qui n'y figure pas.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { jourISO } from "../db";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import type { Catalogue, Noeud } from "../model/types";
import type { CleCreneau } from "../nav/routes";
import { creneauDeLecture } from "./repertoire.vue";
import { avecDeclarations } from "../model/acquisitions";
import { creneauDeLaFiche, genreEnClair, phraseAmeliore, phraseCout, phraseOuverte, phraseOuvre, poidsDuPas, vueSavoirFaire } from "./savoirFaire.vue";

const noeud = (o: Partial<Noeud> & { id: string }): Noeud => ({
  titre: o.id,
  genre: "outil",
  domaine: "cuisine",
  capacites: [o.id],
  prerequis: [],
  cout: null,
  acte: "faire la chose",
  acquis: false,
  ...o,
});

const plat = (id: string, needs: string[]) => ({ id, titre: `Plat ${id}`, steps: [{ needs }] });

function catalogue(noeuds: Noeud[], plats: ReturnType<typeof plat>[]): Catalogue {
  return {
    noeuds,
    plats,
    conservation: [],
    chaines: {},
    capacitesNatives: [],
    foyer: { outils: {} },
    gardeManger: { denrees: [] },
  } as unknown as Catalogue;
}

describe("les phrases", () => {
  test("le genre se dit en clair", () => {
    expect(genreEnClair("outil")).toBe("un outil");
    expect(genreEnClair("savoir-faire")).toBe("un savoir-faire");
  });
  test("la fourchette et ce que ça ouvre", () => {
    expect(phraseCout({ min: 20, max: 30 })).toBe("environ 20–30 €");
    expect(phraseCout({ min: 15, max: 15 })).toBe("environ 15 €");
    expect(phraseCout(null)).toBeNull();
    expect(phraseOuvre(1, [])).toBe("ouvre 1 recette");
    expect(phraseOuvre(4, ["sous vide"])).toBe("ouvre 4 recettes, garde sous vide");
    expect(phraseOuvre(0, ["sous vide"])).toBe("garde sous vide");
  });
  test("ce qui vient de s'ouvrir, en une ligne", () => {
    const r = (t: string) => ({ titre: t });
    expect(phraseOuverte([r("A"), r("B"), r("C"), r("D")], [], [])).toBe("4 recettes de plus, dont A, B");
    expect(phraseOuverte([r("A")], [], [])).toBe("1 recette de plus : A");
    expect(phraseOuverte([], ["en lacto-fermentation"], [])).toBe("Se garde aussi en lacto-fermentation");
    expect(phraseOuverte([], [], ["Stériliser"])).toBe("Se déclare maintenant : Stériliser");
    expect(phraseOuverte([], [], [])).toBe("Rien de plus ne s’ouvre pour l’instant.");
  });
});

describe("la vue", () => {
  const cat = catalogue(
    [
      noeud({ id: "a", titre: "Gaufrier", acquis: true }),
      noeud({ id: "b", titre: "Bocaux", cout: { min: 10, max: 40 } }),
      noeud({ id: "c", titre: "Stériliser", genre: "savoir-faire", prerequis: ["b"], acte: "fermer un bocal" }),
      noeud({ id: "d", titre: "Inutile" }),
    ],
    [plat("p1", ["b"]), plat("p2", ["c"]), plat("p3", ["a"])],
  );
  const vue = vueSavoirFaire(cat);

  test("les acquis sont des titres, et ce que dit le catalogue ne se rend pas", () => {
    expect(vue.acquis).toEqual([{ id: "a", titre: "Gaufrier", rendable: false, emporte: [] }]);
  });

  test("un nœud qui n'ouvre rien est absent", () => {
    expect(vue.pasEncore.map((l) => l.titre)).toEqual(["Bocaux", "Stériliser"]);
  });

  test("chaque ligne a son geste ; inactif, il dit pourquoi", () => {
    expect(vue.pasEncore.map((l) => [l.geste, l.raison])).toEqual([
      ["On l’a", null],
      ["On sait faire", "D'abord : Bocaux."],
    ]);
    expect(vue.pasEncore[0]!.apresGeste).toBe("1 recette de plus : Plat p1 ; se déclare maintenant : Stériliser");
  });

  test("un outil dit son titre, son genre, ce qu'il ouvre et son coût", () => {
    const b = vue.pasEncore[0]!;
    expect(b).toMatchObject({ genre: "un outil", ouvre: "ouvre 1 recette", cout: "environ 10–40 €", dAbord: null, acte: null });
    expect(b.recettes).toEqual([{ id: "p1", titre: "Plat p1" }]);
  });

  test("un savoir-faire dit l'acte et ce qui manque d'abord", () => {
    const c = vue.pasEncore[1]!;
    expect(c).toMatchObject({ genre: "un savoir-faire", cout: null, dAbord: "d'abord : Bocaux", acte: "fermer un bocal" });
    expect(c.recettes.map((r) => r.id)).toEqual(["p2"]);
  });
});

describe("ce qu'on a", () => {
  const outil = (id: string, label: string) => ({ id, label, reecrit: null, deltaMin: 0 });
  const avecFoyer = (noeuds: Noeud[]): Catalogue =>
    ({
      ...catalogue(noeuds, [plat("p", ["gaufrier"])]),
      foyer: {
        outils: {
          "simmer-large": outil("cocotte", "cocotte 7,5 L"),
          steam: outil("cocotte", "cocotte 7,5 L"),
          congeler: outil("congelateur", "congélateur"),
          gaufrier: outil("gaufrier", "gaufrier multi-plaques"),
          absent: { id: null, label: null, reecrit: null, deltaMin: 0 },
        },
      },
    }) as unknown as Catalogue;

  test("les outils du foyer en sont, une fois chacun, avant les savoir-faire", () => {
    const vue = vueSavoirFaire(
      avecFoyer([
        noeud({ id: "gaufrier", titre: "Gaufrier", acquis: true }),
        noeud({ id: "geler", titre: "Congeler en portions", genre: "savoir-faire", acquis: true }),
      ]),
    );
    expect(vue.acquis.map((a) => a.titre)).toEqual(["Cocotte 7,5 L", "Congélateur", "Gaufrier", "Congeler en portions"]);
  });

  test("un équipement qui est un nœud non acquis reste dans « Pas encore »", () => {
    const vue = vueSavoirFaire(avecFoyer([noeud({ id: "gaufrier", titre: "Gaufrier" })]));
    expect(vue.acquis.map((a) => a.titre)).toEqual(["Cocotte 7,5 L", "Congélateur"]);
    expect(vue.pasEncore.map((l) => l.titre)).toEqual(["Gaufrier"]);
    expect(vue.pasEncore[0]!.recettes).toEqual([{ id: "p", titre: "Plat p" }]);
  });
});

describe("un outil qui n'ouvre rien seul, mais vient d'abord", () => {
  const cat = catalogue(
    [
      noeud({ id: "bocaux", titre: "Bocaux", capacites: [] }),
      noeud({ id: "lacto", titre: "Lacto-fermenter", genre: "savoir-faire", prerequis: ["bocaux"] }),
      noeud({ id: "seul", titre: "Inutile", capacites: [] }),
    ],
    [plat("p", ["lacto"])],
  );

  test("il se montre après ce qui ouvre, et se déclare", () => {
    const vue = vueSavoirFaire(cat);
    expect(vue.pasEncore.map((l) => [l.titre, l.ouvre, l.raison])).toEqual([
      ["Lacto-fermenter", "ouvre 1 recette", "D'abord : Bocaux."],
      ["Bocaux", "sert d’abord à : Lacto-fermenter", null],
    ]);
    expect(vue.pasEncore[1]!.apresGeste).toBe("Se déclare maintenant : Lacto-fermenter");
  });

  test("déclaré, il passe dans « On a » et se rend ; rendre emporte ce qui tient dessus", () => {
    const apres = vueSavoirFaire(avecDeclarations(cat, [{ noeud: "bocaux", le: "2026-12-28" }, { noeud: "lacto", le: "2026-12-28" }]));
    expect(apres.pasEncore).toEqual([]);
    expect(apres.acquis).toEqual([
      { id: "bocaux", titre: "Bocaux", rendable: true, emporte: ["bocaux", "lacto"] },
      { id: "lacto", titre: "Lacto-fermenter", rendable: true, emporte: ["lacto"] },
    ]);
  });
});

describe("le foyer réel", () => {
  const vrai = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
  test("chaque outil préalable d'une ligne se déclare depuis l'écran", () => {
    const vue = vueSavoirFaire(vrai);
    const montres = new Set(vue.pasEncore.map((l) => l.id));
    for (const n of vrai.noeuds)
      if (!n.acquis && montres.has(n.id)) for (const p of n.prerequis) expect(montres.has(p) || vrai.noeuds.find((x) => x.id === p)!.acquis).toBe(true);
    expect(montres.has("bocaux-a-joint")).toBe(true);
  });
});

describe("chaque recette ouverte mène à sa fiche", () => {
  const vrai = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
  const plat = vrai.plats.find((p) => p.steps.length > 0)!;
  const nouveau = () => creerJeu(vrai, 7, new Date("2026-08-17T12:00:00Z"));
  const indexDe = (jeu: Jeu, c: CleCreneau) =>
    jeu.creneaux.findIndex((x) => jourISO(jeu.jours[x.jour]!.date) === c.jour && x.repas === c.repas);

  test("d'ordinaire, le créneau où on la lit sans ouvrir de guide", () => {
    const jeu = nouveau();
    expect(creneauDeLaFiche(jeu, plat.id)).toEqual(creneauDeLecture(jeu, plat.id));
  });

  test("même quand tous les créneaux la portent déjà", () => {
    const jeu = nouveau();
    jeu.choix = jeu.choix.map(() => plat.id);
    expect(creneauDeLecture(jeu, plat.id)).toBeNull();
    const c = creneauDeLaFiche(jeu, plat.id)!;
    expect(jeu.choix[indexDe(jeu, c)]).toBe(plat.id);
  });

  test("une fenêtre sans créneau n'a pas de fiche", () => {
    const jeu = nouveau();
    jeu.creneaux = [];
    jeu.choix = [];
    expect(creneauDeLaFiche(jeu, plat.id)).toBeNull();
  });
});

describe("ce qu'un savoir-faire améliore", () => {
  const remplace = { ingredient: "cube", base: "bouillon", pour: { pièce: { amount: 50, unit: "cl" } } };
  const platAvec = (id: string, ingredient: string) => ({
    id, titre: `Plat ${id}`, steps: [{ needs: [] }], ingredients: [{ id: ingredient }],
  });
  const cat = (noeuds: Noeud[], plats: unknown[]): Catalogue =>
    ({ noeuds, plats, conservation: [], chaines: {}, capacitesNatives: [], rayons: { aliases: {} }, foyer: { outils: {} } }) as unknown as Catalogue;

  test("la phrase s'accorde", () => {
    expect(phraseAmeliore(1)).toBe("rend meilleure 1 recette");
    expect(phraseAmeliore(7)).toBe("rend meilleures 7 recettes");
    expect(phraseOuvre(2, [], 7)).toBe("ouvre 2 recettes, rend meilleures 7 recettes");
    expect(phraseOuvre(0, [], 3)).toBe("rend meilleures 3 recettes");
  });

  test("une recette améliorée pèse moins qu'une recette ouverte", () => {
    expect(poidsDuPas(1, 0, 0)).toBeGreaterThan(poidsDuPas(0, 0, 3));
    expect(poidsDuPas(0, 0, 4)).toBe(poidsDuPas(1, 0, 0));
  });

  const sf = noeud({ id: "sf", titre: "Bouillon", genre: "savoir-faire", capacites: [], remplace });
  const plats = [
    ...["a", "b", "c", "d", "e", "f", "g"].map((x) => platAvec(`p${x}`, "cube")),
    platAvec("autre", "sel"),
    { ...plat("ouvert", ["gaufrier"]), ingredients: [] },
  ];

  test("il figure dans « Pas encore » en disant ce qu'il améliore, sans rien ouvrir", () => {
    const vue = vueSavoirFaire(cat([sf], plats));
    expect(vue.pasEncore).toHaveLength(1);
    expect(vue.pasEncore[0]).toMatchObject({ ouvre: "rend meilleures 7 recettes", recettes: [] });
    expect(vue.pasEncore[0]!.ameliore).toHaveLength(7);
  });

  test("le prochain pas : une recette ouverte passe devant sept améliorées", () => {
    const gaufrier = noeud({ id: "gaufrier", titre: "Gaufrier", capacites: ["gaufrier"] });
    const vue = vueSavoirFaire(cat([sf, gaufrier], plats));
    expect(vue.pasEncore.map((l) => l.id)).toEqual(["sf", "gaufrier"]);
    const deux = [...plats, ...["ouvert2", "ouvert3"].map((id) => ({ ...plat(id, ["gaufrier"]), ingredients: [] }))];
    expect(vueSavoirFaire(cat([sf, gaufrier], deux)).pasEncore.map((l) => l.id)).toEqual(["gaufrier", "sf"]);
  });

  test("acquis, il le dit aussi dans « On a » ; sans ingrédient remplacé, rien de plus", () => {
    const vue = vueSavoirFaire(cat([{ ...sf, acquis: true }], plats));
    expect(vue.acquis).toEqual([{ id: "sf", titre: "Bouillon", mieux: "rend meilleures 7 recettes", rendable: false, emporte: [] }]);
    expect(vue.pasEncore).toEqual([]);
    const nu = noeud({ id: "nu", titre: "Nu", genre: "savoir-faire", capacites: [], acquis: true });
    expect(vueSavoirFaire(cat([nu], plats)).acquis).toEqual([{ id: "nu", titre: "Nu", rendable: false, emporte: [] }]);
  });

  test("« On sait faire » dit les recettes rendues meilleures, et déclaré, il se rend", () => {
    const [l] = vueSavoirFaire(cat([sf], plats)).pasEncore;
    expect(l).toMatchObject({ geste: "On sait faire", raison: null });
    expect(l!.apresGeste).toBe("Rend meilleures 7 recettes, dont Plat pa, Plat pb");
    expect(phraseOuverte([], [], [], [{ titre: "A" }])).toBe("Rend meilleure 1 recette : A");
    const vue = vueSavoirFaire({ ...cat([sf], plats), noeuds: [{ ...sf, acquis: true, declareLe: "2026-12-28" }] });
    expect(vue.acquis).toEqual([{ id: "sf", titre: "Bouillon", mieux: "rend meilleures 7 recettes", rendable: true, emporte: ["sf"] }]);
  });
});
