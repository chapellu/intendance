// La proposition de 15 h — ce qu'elle PROMET (T128, Workspace#66).
//
// Écrits par promesse, sur le vrai catalogue exporté. Le premier bloc est le
// scénario qui a ouvert le ticket : l'année du foyer simulé (Workspace#71,
// deuxième passage), un jour sans courses, le fond en place — et 210 soirs de
// pâtes parce que la carte de tête réclamait six articles.

import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lireCatalogue } from "./catalogue";
import { Depot, DECONGELE_JOURS, horlogesDu, type LotInitial } from "./depot";
import { ceQueLaCarteDitIci, ceQuiEstIci, ceQuiManque, ceSurQuoiCompte, estLa, suffitAuStock } from "./ici";
import { calculer } from "./calcul";
import { complement, estLeger } from "./complement";
import { creerJeu, type Jeu } from "./jeu";
import { contexte, rejouer, type Evenement } from "./journal";
import {
  aDecongelerLaVeille,
  directAuFeu,
  horaire,
  ordre,
  dejeunerDe,
  proposerCeMidi,
  proposerCeSoir,
  scoreFormat,
  scoreSaison,
  TAILLE,
  type CarteDuSoir,
  type PropositionDuSoir, sansLuiPasDePlat, CONGELO_CHARGE, POIDS } from "./pause";
import { PASSE_VIDE } from "./questions";
import { offre, type Savoir } from "./scoring";
import type { Catalogue } from "./types";

const catalogue: Catalogue = lireCatalogue(
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown,
);
const plat = (id: string) => {
  const p = catalogue.plats.find((x) => x.id === id);
  if (!p) throw new Error(`pas de plat ${id}`);
  return p;
};

/** Lundi : pas un jour de courses pour ce foyer (mercredi et samedi). */
const LUNDI = new Date("2026-10-19T15:00:00");
/** Mercredi : jour de courses. */
const MERCREDI = new Date("2026-10-21T15:00:00");

const iso = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Le fond de roulement rentré la veille, à son minimum — le jour 0 du foyer. */
const fondRentre = (jour: string, sauf: readonly string[] = []): Evenement => ({
  sorte: "entree",
  jour,
  saisi: jour,
  maj: 1,
  lignes: catalogue.fond.denrees
    .filter((d) => !sauf.includes(d.ingredient))
    .map((d) => ({ ingredient: d.ingredient, unites: d.minimum, parUnite: null, zone: null, etat: "sec" as const })),
});

interface Monde {
  jeu: Jeu;
  savoir: Savoir;
  proposition: PropositionDuSoir;
}

function monde(o: {
  maintenant?: Date;
  evts?: Evenement[];
  stock?: LotInitial[];
  recents?: string[];
  sortis?: string[];
  mange?: { plat: string; jour: string }[];
  /** Des plats posés, par créneau de la fenêtre : `[jour, repas, plat]`. */
  poses?: [number, string, string][];
} = {}): Monde {
  const maintenant = o.maintenant ?? LUNDI;
  const jour = iso(maintenant);
  const rejeu = rejouer(catalogue, o.evts ?? [], contexte(catalogue), jour);
  const jeu = creerJeu(catalogue, 7, maintenant);
  jeu.stock = o.stock ?? [];
  for (const [j, r, id] of o.poses ?? []) jeu.choix[jeu.creneaux.findIndex((c) => c.jour === j && c.repas === r)] = id;
  jeu.gardeManger = jeu.gardeManger.filter((id) => rejeu.parIngredient.has(id));
  const savoir: Savoir = { rejeu, passe: PASSE_VIDE, cuisinesRecemment: new Set(), planchers: [] };
  const proposition = proposerCeSoir({
    jeu,
    savoir,
    recents: new Set(o.recents ?? []),
    maintenant,
    sortis: new Set(o.sortis ?? []),
    ...(o.mange ? { mange: o.mange } : {}),
  });
  return { jeu, savoir, proposition };
}

const ids = (cs: readonly CarteDuSoir[]) => cs.map((c) => c.plat.id);
const veille = (d: Date, n = 1): string => iso(new Date(d.getTime() - n * 86_400_000));

/* ═════════════════════════ le deuxième passage de l'année simulée (#71) */

describe("un jour sans courses, le fond en place : ce qui se fait avec ce qui est là passe devant", () => {
  const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });

  test("la carte de tête ne demande RIEN à acheter", () => {
    expect(proposition.jourDeCourses).toBe(false);
    expect(proposition.cartes[0]!.manque).toEqual([]);
  });

  test("sans lui, pas de plat : la viande, les œufs d'une omelette — pas le parmesan d'une bolognaise", () => {
    const sans = sansLuiPasDePlat(catalogue);
    const ligne = (p: string, id: string) => {
      const pl = plat(p);
      return sans(pl, pl.ingredients.find((i) => i.id === id)!);
    };
    expect(ligne("poulet-roti-du-dimanche", plat("poulet-roti-du-dimanche").ingredients.find((i) => i.id.startsWith("poulet"))!.id)).toBe(true);
    expect(ligne("pates-bolognaise", "fromage-rape")).toBe(false);
    const omelette = catalogue.plats.find((p) => p.apports.proteine === "oeuf" && p.ingredients.some((i) => i.id === "oeufs"))!;
    expect(ligne(omelette.id, "oeufs")).toBe(true);
  });

  test("aucune carte de la main ne manque de ce dont le plat ne se fait pas — T165", () => {
    // Le poulet d'un poulet rôti n'est pas « un article à prendre en passant ».
    for (const c of proposition.cartes) expect(c.manqueCentral, c.plat.id).toBe(false);
    const poulet = proposition.plus.find((c) => c.plat.id === "poulet-roti-du-dimanche");
    if (poulet && poulet.manque.some((a) => a.id.startsWith("poulet"))) expect(poulet.manqueCentral).toBe(true);
  });

  test("aucune carte de la main ne demande deux achats ou plus", () => {
    expect(proposition.cartes.length).toBeGreaterThanOrEqual(TAILLE);
    for (const c of proposition.cartes) expect(c.manque.length, c.plat.id).toBeLessThanOrEqual(1);
  });

  test("ce qui demande plusieurs achats n'est pas retiré : il attend derrière « voir plus »", () => {
    const lourds = proposition.plus.filter((c) => c.manque.length >= 2);
    expect(lourds.length).toBeGreaterThan(0);
    // Un plat à six articles et plus — le refus type de l'année simulée — est
    // toujours rangé après TOUS ceux qui se font sans courses.
    const six = proposition.plus.findIndex((c) => c.manque.length >= 6);
    const dernierFaisable = proposition.plus
      .map((c) => c.manque.length <= 1 && !c.manqueCentral && c.horsSaison.length === 0)
      .lastIndexOf(true);
    expect(six).toBeGreaterThan(dernierFaisable);
  });

  test("LA MESURE QUI A OUVERT LE TICKET : le score de la semaine, lui, met des achats en tête", () => {
    // `offre()` est ce que la main du fil trie. Sur le placard que l'app
    // connaissait pendant l'année simulée — le relevé du 26/08, sans le fond —
    // ses cartes de tête réclament des courses : c'est ce que le foyer simulé a
    // refusé 1 026 fois. La proposition de 15 h ne lui emprunte que ses écarts
    // et sa carte, jamais son rang, et sur le même placard elle n'en réclame
    // jamais deux.
    const releve = monde();
    const ici = ceQuiEstIci(catalogue, releve.jeu.gardeManger, releve.savoir.rejeu, iso(LUNDI));
    const tete = offre(releve.jeu, releve.jeu.choix, releve.proposition.soir, releve.savoir).slice(0, 4);
    const achats = tete.map((c) => ceQuiManque(catalogue, c.plat, ici, c.plein).ingredients.length);
    expect(Math.max(...achats)).toBeGreaterThanOrEqual(2);
    expect(releve.proposition.cartes.every((c) => c.manque.length <= 1)).toBe(true);
  });

  test("il en reste assez pour une semaine sans courses : au moins dix dîners à zéro ou un article", () => {
    const faisables = [...proposition.cartes, ...proposition.plus].filter((c) => c.manque.length <= 1);
    expect(faisables.length).toBeGreaterThanOrEqual(10);
  });
});

