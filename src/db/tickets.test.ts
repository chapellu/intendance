// T138 — la table apprise et l'entrée d'un ticket, contre un vrai Dexie.

import { beforeEach, describe, expect, test } from "vitest";
import { ajouterALaListe, lireAAcheter } from "./aAcheter";
import { lireAchatsTickets } from "./achatsTickets";
import { lireAchatsMaison, retenirAchatMaison } from "./achatsMaison";
import { lireJournal } from "./journal";
import { encoreAAcheter } from "../model/aAcheter";
import { rythmeEnJours } from "../model/rythmeMaison";
import { Base } from "./schema";
import { apprendre, lireAppris, rentrerUnTicket } from "./tickets";

let base: Base;
let n = 0;
beforeEach(() => {
  n += 1;
  base = new Base(`test-tickets-${n}`);
});

const AUJOURDHUI = new Date(2026, 9, 20, 18, 0);

describe("la table apprise", () => {
  test("retient un id comme un « pas pour la cuisine », et le choix suivant écrase", async () => {
    await apprendre(base, [
      { cle: "carrefour|CARREFOUR|POIREAU VRAC", ingredient: "poireaux" },
      { cle: "carrefour|CARREFOUR|PQ LOTUS X12", ingredient: null },
    ]);
    await apprendre(base, [{ cle: "carrefour|CARREFOUR|POIREAU VRAC", ingredient: "poireau" }]);
    const a = await lireAppris(base);
    expect(a.get("carrefour|CARREFOUR|POIREAU VRAC")?.ingredient).toBe("poireau");
    expect(a.get("carrefour|CARREFOUR|PQ LOTUS X12")?.ingredient).toBeNull();
    expect(a.size).toBe(2);
  });
});

