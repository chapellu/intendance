// T138 — la table apprise et l'entrée d'un ticket, contre un vrai Dexie.

import { beforeEach, describe, expect, test } from "vitest";
import { ajouterALaListe, lireAAcheter } from "./aAcheter";
import { lireJournal } from "./journal";
import { encoreAAcheter } from "../model/aAcheter";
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