describe("un article manquant se NOMME", () => {
  test("sans lentilles corail, le dahl demande exactement le lentilles corail", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI), ["lentilles-corail"])] });
    const dahl = [...proposition.cartes, ...proposition.plus].find(
      (c) => c.plat.id === "dahl-riz-lentilles-corail-carottes",
    )!;
    expect(dahl.manque.map((a) => a.id)).toEqual(["lentilles-corail"]);
    expect(dahl.manque[0]!.nom).toMatch(/corail/);
  });

  test("zéro passe devant un, un devant plusieurs — sans appel, un jour sans courses", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });
    // La main est la tête de la liste triée, « voir plus » en est la suite :
    // bout à bout, le rang d'achats ne redescend jamais.
    // Un article hors saison ne s'achète pas : il range sa carte sous toutes
    // les autres, rang « 3 » ici.
    const rangs = [...proposition.cartes.slice(0, TAILLE), ...proposition.plus].map((c) =>
      // T165 — un article central compte pour deux.
      c.horsSaison.length ? 3 : c.manqueCentral ? 2 : Math.min(2, c.manque.length),
    );
    expect(rangs).toEqual([...rangs].sort((a, b) => a - b));
    expect(new Set(rangs)).toEqual(new Set([0, 1, 2, 3]));
  });
});

/* ══════════════════════════════════ un article hors saison ne s'achète pas */

describe("un article hors saison ne compte pas comme « un article à acheter » — capture du 19/10", () => {
  const tout = (p: PropositionDuSoir) => [...p.cartes, ...p.plus];
  // T178 — LA SCÈNE DU 19/10 PORTAIT SUR LE VELOUTÉ D'ORTIE ; elle porte
  // maintenant sur le tian de navets primeur. Les orties ne s'achètent pas
  // (`equivalences.yaml`, `potager`), et le livre lui-même dit « ou jeunes
  // pousses d'épinards » : le velouté d'octobre est un velouté d'épinards, de
  // saison, et n'a plus rien à dire de la saison. Le navet primeur, lui, n'a
  // pas d'équivalent qui le remplace au panier.
  test("en octobre, le tian de navets primeur sort de la main et passe sous tout ce qui se fait", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });
    expect(ids(proposition.cartes)).not.toContain("tian-printemps-navets-pois-chiches");
    const liste = tout(proposition);
    const i = liste.findIndex((c) => c.plat.id === "tian-printemps-navets-pois-chiches");
    const tian = liste[i]!;
    expect(tian.manque.map((a) => a.id)).toEqual(["navet-primeur"]);
    expect(tian.horsSaison.map((a) => a.id)).toEqual(["navet-primeur"]);
    // Sous TOUS les plats qui se font, y compris ceux à plusieurs achats.
    expect(liste.slice(i).every((c) => c.horsSaison.length > 0)).toBe(true);
  });

  test("même un jour de courses : le marché n'a pas de navets primeur en octobre", () => {
    const { proposition } = monde({ maintenant: MERCREDI, evts: [fondRentre(veille(MERCREDI))] });
    expect(proposition.jourDeCourses).toBe(true);
    expect(ids(proposition.cartes)).not.toContain("tian-printemps-navets-pois-chiches");
  });

  test("en avril, le navet primeur est de saison : le tian redevient « un article »", () => {
    const AVRIL = new Date("2026-04-20T15:00:00"); // un lundi
    const { proposition } = monde({ maintenant: AVRIL, evts: [fondRentre(veille(AVRIL))] });
    const tian = tout(proposition).find((c) => c.plat.id === "tian-printemps-navets-pois-chiches")!;
    expect(tian.manque.map((a) => a.id)).toEqual(["navet-primeur"]);
    expect(tian.horsSaison).toEqual([]);
  });

  test("le velouté d'ortie d'octobre se fait aux pousses d'épinards (T178)", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });
    const ortie = tout(proposition).find((c) => c.plat.id === "veloute-ortie")!;
    expect(ortie.manque.map((a) => a.id)).toEqual(["pousses-epinards"]);
  });

  test("le rang hors saison passe même devant ce qui presse", () => {
    const base = { presse: null, manque: [], horsSaison: [], tient: true, score: 0 } as unknown as CarteDuSoir;
    const orties = { id: "orties", nom: "orties" };
    const presse = { ...base, presse: { placard: "riz" }, manque: [orties], horsSaison: [orties], plat: plat("veloute-ortie") } as CarteDuSoir;
    const deux = { ...base, manque: [orties, orties], plat: plat("mitonnee-lentilles") } as CarteDuSoir;
    expect([presse, deux].sort(ordre(false))[0]).toBe(deux);
  });
});

/* ════════════════════════════════════════ ce qui doit être mangé d'abord */

const resteDe = (type: string, born: string, location: "frigo" | "congelo"): LotInitial => ({
  type,
  kind: "reste-plat",
  qty: null,
  qty_band: "3-repas",
  born,
  location,
  ref: "1",
});

