import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, test } from "vitest";
import { calculer } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, idsDuReleve, type Jeu } from "../model/jeu";
import type { Catalogue, Denree, Zone } from "../model/types";
import { contexte, rejouer, type Evenement } from "../model/journal";
import { nomDeLaDenree, retenirLesNoms } from "../model/plancherGardeManger";
import {
  agressions, baisserPlancher, categories, espaces, fiabilite, gardeManger, lots,
  enPaquets, lireContenu, sortesDe, sortesDeLaLigne, texteDuStock, ingredientsConnus, motDuPaquet, perte, PERIME, resteAuPlacard, restesPerimes, vueDeLInventaire, vueDesPlanchers, vueDesPlanchersDenrees, zones,
  conseilDe, eteint, horsDuReleve, vueDuPlan, type LotVue, chercherIngredient, idDuNom, piecesDe, accorder,
} from "./stock.vue";

const LUNDI = new Date("2026-08-17T12:00:00Z");
const catalogue: Catalogue = lireCatalogue(
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown,
);

let jeu: Jeu;
beforeEach(() => {
  jeu = creerJeu(catalogue, 7, LUNDI);
});

const creneau = (jour: number, repas: string): number => {
  const i = jeu.creneaux.findIndex((c) => c.jour === jour && c.repas === repas);
  if (i < 0) throw new Error(`pas de créneau ${repas} le jour ${jour}`);
  return i;
};

const poser = (jour: number, repas: string, rid: string) => {
  jeu.choix[creneau(jour, repas)] = rid;
};

describe("d'où vient un chiffre", () => {
  test("l'export a pesé : compté", () => {
    const c = calculer(jeu);
    const bocal = c.depot.lignes.find((l) => l.type === "sauce-bolognaise");
    expect(fiabilite(bocal!)).toMatchObject({ label: "compté", niveau: "haute" });
  });

  test("la semaine a cuisiné : estimé, même quand la quantité existe", () => {
    // C'est le point de l'ordre des tests dans `fiabilite`. Le lot de sauce du
    // lundi PORTE une quantité — 1400 g — mais c'est un facteur d'échelle
    // multiplié par une recette, pas une balance. Le dire « compté » ferait
    // croire que quelqu'un l'a vu.
    poser(0, "diner", "sauce-bolognaise");
    const c = calculer(jeu);
    const lot = c.depot.lignes.find((l) => l.from === "sauce-bolognaise");
    expect(lot?.qty?.amount).toBeGreaterThan(0);
    expect(fiabilite(lot!)).toMatchObject({ label: "estimé", niveau: "moyenne" });
  });

  test("rien à compter : en bloc, et sans classe à colorer", () => {
    // Un lot constaté sans être pesé — ce que la base permet et que le
    // catalogue ne permettait pas (voir `LotInitial`).
    jeu.stock = [
      { type: "gratin-restant", kind: "reste-plat", qty: null, qty_band: "2-repas", born: "2026-08-16", location: "frigo" },
    ];
    const c = calculer(jeu);
    const l = c.depot.lignes[0]!;
    expect(fiabilite(l)).toMatchObject({ label: "en bloc", classe: "", niveau: "basse" });
    // Et la quantité affichée retombe sur la bande de repas, pas sur « — ».
    expect(lots(jeu, c.depot, null, LUNDI)[0]?.quantite).toBe("2 repas");
  });
});

describe("les rangements", () => {
  test("le compte annoncé est celui de la liste qu'il ouvre", () => {
    // La correction du proto : il comptait les lots vivants et listait aussi
    // les mangés. Les deux nombres se disent, et leur somme est la liste.
    poser(0, "diner", "pates-bolognaise");
    const c = calculer(jeu);
    for (const cat of categories(c.depot.lignes, (l) => c.depot.perime(l, LUNDI))) {
      const dedans = lots(jeu, c.depot, cat.espace, LUNDI);
      expect(cat.vivants + cat.manges + cat.perimes).toBe(dedans.length);
      expect(cat.perimes).toBe(dedans.filter((l) => l.perime).length);
      expect(cat.manges).toBe(dedans.filter((l) => l.epuise).length);
    }
  });

  test("un seul chiffre douteux fait douter du rangement", () => {
    jeu.stock = [
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-08-16", location: "placard" },
      { type: "bocal-mystere", kind: "base", qty: null, qty_band: "1-repas", born: "2026-08-16", location: "placard" },
    ];
    const cats = categories(calculer(jeu).depot.lignes);
    expect(cats.find((c) => c.espace === "placard")?.conf).toBe("basse");
  });

  test("la jauge sature à quatre barres — c'est un niveau, pas un compte", () => {
    jeu.stock = Array.from({ length: 7 }, (_, i) => ({
      type: `bocal-${i}`,
      kind: "base" as const,
      qty: { amount: 100, unit: "g" },
      qty_band: "1-repas",
      born: "2026-08-16",
      location: "placard" as const,
    }));
    const cat = categories(calculer(jeu).depot.lignes).find((c) => c.espace === "placard");
    expect(cat?.vivants).toBe(7);
    expect(cat?.barres).toBe(4);
  });

  test("un lot de la semaine se range là où il EST — T87", () => {
    // LES TROIS ENTÊTES SONT DES PORTES QU'ON VA OUVRIR. Un plat cuisiné cette
    // semaine sort au frigo (`Depot.ajouter` : « congeler est un geste qu'on n'a
    // pas encore fait ») tout en gardant sa destination au congélateur, qui est
    // ce que le budget de rangement compte. Grouper sur `espace` envoyait donc
    // chercher au congélateur ce qui refroidit sur le plan de travail.
    jeu.stock = [];
    poser(0, "diner", "sauce-bolognaise");
    const lignes = calculer(jeu).depot.lignes;
    const produit = lignes.find((l) => l.from === "sauce-bolognaise")!;
    expect(produit.espace).toBe("congelo");
    expect(produit.location).toBe("frigo");

    const cats = categories(lignes);
    expect(cats.find((c) => c.espace === "frigo")?.vivants).toBe(1);
    expect(cats.find((c) => c.espace === "congelo")).toBeUndefined();
  });

  test("un rangement vide ne s'affiche pas", () => {
    jeu.stock = [];
    // Une semaine sans plat ne produit rien : les trois rangements sont vides.
    expect(categories(calculer(jeu).depot.lignes)).toHaveLength(0);
  });
});

describe("les deux plafonds", () => {
  test("celui qui commande est celui que le modèle désigne", () => {
    const vues = espaces(calculer(jeu).stockage);
    for (const v of vues) {
      const commande = v.plafonds.filter((p) => p.commande);
      expect(commande).toHaveLength(1);
    }
    // LE FOYER RÉEL, DEPUIS LE 2026-10-16 : quatre boîtes pour huit étagères de
    // frigo, donc ce sont les boîtes qui mordent au frigo — « laver des
    // boîtes » et non « dégager une étagère ». Le placard n'a qu'un plafond.
    expect(vues.map((v) => v.plafonds.find((p) => p.commande)?.nom)).toEqual([
      "contenants", "étagères", "étagères",
    ]);
    expect(vues.find((v) => v.espace === "placard")!.plafonds.map((p) => p.nom)).toEqual(["étagères"]);
  });

  test("aucun geste tant qu'il reste de la place", () => {
    // La correction du proto : il écrivait « dégager une étagère » sous les
    // trois rangements en permanence, débordement ou pas.
    expect(espaces(calculer(jeu).stockage).every((v) => v.geste === "")).toBe(true);
  });

  test("ça déborde : le geste paraît, et il nomme le plafond qui mord", () => {
    // Vingt lots au placard pour un plafond de vingt places, plus un.
    jeu.stock = Array.from({ length: 21 }, (_, i) => ({
      type: `bocal-${i}`,
      kind: "base" as const,
      qty: { amount: 100, unit: "g" },
      qty_band: "1-repas",
      born: "2026-08-16",
      location: "placard" as const,
    }));
    const placard = espaces(calculer(jeu).stockage).find((v) => v.espace === "placard");
    expect(placard?.deborde).toBe(true);
    expect(placard?.geste).toBe("⚠ ça déborde — dégager une étagère");
    // Une jauge ne descend pas sous zéro et ne dépasse pas cent.
    for (const p of placard!.plafonds) {
      expect(p.libres).toBeGreaterThanOrEqual(0);
      expect(p.part).toBeLessThanOrEqual(100);
    }
  });

  test("au plus juste : on prévient avant que ça déborde", () => {
    jeu.stock = Array.from({ length: 20 }, (_, i) => ({
      type: `bocal-${i}`,
      kind: "base" as const,
      qty: { amount: 100, unit: "g" },
      qty_band: "1-repas",
      born: "2026-08-16",
      location: "placard" as const,
    }));
    const placard = espaces(calculer(jeu).stockage).find((v) => v.espace === "placard");
    expect(placard?.deborde).toBe(false);
    expect(placard?.geste).toBe("au plus juste — dégager une étagère");
  });
});

