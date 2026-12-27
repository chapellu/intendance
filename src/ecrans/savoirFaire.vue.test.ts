// Ce que « Ce qu'on sait faire » dit — les phrases, et ce qui n'y figure pas.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { jourISO } from "../db";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import type { Catalogue, Noeud } from "../model/types";
import type { CleCreneau } from "../nav/routes";
import { creneauDeLecture } from "./repertoire.vue";
import { creneauDeLaFiche, genreEnClair, phraseCout, phraseOuvre, vueSavoirFaire } from "./savoirFaire.vue";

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
  return { noeuds, plats, conservation: [], chaines: {}, capacitesNatives: [] } as unknown as Catalogue;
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

  test("les acquis sont des titres, sans rien d'autre", () => {
    expect(vue.acquis).toEqual(["Gaufrier"]);
  });

  test("un nœud qui n'ouvre rien est absent", () => {
    expect(vue.pasEncore.map((l) => l.titre)).toEqual(["Bocaux", "Stériliser"]);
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
    expect(vue.acquis).toEqual(["Cocotte 7,5 L", "Congélateur", "Gaufrier", "Congeler en portions"]);
  });

  test("un équipement qui est un nœud non acquis reste dans « Pas encore »", () => {
    const vue = vueSavoirFaire(avecFoyer([noeud({ id: "gaufrier", titre: "Gaufrier" })]));
    expect(vue.acquis).toEqual(["Cocotte 7,5 L", "Congélateur"]);
    expect(vue.pasEncore.map((l) => l.titre)).toEqual(["Gaufrier"]);
    expect(vue.pasEncore[0]!.recettes).toEqual([{ id: "p", titre: "Plat p" }]);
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