describe("ce qui doit être mangé passe devant, même devant zéro article", () => {
  test("un lot du congélateur au bout de sa fenêtre passe en tête", () => {
    // 70 jours sur 90 : la marque « à manger » de T57 est franchie.
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("goulasch-boeuf", veille(LUNDI, 70), "congelo")],
    });
    const tete = proposition.cartes[0]!;
    expect(tete.presse).not.toBeNull();
    expect(tete.presse && "type" in tete.presse ? tete.presse.location : null).toBe("congelo");
    // Il passe devant des plats à zéro article : le rang 1 n'est pas une somme.
    expect(proposition.cartes.slice(1).some((c) => c.manque.length === 0)).toBe(true);
  });

  test("un reste au frigo se finit le soir aussi, même si son plat est déclaré pour le midi", () => {
    // `reste-de-la-veille` porte `creneaux: [dejeuner]` : le fil ne le propose
    // jamais au dîner. À 15 h, un reste d'hier est la meilleure réponse.
    expect(plat("reste-de-la-veille").creneaux).toEqual(["dejeuner"]);
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI), "frigo")],
    });
    expect(proposition.cartes[0]!.plat.id).toBe("reste-de-la-veille");
    expect(proposition.cartes[0]!.manque).toEqual([]);
  });

  test("le reste PROJETÉ d'un plat posé mais pas cuit ne fait pas de « Reste réchauffé » — T164", () => {
    // Le chili est posé ce midi ; rien n'est cuit, le frigo est vide.
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      poses: [[0, "dejeuner", "chili-sin-carne"]],
    });
    const reste = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "reste-de-la-veille");
    expect(reste).toBeUndefined();
  });

  test("un reste PÉRIMÉ au frigo ne fait pas de « Reste réchauffé » — T164", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI, 20), "frigo")],
    });
    const reste = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "reste-de-la-veille");
    expect(reste).toBeUndefined();
  });

  test("le « Reste réchauffé » proposé dit quel reste il finit", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI), "frigo")],
    });
    const c = proposition.cartes[0]!;
    expect(c.plat.id).toBe("reste-de-la-veille");
    expect(c.presse && "type" in c.presse ? c.presse.type : c.attend?.type).toBe("lasagnes");
  });

  test("un lot JEUNE du congélateur ne presse pas — il attend, et le cockpit le sait", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("goulasch-boeuf", veille(LUNDI, 5), "congelo")],
    });
    expect(proposition.cartes.every((c) => c.presse === null)).toBe(true);
    expect(proposition.attend.map((l) => [l.type, l.location])).toEqual([["goulasch-boeuf", "congelo"]]);
    // La carte qui le mangerait le dit, sans passer devant le rang.
    const reste = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "reste-de-la-veille")!;
    expect(reste.attend?.type).toBe("goulasch-boeuf");
  });

  test("une base cuisinée à mi-vie au frigo fait passer devant le plat qui la finit", () => {
    const born = veille(LUNDI, 3);
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [
        { type: "lentilles-vertes-cuites", kind: "base", qty: { amount: 400, unit: "g" }, qty_band: "2-repas", born, location: "frigo", ref: "2" },
      ],
    });
    // T185 — le plat qui la finit demande du tofu fumé : un jour sans courses,
    // il ne se fait pas ce soir. Il mène « Voir plus », la main ne promet rien
    // qu'il faille acheter.
    expect(proposition.cartes.every((c) => c.manque.length === 0)).toBe(true);
    const tete = proposition.plus[0]!;
    expect(tete.presse).not.toBeNull();
    expect(tete.carte.chaine).toBe(true);
  });
});

/* ══════════════════════════════════════════════════ le jour de courses */

describe("un jour de courses, plusieurs achats redeviennent possibles", () => {
  test("le mercredi, la main peut porter un plat à deux articles ou plus", () => {
    const { proposition } = monde({ maintenant: MERCREDI });
    expect(proposition.jourDeCourses).toBe(true);
    expect(proposition.cartes.some((c) => c.manque.length >= 2)).toBe(true);
  });

  test("le lundi, sur le même placard, jamais", () => {
    const { proposition } = monde({ maintenant: LUNDI });
    expect(proposition.jourDeCourses).toBe(false);
    expect(proposition.cartes.every((c) => c.manque.length <= 1)).toBe(true);
  });
});

/* ════════════════════════════════════════════════════════════ l'heure */

describe("ce qui tient ce soir : prêt à 18 h si on le lance maintenant", () => {
  test("une étape faite PENDANT une autre ne s'additionne pas", () => {
    const p = plat("blinis-de-legumes");
    const somme = p.steps.reduce((a, s) => a + s.minutes + (s.attente ?? 0), 0);
    expect(p.steps.some((s) => s.enParallele)).toBe(true);
    expect(horaire(p).total).toBeLessThan(somme);
  });

  test("un trempage de douze heures ne se lance pas à 15 h — sauf par son repli, qui se dit", () => {
    const p = plat("salade-orge-thon");
    const h = horaire(p);
    expect(h.total).toBeGreaterThanOrEqual(720);
    expect(h.rattrape).toBeLessThan(h.total);
  });

  test("à 17 h 30, un plat d'une heure ne tient plus, et on dit quand il sera prêt", () => {
    const tard = new Date("2026-10-19T17:30:00");
    const { proposition } = monde({ maintenant: tard, evts: [fondRentre(veille(tard))] });
    const long = [...proposition.cartes, ...proposition.plus].find((c) => c.horaire.total >= 60)!;
    expect(long.tient).toBe(false);
    expect(long.pret).toBe(17 * 60 + 30 + long.horaire.total);
  });

  test("à rang d'achats égal, ce qui tient passe devant ce qui ne tient pas", () => {
    const base = { presse: null, manque: [], horsSaison: [], score: 0 } as unknown as CarteDuSoir;
    const tient = { ...base, tient: true, score: -5, plat: plat("mitonnee-lentilles") } as CarteDuSoir;
    const tard = { ...base, tient: false, score: 9, plat: plat("goulasch-boeuf") } as CarteDuSoir;
    expect([tard, tient].sort(ordre(false))[0]).toBe(tient);
  });
});

/* ═══════════════════════════════════════════ à égalité : les préférences */

describe("à rang égal, les préférences départagent — et seulement là", () => {
  test("un plat mangé ces trois derniers jours cède la tête", () => {
    const evts = [fondRentre(veille(LUNDI))];
    const avant = monde({ evts }).proposition.cartes[0]!.plat.id;
    const apres = monde({ evts, recents: [avant] }).proposition;
    expect(apres.cartes[0]!.plat.id).not.toBe(avant);
    // Un malus, pas un filtre : il reste proposé.
    expect(ids([...apres.cartes, ...apres.plus])).toContain(avant);
  });

  test("quand aucune des trois n'est aux légumineuses, une quatrième l'est", () => {
    const evts = [fondRentre(veille(LUNDI))];
    const legumineuse = (id: string) => {
      const a = plat(id).apports;
      return a.proteine === "legumineuse" || a.feculent === "legumineuse";
    };
    // On rend récents tous les plats de légumineuses : ils descendent sous trois
    // autres, et la quatrième place les rappelle.
    const recents = catalogue.plats.filter((p) => legumineuse(p.id)).map((p) => p.id);
    const { proposition } = monde({ evts, recents });
    const tete = ids(proposition.cartes.slice(0, TAILLE));
    if (tete.some(legumineuse)) return; // rien à rappeler — la promesse est tenue
    expect(proposition.cartes).toHaveLength(TAILLE + 1);
    expect(legumineuse(proposition.cartes[TAILLE]!.plat.id)).toBe(true);
  });

  test("quiche, soupe et gratin pèsent ; les pâtes non", () => {
    expect(scoreFormat(plat("quiche-courgettes-yaourt"))).toBeGreaterThan(0);
    expect(scoreFormat(plat("hachis-parmentier-50-50"))).toBeGreaterThan(0);
    const pates = catalogue.plats.find((p) => p.format === "pates")!;
    expect(scoreFormat(pates)).toBe(0);
  });

  test("la quiche aux courgettes est de saison en juillet, pas en janvier", () => {
    const q = plat("quiche-courgettes-yaourt");
    expect(scoreSaison(catalogue, q, 7)).toBeGreaterThan(0);
    expect(scoreSaison(catalogue, q, 1)).toBeLessThan(0);
    // Un dîner du fond — oignon, carotte, lentilles — n'a pas de saison.
    expect(scoreSaison(catalogue, plat("dahl-riz-lentilles-corail-carottes"), 1)).toBe(0);
  });
});

