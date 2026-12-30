// Ce qu'une déclaration change au catalogue : les étapes, les recettes, la
// conservation — et rien de ce que l'export avait déjà résolu.
//
// LE FOYER SANS GAUFRIER EST UN VRAI FOYER SANS GAUFRIER. Le catalogue réel en
// possède un, donc on le retire PARTOUT où l'export le dit : le nœud n'est plus
// acquis ET `foyer.outils.gaufrier` ne nomme plus rien, comme si
// `household.yaml` ne le portait pas. Ne retirer que le premier laisserait la
// recette cuisinable avant le geste, et le test ne prouverait rien.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { outilDe } from "../ecrans/cuisiner.vue";
import { vueDuRepertoire } from "../ecrans/repertoire.vue";
import { avecDeclarations, outilDeclare, outilsQuiManquent, outilsQuiManquentALEtape } from "./acquisitions";
import { aSauverVue } from "../ecrans/stock.vue";
import { lireCatalogue } from "./catalogue";
import { creerJeu } from "./jeu";
import { comptoir } from "./scoring";
import type { Catalogue } from "./types";

const BRUT = JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as {
  noeuds: { id: string; acquis: boolean }[];
  foyer: { outils: Record<string, unknown> };
};
const vrai = lireCatalogue(BRUT);
const sansGaufrier = lireCatalogue({
  ...BRUT,
  noeuds: BRUT.noeuds.map((n) => (n.id === "gaufrier" ? { ...n, acquis: false } : n)),
  foyer: { ...BRUT.foyer, outils: { ...BRUT.foyer.outils, gaufrier: { id: null, label: null, reecrit: null, deltaMin: 0 } } },
});
const gaufres = sansGaufrier.plats.filter((p) => p.steps.some((s) => s.needs.includes("gaufrier")));
const le = "2026-12-28";

describe("le catalogue tel qu'exporté", () => {
  test("sans déclaration, il ressort tel quel", () => {
    expect(avecDeclarations(vrai, [])).toBe(vrai);
  });
  test("aucune recette du foyer réel ne manque d'outil", () => {
    const manque = outilsQuiManquent(vrai);
    expect(vrai.plats.filter((p) => manque(p).length).map((p) => p.id)).toEqual([]);
  });
  test("déclarer un nœud que le catalogue donne déjà acquis ne change rien", () => {
    const c = avecDeclarations(vrai, [{ noeud: "gaufrier", le }, { noeud: "inconnu", le }]);
    expect(c).toBe(vrai);
  });
});