describe("les lots", () => {
  test("un lot constaté porte sa clé de base ; un plat posé n'ajoute aucun lot (T147)", () => {
    jeu.stock = [
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-08-16", location: "congelo", ref: "42" },
    ];
    poser(0, "diner", "sauce-bolognaise");
    const vus = lots(jeu, calculer(jeu).depot, null, LUNDI);
    expect(vus.find((l) => l.nom === "sauce bolognaise" && l.ref === "42")).toBeTruthy();
    expect(vus.every((l) => l.ref !== null)).toBe(true);
  });

  test("un lot entamé dit ce qu'il en reste, un lot fini dit qu'il est mangé", () => {
    // Les pâtes du lundi entament le bocal du congélo : 500 g pris sur 700.
    poser(0, "diner", "pates-bolognaise");
    const vus = lots(jeu, calculer(jeu).depot, null, LUNDI);
    const bocal = vus.find((l) => l.nom === "sauce bolognaise");
    expect(bocal?.ou).toContain("reste 200 g");
    expect(bocal?.ou).toContain("Congélo");
    // Née le 20/07 à l'amorce : vingt-huit jours de calendrier au 17/08 (T104).
    expect(bocal?.ou).toContain("cuisiné il y a 28 j");
    expect(bocal?.epuise).toBe(false);
  });

  test("un plat posé, pas cuisiné, n'est dans aucun frigo — T147", () => {
    // Capture du 22/10 : la soupe d'orge posée se disait déjà là.
    poser(0, "diner", "sauce-bolognaise");
    const vus = lots(jeu, calculer(jeu).depot, null, LUNDI);
    expect(vus.some((l) => l.ou.includes("cuisiné cette semaine"))).toBe(false);
  });

  test("le filtre ne montre qu'un rangement", () => {
    const depot = calculer(jeu).depot;
    const congelo = lots(jeu, depot, "congelo", LUNDI);
    expect(congelo.length).toBeGreaterThan(0);
    expect(congelo.every((l) => l.espace === "congelo")).toBe(true);
    expect(congelo.length).toBeLessThan(lots(jeu, depot, null, LUNDI).length);
  });

  test("deux lots ne partagent jamais une clé", () => {
    poser(0, "diner", "sauce-bolognaise");
    poser(1, "diner", "pates-bolognaise");
    const cles = lots(jeu, calculer(jeu).depot, null, LUNDI).map((l) => l.cle);
    expect(new Set(cles).size).toBe(cles.length);
  });

  // T58, la moitié visible de « frigo dur, congélateur mou ».
  test("un bocal congelé au-delà du forfait le DIT, et reste servi", () => {
    jeu.stock = [
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-01-05", location: "congelo", ref: "7" },
    ];
    const vu = lots(jeu, calculer(jeu).depot, null, LUNDI).find((l) => l.ref === "7");
    expect(vu?.horloge).toContain("au-delà des 90 prévus");
    // Il le DIT sans sortir du jeu : c'est toute la différence avec le frigo.
    expect(vu?.epuise).toBe(false);
    poser(0, "diner", "pates-bolognaise");
    expect(calculer(jeu).chaine).toHaveLength(1);
  });

  test("un bocal congelé dans son forfait n'a rien à dire", () => {
    // L'horloge ne parle que quand elle a quelque chose à dire : une phrase
    // affichée en permanence ne se distingue plus le jour où elle compte —
    // c'est la leçon de « dégager une étagère » en T15.
    jeu.stock = [
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-08-10", location: "congelo", ref: "7" },
    ];
    expect(lots(jeu, calculer(jeu).depot, null, LUNDI).find((l) => l.ref === "7")?.horloge).toBe("");
  });

});

/* ═══════════════════ T103 — un reste de frigo passé, à jeter ════════════ */

describe("un reste de frigo passé", () => {
  /** Une carcasse (2 jours au frigo) née le 10/08 : passée au 17/08. Et une
   *  bolognaise congelée de huit mois, passée elle aussi — mais au congélateur,
   *  où l'horloge est molle. Les deux cas que « frigo dur, congélateur mou »
   *  sépare, côte à côte. */
  const deuxVieux = () => {
    jeu.stock = [
      { type: "carcasse-volaille", kind: "base", qty: { amount: 1, unit: "pièce" }, qty_band: "1-repas", born: "2026-08-10", location: "frigo", ref: "9" },
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-01-05", location: "congelo", ref: "7" },
    ];
  };

  test("il ne se sert plus — la règle de T58, inchangée", () => {
    deuxVieux();
    poser(0, "diner", "soupe-de-poule");
    expect(calculer(jeu).chaine.filter((c) => c.type === "carcasse-volaille")).toHaveLength(0);
  });

  test("il ne prend plus de place au budget de rangement", () => {
    // LE CŒUR DU TICKET. Un lot assez mort pour ne plus être proposé restait
    // assez vivant pour occuper une étagère : « ça déborde » de décembre à
    // septembre sur l'année simulée.
    deuxVieux();
    expect(calculer(jeu).stockage.frigo.debut).toBe(0);
    // Le même lot né la veille compte, lui : c'est l'âge qui le sort, pas le type.
    jeu.stock = [{ ...jeu.stock[0]!, born: "2026-08-16" }];
    expect(calculer(jeu).stockage.frigo.debut).toBe(1);
  });

  test("le congelé dépassé, lui, garde sa place — il reste servi", () => {
    deuxVieux();
    expect(calculer(jeu).stockage.congelo.debut).toBe(2);
  });

  test("la liste le DIT : « périmé · à jeter », et jamais « urgent »", () => {
    // Ni silencieux — il ressemblerait à un lot qu'on mange — ni « urgent »,
    // qui dirait de le manger vite. Il dit le geste.
    deuxVieux();
    const vus = lots(jeu, calculer(jeu).depot, null, LUNDI);
    const carcasse = vus.find((l) => l.ref === "9");
    expect(carcasse?.perime).toBe(true);
    expect(carcasse?.marque).toBe("");
    expect(PERIME).toBe("périmé · à jeter");
    // Le congelé dépassé n'est pas périmé : il garde sa marque et sa phrase.
    const bocal = vus.find((l) => l.ref === "7");
    expect(bocal?.perime).toBe(false);
    expect(bocal?.marque).toBe("urgent");
  });

  test("le rangement le compte à part, et la somme reste la liste qu'il ouvre", () => {
    deuxVieux();
    const vue = vueDeLInventaire(jeu, calculer(jeu), "frigo");
    const frigo = vue.categories.find((c) => c.espace === "frigo")!;
    expect(frigo).toMatchObject({ vivants: 0, perimes: 1, barres: 0 });
    expect(frigo.note).toContain("1 à jeter");
    expect(frigo.vivants + frigo.manges + frigo.perimes).toBe(vue.lots.length);
  });

  test("ce qu'on peut jeter : les constatés passés du frigo, et eux seuls", () => {
    deuxVieux();
    expect(restesPerimes(calculer(jeu).depot, LUNDI).map((l) => l.ref)).toEqual(["9"]);
  });
});

/* ═════════════════════════ T57 — un axe, deux mots ══════════════════════ */

describe("les deux mots de l'axe", () => {
  /**
   * Le seul lot du dépôt, né il y a `ilYA` jours.
   *
   * ⚠ IL EN PARAÎT UN DE PLUS, ET C'EST VOULU. `LUNDI` est à midi tandis qu'une
   * date de naissance se lit à minuit : un lot né il y a n jours en compte n+0,5,
   * arrondis à n+1. Le décalage est antérieur à ce ticket ; les nombres
   * ci-dessous sont donc choisis pour tomber franchement d'un côté d'un seuil,
   * jamais dessus.
   */
  const ne = (type: string, ilYA: number, location: "frigo" | "congelo", ref: string) => {
    const d = new Date(LUNDI);
    d.setDate(d.getDate() - ilYA);
    jeu.stock = [
      {
        type, kind: "base", qty: { amount: 700, unit: "g" },
        qty_band: "2-repas", born: d.toISOString().slice(0, 10), location, ref,
      },
    ];
    return lots(jeu, calculer(jeu).depot, null, LUNDI).find((l) => l.ref === ref);
  };

  /** Forfait congélateur : 90 j. Seuils à J+45 et J+72. */
  const congele = (ilYA: number) => ne("sauce-bolognaise", ilYA, "congelo", "7");

  /** La carcasse tient DEUX jours au frigo, pas les quatre du foyer (T54). */
  const carcasse = (ilYA: number) => ne("carcasse-volaille", ilYA, "frigo", "9")?.marque;

  test("un lot frais ne porte AUCUNE marque, et c'est le troisième point", () => {
    // L'absence de marque EST l'état frais, comme *Fresh* n'a pas de préfixe
    // dans Don't Starve. Un mot pour dire « tout va bien » serait affiché sur la
    // quasi-totalité du dépôt en permanence, et ne se remarquerait plus.
    expect(congele(10)?.marque).toBe("");
  });

  test("à mi-vie il passe « à manger »", () => {
    expect(congele(43)?.marque).toBe("");
    expect(congele(46)?.marque).toBe("à manger");
  });

  test("aux quatre cinquièmes il passe « urgent »", () => {
    expect(congele(70)?.marque).toBe("à manger");
    expect(congele(72)?.marque).toBe("urgent");
  });

  test("un congelé au-delà du forfait reste « urgent » et ne monte pas plus haut", () => {
    // La fraction plafonne à 1 (T58) : sans ce plafond un bocal oublié
    // grimperait sans fin, et il n'y a de toute façon pas de mot au-dessus
    // d'« urgent ». CONGÉLATEUR MOU : il dépasse, il reste sur l'axe.
    expect(congele(245)?.marque).toBe("urgent");
    // La marque dit OÙ IL EN EST, la phrase dit POURQUOI IL EST ENCORE LÀ.
    // Elles ne se remplacent pas.
    expect(congele(245)?.horloge).toContain("encore bon à jouer");
  });

  test("LA MARQUE ET LA PHRASE NE PARLENT PAS DU MÊME LOT", () => {
    // C'est ce qui justifie qu'elles coexistent. `horloge` est réservée au
    // congelé dépassé — un seul cas, rare. La marque porte sur tout lot encore
    // en jeu, y compris ceux qui vont bien.
    const vu = congele(60);
    expect(vu?.marque).toBe("à manger");
    expect(vu?.horloge).toBe("");
  });

  test("la même échelle vaut au frigo, sur une fenêtre quarante-cinq fois plus courte", () => {
    // TOUT STOCK A UNE HORLOGE, TOUTES LES HORLOGES SE LISENT SUR LE MÊME AXE.
    // La carcasse tient deux jours : elle franchit les DEUX seuils dans sa
    // première journée. C'est précisément pourquoi on affiche deux mots et
    // aucune jauge — un pourcentage serait ici faux à la décimale près, alors
    // que le franchissement, lui, se dit.
    expect(carcasse(0)).toBe("à manger");
    expect(carcasse(1)).toBe("urgent");
  });

  test("FRIGO DUR : passé sa fenêtre, il ne dit plus rien du tout", () => {
    // « urgent » veut dire « mange-le maintenant ». L'écrire sur un reste de
    // frigo périmé inviterait à cuisiner ce que le modèle vient justement de
    // refuser de proposer, pour une question de sécurité. Silence, comme la
    // phrase de T58 — et à l'inverse exact du congelé dépassé, qui reste marqué
    // parce qu'il reste servi.
    expect(carcasse(2)).toBe("");
    poser(0, "diner", "soupe-de-poule");
    expect(calculer(jeu).chaine).toHaveLength(0);
  });
});