/* ══════════════════════════════════════════════ ce qui est ici, au juste */

describe("ce qui est ici : le rejeu entier, avec une vie pour le frais court", () => {
  const entree = (jour: string, ingredient: string, etat: "frais" | "sec"): Evenement => ({
    sorte: "entree",
    jour,
    saisi: jour,
    maj: 2,
    lignes: [{ ingredient, unites: 1, parUnite: null, zone: null, etat }],
  });

  // T198 — la crème est au fond (frais sous vide, quatre semaines fermée) :
  // c'est à cinq semaines qu'elle n'est plus une raison de dîner.
  test("une crème rentrée il y a cinq semaines n'est plus une raison de dîner", () => {
    const jour = iso(LUNDI);
    const rejeu = rejouer(catalogue, [entree(veille(LUNDI, 35), "creme", "frais")], contexte(catalogue), jour);
    const vieille = rejeu.parIngredient.get("creme");
    expect(vieille ? estLa(catalogue, vieille, jour) : false).toBe(false);
    const hier = rejouer(catalogue, [entree(veille(LUNDI), "creme", "frais")], contexte(catalogue), jour);
    expect(estLa(catalogue, hier.parIngredient.get("creme")!, jour)).toBe(true);
  });

  test("un filet d'oignons rentré il y a dix jours est encore là : il est de garde", () => {
    const jour = iso(LUNDI);
    const rejeu = rejouer(catalogue, [entree(veille(LUNDI, 10), "oignon", "frais")], contexte(catalogue), jour);
    const e = rejeu.parIngredient.get("oignon")!;
    expect(e.classe).toBe("de-garde");
    expect(estLa(catalogue, e, jour)).toBe(true);
  });

  test("ce qui est rentré compte pour la proposition SANS entrer dans la liste de courses", () => {
    // `Jeu.gardeManger` reste l'intersection de #32 : un achat rentré n'y entre
    // jamais. C'est `ceQuiEstIci` qui le voit, pour classer, et lui seul.
    const { jeu, savoir } = monde({ evts: [entree(veille(LUNDI), "lait-coco", "sec")] });
    expect(jeu.gardeManger).not.toContain("lait-coco");
    expect(ceQuiEstIci(catalogue, jeu.gardeManger, savoir.rejeu, iso(LUNDI)).has("lait-coco")).toBe(true);
  });

  test("le sel ne manque jamais, l'accompagnement se dit sans compter", () => {
    const vide = new Set<string>();
    const sel = ceQuiManque(catalogue, plat("mitonnee-lentilles"), vide);
    expect(sel.ingredients.map((a) => a.id)).not.toContain("sel");
    const escalopes = ceQuiManque(catalogue, plat("escalopes-emmental-champignons"), vide);
    expect(escalopes.aCote.map((a) => a.id)).toContain("salade-verte");
    expect(escalopes.ingredients.map((a) => a.id)).not.toContain("salade-verte");
  });
});

describe("posé depuis « Ce soir », la liste ne demande que ce que la carte disait manquer — 19/10", () => {
  const cles = (jeu: Jeu) => [...calculer(jeu).panier.values()].map((l) => l.id).sort();
  const poserDepuisCeSoir = (jeu: Jeu, soir: number, c: CarteDuSoir) => {
    jeu.choix[soir] = c.plat.id;
    jeu.dejaLa[soir] = { plat: c.plat.id, ids: c.ici };
  };

  test("le dahl sans lentilles corail : la liste dit lentilles corail, et rien de ce que la carte disait là", () => {
    const { jeu, proposition } = monde({ evts: [fondRentre(veille(LUNDI), ["lentilles-corail"])] });
    const dahl = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "dahl-riz-lentilles-corail-carottes")!;
    expect(dahl.manque.map((a) => a.id)).toEqual(["lentilles-corail"]);

    // LE BUG : posé sans l'instantané, la liste lit l'intersection de #32 et
    // réclame ce que le fond rentré a apporté — la carte et la liste se
    // contredisent.
    jeu.choix[proposition.soir] = dahl.plat.id;
    const sans = cles(jeu);
    expect(sans.length).toBeGreaterThan(1);

    poserDepuisCeSoir(jeu, proposition.soir, dahl);
    const attendu = [...dahl.manque, ...dahl.aCote].map((a) => a.id).sort();
    expect(cles(jeu)).toEqual(attendu);
    expect(cles(jeu)).toContain("lentilles-corail");
  });

  test("l'intersection de #32 n'est pas touchée : l'instantané ne vaut que pour CE plat", () => {
    const { jeu, proposition } = monde({ evts: [fondRentre(veille(LUNDI), ["lentilles-corail"])] });
    const dahl = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "dahl-riz-lentilles-corail-carottes")!;
    const avant = [...jeu.gardeManger];
    poserDepuisCeSoir(jeu, proposition.soir, dahl);
    expect(jeu.gardeManger).toEqual(avant);
    // Un autre plat simulé sur le même créneau — ce que fait le comptoir pour
    // chaque candidat — n'en hérite pas.
    const choix = [...jeu.choix];
    choix[proposition.soir] = "mitonnee-lentilles";
    const autre = [...calculer(jeu, choix).panier.values()].map((l) => l.id);
    jeu.choix[proposition.soir] = "mitonnee-lentilles";
    jeu.dejaLa[proposition.soir] = null;
    expect(autre.sort()).toEqual(cles(jeu));
  });

  test("rentrer l'article manquant APRÈS ne retire pas sa ligne : l'instantané est figé au geste", () => {
    const { jeu, proposition } = monde({ evts: [fondRentre(veille(LUNDI), ["lentilles-corail"])] });
    const dahl = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "dahl-riz-lentilles-corail-carottes")!;
    poserDepuisCeSoir(jeu, proposition.soir, dahl);
    // Le lentilles corail rentré : le rejeu le voit, l'intersection non, et
    // l'instantané ne bouge pas — la ligne reste sous le doigt, cochée.
    const rejeu = rejouer(
      catalogue,
      [fondRentre(veille(LUNDI), ["lentilles-corail"]), { sorte: "entree", jour: iso(LUNDI), saisi: iso(LUNDI), maj: 3, lignes: [{ ingredient: "lentilles-corail", unites: 1, parUnite: null, zone: null, etat: "sec" }] }],
      contexte(catalogue),
      iso(LUNDI),
    );
    jeu.gardeManger = jeu.gardeManger.filter((id) => rejeu.parIngredient.has(id));
    expect(cles(jeu)).toContain("lentilles-corail");
  });
});

describe("la proposition ne pose rien et ne touche à rien", () => {
  test("le dîner de ce soir déjà posé ne s'écarte pas lui-même : « changer » reste possible", () => {
    const evts = [fondRentre(veille(LUNDI))];
    const { jeu, savoir, proposition } = monde({ evts });
    const premier = proposition.cartes[0]!.plat.id;
    jeu.choix[proposition.soir] = premier;
    const encore = proposerCeSoir({ jeu, savoir, recents: new Set(), maintenant: LUNDI });
    expect(encore.cartes[0]!.plat.id).toBe(premier);
    expect(jeu.choix[proposition.soir]).toBe(premier);
  });
});

/* ═══════════════════════════════════════════════ la décongélation — 19/10 */