describe("un gaufrier déclaré", () => {
  const avec = avecDeclarations(sansGaufrier, [{ noeud: "gaufrier", le }]);

  test("avant : les gaufres manquent de leur outil, et le guide se tait", () => {
    expect(gaufres.length).toBeGreaterThan(0);
    for (const p of gaufres) expect(outilsQuiManquent(sansGaufrier)(p)).toEqual(["Gaufrier"]);
    const e = gaufres[0]!.steps.find((s) => s.needs.includes("gaufrier"))!;
    expect(outilDe(sansGaufrier.foyer, e)).toBeNull();
    expect(outilsQuiManquentALEtape(sansGaufrier)(e)).toEqual(["Gaufrier"]);
  });

  test("après : elles se font, et l'étape nomme le gaufrier", () => {
    for (const p of gaufres) expect(outilsQuiManquent(avec)(p)).toEqual([]);
    const e = gaufres[0]!.steps.find((s) => s.needs.includes("gaufrier"))!;
    expect(outilDe(avec.foyer, e)).toEqual({ texte: "gaufrier", methode: false });
    expect(outilsQuiManquentALEtape(avec)(e)).toEqual([]);
    // Il répète la chauffe (« Gaufrier ») et se nomme quand même : il est déclaré.
    expect(outilDeclare(avec, e)).toBe(true);
    expect(outilDeclare(vrai, e)).toBe(false);
  });

  test("un savoir-faire qui manque se nomme par son titre, puis se tait une fois déclaré", () => {
    const cap = "sechage";
    const n = vrai.noeuds.find((x) => x.capacites.includes(cap))!;
    const seche = { ...gaufres[0]!, steps: [{ ...gaufres[0]!.steps[0]!, needs: [cap] }] };
    const c: Catalogue = { ...vrai, foyer: { ...vrai.foyer, outils: { ...vrai.foyer.outils, [cap]: { id: null, label: null, reecrit: null, deltaMin: 0 } } } };
    expect(outilsQuiManquent(c)(seche)).toEqual([n.titre]);
    const su = avecDeclarations(c, [...n.prerequis, n.id].map((noeud) => ({ noeud, le })));
    expect(outilsQuiManquent(su)(seche)).toEqual([]);
  });

  test("le nœud est acquis, daté, et le reste du foyer n'a pas bougé", () => {
    expect(avec.noeuds.find((n) => n.id === "gaufrier")).toMatchObject({ acquis: true, declareLe: le });
    const autres = Object.keys(sansGaufrier.foyer.outils).filter((k) => k !== "gaufrier");
    for (const k of autres) expect(avec.foyer.outils[k]).toBe(sansGaufrier.foyer.outils[k]);
    expect(avec.plats).toBe(sansGaufrier.plats);
  });

  test("la proposition les écarte sans lui, et les reprend avec", () => {
    const ecart = (c: Catalogue, id: string) => {
      const jeu = creerJeu(c, 7, new Date("2026-08-17T12:00:00Z"));
      const p = c.plats.find((x) => x.id === id)!;
      return comptoir(jeu, jeu.choix, 0)!.ecarts(p).filter((x) => x.cle === "outil");
    };
    expect(ecart(sansGaufrier, gaufres[0]!.id)).toEqual([{ cle: "outil", texte: "il faut : gaufrier — pas encore à la maison" }]);
    expect(ecart(avec, gaufres[0]!.id)).toEqual([]);
  });

  test("le répertoire dit l'outil qui manque, puis plus rien", () => {
    const ligne = (c: Catalogue) =>
      vueDuRepertoire(c.plats, "", "nom", new Map(), outilsQuiManquent(c))
        .groupes.flatMap((g) => g.lignes)
        .find((l) => l.plat.id === gaufres[0]!.id)!;
    expect(ligne(sansGaufrier).outil).toBe("il faut : gaufrier");
    expect(ligne(avec).outil).toBeNull();
  });
});

describe("un savoir-faire et son outil", () => {
  test("déclaré sans son outil, il ne compte pas", () => {
    const c = avecDeclarations(vrai, [{ noeud: "lacto-fermentation", le }]);
    expect(c.noeuds.find((n) => n.id === "lacto-fermentation")).toMatchObject({ acquis: false, declareLe: le });
    expect(c.conservation.find((x) => x.id === "lacto-fermentation")!.acquis).toBe(false);
  });

  test("avec ses bocaux, la conservation s'ouvre — au catalogue comme au garde-manger", () => {
    const c = avecDeclarations(vrai, [
      { noeud: "bocaux-a-joint", le },
      { noeud: "lacto-fermentation", le },
    ]);
    expect(c.conservation.find((x) => x.id === "lacto-fermentation")!.acquis).toBe(true);
    const denrees = c.gardeManger.denrees.filter((d) => d.conservations.some((x) => x.id === "lacto-fermentation"));
    expect(denrees.length).toBeGreaterThan(0);
    for (const d of denrees) expect(d.conservations.find((x) => x.id === "lacto-fermentation")!.acquis).toBe(true);
    // Ce qui n'est pas débloqué reste verrouillé.
    expect(c.conservation.find((x) => x.id === "sous-vide-frigo")!.acquis).toBe(false);
  });

  test("au stock, la lacto-fermentation passe du verrou à la conservation possible", () => {
    // `garde` vidée : l'ail et l'oignon tiennent assez pour ne jamais presser
    // dans le foyer réel ; ici ils pressent, pour que la ligne existe.
    const presse = { ...vrai, garde: [] };
    const reste = presse.gardeManger.denrees.map((d) => d.ingredient);
    const ligne = (c: Catalogue) => aSauverVue(c, reste).find((l) => l.cle === "oignon")!;
    const avant = ligne(presse);
    expect(avant.debloquer).toMatch(/Lacto-fermenter/);
    expect(avant.conserver).not.toMatch(/lacto-fermentation/);
    const apres = ligne(
      avecDeclarations(presse, [
        { noeud: "bocaux-a-joint", le },
        { noeud: "lacto-fermentation", le },
      ]),
    );
    expect(apres.conserver).toMatch(/en lacto-fermentation/);
    expect(apres.debloquer).not.toMatch(/Lacto-fermenter/);
  });
});
