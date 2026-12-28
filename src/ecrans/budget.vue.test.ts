import { describe, expect, test } from "vitest";
import type { DonneesBudget } from "../db/budget";
import { dans, dateCourte, MOT_ETAT, nomDuMois, ligneDesCourses, rythmeDuMois, vueDesCourses, vueDesProvisions, vueDuMois, vueDuReleve } from "./budget.vue";

const JOUR = "2026-11-07";
const vide: DonneesBudget = { echeances: [], enveloppes: [], revenus: [], solde: null, depart: null, lieu: null, projets: [], courant: null };
const eau = {
  id: "eau", nom: "Eau", montant: 18_000, tousLes: 3 as const, reference: "2027-01-15",
  categorie: "logement" as const, nature: "obligatoire" as const,
};

describe("les mots du budget", () => {
  test("les dates se disent courtes, l'année seulement quand elle change", () => {
    expect(dateCourte("2026-12-15", JOUR)).toBe("15 déc.");
    expect(dateCourte("2027-01-15", JOUR)).toBe("15 janv. 2027");
    expect(nomDuMois("2027-03", JOUR)).toBe("mars 2027");
  });

  test("au-delà de deux mois, on compte en mois", () => {
    expect(dans(0)).toBe("aujourd’hui");
    expect(dans(1)).toBe("demain");
    expect(dans(23)).toBe("dans 23 jours");
    expect(dans(150)).toBe("dans 5 mois");
  });

  test("un relevé de plus d'un mois est signalé", () => {
    expect(vueDuReleve(null, JOUR)).toEqual({ montant: 0, quand: null, perime: false });
    expect(vueDuReleve({ montant: 1, jour: JOUR }, JOUR).quand).toBe("relevé aujourd’hui");
    expect(vueDuReleve({ montant: 1, jour: "2026-09-01" }, JOUR).perime).toBe(true);
  });
});

describe("le mois", () => {
  test("rien de saisi : l'écran dit par où commencer, sans pourcentage inventé", () => {
    const v = vueDuMois(vide, JOUR);
    expect(v.vide).toBe(true);
    expect(v.pctCapacite).toBeNull();
    expect(v.parts.every((p) => p.pct === null)).toBe(true);
  });

  test("des provisions en retard mangent l'épargne du mois, et la phrase le dit", () => {
    const d: DonneesBudget = { ...vide, revenus: [{ id: "s", nom: "Salaire", montant: 300_000 }], echeances: [eau] };
    const v = vueDuMois(d, JOUR);
    expect(v.mois.capacite).toBe(300_000 - 6_000);
    expect(v.rattrapage).toBeGreaterThan(0);
    expect(v.ceMois).toBeLessThan(v.mois.capacite);
    expect(v.phrase).toContain("ce mois-ci");
    // Une seule nature écrite : elle fait toutes les dépenses.
    expect(v.parts.map((p) => p.pctDepenses)).toEqual([100, 0, 0]);
  });
});

describe("les provisions", () => {
  test("sans relevé, l'écran dit que les provisions n'ont pas commencé", () => {
    const v = vueDesProvisions({ ...vide, echeances: [eau] }, JOUR);
    expect(v.phrase).toMatch(/n’ont pas commencé/);
    expect(v.plusLourd?.mois).toBe("2027-01");
  });

  test("un solde suffisant sur un livret donne un livret dans les temps", () => {
    const v = vueDesProvisions({ ...vide, echeances: [eau], solde: { montant: 18_000, jour: JOUR } }, JOUR);
    expect(v.phrase).toMatch(/^Le livret est dans les temps/);
  });
});

describe("où dorment les provisions", () => {
  const auto = { ...eau, id: "auto", nom: "Assurance auto", montant: 60_000, tousLes: 12 as const, reference: "2027-03-01" };

  test("sans relevé, rien n'est « à rattraper » : les provisions n'ont pas commencé", () => {
    const v = vueDesProvisions({ ...vide, echeances: [eau, auto] }, JOUR);
    expect(v.phrase).toMatch(/n’ont pas commencé/);
    expect(v.prov.lignes.some((l) => l.etat === "a-rattraper")).toBe(false);
  });

  test("sur le compte courant, l'app réserve et dit ce qui est vraiment disponible", () => {
    const d: DonneesBudget = { ...vide, echeances: [eau, auto], lieu: "courant", depart: "2026-10-01", solde: { montant: 300_000, jour: JOUR } };
    const v = vueDesProvisions(d, JOUR);
    expect(v.prov.requis).toBeGreaterThan(0);
    expect(v.disponible).toBe(300_000 - v.prov.requis);
    // Un compte de lendemain de paie ne rend pas les factures de l'année « prêtes ».
    expect(v.prov.lignes.some((l) => l.etat === "prete")).toBe(false);
    expect(v.phrase).toMatch(/vraiment disponibles/);
  });

  test("le même solde sur un livret, c'est de l'avance", () => {
    const d: DonneesBudget = { ...vide, echeances: [eau, auto], lieu: "livret", depart: "2026-10-01", solde: { montant: 300_000, jour: JOUR } };
    const v = vueDesProvisions(d, JOUR);
    expect(v.disponible).toBeNull();
    expect(v.prov.lignes.every((l) => l.etat === "prete")).toBe(true);
  });

  test("les mots parlent du livret, pas de la facture", () => {
    expect(Object.values(MOT_ETAT)).toEqual(["Prête", "Dans les temps", "À rattraper"]);
  });
});