describe("trois heures ne décongèlent pas un bloc : ce qui demande la veille se sort pour demain", () => {
  test("sauces, soupes et mijotés vont du congélo au feu ; gratins, quiches et pièces non", () => {
    for (const t of ["sauce-bolognaise", "goulasch-boeuf", "soupe-pois-casses", "veloute-potiron", "bouillon-maison", "bolognaise-lentilles", "pois-chiches-cuits"])
      expect(directAuFeu(catalogue, t), t).toBe(true);
    for (const t of ["gratin-pates", "lasagnes", "quiche-courgettes", "poulet-cuit", "escalopes-vegetariennes"])
      expect(directAuFeu(catalogue, t), t).toBe(false);
    // Un type que rien ne produit retombe sur la prudence.
    expect(directAuFeu(catalogue, "inconnu-au-catalogue")).toBe(false);
    // Le frigo n'a rien à décongeler.
    expect(aDecongelerLaVeille(catalogue, { type: "lasagnes", location: "frigo" })).toBe(false);
  });

  test("des lasagnes congelées ne font aucune carte du soir — elles sont à sortir pour demain", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI, 70), "congelo")],
    });
    // Pas de « Reste réchauffé » sur un bloc de lasagnes à 15 h.
    const reste = [...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "reste-de-la-veille");
    expect(reste).toBeUndefined();
    expect(proposition.cartes.every((c) => c.presse === null || "placard" in c.presse || c.presse.type !== "lasagnes")).toBe(true);
    expect(proposition.aSortir.map((a) => a.lot.type)).toEqual(["lasagnes"]);
    // Il attend toujours : le cockpit le sait.
    expect(proposition.attend.map((l) => l.type)).toContain("lasagnes");
  });

  test("une soupe congelée, elle, se cuisine ce soir et ne demande rien la veille", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("goulasch-boeuf", veille(LUNDI, 70), "congelo")],
    });
    expect(proposition.cartes[0]!.presse).not.toBeNull();
    expect(proposition.aSortir).toEqual([]);
  });

  test("une base qui demande la veille se sort pour le plat qui la prend", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [{ type: "poulet-cuit", kind: "base", qty: { amount: 400, unit: "g" }, qty_band: "2-repas", born: veille(LUNDI, 10), location: "congelo", ref: "3" }],
    });
    const a = proposition.aSortir[0]!;
    expect(a.lot.type).toBe("poulet-cuit");
    expect(a.plat?.accepts.some((x) => x.type === "poulet-cuit")).toBe(true);
    // Aucune carte du soir ne compte sur ce poulet.
    for (const c of [...proposition.cartes, ...proposition.plus])
      expect(c.plat.accepts.some((x) => x.type === "poulet-cuit" && x.requis) && !c.carte.plein, c.plat.id).toBe(false);
  });

  test("sorti hier soir (le « Fait » du geste), il a décongelé : ce soir il se cuisine", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI, 70), "congelo")],
      sortis: ["lasagnes"],
    });
    expect(proposition.aSortir).toEqual([]);
    expect(proposition.cartes[0]!.plat.id).toBe("reste-de-la-veille");
  });
});

/* ══════════════════ A3 — « Sortir du congélo » déplace le lot (T204, chaos) */

describe("A3 — le geste déplace le lot : la proposition lit où il est, pas un drapeau", () => {
  const deux = (sorti: LotInitial): LotInitial[] => [sorti, { ...resteDe("lasagnes", veille(LUNDI, 40), "congelo"), ref: "2" }];

  test("sorti ce soir, il est au frigo mais encore gelé : aucune carte du soir, et le geste se dit fait", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [{ ...resteDe("lasagnes", veille(LUNDI, 70), "frigo"), sortiLe: iso(LUNDI) }],
    });
    expect([...proposition.cartes, ...proposition.plus].find((c) => c.plat.id === "reste-de-la-veille")).toBeUndefined();
    expect(proposition.aSortir.map((a) => [a.lot.type, a.lot.ref, a.sorti])).toEqual([["lasagnes", "1", true]]);
  });

  test("sorti hier soir, il a dégelé : il fait le dîner sans drapeau, et il presse", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [{ ...resteDe("lasagnes", veille(LUNDI, 70), "frigo"), sortiLe: veille(LUNDI) }],
    });
    expect(proposition.aSortir).toEqual([]);
    expect(proposition.cartes[0]!.plat.id).toBe("reste-de-la-veille");
  });

  test("deux boîtes, une sortie hier : le drapeau de la veille ne dégèle pas la seconde", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: deux({ ...resteDe("lasagnes", veille(LUNDI, 70), "frigo"), sortiLe: veille(LUNDI) }),
      sortis: ["lasagnes"],
    });
    // La seconde reste au congélateur, à sortir pour demain si l'on veut.
    expect(proposition.aSortir.map((a) => [a.lot.ref, a.sorti])).toEqual([["2", false]]);
  });

  test("ce qui est sorti ce soir passe devant les autres blocs : le cockpit lit le premier", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [
        // Le gratin presse plus (plus vieux) ; les lasagnes sont sorties.
        { ...resteDe("gratin-pates", veille(LUNDI, 85), "congelo"), ref: "7" },
        { ...resteDe("lasagnes", veille(LUNDI, 10), "frigo"), sortiLe: iso(LUNDI) },
      ],
    });
    expect(proposition.aSortir[0]!.lot.type).toBe("lasagnes");
    expect(proposition.aSortir[0]!.sorti).toBe(true);
  });

  test("l'horloge d'un décongelé court depuis la sortie, pas depuis la cuisson", () => {
    const sorti = { ...resteDe("lasagnes", veille(LUNDI, 40), "frigo"), sortiLe: veille(LUNDI) };
    const depot = new Depot(horlogesDu(catalogue), [sorti]);
    const l = depot.lignes[0]!;
    // Né il y a quarante jours, sorti hier : il se mange aujourd'hui.
    expect(depot.vie(l, LUNDI)).toMatchObject({ fenetre: DECONGELE_JOURS, source: "decongele", dur: true });
    expect(depot.perime(l, LUNDI)).toBe(false);
    // Le lendemain, il a tourné : la tâche « à jeter » le portera.
    expect(depot.perime(l, new Date(LUNDI.getTime() + 86_400_000))).toBe(true);
    // Remis au congélateur (« Fait » décoché le soir même), il reprend l'horloge du congélateur.
    const gele = new Depot(horlogesDu(catalogue), [{ ...sorti, location: "congelo" }]);
    expect(gele.vie(gele.lignes[0]!, LUNDI)!.source).toBe("congelateur");
  });

  test("le pain du matin et les goûters ne se sortent pas la veille : la routine les prend au congélateur", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [
        { ...resteDe("pain-de-mie-maison", veille(LUNDI, 50), "congelo"), ref: "p" },
        { ...resteDe("banana-bread", veille(LUNDI, 60), "congelo"), ref: "b" },
        { ...resteDe("lasagnes", veille(LUNDI, 10), "congelo"), ref: "l" },
      ],
    });
    expect(proposition.aSortir.map((a) => a.lot.type)).toEqual(["lasagnes"]);
  });

  test("un drapeau d'avant le correctif (aucun lot déplacé) débloque toujours son type", () => {
    const { proposition } = monde({
      evts: [fondRentre(veille(LUNDI))],
      stock: [resteDe("lasagnes", veille(LUNDI, 70), "congelo")],
      sortis: ["lasagnes"],
    });
    expect(proposition.cartes[0]!.plat.id).toBe("reste-de-la-veille");
  });
});