describe("la vue entière", () => {
  test("un filtre qui ne montre plus rien se relâche tout seul", () => {
    // Le dernier lot du congélo retiré : le bouton disparaît, et l'écran ne
    // doit pas rester coincé sur une catégorie qu'il n'offre plus.
    jeu.stock = catalogue.stock.filter((o) => o.location !== "congelo");
    const vue = vueDeLInventaire(jeu, calculer(jeu), "congelo");
    expect(vue.filtre).toBeNull();
    expect(vue.nomDuFiltre).toBeNull();
    expect(vue.lots.length).toBe(calculer(jeu).depot.lignes.length);
  });

  test("un filtre qui a du contenu tient", () => {
    const vue = vueDeLInventaire(jeu, calculer(jeu), "congelo");
    expect(vue.filtre).toBe("congelo");
    expect(vue.nomDuFiltre).toBe("Congélo");
  });

  test("on compte ce dont le foyer répond, pas ce que la semaine produit", () => {
    poser(0, "diner", "sauce-bolognaise");
    jeu.stock = catalogue.stock.map((o, i) => ({ ...o, ref: String(i + 1) }));
    const vue = vueDeLInventaire(jeu, calculer(jeu), null);
    expect(vue.constates).toBe(catalogue.stock.length);
    // T147 — ce que la semaine produirait n'est pas dans l'inventaire.
    expect(vue.lots.length).toBe(vue.constates);
  });
});

/* ───────────────────────────────────────────────────────── le garde-manger */

const zoneTest = (p: Partial<Zone> = {}): Zone => ({
  id: "z",
  label: "une zone",
  espace: "placard",
  niveaux: 1,
  dimensions: { largeur_cm: 40, profondeur_cm: 30, hauteur_cm: 20 },
  forme: "rectangle",
  volumeL: 24,
  exposition: "sombre",
  hygrometrie: "sec",
  chaleur: false,
  note: null,
  ...p,
});

const denreeTest = (p: Partial<Denree> = {}): Denree => ({
  ingredient: "farine",
  zone: "z",
  unites: 1,
  parUnite: { amount: 1000, unit: "g" },
  poidsG: 1000,
  etat: "sec",
  sensible: [],
  incompatibles: [],
  urgence: "basse",
  nature: "autre",
  usage: null,
  conservations: [],
  garde: null,
  note: null,
  ...p,
});

describe("ce que la zone fait subir à la denrée", () => {
  test("une sensibilité que la zone ne contredit pas ne se dit pas", () => {
    // C'EST LA RÈGLE QUI FAIT QUE L'AVERTISSEMENT COMPTE. Écrire « craint
    // l'humidité » sous chaque paquet de biscottes rangé au sec produirait un
    // écran où l'alerte est le décor, et le jour où elle mord elle ne se
    // distinguerait plus.
    const d = denreeTest({ sensible: ["humidite"] });
    expect(agressions(d, zoneTest({ hygrometrie: "sec" }))).toEqual([]);
    expect(agressions(d, zoneTest({ hygrometrie: "humide" }))).toEqual(["à l’humidité"]);
  });

  test("plusieurs agressions se cumulent", () => {
    const d = denreeTest({ sensible: ["lumiere", "chaleur"] });
    expect(agressions(d, zoneTest({ exposition: "jour", chaleur: true }))).toHaveLength(2);
  });

  test("les pignons de pin, rangés à l'ombre depuis le relevé du 21/10, ne sont plus signalés", () => {
    // Le cas réel, contre les vraies données : au 26/08, le sachet gras était
    // en pleine lumière à côté de la bouilloire ; le 21/10 (T143), il est dans
    // la demi-lune haute, au sombre. Sur l'étagère, il le serait encore.
    const gm = catalogue.gardeManger;
    const pignons = gm.denrees.find((d) => d.ingredient === "pignons-pin");
    const z = gm.zones.find((x) => x.id === pignons!.zone);
    expect(agressions(pignons!, z!)).toEqual([]);
    const etagere = gm.zones.find((x) => x.id === "etagere-ouverte")!;
    expect(agressions(pignons!, etagere)).toEqual(["à la lumière", "près d’une source de chaleur"]);
  });
});

/** Une zone et ce qu'elle porte, vues. Le `!` est sûr : `zones()` rend une vue
 *  par zone, et on lui en donne exactement une. */
const uneZone = (denrees: Denree[], z: Partial<Zone> = {}) =>
  zones({ releve: "2026-08-26", zones: [zoneTest(z)], denrees, alertes: [], plan: null })[0]!;

const SANS_COTES = { largeur_cm: null, profondeur_cm: null, hauteur_cm: null };

describe("les rangements", () => {
  test("une denrée non pesée dit son compte, pas un tiret", () => {
    // « 1 » est une information — celle qu'on a. « — » ferait croire à un trou.
    const z = uneZone([denreeTest({ parUnite: null, poidsG: null })]);
    expect(z.denrees[0]!.quantite).toBe("1");
  });

  test("plusieurs unités se disent en facteur, jamais en total", () => {
    // Quatre boîtes de maïs sont quatre boîtes : on en ouvre une à la fois, et
    // « 1 140 g » ne se range pas dans un placard.
    const z = uneZone([denreeTest({ unites: 4, parUnite: { amount: 285, unit: "g" }, poidsG: 1140 })]);
    expect(z.denrees[0]!.quantite).toBe("4 × 285 g");
  });

  test("le poids d'une zone additionne ce qui est pesé, et l'écrit en kilos", () => {
    const z = uneZone([
      denreeTest({ poidsG: 4000 }),
      denreeTest({ poidsG: 1000 }),
      denreeTest({ poidsG: null }),
    ]);
    expect(z.poidsG).toBe(5000);
    expect(z.poids).toBe("5 kg");
  });

  test("une zone sans cotes n'annonce pas de volume", () => {
    const z = uneZone([], { volumeL: null, dimensions: SANS_COTES });
    expect(z.volume).toBe("");
    expect(z.cotes).toBe("non mesurée");
  });

  test("une hauteur libre se dit, elle ne s'invente pas", () => {
    const z = uneZone([], {
      volumeL: null,
      dimensions: { largeur_cm: 42, profondeur_cm: 30, hauteur_cm: null },
    });
    expect(z.cotes).toBe("42 × 30 cm · hauteur libre");
  });

  test("l'ordre est celui du relevé, pas un tri", () => {
    // On retrouve une étagère par le tour qu'on fait de sa cuisine, jamais par
    // son volume.
    const ids = zones(catalogue.gardeManger).map((z) => z.id);
    expect(ids).toEqual(catalogue.gardeManger.zones.map((z) => z.id));
  });
});

describe("ce qu'il reste au garde-manger, en une phrase — T106", () => {
  const jour = "2026-10-16";
  const froid = () => rejouer(catalogue, [], contexte(catalogue), jour);
  const releveVide = (): Evenement[] =>
    catalogue.gardeManger.zones.map((z, i) => ({
      sorte: "observation", portee: "zone", zone: z.id, constats: [], jour, saisi: jour, maj: i,
    }));

  test("sur une base neuve, tout le relevé est encore là, et il est nommé", () => {
    const r = resteAuPlacard(catalogue, froid());
    expect(r.restent).toBe(idsDuReleve(catalogue).length);
    expect(r.relevees).toBe(r.restent);
    expect(r.releve).toBe("21/10");
    expect(r.pesees).toBeGreaterThan(0);
    expect(r.pesees).toBeLessThan(r.restent);
  });

  test("UN PLACARD RELEVÉ VIDE LE DIT — la phrase gardait le relevé du 26/08 mot pour mot", () => {
    const r = resteAuPlacard(catalogue, rejouer(catalogue, releveVide(), contexte(catalogue), jour));
    expect(r.restent).toBe(0);
    expect(r.relevees).toBe(idsDuReleve(catalogue).length);
    expect(r.pesees).toBe(0);
    expect(r.poids).toBe("");
  });

  test("CE QUI RENTRE DES COURSES N'EST PAS UNE DENRÉE DE PLACARD", () => {
    // L'erreur symétrique que #32 a écartée : le rejeu porte aussi le saumon
    // rangé en rentrant. Compter `parIngredient` tel quel l'aurait fait entrer
    // dans « le garde-manger ».
    const entree: Evenement = {
      sorte: "entree", jour, saisi: jour, maj: 99,
      lignes: [
        { ingredient: "saumon", unites: 1, parUnite: { amount: 250, unit: "g" }, zone: null, etat: "frais" },
        { ingredient: "pates", unites: 1, parUnite: { amount: 500, unit: "g" }, zone: null, etat: "sec" },
      ],
    };
    const r = resteAuPlacard(
      catalogue,
      rejouer(catalogue, [...releveVide(), entree], contexte(catalogue), jour),
    );
    expect(r.restent).toBe(1);
    expect(r.pesees).toBe(1);
    expect(r.poids).toBe("500 g");
  });

  test("UN TOTAL PARTIEL NE SE LIT PAS COMME UN TOTAL", () => {
    // Les pâtes portaient un paquet de 1 kg pesé ET deux demi-paquets qui ne
    // l'étaient pas (relevé du 21/10) : additionner le kilo seul aurait été
    // faux. Depuis T146, un demi-paquet d'un paquet que le fond pèse en garde
    // la moitié — le total est entier, et il se lit. T161 : le fond pèse le
    // paquet à 1 kg, le demi-paquet vaut donc 500 g.
    expect(froid().parIngredient.get("pates")?.grammes).toBe(1000 + 500 + 500);
    const pesees = idsDuReleve(catalogue).filter((id) => froid().parIngredient.get(id)?.grammes != null);
    expect(resteAuPlacard(catalogue, froid()).pesees).toBe(pesees.length);
  });

  test("T146 — le demi-paquet ne sert plus un plat entier", () => {
    // Trois gratins à 350 g sur 2 kg (T161 : deux demi-paquets de 1 kg) : il
    // en reste 950 g. Non chiffrés, les
    // deux demi-paquets absorbaient chacun un gratin entier, et le kilo restait
    // presque intact — l'app disait « rien à acheter » sur une cuisine vide.
    const p = catalogue.plats.find((x) => x.id === "gratin-de-pates-tomates")!;
    const gratin = (j: string): Evenement => ({ sorte: "cuisine", jour: j, saisi: j, repas: "diner", plat: p.id, parts: p.portions, maj: 1 });
    const r = rejouer(catalogue, [gratin("2026-10-22"), gratin("2026-10-23"), gratin("2026-10-24")], contexte(catalogue), "2026-10-25");
    expect(r.parIngredient.get("pates")?.grammes).toBe(2000 - 3 * 350);
  });
});

