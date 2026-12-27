import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { CatalogueInvalide, lireCatalogue } from "./catalogue";
import { ceQuOuvre } from "./noeuds";
import type { Catalogue, Noeud } from "./types";

const brut = () => JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as Record<string, unknown>;
const catalogue: Catalogue = lireCatalogue(brut());
const noeud = (id: string): Noeud => {
  const n = catalogue.noeuds.find((x) => x.id === id);
  if (!n) throw new Error(`nœud absent : ${id}`);
  return n;
};
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);
/** Ce que le foyer possède d'après l'export, moins ce qu'on retire pour la
 *  démonstration. */
const acquisSans = (...retire: string[]) =>
  new Set(catalogue.noeuds.filter((n) => n.acquis && !retire.includes(n.id)).map((n) => n.id));

describe("les nœuds de l'export", () => {
  test("portent les nœuds attendus, chacun avec son acte", () => {
    for (const id of [
      "bocaux-a-joint", "lacto-fermentation", "autocuiseur", "gaufrier",
      "machine-sous-vide", "pate-feuilletee-maison", "bouillon-maison",
    ])
      expect(noeud(id).acte.length).toBeGreaterThan(10);
    expect(noeud("lacto-fermentation").prerequis).toEqual(["bocaux-a-joint"]);
    expect(noeud("lacto-fermentation").genre).toBe("savoir-faire");
    expect(noeud("bouillon-maison").cout).toBeNull();
    expect(noeud("gaufrier").cout).toEqual({ min: 20, max: 80 });
  });

  test("un nœud possédé d'après l'équipement sort acquis, les autres non", () => {
    expect(noeud("gaufrier").acquis).toBe(true);
    expect(noeud("bocaux-a-joint").acquis).toBe(false);
    expect(noeud("lacto-fermentation").acquis).toBe(false);
  });

  test("une conservation verrouillée nomme l'outil qui manque par le kit de son nœud", () => {
    const manque = (id: string) => catalogue.conservation.find((m) => m.id === id)?.manque;
    expect(manque("sous-vide-frigo")).toBe("machine à mise sous vide (à cloche ou à aspiration)");
    expect(manque("bocal-sous-pression")).toBe("autocuiseur/stérilisateur avec manomètre");
    expect(manque("sechage")).toBe("déshydrateur (ou four à très basse température)");
    // Sans `kit`, le titre court suffit.
    expect(manque("lacto-fermentation")).toBe("bocaux à joint caoutchouc");
  });

  test("les chaînes de repli sont exportées, avec ce que le foyer possède", () => {
    expect(catalogue.chaines["gaufrier"]?.[0]?.outil).toBe("gaufrier");
    expect(catalogue.chaines["chop-coarse"]?.length).toBeGreaterThan(1);
    expect(catalogue.chaines["weigh"]?.at(-1)?.outil).toBe("none");
  });
});

describe("ceQuOuvre", () => {
  test("le gaufrier ouvre les recettes de gaufres du corpus", () => {
    const o = ceQuOuvre(noeud("gaufrier"), catalogue, acquisSans("gaufrier"));
    expect(o.dit).toBeNull();
    const gaufres = catalogue.plats
      .filter((p) => p.steps.some((s) => s.needs.includes("gaufrier"))).map((p) => p.id);
    expect(gaufres.length).toBeGreaterThan(3);
    expect(ids(o.recettes).sort()).toEqual(gaufres.sort());
  });

  test("les bocaux seuls n'ouvrent pas la lacto-fermentation", () => {
    const o = ceQuOuvre(noeud("bocaux-a-joint"), catalogue, acquisSans());
    expect(ids(o.conservations)).not.toContain("lacto-fermentation");
    expect(o.recettes).toEqual([]);
  });

  test("les bocaux et la lacto-fermentation ensemble l'ouvrent", () => {
    const o = ceQuOuvre(noeud("lacto-fermentation"), catalogue, new Set([...acquisSans(), "bocaux-a-joint"]));
    expect(o.dit).toBeNull();
    expect(ids(o.conservations)).toEqual(["lacto-fermentation"]);
  });

  test("sans ses prérequis, un nœud n'ouvre rien et dit ce qui vient d'abord", () => {
    const o = ceQuOuvre(noeud("lacto-fermentation"), catalogue, acquisSans());
    expect(o.conservations).toEqual([]);
    expect(o.recettes).toEqual([]);
    expect(ids(o.dAbord)).toEqual(["bocaux-a-joint"]);
    expect(o.dit).toBe("d'abord : Bocaux à joint caoutchouc");
  });

  test("un savoir-faire coché sans son outil ne compte pas", () => {
    const seul = new Set([...acquisSans(), "lacto-fermentation"]);
    const o = ceQuOuvre(noeud("bocaux-a-joint"), catalogue, seul);
    expect(ids(o.conservations)).toEqual(["lacto-fermentation"]);
  });

  test("un nœud déjà acquis n'ouvre rien de nouveau", () => {
    for (const n of catalogue.noeuds.filter((x) => x.acquis)) {
      const o = ceQuOuvre(n, catalogue, acquisSans());
      expect(o).toEqual({ dAbord: [], recettes: [], conservations: [], ameliore: [], dit: null });
    }
  });

  test("le gaufrier acquis n'ouvre rien : les gaufres sont déjà faisables", () => {
    expect(ceQuOuvre(noeud("gaufrier"), catalogue, acquisSans()).recettes).toEqual([]);
  });

  test("la machine sous vide n'ouvre rien seule, le savoir-faire ensuite ouvre le sous-vide", () => {
    expect(ids(ceQuOuvre(noeud("machine-sous-vide"), catalogue, acquisSans()).conservations)).toEqual([]);
    const o = ceQuOuvre(noeud("mise-sous-vide"), catalogue, new Set([...acquisSans(), "machine-sous-vide"]));
    expect(ids(o.conservations)).toEqual(["sous-vide-frigo"]);
  });
});

