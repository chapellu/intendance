import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { lireCatalogue } from "./catalogue";
import { fractionDe } from "./axe";
import { aEcouler, aSauver, placardDuPlat } from "./gardeManger";
import { idsDuReleve } from "./jeu";
import type { Catalogue, Plat } from "./types";

const catalogue: Catalogue = lireCatalogue(
  JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown,
);

/** Une base neuve : le rejeu à froid rend les ids du relevé, ni plus ni moins
 *  (mesuré dans `db/gardeManger.ts`), donc c'est ce que porte `jeu.gardeManger`. */
const tout = idsDuReleve(catalogue);

/** T139 — le même catalogue, sans familles de garde : l'oignon y redevient un
 *  frais qui court, ce qui garde testables les issues de conservation du
 *  frais (le relevé du 26/08 ne porte que des légumes de garde). */
const sansGarde: Catalogue = { ...catalogue, garde: [] };

const platAvec = (ids: string[], base: string[] = []): Plat =>
  ({
    id: "essai",
    ingredients: [
      ...ids.map((id) => ({ id, ref: id, nom: id, qty: 1, unit: "u", base: false, assaisonnement: false })),
      ...base.map((id) => ({ id, ref: id, nom: id, qty: 1, unit: "u", base: true, assaisonnement: false })),
    ],
  }) as unknown as Plat;

describe("ce que le placard offre à écouler", () => {
  test("un paquet entamé porte une horloge, et c'est la seule que cuisiner arrête", () => {
    // Trois fonds de paquet de pâtes entamés et rien d'autre. `moyenne` se
    // projette à 0,4 : la barrière est rompue, l'horloge tourne, et finir le
    // paquet ce soir l'arrête pour de bon.
    expect(aEcouler(catalogue, tout).get("pates")).toBe(fractionDe("moyenne"));
  });

  test("le frais du primeur est nommé mais plus payé", () => {
    // T60. L'app a raison de dire que ces oignons courent — ils restent dans
    // « à sauver » — mais les pousser au dîner revenait à pousser les 42 % de
    // plats qui contiennent un oignon.
    expect(aEcouler(catalogue, tout).has("pomme-de-terre")).toBe(false);
    expect(aSauver(sansGarde, tout).some((s) => s.ingredient === "pomme-de-terre")).toBe(true);
  });

  test("LE SOUS-ÉVIER N'EST PAS LA RAISON, ET C'EST LA MESURE QUI LE DIT", () => {
    // Le ticket voulait écarter du score « ce que la zone abîme ». Sur le relevé
    // du 26/08 ce geste-là ne fait rien : les quatre légumes sous l'évier sont
    // `frais`, et l'export tranche sur le frais AVANT de regarder la zone. Ils
    // seraient tout aussi pressés dans une cave sèche. Si ce test tombe un jour,
    // c'est que le relevé a changé — pas que la règle est fausse.
    const sousEvier = catalogue.gardeManger.denrees.filter((d) => d.zone === "sous-evier");
    // T143 : il n'y reste que les pommes de terre (oignons et ail déménagés).
    expect(sousEvier).toHaveLength(1);
    expect(sousEvier.every((d) => d.etat === "frais")).toBe(true);
  });

  test("un sachet que sa zone abîme ne paie pas non plus : c'est un geste de rangement", () => {
    // Les pignons sont secs et scellés ; s'ils pressent, c'est la lumière et la
    // bouilloire. Ça se corrige en les déplaçant, pas en dînant — et l'app le dit
    // déjà, à sa place, dans « À déplacer ».
    // T143 : rangés depuis dans la demi-lune haute, à l'ombre — l'alerte s'est
    // tue parce que le geste a été fait.
    expect(aEcouler(catalogue, tout).has("pignons-pin")).toBe(false);
    expect(catalogue.gardeManger.alertes.some((a) => a.includes("pignons"))).toBe(false);
  });

  test("une conserve scellée n'entre pas sur l'axe", () => {
    // Elle n'est pas « au début de sa vie » : elle n'a pas d'horloge du tout.
    expect(aEcouler(catalogue, tout).has("mais")).toBe(false);
  });

  test("un ingrédient absent du placard n'a pas d'entrée", () => {
    expect(aEcouler(catalogue, tout).has("saumon")).toBe(false);
  });
});