describe("une zone ne montre que ce qui reste en elle — T107", () => {
  const jour = "2026-10-16";
  const vider = (zone: string, maj = 0): Evenement => ({
    sorte: "observation", portee: "zone", zone, constats: [], jour, saisi: jour, maj,
  });
  const reste = (evts: Evenement[]) =>
    resteAuPlacard(catalogue, rejouer(catalogue, evts, contexte(catalogue), jour));

  test("sur une base neuve, chaque zone porte toutes ses denrées", () => {
    const r = reste([]);
    for (const z of catalogue.gardeManger.zones) {
      const ids = new Set(catalogue.gardeManger.denrees.filter((d) => d.zone === z.id).map((d) => d.ingredient));
      expect([...r.parZone.get(z.id)!.keys()].sort()).toEqual([...ids].sort());
    }
  });

  test("UNE ZONE RELEVÉE VIDE EST VIDE, même si l'ingrédient vit dans une autre zone", () => {
    // La ratatouille est relevée sur le dessus ET au 2e niveau (21/10) : le
    // rejeu la garde, le dessus ne doit plus la montrer.
    const r = reste([vider("dessus-etagere")]);
    expect(r.parZone.get("dessus-etagere")!.size).toBe(0);
    expect(r.poidsParZone.get("dessus-etagere")).toBe("");
    expect(r.parZone.get("etagere-basse")!.has("ratatouille-boite")).toBe(true);
    // Et l'unité qui reste est celle du 2e niveau, pas le total d'avant.
    const avant = reste([]).parZone.get("etagere-basse")!.get("ratatouille-boite")!;
    // T180 — sa correction, elle, cesse de viser la zone : tous ses lots sont
    // ici désormais, et corriger l'ingrédient entier revient au même.
    expect(r.parZone.get("etagere-basse")!.get("ratatouille-boite")).toEqual({ ...avant, zone: null });
  });

  test("UNE COURSE RENTRÉE SANS RANGEMENT SE RETROUVE, UNE SEULE FOIS", () => {
    // Le rejeu pose une entrée sans zone en `placard-haut`, qui n'a aucune
    // ligne de pâtes. Filtrer par zone stricte la rendrait invisible partout.
    const entree: Evenement = {
      sorte: "entree", jour, saisi: jour, maj: 99,
      lignes: [{ ingredient: "pates", unites: 2, parUnite: { amount: 500, unit: "g" }, zone: null, etat: "sec" }],
    };
    const r = reste([...catalogue.gardeManger.zones.map((z, i) => vider(z.id, i)), entree]);
    const ou = [...r.parZone].filter(([, m]) => m.has("pates")).map(([z]) => z);
    expect(ou).toEqual(["demi-lune-basse"]);
    expect(r.parZone.get("demi-lune-basse")!.get("pates")).toMatchObject({ grammes: 1000, unites: 2, quantite: "2 paquets" });
  });

  test("T139 — LE MAÏS SE COMPTE EN BOÎTES, PAS EN KILOS", () => {
    const m = reste([]).parZone.get("etagere-basse")!.get("mais")!;
    expect(m.grammes).not.toBeNull();
    expect(m.quantite).toBe(`${m.unites} boîtes`);
  });

  test("T139 — une ligne d'un ingrédient relevé dans deux zones se corrige dans la sienne", () => {
    const r = reste([]);
    expect(r.parZone.get("etagere-basse")!.get("ratatouille-boite")!.zone).toBe("etagere-basse");
    expect(r.parZone.get("etagere-basse")!.get("mais")!.zone).toBeNull();
  });

  test("T139 — ce qu'un relevé ajoute à une zone s'y lit", () => {
    const ajout: Evenement = {
      sorte: "observation", portee: "zone", zone: "demi-lune-haute", jour, saisi: jour, maj: 1,
      constats: [{ ingredient: "noix", unites: 2 }],
    };
    const m = reste([ajout]).parZone.get("demi-lune-haute")!.get("noix");
    expect(m).toMatchObject({ unites: 2, ajoute: true, zone: null });
  });
});

describe("T139 — dire en paquets, ajouter du catalogue", () => {
  const lot = (p: Partial<Parameters<typeof enPaquets>[0][number]>) => ({
    ingredient: "x", zone: "z", unites: 1, parUnite: { amount: 500, unit: "g" }, etat: "sec" as const,
    entame: null, court: false, ...p,
  });

  test("l'entamé se dit à part, accordé", () => {
    // T182 — un entamé dont on connaît le reste dit ce reste.
    expect(enPaquets([lot({ unites: 3 }), lot({ unites: 0, entame: 120 })], "boîte")).toBe("3 boîtes · ≈ 120 g");
    expect(enPaquets([lot({ unites: 3 }), lot({ unites: 1, etat: "entame" })], "boîte")).toBe("3 boîtes · 1 entamée");
    expect(enPaquets([lot({ unites: 1, etat: "entame" })], "paquet")).toBe("1 paquet entamé");
  });

  test("sans unité d'achat, le vrac se dit en grammes", () => {
    expect(enPaquets([lot({ unites: 2 })], null)).toBe("1 kg");
    expect(enPaquets([lot({ unites: 2, parUnite: null })], null)).toBe("2");
  });

  test("le mot vient du fond, puis du relevé", () => {
    expect(motDuPaquet(catalogue, "mais")).toBe("boîte");
    expect(motDuPaquet(catalogue, "inconnu-du-catalogue")).toBeNull();
  });

  test("on ajoute ce que le catalogue connaît, une fois chacun", () => {
    const c = ingredientsConnus(catalogue);
    expect(c.some((x) => x.id === "pates")).toBe(true);
    expect(new Set(c.map((x) => x.id)).size).toBe(c.length);
  });
});

describe("le garde-manger entier", () => {
  test("« À manger en premier » ne garde que ce qui reste", () => {
    const tout = gardeManger(catalogue, idsDuReleve(catalogue));
    expect(tout.aSauver.length).toBeGreaterThan(0);
    expect(gardeManger(catalogue, []).aSauver).toEqual([]);
  });

  test("le volume mesuré ignore les zones non cotées, sans les cacher", () => {
    const vue = gardeManger(catalogue, idsDuReleve(catalogue));
    const cotees = catalogue.gardeManger.zones.filter((z) => z.volumeL != null);
    expect(cotees.length).toBeLessThan(vue.zones.length);
    expect(vue.volume).not.toBe("");
  });

  test("les alertes du relevé remontent jusqu'à la vue", () => {
    // Les pommes de terre sous l'évier sont la seule perte ACTIVE du relevé
    // (les oignons en sont sortis le 21/10, T143) : s'il cessait d'être
    // signalé, l'écran mentirait par omission.
    const vue = gardeManger(catalogue, idsDuReleve(catalogue));
    expect(vue.alertes.some((a) => a.includes("pomme de terre") && a.includes("humide"))).toBe(true);
    expect(vue.alertes.some((a) => a.includes("voisiner"))).toBe(false);
  });

  test("ce qui se corrige d'un seul geste tient sur une seule alerte", () => {
    // LE REGROUPEMENT EST LA MOITIÉ DE L'INTÉRÊT DE CET ÉCRAN. Sans lui le
    // relevé produit sept lignes pour trois problèmes — les pignons comptent
    // double, et le sous-évier répète « humide » sous quatre légumes qu'on
    // sortira du même mouvement. Une liste de sept ne se lit pas.
    const vue = gardeManger(catalogue, idsDuReleve(catalogue));
    expect(vue.alertes.length).toBeLessThanOrEqual(4);
    const humide = vue.alertes.find((a) => a.includes("endroit humide"));
    expect(humide).toContain("pomme de terre");
  });

  test("la vue de l'inventaire porte le garde-manger", () => {
    const vue = vueDeLInventaire(jeu, calculer(jeu), null);
    expect(vue.gardeManger.zones.length).toBe(catalogue.gardeManger.zones.length);
  });
});

/* ═══════════════ les planchers, vus depuis « L'inventaire » — T34 à T38 ═══ */

const cuisine = (plat: string, jour: string): Evenement => ({
  sorte: "cuisine", jour, saisi: jour, maj: Date.parse(jour), repas: "diner", plat, parts: 2.5,
});

