// T230 — deux fois « jetés » de suite : la proposition d'en prendre moins, et la
// cible du rachat qui passe du `jusqua` au minimum.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lireCatalogue } from "./catalogue";
import type { Evenement } from "./journal";
import { contexte, rejouer } from "./journal";
import { aProposerMoins, reponsesDe } from "./moinsRacheter";
import { sousLeurPlancher } from "./plancherGardeManger";
import type { Catalogue } from "./types";

const catalogue: Catalogue = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")));
const DENREE = "yaourt-nature";
const d = catalogue.fond.denrees.find((x) => x.ingredient === DENREE)!;

const reponse = (devenu: "jete" | "mange", n: number, ingredient = DENREE): Evenement => ({
  sorte: "devenir",
  ingredient,
  devenu,
  jour: `2026-10-${String(10 + n).padStart(2, "0")}`,
  saisi: `2026-10-${String(10 + n).padStart(2, "0")}`,
  maj: n,
});
const propose = (evts: Evenement[], actifs: string[] = [], refus: [string, number][] = []) =>
  aProposerMoins(catalogue, evts, new Set(actifs), new Map(refus)).map((p) => p.ingredient);

describe("la proposition « en prendre moins »", () => {
  test("deux « jeté » de suite la déclenchent", () => {
    expect(propose([reponse("jete", 1), reponse("jete", 2)])).toEqual([DENREE]);
  });

  test("une seule réponse « jeté » ne propose rien", () => {
    expect(propose([reponse("jete", 1)])).toEqual([]);
  });

  test("« jeté » puis « mangé » ne propose rien, « mangé » puis « jeté » non plus", () => {
    expect(propose([reponse("jete", 1), reponse("mange", 2)])).toEqual([]);
    expect(propose([reponse("mange", 1), reponse("jete", 2)])).toEqual([]);
  });

  test("un « mangé » entre deux « jeté » casse la série ; deux « jeté » de plus la refont", () => {
    const evts = [reponse("jete", 1), reponse("mange", 2), reponse("jete", 3)];
    expect(propose(evts)).toEqual([]);
    expect(propose([...evts, reponse("jete", 4)])).toEqual([DENREE]);
  });

  test("déjà réglée : rien à proposer", () => {
    expect(propose([reponse("jete", 1), reponse("jete", 2)], [DENREE])).toEqual([]);
  });

  test("le refus la fait taire, jusqu'à un nouveau « jeté »", () => {
    const evts = [reponse("jete", 1), reponse("jete", 2)];
    const refus: [string, number][] = [[DENREE, reponsesDe(catalogue, evts, DENREE)]];
    expect(propose(evts, [], refus)).toEqual([]);
    expect(propose([...evts, reponse("jete", 3)], [], refus)).toEqual([DENREE]);
  });

  test("sans `jusqua`, ou avec un `jusqua` au minimum, aucune proposition", () => {
    const evts = (id: string) => [reponse("jete", 1, id), reponse("jete", 2, id)];
    const sans: Catalogue = {
      ...catalogue,
      fond: { ...catalogue.fond, denrees: catalogue.fond.denrees.map((x) => (x.ingredient === DENREE ? { ...x, jusqua: null } : x)) },
    };
    expect(aProposerMoins(sans, evts(DENREE), new Set(), new Map())).toEqual([]);
    const egal: Catalogue = {
      ...catalogue,
      fond: { ...catalogue.fond, denrees: catalogue.fond.denrees.map((x) => (x.ingredient === DENREE ? { ...x, jusqua: x.minimum } : x)) },
    };
    expect(aProposerMoins(egal, evts(DENREE), new Set(), new Map())).toEqual([]);
  });
});

describe("la cible du rachat", () => {
  const rejeu = rejouer(catalogue, [], contexte(catalogue), "2026-10-20");
  const vide = { ...rejeu, parIngredient: new Map(), vus: new Map() };
  const planchers = [{ ingredient: DENREE, niveau: d.minimum }];
  const manque = (moins?: Set<string>) =>
    sousLeurPlancher(catalogue, vide, planchers, moins).find((l) => l.ingredient === DENREE)?.manque;

  test("vise le `jusqua` sans le réglage, le minimum avec, et revient sans lui", () => {
    expect(d.jusqua).toBeGreaterThan(d.minimum);
    expect(manque()).toBe(d.jusqua);
    expect(manque(new Set([DENREE]))).toBe(d.minimum);
    expect(manque(new Set())).toBe(d.jusqua);
  });

  test("le réglage d'une denrée ne touche pas les autres", () => {
    expect(manque(new Set(["pommes"]))).toBe(d.jusqua);
  });
});