describe("ce qui est écoulable est ce qu'il RESTE, pas ce que le relevé nommait — T106", () => {
  test("un paquet relevé entamé puis épuisé n'a plus rien à finir", () => {
    // Le cas de l'année simulée : placard relevé à zéro au jour 0, jamais
    // réapprovisionné en épeautre, et « finit des paquets entamés : farine
    // epeautre » à 64 cartes. Le relevé dit que le paquet ÉTAIT entamé ; le
    // rejeu dit qu'il n'y en a plus.
    const sans = tout.filter((id) => id !== "farine-epeautre");
    expect(aEcouler(catalogue, tout).has("farine-epeautre")).toBe(true);
    expect(aEcouler(catalogue, sans).has("farine-epeautre")).toBe(false);
    // Et rien d'autre ne bouge : le filtre ôte une denrée, pas le placard.
    expect(aEcouler(catalogue, sans).size).toBe(aEcouler(catalogue, tout).size - 1);
  });

  test("un placard relevé vide n'offre rien à écouler", () => {
    expect(aEcouler(catalogue, []).size).toBe(0);
  });

  test("L'INTERSECTION NE PEUT QU'ÔTER : ce qui rentre des courses n'ouvre aucun paquet", () => {
    // Le pendant de la propriété de #32. Le rejeu porte aussi le saumon rangé en
    // rentrant, et des pâtes ouvertes par une cuisson ; aucun des deux n'a été
    // RELEVÉ entamé, donc aucun ne devient une pression.
    const avec = [...tout, "saumon", "creme"];
    expect([...aEcouler(catalogue, avec)]).toEqual([...aEcouler(catalogue, tout)]);
  });

  test("« À manger en premier » ne nomme plus un aromate qu'on n'a plus", () => {
    // Mesuré : c'est cette liste — pas le score, plafonné à 0,4 depuis T60 —
    // qui disait « ail, oignon » sous un sous-évier relevé vide.
    const sousEvier = new Set(
      catalogue.gardeManger.denrees.filter((d) => d.zone === "sous-evier").map((d) => d.ingredient),
    );
    expect(aSauver(sansGarde, tout).some((s) => s.ingredient === "oignon")).toBe(true);
    const restent = tout.filter((id) => !sousEvier.has(id));
    expect(aSauver(sansGarde, restent).some((s) => sousEvier.has(s.ingredient))).toBe(false);
  });
});