describe("ce qu'on veut toujours avoir", () => {
  test("une base neuve ne montre aucun plancher, et n'en propose aucun", () => {
    // DÉMARRAGE À FROID : ZÉRO PLANCHER. L'écran dit quand même l'état du stock
    // d'urgence, parce que celui-là ne se décide pas — il vient du catalogue.
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map(), []);
    expect(vue.poses).toEqual([]);
    expect(vue.propositions).toEqual([]);
    expect(vue.secours).toContain("portion");
  });

  test("l'amorce est sous le plancher de secours, et l'écran le dit", () => {
    // Un seul bocal au congélo : deux portions, un type. C'est exactement le
    // cas que `congelateur.plancher` décrit depuis le prototype.
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map(), []);
    expect(vue.sous).toBe(true);
  });

  test("un plancher posé dit ce qu'il y a, ce qu'on veut, et ce qui le recharge", () => {
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map([["sauce-bolognaise", 4]]), []);
    const p = vue.poses.find((x) => x.type === "sauce-bolognaise")!;
    expect(p.a).toBe(2);
    expect(p.niveau).toBe(4);
    expect(p.sous).toBe(true);
    expect(p.population).toBe("apport");
    expect(p.plats.length).toBeGreaterThan(0);
  });

  test("un plancher tenu ne demande rien, et passe derrière ceux qui manquent", () => {
    const vue = vueDesPlanchers(
      jeu,
      calculer(jeu),
      new Map([["sauce-bolognaise", 1], ["lasagnes", 2]]),
      [],
    );
    expect(vue.poses.find((x) => x.type === "sauce-bolognaise")!.sous).toBe(false);
    expect(vue.poses[0]!.sous).toBe(true);
  });

  test("un refus ne s'affiche pas et ne se repropose pas", () => {
    // « Non merci » est une décision, pas un silence : sans elle, la même
    // proposition revient à chaque ouverture de l'écran.
    const plat = catalogue.plats.find((p) => p.emits.some((e) => e.type === "sauce-bolognaise"))!;
    const evts = [cuisine(plat.id, "2026-08-10"), cuisine(plat.id, "2026-08-17")];
    const decisions = new Map<string, number | null>([["sauce-bolognaise", null]]);
    const vue = vueDesPlanchers(jeu, calculer(jeu), decisions, evts);
    expect(vue.poses.some((x) => x.type === "sauce-bolognaise")).toBe(false);
    expect(vue.propositions.some((x) => x.type === "sauce-bolognaise")).toBe(false);
  });

  test("deux cuissons proposent un plancher, et montrent ce qui le recharge", () => {
    const plat = catalogue.plats.find((p) => p.emits.some((e) => e.type === "sauce-bolognaise"))!;
    const evts = [cuisine(plat.id, "2026-08-10"), cuisine(plat.id, "2026-08-17")];
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map(), evts);
    const prop = vue.propositions.find((x) => x.type === "sauce-bolognaise")!;
    expect(prop.niveau).toBe(1);
    expect(prop.cuissons).toBe(2);
    expect(prop.plats).toContain(plat.titre);
  });

  test("un congélateur qui a de la place ne raconte pas qu'il est plein", () => {
    expect(vueDesPlanchers(jeu, calculer(jeu), new Map(), []).plein).toBe("");
  });
});

/* ═════════ poser un plancher de dépôt à la main — T89 ═════════════════════ */

describe("en poser un sans attendre la proposition", () => {
  test("une base neuve ne propose rien, et offre quand même tout le congélable", () => {
    // L'ÉCART QUE LE TICKET CORRIGE. Avant lui ces deux listes étaient vides
    // ensemble, et « je veux toujours deux bolognaises » était une phrase que
    // l'écran ne savait pas entendre.
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map(), []);
    expect(vue.propositions).toEqual([]);
    expect(vue.libres.length).toBeGreaterThan(0);
  });

  test("un posable se lit en français : le titre du plat, pas son identifiant", () => {
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map(), []);
    const bolo = vue.libres.find((p) => p.type === "sauce-bolognaise")!;
    const plat = catalogue.plats.find((p) => p.emits.some((e) => e.type === "sauce-bolognaise"))!;
    expect(bolo.nom).toBe("sauce bolognaise");
    expect(bolo.plats).toContain(plat.titre);
    expect(bolo.a).toBe(2);
  });

  test("ce qui porte déjà un niveau sort de la liste et entre dans les posés", () => {
    const vue = vueDesPlanchers(jeu, calculer(jeu), new Map([["sauce-bolognaise", 2]]), []);
    expect(vue.libres.some((p) => p.type === "sauce-bolognaise")).toBe(false);
    expect(vue.poses.some((p) => p.type === "sauce-bolognaise")).toBe(true);
  });

  test("un refus quitte les propositions et reste posable, marqué", () => {
    const plat = catalogue.plats.find((p) => p.emits.some((e) => e.type === "sauce-bolognaise"))!;
    const evts = [cuisine(plat.id, "2026-08-10"), cuisine(plat.id, "2026-08-17")];
    const decisions = new Map<string, number | null>([["sauce-bolognaise", null]]);
    const vue = vueDesPlanchers(jeu, calculer(jeu), decisions, evts);
    expect(vue.propositions.some((p) => p.type === "sauce-bolognaise")).toBe(false);
    expect(vue.libres.find((p) => p.type === "sauce-bolognaise")!.refuse).toBe(true);
  });

  test("le « − » s'arrête à un : un plancher à zéro n'existe pas", () => {
    // ET IL NE RETIRE PAS. Retirer est `niveau: null`, donc un refus ; le
    // faire prendre par le douzième appui sur « − » serait décider « ne
    // redemande jamais » sans l'avoir dit.
    expect(baisserPlancher(3)).toBe(2);
    expect(baisserPlancher(1)).toBe(1);
  });
});

/* ══════ les planchers du garde-manger, vus depuis « L'inventaire » — T39 ═══ */

describe("ce qu'on veut toujours avoir, au placard", () => {
  const placard = () => rejouer(catalogue, [], contexte(catalogue), "2026-09-07");

  test("une base neuve n'en montre aucun, et l'app n'en propose AUCUN", () => {
    // L'ÉCART ASSUMÉ AVEC LE CONGÉLATEUR. Là-bas le journal des cuissons permet
    // à l'app d'ouvrir la bouche la première ; ici la seule chose qu'elle sache
    // est combien il en reste, ce qui ne dit rien de combien on en VEUT.
    // Proposer « en garder 1 » sur les 41 denrées comptables inventerait 41
    // habitudes. T45 rouvrira le dossier avec la mesure qui le permet.
    const vue = vueDesPlanchersDenrees(catalogue, placard(), []);
    expect(vue.poses).toEqual([]);
    expect(vue.manquent).toBe("");
    expect(vue.libres.length).toBeGreaterThan(0);
  });

  test("un plancher posé dit ce qu'il y a et ce qu'on veut, en unités", () => {
    const vue = vueDesPlanchersDenrees(catalogue, placard(), [{ ingredient: "mais", niveau: 6 }]);
    const p = vue.poses.find((x) => x.ingredient === "mais")!;
    // Trois boîtes au relevé du 21/10 (T143).
    expect(p.a).toBe(3);
    expect(p.niveau).toBe(6);
    expect(p.sous).toBe(true);
    expect(vue.manquent).toContain("3 à racheter");
  });

  test("un plancher tenu ne demande rien, et passe derrière ceux qui manquent", () => {
    const vue = vueDesPlanchersDenrees(catalogue, placard(), [
      { ingredient: "mais", niveau: 2 },
      { ingredient: "graines-courge", niveau: 3 },
    ]);
    expect(vue.poses.find((x) => x.ingredient === "mais")!.sous).toBe(false);
    expect(vue.poses[0]!.sous).toBe(true);
    expect(vue.manquent).toContain("1 denrée");
  });

  test("ce qui porte déjà un plancher ne se repropose pas", () => {
    const vue = vueDesPlanchersDenrees(catalogue, placard(), [{ ingredient: "mais", niveau: 2 }]);
    expect(vue.libres.some((p) => p.ingredient === "mais")).toBe(false);
  });

  test("T137 — des œufs achetés il y a 29 jours : « sans doute fini », jamais « à jeter »", () => {
    const entree: Evenement = {
      sorte: "entree", jour: "2026-08-09", saisi: "2026-08-09", maj: 1,
      lignes: [{ ingredient: "oeufs", unites: 1, parUnite: null, zone: null, etat: "sec" }],
    };
    const rejeu = rejouer(catalogue, [entree], contexte(catalogue), "2026-09-07");
    const [p] = vueDesPlanchersDenrees(catalogue, rejeu, [{ ingredient: "oeufs", niveau: 1 }]).poses;
    expect(p!.fiabilite).toBe("acheté il y a 29 j — sans doute fini");
    expect(p!.sous).toBe(true);
  });

  test("l'apéro se dit, parce que rien d'autre ne le dirait", () => {
    // Ces six denrées ne sont citées par aucune recette : hors de cette ligne,
    // elles n'ont aucune raison lisible d'être dans une liste de courses.
    // T196 : les tomates séchées en bocal, depuis que les graines de courge
    // ont une recette (les crackers du blog).
    const vue = vueDesPlanchersDenrees(catalogue, placard(), [
      { ingredient: "tomates-sechees", niveau: 2 },
    ]);
    expect(vue.poses[0]!.usage).toBe("pour l’apéro");
  });

  test("l'oignon a son bouton : le frais qui se garde porte un plancher", () => {
    // T46 REFUSAIT LES QUATRE LÉGUMES DU SOUS-ÉVIER, « à revoir à l'usage ».
    // L'usage a parlé le 2026-10-18 : ils se gardent des semaines. Mesuré sur
    // le vrai catalogue, plus RIEN du relevé ni du fond n'est écarté — la
    // phrase d'écart reste câblée pour le frais fragile (voir la règle de
    // `pourquoiPasDePlancher`), elle n'a seulement personne à nommer ici.
    const vue = vueDesPlanchersDenrees(catalogue, placard(), []);
    expect(vue.libres.some((p) => p.ingredient === "oignon")).toBe(true);
    expect(vue.libres.some((p) => p.ingredient === "lentilles-corail")).toBe(true);
    expect(vue.ecartes).toBe("");
  });

  test("un plancher qui a survécu à sa denrée se dit « jamais vu »", () => {
    const vue = vueDesPlanchersDenrees(catalogue, placard(), [
      { ingredient: "denree-imaginaire", niveau: 1 },
    ]);
    expect(vue.poses[0]!.fiabilite).toBe("jamais vu");
    expect(vue.poses[0]!.a).toBe(0);
  });
});

/* ═══════════════════ T104 — un lot dit son âge et sa quantité ═══════════ */