describe("les courses d'après les tickets", () => {
  const alim = (montant: number) => ({ categorie: "alimentation" as const, montant });
  const achat = (jour: string, montant: number) => ({ jour, montant, lignes: 5 });

  test("sans enveloppe alimentation, rien à dire", () => {
    expect(vueDesCourses([{ categorie: "transport", montant: 5_000 }], [achat(JOUR, 1_000)], JOUR)).toBeNull();
  });

  test("la somme du mois, le plafond, le nombre de tickets, et le mot « au moins »", () => {
    const v = vueDesCourses([alim(60_000)], [achat("2026-11-02", 10_000), achat("2026-11-05", 11_200), achat("2026-10-30", 9_999)], JOUR)!;
    expect(v.depense).toBe(21_200);
    expect(v.texte).toContain("212 € sur 600 € ce mois-ci, d’après 2 tickets");
    expect(v.texte).toContain("au moins");
  });

  test("un seul ticket s'accorde au singulier", () => {
    expect(vueDesCourses([alim(60_000)], [achat(JOUR, 5_000)], JOUR)!.texte).toContain("1 ticket —");
  });

  test("plusieurs enveloppes alimentation : un seul texte, face au total des plafonds", () => {
    const v = vueDesCourses([alim(40_000), alim(20_000)], [achat(JOUR, 5_000)], JOUR)!;
    expect(v.texte).toContain("50 € sur 600 €");
  });

  test("pas de ticket ce mois-ci : jamais « 0 € »", () => {
    const v = vueDesCourses([alim(60_000)], [achat("2026-10-30", 5_000)], JOUR)!;
    expect(v.depense).toBeNull();
    expect(v.texte).toBe("Aucun ticket n’est encore rentré ce mois-ci.");
    expect(v.texte).not.toContain("0 €");
  });
});

describe("le rythme du mois", () => {
  const alim = [{ categorie: "alimentation" as const, montant: 60_000 }];
  const achat = (jour: string, montant: number) => ({ jour, montant, lignes: 5 });

  test("ne dit rien jusqu'au 10 du mois, même au-dessus du plafond", () => {
    expect(rythmeDuMois(90_000, 60_000, "2026-12-10")).toBeNull();
    expect(rythmeDuMois(90_000, 60_000, "2026-12-03")).toBeNull();
  });
  test("ne dit rien quand le rythme tient sous le plafond", () => {
    expect(rythmeDuMois(21_200, 60_000, "2026-12-15")).toBeNull();
    expect(rythmeDuMois(60_000, 60_000, "2026-12-31")).toBeNull();
  });
  test("projette le mois entier quand le rythme dépasse le plafond", () => {
    // 400 € au 15 d'un mois de 31 jours → 826,67 €
    expect(rythmeDuMois(40_000, 60_000, "2026-12-15")).toBe(82_667);
    // février : 28 jours
    expect(rythmeDuMois(40_000, 60_000, "2027-02-14")).toBe(80_000);
  });

  test("la ligne reprend le chiffre des tickets, sans phrase de rythme sous le plafond", () => {
    expect(ligneDesCourses(alim, [achat("2026-12-02", 21_200)], "2026-12-28")).toBe("Courses de décembre : 212 € sur 600 €");
  });
  test("la ligne ajoute une phrase quand le mois dépasse", () => {
    const l = ligneDesCourses(alim, [achat("2026-12-02", 55_000)], "2026-12-20")!;
    expect(l).toContain("Courses de décembre : 550 € sur 600 €");
    expect(l).toContain("à ce rythme, le mois finit vers 853 €");
  });
  test("la ligne ne dit rien sans enveloppe alimentation ni ticket du mois", () => {
    expect(ligneDesCourses([], [achat("2026-12-02", 100)], "2026-12-28")).toBeNull();
    expect(ligneDesCourses(alim, [achat("2026-11-02", 100)], "2026-12-28")).toBeNull();
  });
});