describe("ce que le plat prend au placard", () => {
  const u = aEcouler(catalogue, tout);
  const ids = (p: Plat) => placardDuPlat(catalogue, p, u).map((a) => a.id);

  test("CETTE FONCTION NE NOTE PLUS RIEN, ET C'EST LE CŒUR DE T47", () => {
    // Elle rendait un score, un plafond et une phrase. Le plafond est désormais
    // PARTAGÉ avec le dépôt — trois articles pour les deux stocks, pas trois
    // chacun — donc il ne peut plus se poser ici sans mentir. Ne reste que la
    // collecte, et `ecoulement()` tranche sur la somme entière.
    const un = placardDuPlat(catalogue, platAvec(["pates"]), u);
    expect(un).toEqual([{ id: "pates", fraction: fractionDe("moyenne"), ou: "placard" }]);
  });

  test("TOUT CE QUI SORT D'ICI EST MARQUÉ `placard`, et la phrase en dépend", () => {
    // Le score ne regarde plus d'où ça vient ; la PHRASE, si. L'app ne peut pas
    // dire « finit des paquets entamés : sauce bolognaise », donc chaque article
    // porte sa provenance jusqu'au bout.
    for (const p of catalogue.plats)
      for (const a of placardDuPlat(catalogue, p, u)) expect(a.ou).toBe("placard");
  });

  test("un plat qui ne touche à rien ne rapporte rien", () => {
    expect(placardDuPlat(catalogue, platAvec(["saumon", "creme"]), u)).toEqual([]);
  });

  test("une conserve ne paie pas : elle attendra", () => {
    // C'est le point du terme. `article_marginal` récompense déjà l'usage du
    // placard ; payer une deuxième fois le maïs ferait gagner les plats à
    // longue liste d'épicerie.
    expect(placardDuPlat(catalogue, platAvec(["mais", "thon-boite"]), u)).toEqual([]);
  });

  test("UNE DENRÉE QU'AUCUN PLAT NE CONSOMME NE PEUT RIEN BRUITER", () => {
    // T60 (a). Ce n'est pas un filtre, c'est la forme de la boucle : on part des
    // lignes du PLAT et on cherche dedans, jamais l'inverse. Une propriété vraie
    // par accident se perd au premier refactor, donc on l'épingle ici. Les trois
    // qui restent du relevé du 26/08 sont du petit-déjeuner qu'aucune recette ne
    // mange : elles ne peuvent pas être sauvées en cuisinant.
    //
    // ELLES ÉTAIENT QUATRE, ET LA QUATRIÈME EST LA RAISON DU GARDE-FOU CI-DESSOUS.
    // T60 a écrit `farine-epeautre` ici sur un corpus de 86 plats où personne ne
    // faisait de pâte ; la saisie de « Je mange sain et bio, même au boulot ! »
    // en apporte SEPT qui en pétrissent — cookies, crumble, mini-cakes, muffins,
    // mugcakes, pain de mie, pâte à pizza. L'épeautre ouvert peut donc être
    // mangé, et la liste n'est pas une règle : c'est un FAIT DE CORPUS, qui se
    // remesure à chaque livre qui entre.
    // T143 : les krisprolls ont quitté le relevé du 21/10, et le blé-lentilles
    // y est un sachet neuf.
    // T162 : le marbré « Savane » (p. 163) mange le chocolat en poudre — c'est
    // une « astuce-saveur » de l'autrice, pas du cacao. Le Nesquik entamé a
    // désormais un plat qui l'écoule ; il reste les cracottes.
    const horsRecette = ["cracotte"];
    for (const id of horsRecette) expect(aEcouler(catalogue, tout).has(id)).toBe(true);
    for (const p of catalogue.plats)
      for (const id of horsRecette) expect(ids(p)).not.toContain(id);

    // Le garde-fou : sans lui, une `placardDuPlat()` qui ne rendrait plus jamais
    // rien ferait passer les trois boucles ci-dessus en silence, et le test
    // deviendrait vert par vacuité. On épingle donc ce qu'on vient de mesurer —
    // cinq des huit écoulables ont un mangeur, et l'épeautre en a le plus.
    // T196 : le blog Saines Gourmandises en ajoute trois (le pounti, le « pâté
    // épatant » aux courgettes, les cupcakes au potimarron), puis 24 de plus
    // avec ses tartes, entrées et pains (T196b), puis 14 avec ses desserts de
    // 2011 à 2014 (T196c), puis 44 avec ceux de 2015 à 2026 (T196c2),
    // puis 13 avec le reste du blog (T196d), puis 1 avec ses recettes
    // invitées (T196e). T198 en retire 2 : le gâteau au céleri-rave et le
    // pain de mie à la machine, écartés. Puis 1 avec la pâte aux petits-suisses,
    // base du savoir-faire « pâte feuilletée maison ».
    const mangeurs = catalogue.plats.filter((p) => ids(p).includes("farine-epeautre"));
    expect(mangeurs).toHaveLength(105);
  });

  test("un ingrédient cité deux fois ne compte qu'une", () => {
    // Une recette peut nommer les pâtes dans le plat ET dans la garniture.
    // Les compter deux fois récompenserait la façon dont la recette est écrite —
    // et, depuis que le plafond est partagé, ça volerait en plus une place au
    // dépôt.
    expect(ids(platAvec(["pates", "pates"]))).toEqual(["pates"]);
  });

  test("une ligne `from_accepts` est ignorée", () => {
    // Elle réclame une base cuisinée — « 250 g de lentilles cuites » — pas une
    // matière première. Le DÉPÔT la compte de son côté, avec la vraie horloge du
    // lot ; la payer ici aussi la compterait deux fois dans la même somme, ce qui
    // n'était qu'un doublon avant T47 et serait maintenant une erreur.
    expect(placardDuPlat(catalogue, platAvec([], ["pates"]), u)).toEqual([]);
  });
});