describe("rentrerUnTicket", () => {
  test("une entrée datée de l'achat, saisie aujourd'hui, prix compris ; la liste se coche", async () => {
    const r = await rentrerUnTicket(
      base,
      "2026-10-03",
      [
        { cle: "gf|J|POTIMARRON", ingredient: "potimarron", unites: 1, parUnite: { amount: 1060, unit: "g" }, prixTTC: 2.63 },
        { cle: "gf|J|SAC CABAS", ingredient: null, unites: 1, parUnite: null, prixTTC: 0.1 },
      ],
      new Map([["potimarron", [{ cle: "potimarron|g" }]]]),
      AUJOURDHUI,
    );
    expect(r).toEqual({ rentrees: 1, cochees: 1 });
    const [e] = await lireJournal(base);
    expect(e).toMatchObject({ sorte: "entree", jour: "2026-10-03", saisi: "2026-10-20" });
    expect(e?.sorte === "entree" && e.lignes).toEqual([
      { ingredient: "potimarron", unites: 1, parUnite: { amount: 1060, unit: "g" }, zone: null, etat: "sec", prixTTC: 2.63 },
    ]);
    expect(await base.courses.get("potimarron|g")).toMatchObject({ rentre: true, coche: false });
    // « pas pour la cuisine » est appris aussi, pour ne plus jamais le demander.
    expect((await lireAppris(base)).get("gf|J|SAC CABAS")?.ingredient).toBeNull();
  });

  test("T226 — la sorte et les pots entrent au stock, se retiennent, et ne cochent que leur ligne", async () => {
    await rentrerUnTicket(
      base,
      "2026-10-03",
      [
        { cle: "c|C|PENNE", ingredient: "pates", unites: 2, parUnite: { amount: 500, unit: "g" }, prixTTC: 2, variete: "penne" },
        { cle: "c|C|YAOURT", ingredient: "yaourt-nature", unites: 16, parUnite: { amount: 1, unit: "pièce" }, prixTTC: 3, variete: "", mot: "pot", pieces: 16 },
      ],
      new Map([["pates", [{ cle: "pates|penne|unité", variete: "penne" }, { cle: "pates|spaghetti|unité", variete: "spaghetti" }]]]),
      AUJOURDHUI,
    );
    const [e] = await lireJournal(base);
    expect(e?.sorte === "entree" && e.lignes).toMatchObject([{ variete: "penne" }, { mot: "pot", unites: 16 }]);
    const appris = await lireAppris(base);
    expect(appris.get("c|C|PENNE")).toMatchObject({ variete: "penne" });
    expect(appris.get("c|C|YAOURT")).toMatchObject({ variete: "", pieces: 16 });
    expect(await base.courses.get("pates|penne|unité")).toMatchObject({ rentre: true });
    expect(await base.courses.get("pates|spaghetti|unité")).toBeUndefined();
  });

  test("un ticket sans date ne rentre pas", async () => {
    await expect(rentrerUnTicket(base, "", [], new Map(), AUJOURDHUI)).rejects.toThrow(/sans date/);
    expect(await lireJournal(base)).toEqual([]);
  });

  test("un produit de la maison raye la ligne à la main, sans rien entrer au stock, et se retient", async () => {
    await ajouterALaListe(base, { ingredient: "lessive", nom: "lessive", unites: 1 }, 1000);
    const ligne = { cle: "ean|123", ingredient: null, unites: 1, parUnite: null, prixTTC: 7, maison: "lessive" };
    const r = await rentrerUnTicket(base, "2026-10-03", [ligne], new Map(), AUJOURDHUI);
    expect(r).toEqual({ rentrees: 0, cochees: 1 });
    expect(await lireJournal(base)).toEqual([]);
    expect(encoreAAcheter(await lireAAcheter(base), await lireJournal(base))).toEqual([]);
    expect((await lireAppris(base)).get("ean|123")).toMatchObject({ ingredient: null, maison: "lessive" });
    // Une redemande rouvre la ligne ; un second ticket la raye encore.
    await ajouterALaListe(base, { ingredient: "lessive", nom: "lessive", unites: 1 }, 2000);
    expect(encoreAAcheter(await lireAAcheter(base), [])).toHaveLength(1);
    expect(await rentrerUnTicket(base, "2026-10-10", [ligne], new Map(), AUJOURDHUI)).toMatchObject({ cochees: 1 });
    expect(encoreAAcheter(await lireAAcheter(base), [])).toEqual([]);
    // Plus de ligne : rien ne s'ajoute nulle part.
    await rentrerUnTicket(base, "2026-10-17", [ligne], new Map(), AUJOURDHUI);
    expect(await lireAAcheter(base)).toHaveLength(1);
    expect(await lireJournal(base)).toEqual([]);
  });

  test("sans rattachement, « pas pour la cuisine » laisse la ligne à la main", async () => {
    await ajouterALaListe(base, { ingredient: "lessive", nom: "lessive", unites: 1 }, 1000);
    const r = await rentrerUnTicket(base, "2026-10-03", [{ cle: "ean|9", ingredient: null, unites: 1, parUnite: null, prixTTC: 3 }], new Map(), AUJOURDHUI);
    expect(r.cochees).toBe(0);
    expect(encoreAAcheter(await lireAAcheter(base), [])).toHaveLength(1);
  });
});