/* ═══════════════ T198 — un congélateur qui tourne (année simulée du 24/11) */

describe("le congélateur chargé : le plus ancien reste passe devant", () => {
  const sept = ["goulasch-boeuf", "lasagnes", "soupe-orge-petits-pois", "ratatouille", "dahl", "chili", "curry"];
  test(`plus de ${CONGELO_CHARGE} repas au congélateur, un jeune reste presse déjà`, () => {
    const stock = sept.map((t, i) => resteDe(t, veille(LUNDI, 5 + i), "congelo"));
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))], stock });
    // Le plus ancien (curry, 11 jours) presse : il est en tête de ce qui attend.
    expect(proposition.attend[0]!.type).toBe("curry");
  });
  test("un plat qui range au congélateur ce qui y est déjà perd des points", () => {
    const toutes = (pr: PropositionDuSoir) => [...pr.cartes, ...pr.plus];
    const sans = toutes(monde({ evts: [fondRentre(veille(LUNDI))] }).proposition);
    const bouillon: LotInitial = { type: "bouillon-maison", kind: "base", qty: null, qty_band: "1-repas", born: veille(LUNDI, 3), location: "congelo", ref: "b" };
    const avec = toutes(monde({ evts: [fondRentre(veille(LUNDI))], stock: [bouillon] }).proposition);
    const score = (cs: CarteDuSoir[], id: string) => cs.find((c) => c.plat.id === id)?.score;
    const a = score(sans, "consomme-de-fanes"), b = score(avec, "consomme-de-fanes");
    expect(a).toBeDefined();
    expect(b).toBeLessThan(a!);
  });
  test(`${CONGELO_CHARGE} repas ou moins : un reste de dix jours attend sans presser`, () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))], stock: [resteDe("goulasch-boeuf", veille(LUNDI, 10), "congelo")] });
    expect(proposition.cartes.some((c) => c.presse && "type" in c.presse && c.presse.type === "goulasch-boeuf")).toBe(false);
  });
});

describe("T198 — la viande et le poisson reviennent dans la rotation", () => {
  test("trois soirs sans viande ni poisson : un plat de poisson gagne des points", () => {
    const poisson = catalogue.plats.find((p) => p.apports.proteine === "poisson" && p.creneaux.includes("diner"))!;
    const legume = catalogue.plats.find((p) => p.apports.proteine === "legumineuse" && p.creneaux.includes("diner"))!;
    const score = (mange: { plat: string; jour: string }[]) =>
      [...monde({ evts: [fondRentre(veille(LUNDI))], mange }).proposition.cartes, ...monde({ evts: [fondRentre(veille(LUNDI))], mange }).proposition.plus]
        .find((c) => c.plat.id === poisson.id)?.score;
    const sansAnimal = score([{ plat: legume.id, jour: veille(LUNDI) }]);
    const avecPoisson = score([{ plat: poisson.id, jour: veille(LUNDI, 40) }, { plat: catalogue.plats.find((p) => p.apports.proteine === "viande-blanche")!.id, jour: veille(LUNDI) }]);
    expect(sansAnimal).toBeDefined();
    expect(sansAnimal! - avecPoisson!).toBeCloseTo(POIDS.viandePoisson, 5);
  });
});

/* ═══════════════════════ T147 — posé n'est pas cuisiné (capture du 22/10) */

describe("un plat posé mais pas cuisiné ne laisse aucun reste dans « ce qui attend »", () => {
  test("trois plats posés, aucun cuisiné : le cockpit n'annonce aucun « reste de … »", () => {
    // Capture du 22/10, 16 h 23 : croque-monsieur ce soir, une soupe d'orge et
    // une tarte au potimarron posées ailleurs. Le cockpit disait « le reste de
    // soupe orge est à finir d'ici 3 jours » — une soupe que personne n'avait
    // faite. Les restes que la semaine PROJETTE sont du plan, pas du frigo.
    const maintenant = new Date("2026-10-22T16:23:00");
    const jeu = creerJeu(catalogue, 7, maintenant);
    jeu.stock = [];
    const ou = (jour: number, repas: string) => jeu.creneaux.findIndex((c) => c.jour === jour && c.repas === repas);
    jeu.choix[ou(0, "diner")] = "croque-monsieur-montagnards";
    for (const [j, r, p] of [
      [0, "dejeuner", "soupe-orge-petits-pois"],
      [1, "diner", "soupe-orge-petits-pois"],
      [2, "diner", "tarte-potimarron-oignons"],
    ] as const)
      if (ou(j, r) >= 0) jeu.choix[ou(j, r)] = p;
    const rejeu = rejouer(catalogue, [fondRentre(veille(maintenant))], contexte(catalogue), iso(maintenant));
    const savoir: Savoir = { rejeu, passe: PASSE_VIDE, cuisinesRecemment: new Set(), planchers: [] };
    const p = proposerCeSoir({ jeu, savoir, recents: new Set(), maintenant });
    expect(p.attend).toEqual([]);
    expect([...p.cartes, ...p.plus].every((c) => c.attend === null && !(c.presse && "type" in c.presse))).toBe(true);
  });
});

/* ═════════════════════ T185 — avec ce qui est là, et pas trois soupes (12/11) */

describe("T185 — un jour sans courses, la main se fait avec ce qui est là", () => {
  test("rien à acheter dans la main : la carte à un article passe derrière « Voir plus »", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });
    expect(proposition.cartes.length).toBeGreaterThan(0);
    expect(proposition.cartes.every((c) => c.manque.length === 0)).toBe(true);
  });

  test("deux œufs ne font pas une frittata de six : l'œuf manque, « pas assez »", () => {
    const jour = veille(LUNDI);
    const rejeu = rejouer(catalogue, [{
      sorte: "entree", jour, saisi: jour, maj: 1,
      lignes: [{ ingredient: "oeufs", unites: 1, parUnite: { amount: 2, unit: "pièce" }, zone: null, etat: "sec" }],
    }], contexte(catalogue), iso(LUNDI));
    const ici = ceQuiEstIci(catalogue, [], rejeu, iso(LUNDI));
    expect(ici.has("oeufs")).toBe(true);
    const p = plat("frittata-vegetarienne");
    const suffit = suffitAuStock(catalogue, rejeu);
    const oeuf = ceQuiManque(catalogue, p, ici, false, suffit).ingredients.find((a) => a.id === "oeufs");
    expect(oeuf?.pasAssez).toBe(true);
    // Sans la question de la quantité, on croyait les avoir.
    expect(ceQuiManque(catalogue, p, ici).ingredients.some((a) => a.id === "oeufs")).toBe(false);
  });

  test("une douzaine suffit, et un lot non compté ne fabrique pas de manque", () => {
    const jour = veille(LUNDI);
    const avec = (parUnite: { amount: number; unit: string } | null) =>
      suffitAuStock(catalogue, rejouer(catalogue, [{
        sorte: "entree", jour, saisi: jour, maj: 1,
        lignes: [{ ingredient: "oeufs", unites: 2, parUnite, zone: null, etat: "sec" }],
      }], contexte(catalogue), iso(LUNDI)));
    const p = plat("frittata-vegetarienne");
    const ligne = p.ingredients.find((i) => i.id === "oeufs")!;
    expect(avec({ amount: 6, unit: "pièce" })(p, ligne, "oeufs")).toBe(true);
    expect(avec(null)(p, ligne, "oeufs")).toBe(true);
  });

  test("pas deux cartes du même format quand d'autres se font", () => {
    for (const d of [LUNDI, MERCREDI]) {
      const { proposition } = monde({ maintenant: d, evts: [fondRentre(veille(d))] });
      const formats = proposition.cartes.slice(0, 3).map((c) => c.plat.format).filter((f) => f !== null);
      const autres = proposition.plus.some((c) => c.plat.format && !formats.includes(c.plat.format)
        && c.horsSaison.length === 0 && (proposition.jourDeCourses || c.manque.length === 0));
      if (autres) expect(new Set(formats).size).toBe(formats.length);
    }
  });
});