describe("ce qui se perd", () => {
  test("les pressées d'abord, et rien de scellé", () => {
    const l = aSauver(catalogue, tout);
    expect(l.length).toBeGreaterThan(0);
    expect(l.every((s) => s.urgence !== "basse")).toBe(true);
    const dernierHaut = l.map((s) => s.urgence).lastIndexOf("haute");
    const premierMoyen = l.map((s) => s.urgence).indexOf("moyenne");
    expect(dernierHaut).toBeLessThan(premierMoyen);
  });

  test("la raison distingue « mange-le » de « range-le ailleurs »", () => {
    const l = aSauver(catalogue, tout);
    // T139 — les pignons sont secs et scellés : s'ils pressaient, c'était la
    // zone. Un geste de rangement, donc « À déplacer », plus cette liste.
    expect(l.some((s) => s.ingredient === "pignons-pin")).toBe(false);
    // Les pâtes ne craignent rien de leur zone : c'est le paquet qui est ouvert.
    expect(l.find((s) => s.ingredient === "pates")?.raison).toBe("paquet entamé");
  });

  test("chaque ligne dit où aller chercher", () => {
    // On ne sauve pas ce qu'on ne retrouve pas.
    expect(aSauver(catalogue, tout).every((s) => s.zone.length > 0)).toBe(true);
    expect(aSauver(sansGarde, tout).find((s) => s.ingredient === "pomme-de-terre")?.zone).toBe("sous-évier");
  });

  test("T139 — CE QUI SE GARDE DES SEMAINES NE PRESSE PAS", () => {
    // Capture d'écran du foyer : pomme de terre, échalote, pignons de pin
    // marqués « pressé ». Les légumes de garde tiennent six semaines
    // (`conservation.yaml`), les pignons des mois.
    const l = aSauver(catalogue, tout);
    for (const id of ["pomme-de-terre", "oignon", "echalote", "ail", "pignons-pin"])
      expect(l.some((s) => s.ingredient === id)).toBe(false);
    // La barrière rompue, elle, reste : un paquet entamé se finit.
    expect(l.find((s) => s.ingredient === "pates")?.urgence).toBe("moyenne");
    expect(l.some((s) => s.urgence === "haute")).toBe(false);
  });
});

describe("l'autre issue : transformer au lieu de cuisiner", () => {
  const l = aSauver(sansGarde, tout);
  const de = (id: string) => l.find((s) => s.ingredient === id)!;

  test("LE BAIN-MARIE N'EST PROPOSÉ SUR AUCUNE DENRÉE PEU ACIDE", () => {
    // LE CONTRÔLE LE PLUS IMPORTANT DE CE FICHIER. `conservation.yaml` le dit
    // en tête : sur un aliment peu acide, un bocal stérilisé au bain-marie et
    // rangé à température ambiante est exactement le milieu anaérobie où
    // prolifère C. botulinum. Le défaut d'acidité est `basse`, aucune denrée du
    // relevé n'est déclarée acide, donc la méthode ne doit sortir nulle part.
    for (const s of l)
      for (const c of [...s.conserver, ...s.verrouille])
        expect(c.id).not.toBe("bocal-bain-marie");
  });

  test("le frigo n'est pas une conservation de matière première", () => {
    // Sa fenêtre est `household.fridge_window_days` — l'horloge des RESTES. Un
    // sachet de farine ne périme pas en quatre jours parce qu'on l'a mis au
    // frais, et y ranger un ingrédient est un choix de rangement, que les zones
    // portent déjà.
    for (const s of l)
      for (const c of [...s.conserver, ...s.verrouille]) expect(c.id).not.toBe("frigo");
  });

  test("le congélateur est acquis, et c'est la réponse pour presque tout", () => {
    expect(de("farine-epeautre").conserver.map((c) => c.id)).toContain("congeler");
    expect(de("oignon").conserver[0]?.fenetre).toBe("3 mois");
  });

  test("la pomme de terre crue ne va PAS au congélateur", () => {
    // `conserve_mal: [congeler]` — l'exception que le modèle général ne devine
    // pas : crue, elle devient farineuse et noircit. C'est la seule denrée du
    // relevé sans aucune issue de conservation, donc la seule qui n'a vraiment
    // qu'une sortie : la cuisiner.
    expect(de("pomme-de-terre").conserver).toHaveLength(0);
  });

  test("on ne lacto-fermente pas de la farine", () => {
    // `applique_a: [legume-cru]`. Le champ dormait dans conservation.yaml,
    // déclaré et jamais lu ; c'est ce module qui en est le premier lecteur.
    const ids = (id: string) => [...de(id).conserver, ...de(id).verrouille].map((c) => c.id);
    expect(ids("farine-epeautre")).not.toContain("lacto-fermentation");
    expect(ids("oignon")).toContain("lacto-fermentation");
  });

  test("ce qui est verrouillé nomme le kit et le geste", () => {
    const lacto = de("oignon").verrouille.find((c) => c.id === "lacto-fermentation");
    expect(lacto?.manque).toBe("bocaux à joint caoutchouc");
    expect(lacto?.noeud).toBe("Lacto-fermenter un légume");
  });
});
