import { describe, expect, test } from "vitest";
import type { LignePanier } from "./calcul";
import { besoinDe, memeContenant, mesureDe, paquetsPour, panierCarrefour, texteCarrefour } from "./panierCarrefour";
import { UNITE_PLANCHER } from "./plancherGardeManger";
import type { References } from "./references";

// Des références INVENTÉES : le dépôt est public, aucun relevé réel n'y entre.
const refs: References = {
  releve: "2026-11-09",
  magasin: "le drive",
  articles: {
    "flocons-avoine": { statut: "ok", produit: "Flocons A", ean: "1234567890123", conditionnement: "1 kg", prix: 2 },
    "yaourt-nature": { statut: "ok", produit: "Yaourts B", ean: "1234567890124", conditionnement: "16 × 125 g" },
    oeufs: { statut: "ok", produit: "Œufs C", ean: "12345678", conditionnement: "boîte de 10" },
    ail: { statut: "ok", produit: "Ail D", conditionnement: "filet 250 g" },
    "sauce-tomate": { statut: "approx", produit: "Sauce E", conditionnement: "tube 180 g", note: "pas de bocal" },
    banane: { statut: "absent", note: "au marché" },
  },
};

const fond = (id: string, qty: number, achat: string): LignePanier => ({ id, nom: id, qty, unit: UNITE_PLANCHER, n: 0, achat });

describe("ce que dit un emballage", () => {
  test.each([
    ["filet 1,5 kg", { g: 1500 }],
    ["2 × 25 g", { pieces: 2, g: 50 }],
    ["16 × 125 g", { pieces: 16, g: 2000 }],
    ["3 × 20 cL", { pieces: 3, ml: 600 }],
    ["brique de 1 L", { ml: 1000 }],
    ["boîte de 10", { pieces: 10 }],
    ["sachet de 5", { pieces: 5 }],
    ["paquet de 500 g (petits flocons)", { g: 500 }],
    ["1 kg en vrac", { g: 1000 }],
    ["le kilo", { g: 1000 }],
    ["pièce", { pieces: 1 }],
  ])("« %s »", (texte, attendu) => expect(mesureDe(texte)).toEqual(attendu));

  test("ce qui ne se mesure pas ne s'invente pas", () => {
    expect(mesureDe("tête")).toBeNull();
    expect(mesureDe("sachet")).toBeNull();
    expect(mesureDe(undefined)).toBeNull();
  });
});

describe("combien de paquets", () => {
  test("trois paquets de 500 g du fond = deux sacs d'un kilo au magasin", () => {
    expect(paquetsPour(besoinDe(fond("flocons-avoine", 3, "paquet de 500 g")), mesureDe("1 kg"))).toBe(2);
  });
  test("six packs de 4 yaourts = 24 pots = deux lots de 16", () => {
    expect(paquetsPour(besoinDe(fond("yaourt-nature", 6, "pack de 4")), mesureDe("16 × 125 g"))).toBe(2);
  });
  test("une ligne de recette en grammes", () => {
    const l: LignePanier = { id: "x", nom: "x", qty: 700, unit: "g", n: 2 };
    expect(paquetsPour(besoinDe(l), mesureDe("500 g"))).toBe(2);
  });
  test("pas de tolérance contre l'acheteur, mais pas de paquet pour un arrondi", () => {
    const l: LignePanier = { id: "x", nom: "x", qty: 1001, unit: "g", n: 1 };
    expect(paquetsPour(besoinDe(l), mesureDe("500 g"))).toBe(2);
  });
  test("même contenant sans poids : un sachet du fond = un sachet du magasin", () => {
    expect(memeContenant(fond("petits-pois-surgeles", 2, "sachet"), "sachet 1 kg")).toBe(2);
    expect(memeContenant(fond("concentre-tomate", 1, "tube"), "tube 200 g")).toBe(1);
    expect(memeContenant(fond("ail", 2, "tête"), "filet 250 g")).toBeNull();
  });
  test("grandeurs différentes : à juger, pas ×1", () => {
    expect(paquetsPour(besoinDe(fond("ail", 2, "tête")), mesureDe("filet 250 g"))).toBeNull();
    expect(paquetsPour({ pieces: 4 }, { g: 500 })).toBeNull();
  });
});

describe("le panier en trois parties", () => {
  const lignes = [
    { ligne: fond("flocons-avoine", 3, "paquet de 500 g"), besoin: "3 paquets de 500 g" },
    { ligne: fond("oeufs", 4, "boîte de 6"), besoin: "4 boîtes de 6" },
    { ligne: fond("sauce-tomate", 1, "bocal de 500 g"), besoin: "1 bocal de 500 g" },
    { ligne: fond("banane", 7, "pièce"), besoin: "7 pièces" },
    { ligne: fond("miso-blanc", 1, "pot de 300 g"), besoin: "1 pot de 300 g" },
  ];

  test("le relevé décide : panier, à chercher, ailleurs", () => {
    const p = panierCarrefour(lignes, refs);
    expect(p.auPanier.map((l) => [l.id, l.paquets])).toEqual([
      ["flocons-avoine", 2],
      ["oeufs", 3],
      ["sauce-tomate", 3],
    ]);
    expect(p.aChercher.map((l) => l.id)).toEqual(["miso-blanc"]);
    expect(p.ailleurs.map((l) => l.id)).toEqual(["banane"]);
  });

  test("sans relevé, tout est à chercher", () => {
    const p = panierCarrefour(lignes, null);
    expect(p.auPanier).toEqual([]);
    expect(p.aChercher).toHaveLength(5);
  });

  test("le texte porte l'EAN, le nombre de paquets et le besoin brut", () => {
    const t = texteCarrefour(panierCarrefour(lignes, refs), "2026-11-29", refs);
    expect(t).toContain("liste de courses du 29/11/2026, 5 articles");
    expect(t).toContain("relevé du 09/11/2026 (le drive)");
    expect(t).toContain("flocons-avoine | Flocons A | EAN 1234567890123 | 1 kg | ×2 | besoin 3 paquets de 500 g");
    expect(t).toContain("sauce-tomate | ≈ Sauce E | sans EAN | tube 180 g | ×3 | besoin 1 bocal de 500 g | pas de bocal");
    expect(t).toContain("À CHERCHER (1)\nmiso-blanc | miso-blanc | besoin 1 pot de 300 g");
    expect(t).toContain("AILLEURS — pas chez Carrefour (1)\nbanane | banane | besoin 7 pièces | au marché");
  });
});