/* ═══════════════════════ T186 — ce dont le plat se passe (12/11) */

describe("T186 — un ingrédient facultatif ne coûte pas le dîner", () => {
  test("le catalogue marque le fromage râpé des pâtes bolognaise", () => {
    const f = plat("pates-bolognaise").ingredients.find((i) => i.id === "fromage-rape")!;
    expect(f.facultatif).toBe(true);
  });

  test("sans fromage râpé, les pâtes bolognaise ne demandent rien : il est dit, pas compté", () => {
    const p = plat("pates-bolognaise");
    const ici = new Set(p.ingredients.filter((i) => i.id !== "fromage-rape").map((i) => i.id));
    const m = ceQuiManque(catalogue, p, ici);
    expect(m.ingredients).toEqual([]);
    expect(m.sans.map((a) => a.id)).toEqual(["fromage-rape"]);
    // Et la liste du créneau ne le tient pas pour là.
    expect(ceQueLaCarteDitIci(catalogue, p, m)).not.toContain("fromage-rape");
  });

  test("là, il ne se dit pas", () => {
    const p = plat("pates-bolognaise");
    const ici = new Set(p.ingredients.map((i) => i.id));
    expect(ceQuiManque(catalogue, p, ici).sans).toEqual([]);
  });

  test("un jour sans courses, le fromage râpé fini, la bolognaise du congélateur se fait", () => {
    const { proposition } = monde({
      // T197 : le parmesan, entré au fond, remplace le râpé — il est fini aussi.
      evts: [fondRentre(veille(LUNDI), ["fromage-rape", "parmesan"])],
      // 70 jours sur 90 : elle presse, et la carte qui la finit passe en tête.
      stock: [resteDe("sauce-bolognaise", veille(LUNDI, 70), "congelo")],
    });
    const c = proposition.cartes.find((x) => x.plat.id === "pates-bolognaise")!;
    expect(c).toBeDefined();
    expect(c.manque).toEqual([]);
    expect(c.sans.map((a) => a.id)).toEqual(["fromage-rape"]);
  });

});

describe("le matin, le midi d'aujourd'hui se propose comme le dîner", () => {
  const MATIN = new Date("2026-10-19T09:00:00");
  const jour = iso(MATIN);
  const rejeu = rejouer(catalogue, [fondRentre(veille(MATIN))], contexte(catalogue), jour);
  const jeu = creerJeu(catalogue, 7, MATIN);
  jeu.stock = [];
  jeu.gardeManger = jeu.gardeManger.filter((id) => rejeu.parIngredient.has(id));
  const savoir: Savoir = { rejeu, passe: PASSE_VIDE, cuisinesRecemment: new Set(), planchers: [] };
  const p = proposerCeSoir({ jeu, savoir, recents: new Set(), maintenant: MATIN, sortis: new Set(), repas: "dejeuner" });

  const entree = { jeu, savoir, recents: new Set<string>(), maintenant: MATIN, sortis: new Set<string>() };

  test("T234 — le cockpit nomme la première carte de « Repas »", () => {
    const midi = proposerCeMidi(entree);
    expect(dejeunerDe(midi)).toMatchObject({ plat: midi.cartes[0]!.plat, manque: 0 });
    // Sans carte faisable, celui à qui il manque un article ; sinon rien.
    expect(dejeunerDe({ ...midi, cartes: [], presque: [midi.cartes[1]!] }).plat).toBe(midi.cartes[1]!.plat);
    expect(dejeunerDe({ ...midi, cartes: [], presque: [] })).toEqual({ plat: null });
  });

  test("T217 — le midi ne reprend jamais le dîner, prévu ou proposé", () => {
    const tous = (m: ReturnType<typeof proposerCeMidi>) => [...m.cartes, ...m.presque, ...m.plus].map((c) => c.plat.id);
    const propose = proposerCeSoir({ ...entree, repas: "diner" }).cartes[0]!.plat.id;
    expect(tous(proposerCeMidi(entree))).not.toContain(propose);
    const tete = p.cartes[0]!.plat.id;
    const pose = { ...jeu, choix: [...jeu.choix] };
    pose.choix[jeu.creneaux.findIndex((c) => c.jour === 0 && c.repas === "diner")] = tete;
    expect(tous(proposerCeMidi({ ...entree, jeu: pose }))).not.toContain(tete);
  });

  test("T234 — un jour de courses, le midi reste au stock", () => {
    const m = proposerCeMidi({ ...entree, joursDeCourses: ["lundi", "Lundi", jeu.jours[0]!.nom] });
    expect(m.cartes.length).toBeGreaterThan(0);
    for (const c of m.cartes) expect(c.manque).toEqual([]);
  });

  test("le créneau visé est le déjeuner d'aujourd'hui", () => {
    expect(p.repas).toBe("dejeuner");
    expect(jeu.creneaux[p.soir]).toMatchObject({ jour: 0, repas: "dejeuner" });
  });

  test("des plats qui se font sans rien acheter, prêts pour 12 h 30, sans agrandir pour demain", () => {
    expect(p.cartes.length).toBeGreaterThan(0);
    expect(p.cartes[0]!.manque).toEqual([]);
    for (const c of p.cartes) {
      expect(c.table).toBe(12 * 60 + 30);
      expect(c.midi.etat).toBe("non");
    }
  });

  // T232 — « ça ne ressemble pas vraiment à un déjeuner » (28/12).
  test("des plats d'une demi-heure, qui tiennent au corps", () => {
    for (const c of p.cartes) {
      expect(c.horaire.total, c.plat.titre).toBeLessThanOrEqual(35);
      expect(estLeger(c.plat), c.plat.titre).toBe(false);
    }
  });

  test("un velouté de légumes se complète de ce qui est là ; un velouté aux lentilles, non", () => {
    const ici = new Set(["oeufs", "pain-levain-congele"]);
    expect(complement(catalogue, plat("veloute-potimarron-quatre-versions"), ici).map((x) => x.id)).toEqual(["oeufs", "pain-levain-congele"]);
    expect(complement(catalogue, plat("veloute-poireaux-pommes-de-terre-corail"), ici)).toEqual([]);
    const jeuReste = { ...jeu, stock: [{ type: plat("veloute-potimarron-quatre-versions").emits.find((e) => e.kind === "reste-plat")!.type, kind: "reste-plat", qty_band: "3-repas", born: veille(MATIN), location: "frigo", ref: "1" }] } as typeof jeu;
    const q = proposerCeSoir({ jeu: jeuReste, savoir, recents: new Set(), maintenant: MATIN, sortis: new Set(), repas: "dejeuner" });
    const reste = [...q.cartes, ...q.plus].find((c) => c.plat.id === "reste-de-la-veille")!;
    expect(reste.avec!.length).toBeGreaterThan(0);
  });

  test("aucun gâteau sucré ne se propose au dîner ni au déjeuner", () => {
    for (const id of ["cookies-les-plus-simples", "mugcakes-chocolat", "madeleines-au-yaourt"])
      expect([...p.cartes, ...p.plus].some((c) => c.plat.id === id), id).toBe(false);
  });
});