describe("le chargeur valide les nœuds à la frontière", () => {
  const avec = (f: (n: Record<string, unknown>[]) => void) => {
    const b = brut();
    f(b["noeuds"] as Record<string, unknown>[]);
    return () => lireCatalogue(b);
  };

  test("un genre inconnu dit où", () => {
    expect(avec((n) => { n[0]!["genre"] = "machin"; })).toThrow(/noeuds\[0\]\.genre/);
  });
  test("un domaine inconnu dit où", () => {
    expect(avec((n) => { n[1]!["domaine"] = "cave"; })).toThrow(/noeuds\[1\]\.domaine/);
  });
  test("un prérequis inconnu dit où", () => {
    expect(avec((n) => { n[2]!["prerequis"] = ["fantome"]; })).toThrow(/noeuds\[2\]\.prerequis\[0\]/);
  });
  test("une capacité inconnue dit où", () => {
    expect(avec((n) => { n[0]!["capacites"] = ["telekinesie"]; })).toThrow(/noeuds\[0\]\.capacites\[0\]/);
  });
  test("le domaine jardin est accepté par le type", () => {
    expect(avec((n) => { n[0]!["domaine"] = "jardin"; })).not.toThrow();
  });
  test("c'est bien une CatalogueInvalide", () => {
    expect(avec((n) => { n[0]!["genre"] = "x"; })).toThrow(CatalogueInvalide);
  });
});

describe("un savoir-faire qui améliore", () => {
  test("l'export dit l'ingrédient acheté qu'il remplace et la base du catalogue", () => {
    expect(noeud("bouillon-maison").remplace).toMatchObject({ ingredient: "bouillon-legumes", base: "bouillon-legumes-maison" });
    expect(noeud("pate-feuilletee-maison").remplace).toMatchObject({ ingredient: "pate-feuilletee", base: "pate-feuilletee-maison" });
    for (const id of ["bouillon-legumes-maison", "pate-feuilletee-maison"])
      expect(catalogue.plats.find((p) => p.id === id)?.role).toBe("base");
    expect(noeud("gaufrier").remplace).toBeUndefined();
  });

  test("il n'ouvre rien mais rend meilleures les recettes qui employaient l'achat", () => {
    const o = ceQuOuvre(noeud("bouillon-maison"), catalogue, acquisSans());
    expect(o.recettes).toEqual([]);
    expect(o.ameliore.length).toBeGreaterThan(3);
    for (const r of o.ameliore) {
      const p = catalogue.plats.find((x) => x.id === r.id)!;
      expect(p.ingredients.some((x) => x.id === "bouillon-legumes")).toBe(true);
    }
    expect(ids(ceQuOuvre(noeud("pate-feuilletee-maison"), catalogue, acquisSans()).ameliore)).toContain("tarte-tomates-meme");
  });

  test("une base que le catalogue n'a pas est refusée au chargement", () => {
    const b = brut();
    const noeuds = (b["noeuds"] as { id: string; remplace?: object }[]).map((n) =>
      n.id === "bouillon-maison" ? { ...n, remplace: { ...n.remplace, base: "bouillon-inconnu" } } : n,
    );
    expect(() => lireCatalogue({ ...b, noeuds })).toThrow(CatalogueInvalide);
  });
});
