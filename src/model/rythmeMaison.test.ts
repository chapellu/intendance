import { describe, expect, test } from "vitest";
import { ajouteJours, dureeDite, joursDeReport, phraseDeLaProposition, proposees, rythmeEnJours, type AchatsDuProduit } from "./rythmeMaison";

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

describe("report « Il en reste »", () => {
  const jours = ["2026-09-01", "2026-10-13"]; // rythme 42, dernier 2026-10-13
  const report = { ingredient: "lessive", jusquau: "2026-12-15", dernier: "2026-10-13" };
  test("durée : la moitié du rythme, sept jours au moins", () => {
    expect(joursDeReport(42)).toBe(21);
    expect(joursDeReport(9)).toBe(7);
    expect(joursDeReport(15)).toBe(8);
    expect(ajouteJours("2026-12-27", 7)).toBe("2027-01-03");
    expect(dureeDite(21)).toBe("3 semaines");
    expect(dureeDite(7)).toBe("7 jours");
  });
  test("report en cours : le produit se tait", () => {
    expect(proposees([lessive(jours)], new Set(), "2026-12-14", [report])).toEqual([]);
  });
  test("report échu : le produit revient s'il est dû", () => {
    expect(proposees([lessive(jours)], new Set(), "2026-12-15", [report])).toHaveLength(1);
  });
  test("achat plus récent que le report : le report est caduc", () => {
    // nouveau dernier achat le 12-01, rythme (42+49)/2 → 46 : dû dès le 01-16
    const achats = lessive([...jours, "2026-12-01"]);
    expect(proposees([achats], new Set(), "2027-01-20", [{ ...report, jusquau: "2027-02-01" }])).toHaveLength(1);
  });
  test("le report d'un autre produit n'y change rien", () => {
    expect(proposees([lessive(jours)], new Set(), "2026-12-14", [{ ...report, ingredient: "pq" }])).toHaveLength(1);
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