describe("ce qu'un lot dit de lui-même", () => {
  const ne = (born: string, qty_band = "2-repas") => {
    jeu.stock = [
      { type: "ratatouille", kind: "reste-plat", qty: null, qty_band, born, location: "frigo", ref: "3" },
    ];
    return lots(jeu, calculer(jeu).depot, null, LUNDI).find((l) => l.ref === "3")!;
  };

  test("un lot journalisé ne lit plus « déjà là avant la semaine »", () => {
    // LE DÉFAUT MESURÉ : le libellé suivait `from`, qu'une cuisson faite n'a
    // jamais. Le plat de ce soir se disait d'avant la semaine.
    expect(ne("2026-08-17").ou).not.toContain("avant la semaine");
  });

  test("le plat de ce soir ne se dit pas « hier » l'après-midi", () => {
    // MESURÉ AVANT LE CODE : `LUNDI` est midi UTC, et l'âge de `Depot.vie`
    // y compte un lot né le jour même à 0,5 jour, arrondi à 1. Lire l'âge là
    // aurait dit « cuisiné hier » d'une cuisson de 19 h.
    const soir = new Date(2026, 7, 17, 19, 0);
    jeu.stock = [
      { type: "ratatouille", kind: "reste-plat", qty: null, qty_band: "1-repas", born: "2026-08-17", location: "frigo", ref: "3" },
    ];
    expect(lots(jeu, calculer(jeu).depot, null, soir)[0]?.ou).toContain("cuisiné aujourd’hui");
  });

  test("il dit son âge depuis sa naissance, en jours", () => {
    expect(ne("2026-08-17").ou).toContain("cuisiné aujourd’hui");
    expect(ne("2026-08-16").ou).toContain("cuisiné hier");
    expect(ne("2026-08-14").ou).toContain("cuisiné il y a 3 j");
  });

  test("ce que la semaine projette ne se dit jamais présent — T147", () => {
    poser(0, "diner", "sauce-bolognaise");
    const titre = catalogue.plats.find((p) => p.id === "sauce-bolognaise")?.titre;
    const depot = calculer(jeu).depot;
    const projetes = depot.lignes.filter((l) => l.from !== null).length;
    expect(projetes).toBeGreaterThan(0);
    const dits = lots(jeu, depot, null, LUNDI).filter((l) => l.ou.includes(`cuisiné cette semaine (${titre})`));
    expect(dits).toHaveLength(0);
  });

  test("une bande se lit en mots, jamais en identifiant", () => {
    expect(ne("2026-08-16", "2-repas").quantite).toBe("2 repas");
    expect(ne("2026-08-16", "1-repas").quantite).toBe("1 repas");
    expect(ne("2026-08-16", "lunchbox").quantite).toBe("une gamelle");
  });

  test("aucune bande du corpus ne sort brute", () => {
    // Les quatre bandes que les 126 emits déclarent : lunchbox, 1, 2, 3 repas.
    const bandes = new Set(catalogue.plats.flatMap((p) => p.emits.map((e) => e.band)));
    for (const b of bandes) expect(ne("2026-08-16", b).quantite).not.toMatch(/-|lunchbox/);
  });
});

/* ═══════════════ T105 — « tout ce qui était au congélo est perdu » ═══════ */

describe("un rangement perdu d'un coup", () => {
  const remplir = () => {
    jeu.stock = [
      { type: "sauce-bolognaise", kind: "base", qty: { amount: 700, unit: "g" }, qty_band: "2-repas", born: "2026-08-10", location: "congelo", ref: "1" },
      { type: "bouillon", kind: "base", qty: null, qty_band: "1-repas", born: "2026-08-12", location: "congelo", ref: "2" },
      { type: "ratatouille", kind: "reste-plat", qty: null, qty_band: "1-repas", born: "2026-08-16", location: "frigo", ref: "3" },
    ];
  };

  test("le geste est celui du rangement ouvert, et il en dit le nombre", () => {
    remplir();
    const p = vueDeLInventaire(jeu, calculer(jeu), "congelo").perte;
    expect(p?.bouton).toBe("Tout jeter au congélo");
    expect(p?.question).toBe("Les 2 lots au congélo vont sortir de l’inventaire.");
    expect(p?.confirmer).toBe("Oui, retirer les 2 lots");
    // Le frigo n'est pas touché par la panne du congélateur.
    expect(p?.refs).toEqual(["1", "2"]);
  });

  test("un lot seul se dit au singulier", () => {
    remplir();
    expect(vueDeLInventaire(jeu, calculer(jeu), "frigo").perte).toMatchObject({
      bouton: "Tout jeter au frigo",
      question: "Le lot au frigo va sortir de l’inventaire.",
      refs: ["3"],
    });
  });

  test("ce que la semaine va manger est perdu aussi — ce soir il est dans la panne", () => {
    remplir();
    poser(0, "diner", "pates-bolognaise");
    const c = calculer(jeu);
    expect(c.depot.lignes.find((l) => l.ref === "1")?.epuise).toBe(false);
    expect(perte(c.depot, "congelo")?.refs).toContain("1");
  });

  test("ce que la semaine projette n'est pas perdu : il n'est pas encore cuit", () => {
    poser(0, "diner", "sauce-bolognaise");
    jeu.stock = [];
    expect(perte(calculer(jeu).depot, "frigo")).toBeNull();
  });

  test("ni geste sans filtre, ni au placard, ni sur un rangement vide", () => {
    remplir();
    const c = calculer(jeu);
    expect(vueDeLInventaire(jeu, c, null).perte).toBeNull();
    expect(perte(c.depot, "placard")).toBeNull();
    jeu.stock = [];
    expect(perte(calculer(jeu).depot, "congelo")).toBeNull();
  });
});

describe("le plan de la cuisine — T141", () => {
  const tout = () => idsDuReleve(catalogue);
  const plan = (reste: Iterable<string> = tout(), lots: LotVue[] = []) =>
    vueDuPlan(catalogue, reste, lots, null)!;
  const r = (p: ReturnType<typeof plan>, id: string) => p.rangements.find((x) => x.id === id)!;

  test("chaque zone du garde-manger a sa place, et le frigo et le congélateur aussi", () => {
    const p = plan();
    expect(p.horsPlan).toEqual([]);
    for (const z of catalogue.gardeManger.zones) expect(r(p, z.id).zone).toBe(z.id);
    expect(r(p, "frigo")).toMatchObject({ zone: null, espace: "frigo" });
    expect(r(p, "congelo")).toMatchObject({ zone: null, espace: "congelo" });
  });

  test("les pastilles d'une zone : entamés, à déplacer — comptés par produit, pas par lot", () => {
    const p = plan();
    // Cracottes (un fond et un neuf : UN produit) et biscottes, au 21/10.
    expect(r(p, "dessus-etagere").signaux).toEqual({ vite: 0, entame: 2, deplacer: 0 });
    // Trois fonds de paquets de pâtes sont UN produit entamé.
    expect(r(p, "demi-lune-haute").signaux.entame).toBe(2);
    // Il ne reste que les pommes de terre sous l'évier (T143 : oignons et ail
    // déménagés, échalote jetée), et les pignons ont quitté la lumière.
    expect(r(p, "sous-evier").signaux).toEqual({ vite: 0, entame: 0, deplacer: 1 });
    expect(r(p, "etagere-ouverte").signaux.deplacer).toBe(0);
    expect(r(p, "sous-evier").aria).toContain("1 à déplacer");
    expect(p.totaux.deplacer).toBe(1);
  });

  test("ce qu'on a fini n'allume plus rien", () => {
    const sans = tout().filter((id) => id !== "pomme-de-terre");
    expect(r(plan(sans), "sous-evier").signaux.deplacer).toBe(0);
  });

  test("le frigo compte ses lots vivants, et allume « à manger vite » sur l'urgent seul", () => {
    const lot = (o: Partial<LotVue>): LotVue => ({
      cle: String(Math.random()), espace: "frigo", nom: "x", ou: "", quantite: "",
      fiabilite: { label: "compté", classe: "compte", niveau: "haute" },
      epuise: false, ref: "1", horloge: "", marque: "", perime: false, ...o,
    });
    const p = plan(tout(), [
      lot({ marque: "urgent" }), lot({ marque: "à manger" }), lot({ epuise: true, marque: "urgent" }),
      lot({ perime: true }), lot({ espace: "congelo" }),
    ]);
    expect(r(p, "frigo").signaux.vite).toBe(1);
    expect(r(p, "frigo").produits).toBe(2);
    expect(r(p, "congelo").produits).toBe(1);
    // Une zone attend le rejeu pour dire combien elle porte.
    expect(r(p, "sous-evier").produits).toBeNull();
  });

  test("un filtre éteint les rangements qui n'ont rien à dire, et seulement eux", () => {
    const p = plan();
    expect(eteint(r(p, "dessus-etagere"), "deplacer")).toBe(true);
    expect(eteint(r(p, "sous-evier"), "deplacer")).toBe(false);
    expect(eteint(r(p, "sous-evier"), "entame")).toBe(true);
    expect(p.rangements.some((x) => eteint(x, null))).toBe(false);
  });

  test("le conseil du sous-évier : ce qu'il faut déplacer, puis le geste de la famille", () => {
    const c = conseilDe(catalogue, r(plan(), "sous-evier"), tout());
    // T142 — UNE SEULE LIGNE « À DÉPLACER » : les deux diagnostics derrière un
    // seul en-tête, et le mot n'apparaît qu'une fois dans tout l'encart.
    expect(c[0]).toBe("À déplacer : pomme de terre — dans un endroit humide.");
    expect(c.join(" ").match(/À déplacer/g)).toHaveLength(1);
    expect(c.some((x) => x.includes("loin du sous-évier"))).toBe(true);
    const sans = tout().filter((id) => id !== "pomme-de-terre");
    expect(conseilDe(catalogue, r(plan(sans), "sous-evier"), sans)).toEqual([]);
  });

  test("sans plan dans l'export, pas de plan — l'écran retombe sur la liste des zones", () => {
    const vieux = { ...catalogue, gardeManger: { ...catalogue.gardeManger, plan: null } };
    expect(vueDuPlan(vieux, tout(), [], null)).toBeNull();
  });
});