describe("rentrerUnTicket — la mémoire des produits de la maison", () => {
  const lessive = (cle: string) => ({ cle, ingredient: null, maison: "lessive", unites: 1, parUnite: null, prixTTC: 9 });
  test("retient le jour du ticket, pas celui de la saisie, sans toucher au journal", async () => {
    await ajouterALaListe(base, { ingredient: "lessive", nom: "Lessive", unites: 1 });
    await rentrerUnTicket(base, "2026-10-03", [lessive("a")], new Map(), AUJOURDHUI);
    await rentrerUnTicket(base, "2026-10-03", [lessive("a")], new Map(), AUJOURDHUI);
    await rentrerUnTicket(base, "2026-11-14", [lessive("a")], new Map(), AUJOURDHUI);
    expect(await lireAchatsMaison(base)).toEqual([{ ingredient: "lessive", nom: "Lessive", jours: ["2026-10-03", "2026-11-14"] }]);
    expect(await lireJournal(base)).toEqual([]);
  });
  test("un produit connu mais absent de la liste retient le jour, garde son nom, et ne crée rien", async () => {
    await ajouterALaListe(base, { ingredient: "lessive", nom: "Lessive", unites: 1 });
    await rentrerUnTicket(base, "2026-10-03", [lessive("a")], new Map(), AUJOURDHUI);
    await base.reglages.clear();
    await retenirAchatMaison(base, "lessive", "Lessive", "2026-10-03");
    await rentrerUnTicket(base, "2026-11-14", [lessive("b")], new Map(), AUJOURDHUI);
    expect(await lireAchatsMaison(base)).toEqual([{ ingredient: "lessive", nom: "Lessive", jours: ["2026-10-03", "2026-11-14"] }]);
    expect(await lireAAcheter(base)).toEqual([]);
    expect(await lireJournal(base)).toEqual([]);
    // Jamais vu, jamais listé : l'id dit à voix haute.
    await rentrerUnTicket(base, "2026-11-14", [{ ...lessive("c"), maison: "papier-toilette" }], new Map(), AUJOURDHUI);
    expect((await lireAchatsMaison(base)).find((a) => a.ingredient === "papier-toilette")?.nom).toBe("papier toilette");
  });
  test("une rangée « pas pour la cuisine » ne retient rien", async () => {
    await rentrerUnTicket(base, "2026-10-03", [{ cle: "b", ingredient: null, unites: 1, parUnite: null, prixTTC: 1 }], new Map(), AUJOURDHUI);
    expect(await lireAchatsMaison(base)).toEqual([]);
  });
  test("garde tous les jours d'achat, même au-delà d'une douzaine", async () => {
    const jours = Array.from({ length: 20 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, "0")}-${i < 12 ? "01" : "15"}`);
    for (const j of jours) await rentrerUnTicket(base, j, [lessive("a")], new Map(), AUJOURDHUI);
    expect((await lireAchatsMaison(base))[0]?.jours).toEqual([...jours].sort());
  });
  test("le rythme se lit sur tout l'historique, pas sur les derniers achats", async () => {
    // 9 écarts de 30 jours puis 8 de 7 : médiane de tous les écarts 30 ; les
    // 12 derniers jours seuls (3 × 30, 8 × 7) donneraient 7.
    const ecarts = [...Array<number>(9).fill(30), ...Array<number>(8).fill(7)];
    let t = Date.parse("2025-01-01T00:00:00Z");
    const jours = [new Date(t).toISOString().slice(0, 10)];
    for (const e of ecarts) jours.push(new Date((t += e * 86_400_000)).toISOString().slice(0, 10));
    for (const j of jours) await rentrerUnTicket(base, j, [lessive("a")], new Map(), AUJOURDHUI);
    const [achats] = await lireAchatsMaison(base);
    expect(achats?.jours).toHaveLength(18);
    expect(rythmeEnJours(achats!.jours)).toBe(30);
  });
});

describe("l'achat du ticket", () => {
  const ligne = { cle: "k|X|RIZ", ingredient: "riz", unites: 1, parUnite: null, prixTTC: 2 };
  const rentrer = (montant: number, jour = "2026-10-19") =>
    rentrerUnTicket(base, jour, [ligne], new Map(), AUJOURDHUI, { montant, lignes: 7 });

  test("garde le jour, le montant payé en centimes et le nombre de lignes", async () => {
    await rentrer(41.52);
    expect(await lireAchatsTickets(base)).toEqual([{ jour: "2026-10-19", montant: 4152, lignes: 7 }]);
  });

  test("le même ticket rentré deux fois ne compte qu'une fois ; un autre montant ou jour, si", async () => {
    await rentrer(41.52);
    await rentrer(41.52);
    expect(await lireAchatsTickets(base)).toHaveLength(1);
    await rentrer(10, "2026-10-19");
    await rentrer(41.52, "2026-10-18");
    expect(await lireAchatsTickets(base)).toHaveLength(3);
  });

  test("sans achat donné, rien n'est retenu", async () => {
    await rentrerUnTicket(base, "2026-10-19", [ligne], new Map(), AUJOURDHUI);
    expect(await lireAchatsTickets(base)).toEqual([]);
  });
});
