import { describe, expect, test } from "vitest";
import { phraseDeLaProposition, proposees, rythmeEnJours, type AchatsDuProduit } from "./rythmeMaison";

const lessive = (jours: string[]): AchatsDuProduit => ({ ingredient: "lessive", nom: "Lessive", jours });

describe("rythmeEnJours", () => {
  test("deux achats : l'écart", () => {
    expect(rythmeEnJours(["2026-10-01", "2026-11-12"])).toBe(42);
  });
  test("trois achats irréguliers : la médiane, pas la moyenne", () => {
    // écarts 10, 10, 80 : moyenne 33, médiane 10
    expect(rythmeEnJours(["2026-01-01", "2026-01-11", "2026-01-21", "2026-04-11"])).toBe(10);
  });
  test("un seul achat, ou deux fois le même jour : aucun rythme", () => {
    expect(rythmeEnJours(["2026-10-01"])).toBeNull();
    expect(rythmeEnJours(["2026-10-01", "2026-10-01"])).toBeNull();
    expect(rythmeEnJours([])).toBeNull();
  });
  test("l'ordre de saisie n'y change rien", () => {
    expect(rythmeEnJours(["2026-11-12", "2026-10-01"])).toBe(42);
  });
});

describe("proposees", () => {
  const jours = ["2026-09-01", "2026-10-13"]; // rythme 6 semaines
  test("dû : le dernier achat date d'au moins le rythme", () => {
    const [p] = proposees([lessive(jours)], new Set(), "2026-11-24");
    expect(p).toMatchObject({ ingredient: "lessive", depuis: 42, rythme: 42 });
    expect(p?.texte).toBe("Lessive — achetée il y a 6 semaines, d'habitude toutes les 6");
  });
  test("achat plus récent que le rythme : rien", () => {
    expect(proposees([lessive(jours)], new Set(), "2026-11-23")).toEqual([]);
  });
  test("un seul achat : rien", () => {
    expect(proposees([lessive(["2026-01-01"])], new Set(), "2026-12-27")).toEqual([]);
  });
  test("déjà sur la liste : rien", () => {
    expect(proposees([lessive(jours)], new Set(["lessive"]), "2026-12-27")).toEqual([]);
  });
  test("le plus en retard d'abord", () => {
    const pq = { ingredient: "pq", nom: "Papier", jours: ["2026-11-01", "2026-11-11"] };
    expect(proposees([lessive(jours), pq], new Set(), "2026-12-27").map((p) => p.ingredient)).toEqual(["pq", "lessive"]);
  });
});

describe("phraseDeLaProposition", () => {
  test("semaines contre semaines", () => {
    expect(phraseDeLaProposition("Lessive", 49, 42)).toBe("Lessive — achetée il y a 7 semaines, d'habitude toutes les 6");
  });
  test("jours", () => {
    expect(phraseDeLaProposition("Éponges", 10, 9)).toBe("Éponges — achetée il y a 10 jours, d'habitude tous les 9");
  });
  test("unités différentes", () => {
    expect(phraseDeLaProposition("Sel", 30, 10)).toBe("Sel — achetée il y a 4 semaines, d'habitude tous les 10 jours");
  });
});