describe("T180 — ranger, déplacer d'une zone à l'autre", () => {
  const jour = "2026-11-10";
  const entree = (ingredient: string, unites: number, zone: string | null, maj = 1): Evenement => ({
    sorte: "entree", jour, saisi: jour, maj,
    lignes: [{ ingredient, unites, parUnite: null, zone, etat: "conserve" }],
  });
  const deplacer = (ingredient: string, de: string | null, vers: string, unites: number | null, maj = 2): Evenement => ({
    sorte: "deplacement", jour, saisi: jour, maj, ingredient, de, vers, unites,
  });
  const rejeu = (evts: Evenement[]) => rejouer(catalogue, evts, contexte(catalogue), jour);
  const ici = (evts: Evenement[], zone: string, id: string) => resteAuPlacard(catalogue, rejeu(evts)).parZone.get(zone)!.get(id);

  test("des tomates pelées rentrées sans place rejoignent celles du relevé", () => {
    expect(ici([], "dessus-etagere", "tomates-pelees")!.unites).toBe(1);
    expect(ici([entree("tomates-pelees", 2, null)], "dessus-etagere", "tomates-pelees")!.unites).toBe(3);
  });

  test("RANGÉ OÙ ON L'A DIT : un ajout avec sa zone s'y lit, même hors du relevé", () => {
    const m = ici([entree("tomates-pelees", 2, "sous-evier")], "sous-evier", "tomates-pelees");
    expect(m).toMatchObject({ unites: 2, ajoute: true, zone: "sous-evier" });
    expect(ici([entree("tomates-pelees", 2, "sous-evier")], "dessus-etagere", "tomates-pelees")!.unites).toBe(1);
  });

  test("DÉPLACER deux boîtes sur trois : chaque zone lit les siennes, et le total ne bouge pas", () => {
    const evts = [entree("tomates-pelees", 2, null), deplacer("tomates-pelees", "dessus-etagere", "sous-evier", 2)];
    expect(ici(evts, "dessus-etagere", "tomates-pelees")).toMatchObject({ unites: 1, zone: "dessus-etagere" });
    expect(ici(evts, "sous-evier", "tomates-pelees")).toMatchObject({ unites: 2, zone: "sous-evier", ajoute: true });
    expect(rejeu(evts).parIngredient.get("tomates-pelees")!.unites).toBe(3);
  });

  test("tout déplacer vide la zone de départ", () => {
    const evts = [deplacer("tomates-pelees", "dessus-etagere", "placard-haut", null)];
    expect(ici(evts, "dessus-etagere", "tomates-pelees")).toBeUndefined();
    expect(ici(evts, "placard-haut", "tomates-pelees")).toMatchObject({ unites: 1, zone: null });
  });

  test("RANGER des pois chiches : ce qui est rangé quitte « à ranger », le reste y attend", () => {
    const avant = [entree("pois-chiches", 3, null)];
    expect(horsDuReleve(catalogue, rejeu(avant)).find((h) => h.id === "pois-chiches")!.unites).toBe(3);
    const apres = [...avant, deplacer("pois-chiches", null, "etagere-basse", 1)];
    expect(horsDuReleve(catalogue, rejeu(apres)).find((h) => h.id === "pois-chiches")!.unites).toBe(2);
    expect(ici(apres, "etagere-basse", "pois-chiches")).toMatchObject({ unites: 1, ajoute: true, zone: "etagere-basse" });
  });

  test("un déplacement n'est pas une observation : la confiance ne bouge pas", () => {
    const sans = rejeu([entree("pois-chiches", 3, null)]).parIngredient.get("pois-chiches")!;
    const avec = rejeu([entree("pois-chiches", 3, null), deplacer("pois-chiches", null, "etagere-basse", null)]).parIngredient.get("pois-chiches")!;
    expect(avec.vuLe).toBe(sans.vuLe);
    expect(avec.confiance).toBe(sans.confiance);
  });

  test("UNE LIGNE CORRIGÉE DANS SA ZONE NE TOUCHE PAS L'AUTRE", () => {
    const evts: Evenement[] = [
      entree("tomates-pelees", 2, null),
      deplacer("tomates-pelees", "dessus-etagere", "sous-evier", 2),
      { sorte: "observation", portee: "ingredient", zone: "dessus-etagere", jour, saisi: jour, maj: 3, constats: [{ ingredient: "tomates-pelees", unites: 0 }] },
    ];
    expect(ici(evts, "dessus-etagere", "tomates-pelees")).toBeUndefined();
    expect(ici(evts, "sous-evier", "tomates-pelees")!.unites).toBe(2);
  });
});

describe("T181 — trouver ce qu'on tient en main", () => {
  const connus = ingredientsConnus(catalogue);
  const noms = (q: string) => {
    const r = chercherIngredient(connus, q);
    return { exacts: r.exacts.map((c) => c.id), proches: r.proches.map((c) => c.id) };
  };

  test("le son d'avoine des recettes se trouve, apostrophe typographique comprise", () => {
    expect(noms("Son d’avoine").exacts).toContain("son-avoine");
  });

  test("« lentilles vertes » propose les lentilles qu'on a, même sans le mot « vertes »", () => {
    const r = noms("Lentilles vertes");
    expect([...r.exacts, ...r.proches]).toContain("lentilles-seches");
  });

  test("le pluriel ne départage rien", () => {
    expect(noms("tomate pelée").exacts).toContain("tomates-pelees");
  });

  test("un produit inconnu se nomme de lui-même", () => {
    expect(noms("Levure chimique").exacts).toEqual([]);
    expect(idDuNom("Levure chimique")).toBe("levure-chimique");
    expect(idDuNom("  Crème d’amande ")).toBe("creme-d-amande");
  });
});

describe("T182 — il me reste 2 œufs", () => {
  // Comme au chargement de l'app : « œufs », le mot des recettes.
  beforeEach(() => retenirLesNoms(catalogue.plats, catalogue.rayons.noms));
  const jour = "2026-11-10";
  const oeufs = (n: number): Evenement => ({
    sorte: "entree", jour, saisi: jour, maj: 1,
    lignes: [{ ingredient: "oeufs", unites: n, parUnite: null, zone: null, etat: "frais" }],
  });
  const quiche = catalogue.plats.find((p) => p.ingredients.some((i) => i.id === "oeufs" && i.qty === 3))!;
  const cuire: Evenement = { sorte: "cuisine", jour, saisi: jour, maj: 2, repas: "diner", plat: quiche.id, parts: quiche.portions };
  const hors = (evts: Evenement[]) =>
    horsDuReleve(catalogue, rejouer(catalogue, evts, contexte(catalogue), jour)).find((h) => h.id === "oeufs");

  test("deux boîtes dont une ouverte se disent en œufs, pas « 1 boîte · 1 entamée »", () => {
    const h = hors([oeufs(2), cuire])!;
    expect(h.quantite).toBe("9 œufs");
    expect(h.pieces).toBe(9);
  });

  test("« Modifier » à 2 œufs : la ligne dit 2 œufs", () => {
    const dire: Evenement = {
      sorte: "observation", portee: "ingredient", zone: null, jour, saisi: jour, maj: 3,
      constats: [{ ingredient: "oeufs", unites: null, grammes: 2 }],
    };
    expect(hors([oeufs(2), cuire, dire])!.quantite).toBe("2 œufs");
    expect(hors([oeufs(1), { ...dire, constats: [{ ingredient: "oeufs", unites: null, grammes: 1 }] }])!.quantite).toBe("1 œuf");
  });

  test("ce qui ne se compte pas à la pièce n'a pas de compte en pièces", () => {
    const lot = { ingredient: "x", zone: "z", unites: 1, parUnite: { amount: 500, unit: "g" }, etat: "sec" as const, entame: null, court: false };
    expect(piecesDe([lot])).toBeNull();
    expect(piecesDe([{ ...lot, parUnite: { amount: 6, unit: "pièce" }, etat: "entame" as const }])).toBeNull();
  });
});

describe("T183 — même remarque pour les yaourts", () => {
  beforeEach(() => retenirLesNoms(catalogue.plats, catalogue.rayons.noms));
  const jour = "2026-11-10";

  test("des packs de 4 se disent en pots (T224), accordés", () => {
    // Les routines du petit-déjeuner en mangent aussi : on lit le compte
    // qu'elles laissent, et sa phrase doit le dire.
    const evts: Evenement[] = [
      { sorte: "entree", jour, saisi: jour, maj: 1, lignes: [{ ingredient: "yaourt-nature", unites: 3, parUnite: null, zone: null, etat: "frais" }] },
    ];
    const h = horsDuReleve(catalogue, rejouer(catalogue, evts, contexte(catalogue), jour)).find((x) => x.id === "yaourt-nature")!;
    expect(h.pieces).toBeGreaterThan(1);
    expect(h.quantite).toBe(`${h.pieces} pots`);
  });

  test("les yaourts de brebis et de soja se comptent aussi en pots (pack de 4)", () => {
    for (const id of ["yaourt-brebis", "yaourt-soja"]) {
      const evts: Evenement[] = [
        { sorte: "entree", jour, saisi: jour, maj: 1, lignes: [{ ingredient: id, unites: 2, parUnite: null, zone: null, etat: "frais" }] },
      ];
      const h = horsDuReleve(catalogue, rejouer(catalogue, evts, contexte(catalogue), jour)).find((x) => x.id === id)!;
      expect(h.pieces).toBe(8);
      expect(h.quantite).toBe("8 pots");
    }
  });

  test("le premier mot porte le nombre", () => {
    expect(accorder("yaourt nature", 3)).toBe("yaourts nature");
    expect(accorder("œufs", 1)).toBe("œuf");
    expect(accorder("œufs", 2)).toBe("œufs");
    expect(accorder("noix", 3)).toBe("noix");
  });

  test("un lot compté en pots se compte en pièces", () => {
    const lot = { ingredient: "x", zone: "z", unites: 1, parUnite: { amount: 4, unit: "pot" }, etat: "frais" as const, entame: null, court: false };
    expect(piecesDe([lot])).toBe(4);
  });
});

describe("T194 — une denrée se dit en français sur l'étagère", () => {
  beforeEach(() => retenirLesNoms(catalogue.plats, catalogue.rayons.noms));
  test("le nom écrit prime, le mot des recettes vient ensuite, l'id en dernier", () => {
    expect(nomDeLaDenree("huile-olive")).toBe("huile d'olive");
    expect(nomDeLaDenree("porc-saute")).toBe("sauté de porc");
    expect(nomDeLaDenree("boeuf-hache")).toBe("bœuf haché");
  });
});