/* ═══════════════════════ T207 — « il en manque ? » sur la carte du soir */

describe("T207 — ce sur quoi la carte compte, pour qu'un doigt dise « pas là »", () => {
  const p = plat("mitonnee-lentilles");
  const ici = new Set([...catalogue.rayons.placard, "lentilles-seches", "oignon", "poireaux-surgeles", "carottes"]);

  test("elle nomme les denrées, pas le sel, ni le laurier, ni l'eau", () => {
    const ids = ceSurQuoiCompte(catalogue, p, ici, ceQuiManque(catalogue, p, ici)).map((a) => a.id);
    expect(ids.sort()).toEqual(["carottes", "lentilles-seches", "oignon", "poireaux-surgeles"]);
  });

  test("le remplaçant qui sert, sous son nom : « plus de poireaux » corrige le sachet", () => {
    const a = ceSurQuoiCompte(catalogue, p, ici, ceQuiManque(catalogue, p, ici)).find((x) => x.id === "poireaux-surgeles");
    expect(a?.nom).toMatch(/surgel/i);
  });

  test("ce qui manque déjà n'y est pas : la carte le dit dans « il manque »", () => {
    const sans = new Set([...ici].filter((id) => id !== "carottes"));
    const m = ceQuiManque(catalogue, p, sans);
    expect(m.ingredients.map((x) => x.id)).toContain("carottes");
    expect(ceSurQuoiCompte(catalogue, p, sans, m).map((a) => a.id)).not.toContain("carottes");
  });

  test("l'instantané « déjà là » retient le même id que la puce : le remplaçant", () => {
    const m = ceQuiManque(catalogue, p, ici);
    const deja = ceQueLaCarteDitIci(catalogue, p, m, false, ici);
    expect(deja).toContain("poireaux-surgeles");
    expect(deja).not.toContain("poireau");
    for (const a of ceSurQuoiCompte(catalogue, p, ici, m)) expect(deja).toContain(a.id);
  });

  test("la carte du soir le porte", () => {
    const { proposition } = monde({});
    const c = [...proposition.cartes, ...proposition.plus].find((x) => x.compteSur.length > 0);
    expect(c).toBeDefined();
    for (const a of c!.compteSur) expect(catalogue.rayons.placard).not.toContain(a.id);
  });
});

/* ═══════════════════════ T229 — un placard plein nourrit toujours quelqu'un */

describe("T229 — il ne manque qu'un oignon, et l'écran n'est pas vide", () => {
  /** Un stock fourni, sans oignon, œufs ni citron, un jour sans courses. */
  const STOCK = [
    "beurre", "carottes", "creme", "parmesan", "colin-surgele", "courgettes-surgelees", "haricots-verts-surgeles",
    "legumes-surgeles", "maquereaux-boite", "thon-boite", "ratatouille-boite", "sauce-bolognaise-bocal", "pates",
    "couscous", "riz", "lentilles-corail", "ail", "pomme-de-terre",
  ];
  const placard = (ingredients: readonly string[], grammes: Record<string, number> = {}): Evenement => ({
    sorte: "entree", jour: iso(LUNDI), saisi: iso(LUNDI), maj: 1,
    lignes: ingredients.map((ingredient) => ({
      ingredient, unites: 1, zone: null, etat: "sec" as const,
      parUnite: grammes[ingredient] ? { amount: grammes[ingredient]!, unit: "g" } : null,
    })),
  });
  // Le relevé du catalogue ne compte pas : ce placard-ci, et rien d'autre.
  const vide: Catalogue = { ...catalogue, gardeManger: { ...catalogue.gardeManger, denrees: [] } };
  const soir = (evt: Evenement, maintenant = LUNDI) => {
    const rejeu = rejouer(vide, [evt], contexte(vide), iso(maintenant));
    const jeu = creerJeu(vide, 7, maintenant);
    jeu.stock = [];
    jeu.gardeManger = [];
    return proposerCeSoir({
      jeu, savoir: { rejeu, passe: PASSE_VIDE, cuisinesRecemment: new Set(), planchers: [] }, recents: new Set(), maintenant,
    });
  };
  const denrees = (p: PropositionDuSoir) => p.depannages.map((d) => d.denrees.map((x) => x.id));

  test("les plats à qui il ne manque que l'oignon se montrent, et le disent", () => {
    const p = soir(placard(STOCK));
    expect(p.cartes).toEqual([]);
    expect(ids(p.presque)).toContain("dahl-riz-lentilles-corail-carottes");
    for (const c of p.presque) {
      expect(c.manque).toHaveLength(1);
      expect(c.manqueCentral, c.plat.id).toBe(false);
      expect(c.tient, c.plat.id).toBe(true);
      expect(ids(p.plus)).not.toContain(c.plat.id);
    }
  });

  test("et de quoi manger sans recette, chaque denrée une seule fois", () => {
    const p = soir(placard(STOCK));
    expect(denrees(p)).toEqual([
      ["pates", "sauce-bolognaise-bocal"],
      ["couscous", "ratatouille-boite", "maquereaux-boite"],
      ["riz", "haricots-verts-surgeles", "colin-surgele"],
    ]);
  });

  test("un fond de paquet ne nourrit pas la table", () => {
    const p = soir(placard(["pates", "sauce-bolognaise-bocal"], { pates: 50 }));
    expect(p.depannages).toEqual([]);
  });

  test("rien dans la cuisine : rien d'inventé", () => {
    const p = soir(placard(["miel"]));
    expect(p.cartes).toEqual([]);
    expect(p.presque).toEqual([]);
    expect(p.depannages).toEqual([]);
  });

  test("l'oignon là, le plat reprend sa place et « presque » s'efface", () => {
    const p = soir(placard([...STOCK, "oignon"]));
    expect(ids(p.cartes)).toContain("dahl-riz-lentilles-corail-carottes");
    expect(p.presque).toEqual([]);
  });

  test("le fond en place, la main est pleine : pas de secours à l'écran", () => {
    const { proposition } = monde({ evts: [fondRentre(veille(LUNDI))] });
    expect(proposition.presque).toEqual([]);
    expect(proposition.depannages).toEqual([]);
  });

  test("les denrées d'un repas sans recette existent au catalogue des rayons", () => {
    const connus = new Set(Object.values(catalogue.rayons.rayons).flat());
    for (const d of soir(placard(STOCK)).depannages) for (const x of d.denrees) expect(connus.has(x.id), x.id).toBe(true);
  });
});