describe("T224 — une ligne par sorte, l'unité qu'on a en main", () => {
  const jour = "2026-12-27";
  const basse = "demi-lune-basse";
  let maj = 0;
  const base = () => ({ jour, saisi: jour, maj: ++maj });
  const compter = (ingredient: string, unites: number, variete?: string): Evenement => ({
    sorte: "observation", portee: "ingredient", zone: basse, ...base(),
    constats: [{ ingredient, unites, ...(variete === undefined ? {} : { variete }) }],
  });
  const entrer = (l: { ingredient?: string; unites?: number; parUnite?: { amount: number; unit: string } | null; variete?: string; mot?: string; zone?: string }): Evenement => ({
    sorte: "entree", ...base(), lignes: [{ ingredient: "pates", unites: 1, parUnite: null, zone: basse, etat: "sec", ...l }],
  });
  const rejeu = (evts: Evenement[]) => rejouer(catalogue, evts, contexte(catalogue), jour);
  const lignes = (evts: Evenement[], zone = basse) =>
    resteAuPlacard(catalogue, rejeu(evts)).lignes.get(zone)!.filter((l) => l.ingredient === "pates");

  test("LE DOUBLON DU 27/12 : deux lignes au relevé, un paquet au placard, UNE ligne", () => {
    expect(lignes([])).toMatchObject([{ variete: "spaghetti", unites: 2 }]);
    expect(lignes([compter("pates", 1)])).toMatchObject([{ variete: "spaghetti", quantite: "1 paquet" }]);
  });

  test("des spaghetti de plus rejoignent les spaghetti ; des penne font leur ligne", () => {
    expect(lignes([compter("pates", 1), entrer({ unites: 2, variete: "spaghetti" })])).toMatchObject([{ variete: "spaghetti", quantite: "3 paquets" }]);
    expect(lignes([compter("pates", 1), entrer({ variete: "penne" })]).map((l) => l.variete)).toEqual(["spaghetti", "penne"]);
  });

  test("« Fini » sur les penne laisse les spaghetti, et les étoiles d'une autre étagère", () => {
    const evts = [compter("pates", 1), entrer({ variete: "penne" }), compter("pates", 0, "penne")];
    expect(lignes(evts).map((l) => l.variete)).toEqual(["spaghetti"]);
    expect(lignes(evts, "demi-lune-haute").map((l) => l.variete)).toEqual(["étoiles"]);
  });

  test("dire la sorte après coup fond les deux lignes", () => {
    const evts = [compter("pates", 1), entrer({})];
    expect(lignes(evts)).toMatchObject([{ variete: "spaghetti" }, { variete: "", aPreciser: true }]);
    const dit: Evenement = { sorte: "precision", ...base(), ingredient: "pates", de: basse, variete: "", devient: { variete: "spaghetti" } };
    expect(lignes([...evts, dit])).toMatchObject([{ variete: "spaghetti", quantite: "2 paquets" }]);
  });

  test("une recette prend des pâtes, sans regarder la sorte", () => {
    const avant = rejeu([entrer({ variete: "penne" })]).parIngredient.get("pates")!.grammes!;
    const p = catalogue.plats.find((x) => x.id === "gratin-de-pates-tomates")!;
    const cuit: Evenement = { sorte: "cuisine", ...base(), repas: "diner", plat: p.id, parts: p.portions };
    expect(rejeu([entrer({ variete: "penne" }), cuit]).parIngredient.get("pates")!.grammes).toBe(avant - 350);
  });

  test("l'unité choisie se lit avec son contenu, et au poids sans paquet", () => {
    const seul = (l: Parameters<typeof entrer>[0]) => lignes([compter("pates", 0), entrer(l)])[0]!.quantite;
    expect(seul({ unites: 2, mot: "bocal", parUnite: { amount: 750, unit: "g" } })).toBe("2 bocaux de 750 g");
    expect(seul({ mot: "", parUnite: { amount: 350, unit: "g" } })).toBe("350 g");
    // Un bocal sans contenu dit ne prend pas le kilo du paquet.
    expect(seul({ mot: "bocal" })).toBe("1 bocal");
  });

  test("changer l'unité d'une ligne : un paquet de 1 kg devient 400 g au poids", () => {
    const dit: Evenement = {
      sorte: "precision", ...base(), ingredient: "pates", de: basse, variete: "spaghetti",
      devient: { variete: "spaghetti", mot: "", parUnite: { amount: 400, unit: "g" }, unites: 1 },
    };
    expect(lignes([compter("pates", 1), dit])).toMatchObject([{ quantite: "400 g", grammes: 400 }]);
  });

  test("recompter une étagère par sorte vide ce qu'on a mis à zéro, et rien ailleurs", () => {
    const evt: Evenement = {
      sorte: "observation", portee: "zone", zone: basse, ...base(),
      constats: [{ ingredient: "pates", variete: "spaghetti", unites: 0 }, { ingredient: "pates", variete: "penne", unites: 2 }],
    };
    expect(lignes([evt])).toMatchObject([{ variete: "penne", unites: 2 }]);
    expect(lignes([evt], "demi-lune-haute")).toMatchObject([{ variete: "étoiles", unites: 1 }]);
  });

  test("les yaourts se comptent en pots, le jambon en tranches, et la recette en retire", () => {
    const UN = { amount: 1, unit: "pièce" };
    const dit = (evts: Evenement[], id: string) => horsDuReleve(catalogue, rejeu(evts), jour).find((h) => h.id === id);
    const pots = entrer({ ingredient: "yaourt-nature", unites: 16, mot: "pot", parUnite: UN, zone: "frigo" });
    expect(dit([pots], "yaourt-nature")).toMatchObject({ quantite: "16 pots", pieces: 16 });
    // Un pack rentré par la liste s'y ajoute : quatre pots de plus.
    expect(dit([pots, entrer({ ingredient: "yaourt-nature", zone: "frigo" })], "yaourt-nature")!.quantite).toBe("20 pots");

    const jambon = entrer({ ingredient: "jambon", unites: 6, mot: "tranche", parUnite: UN, zone: "frigo" });
    expect(dit([jambon], "jambon")!.quantite).toBe("6 tranches");
    // 180 g demandés, 45 g la tranche : il en part quatre par recette entière.
    const p = catalogue.plats.find((x) => x.ingredients.some((i) => i.id === "jambon" && i.unit === "g" && i.qty === 180))!;
    const cuit: Evenement = { sorte: "cuisine", ...base(), repas: "diner", plat: p.id, parts: p.portions };
    expect(dit([jambon, cuit], "jambon")!.quantite).toBe("2 tranches");
  });

  test("seize pots comptés aujourd'hui sont seize ce soir, et la ration reprend demain", () => {
    const pots = entrer({ ingredient: "yaourt-nature", unites: 16, mot: "pot", parUnite: { amount: 1, unit: "pièce" }, zone: "frigo" });
    const a = (j: string) => rejouer(catalogue, [pots], contexte(catalogue), j).parIngredient.get("yaourt-nature")!.unites;
    expect(a(jour)).toBe(16);
    expect(a("2026-12-28")).toBeLessThan(16);
  });

  test("un pack qui devient des pots se recompte ; un paquet ouvert garde son reste", () => {
    const pack = entrer({ ingredient: "yaourt-nature", zone: "frigo" });
    const enPots: Evenement = {
      sorte: "precision", ...base(), ingredient: "yaourt-nature", de: "frigo", variete: "",
      devient: { variete: "", mot: "pot", parUnite: { amount: 1, unit: "pièce" }, unites: 16 },
    };
    expect(rejeu([pack, enPots]).parIngredient.get("yaourt-nature")!.unites).toBe(16);
    const bocal: Evenement = {
      sorte: "precision", ...base(), ingredient: "pates", de: basse, variete: "spaghetti",
      devient: { variete: "spaghetti", mot: "bocal", parUnite: null },
    };
    expect(lignes([bocal])[0]!.quantite).toContain("≈ 500 g");
  });

  test("un contenu écrit à la main se lit, ou se refuse", () => {
    expect(lireContenu("1,5 kg")).toEqual({ amount: 1500, unit: "g" });
    expect(lireContenu("40 cl")).toEqual({ amount: 400, unit: "ml" });
    expect(lireContenu("16 pots")).toEqual({ amount: 16, unit: "pièce" });
    expect(lireContenu("6")).toEqual({ amount: 6, unit: "pièce" });
    expect(lireContenu("une poignée")).toBeNull();
    expect(lireContenu("0 g")).toBeNull();
  });

  test("la sorte écrite à la main se repropose", () => {
    expect(sortesDe(catalogue, [entrer({ variete: "linguine" })], "pates").slice(0, 2)).toEqual(["linguine", "étoiles"]);
  });

  test("T225 — la sorte d'une ligne de courses : aucune, une, trois dont une ancienne, alias", () => {
    // Sans denrée à sorte au garde-manger, les seules suggestions du catalogue ne disent rien.
    const nu = { ...catalogue, gardeManger: { ...catalogue.gardeManger, denrees: [] } };
    expect(sortesDe(nu, [], "pates").length).toBeGreaterThan(0);
    expect(sortesDeLaLigne(nu, [], "pates")).toEqual([]);
    expect(sortesDeLaLigne(nu, [entrer({ variete: "linguine" })], "pates")).toEqual(["linguine"]);
    const trois = [entrer({ variete: "penne" }), entrer({ variete: "fusilli" }), entrer({ variete: "linguine" })];
    expect(sortesDeLaLigne(nu, trois, "pates")).toEqual(["linguine", "fusilli"]);
    // Une denrée du garde-manger avec sorte compte aussi.
    expect(sortesDeLaLigne(catalogue, [], "pates")).toContain("spaghetti");
    // Les alias comptent : « oignons » est « oignon ».
    const e = entrer({ ingredient: "oignons", variete: "jaune" });
    expect(sortesDeLaLigne(nu, [e], "oignon")).toEqual(["jaune"]);
    expect(sortesDeLaLigne(nu, [entrer({ ingredient: "oignon", variete: "rouge" })], "oignons")).toEqual(["rouge"]);
  });

  test("le stock partagé dit l'étagère, la sorte et le compte", () => {
    const r = resteAuPlacard(catalogue, rejeu([compter("pates", 1)]));
    const t = texteDuStock(catalogue.gardeManger.zones.map((z) => ({ id: z.id, nom: z.label })), r, [], [], jour);
    expect(t).toContain("Mon stock au 27/12/2026");
    expect(t).toContain("- pâtes (spaghetti) : 1 paquet\n");
  });
});
