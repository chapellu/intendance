// « ON SAIT FAIRE » OUVRE « FAIT MAISON » — le bouton d'un écran, la ligne d'un
// autre. La déclaration rangée en base suffit : la fiche propose, la cuisson prend
// la bonne quantité, et rendre le savoir-faire referme la ligne sans rien casser.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { maisonDeLaLigne, mesureDeLaFiche } from "../ecrans/cuisiner.vue";
import { vueSavoirFaire } from "../ecrans/savoirFaire.vue";
import { avecDeclarations } from "../model/acquisitions";
import { calculer, prisesMaison } from "../model/calcul";
import { lireCatalogue } from "../model/catalogue";
import { creerJeu, type Jeu } from "../model/jeu";
import { declarer, lireAcquisitions, remettre, rendre } from "./acquisitions";
import { annulerCuisson, journaliserCuisson } from "./journal";
import { exporterBase, lireSauvegarde, restaurer } from "./sauvegarde";
import { Base, jourISO } from "./schema";
import { cleDuCreneau, faireMaison, hydrater, lireSemaine, poser, reglerCuisine, reglerParts } from "./semaine";
import { hydraterStock } from "./stock";

/** L'export tel quel : ni le bouillon ni la pâte n'y sont acquis. */
const EXPORT = lireCatalogue(JSON.parse(readFileSync("public/cuisine-data.json", "utf8")) as unknown);
const MARDI = new Date(2026, 11, 29, 12, 0, 0);

const CAS = [
  { noeud: "bouillon-maison", achat: "bouillon-legumes", plat: "veloute-de-courgettes", lot: "bouillon-legumes-maison", unite: "cl", boite: 200, quatre: 50, six: 75 },
  { noeud: "pate-feuilletee-maison", achat: "pate-feuilletee", plat: "tarte-tomates-meme", lot: "pate-feuilletee-maison", unite: "pièce", boite: 2, quatre: 1, six: 1.5 },
] as const;

let base: Base;
let n = 0;
beforeEach(async () => {
  base = new Base(`on-sait-faire-${++n}`);
  await base.open();
});
afterEach(async () => {
  await base.delete();
});

/** Ce que les écrans relisent : `useCatalogue`, puis la semaine et le dépôt. */
const relire = async (b = base): Promise<Jeu> => {
  const jeu = creerJeu(avecDeclarations(EXPORT, await lireAcquisitions(b)), 7, MARDI);
  hydrater(jeu, await lireSemaine(b, jeu));
  return hydraterStock(jeu, await b.stock.toArray());
};

describe.each(CAS)("$noeud", ({ noeud, achat, plat, lot, unite, boite, quatre, six }) => {
  const ligne = (jeu: Jeu) => {
    const p = jeu.plats[plat]!;
    const { f } = mesureDeLaFiche(jeu, calculer(jeu), 0, p, false);
    return maisonDeLaLigne(jeu, 0, p, p.ingredients.find((x) => x.id === achat)!, f);
  };
  /** Ce que l'écran « On ne l'a plus » rend pour ce nœud. */
  const ceQuiSeRend = (jeu: Jeu) => vueSavoirFaire(jeu.catalogue).acquis.find((a) => a.id === noeud)!.emporte;
  const terminer = async (jeu: Jeu) => {
    const p = jeu.plats[plat]!;
    const { parts, midi, cuisinees } = mesureDeLaFiche(jeu, calculer(jeu), 0, p, false);
    return journaliserCuisson(base, {
      jour: jourISO(MARDI), repas: jeu.creneaux[0]!.repas, plat: p, parts, midi, cuisinees,
      rienGarde: true, maison: prisesMaison(jeu, 0, p), foyer: jeu.catalogue.foyer,
    });
  };
  const auDepot = async (b = base) => (await b.stock.toArray()).filter((l) => l.type === lot).map((l) => l.qty);
  const poserPourQuatre = async () => {
    await base.stock.add({
      type: lot, kind: "base", qty: boite, unite, band: "3-repas",
      espace: "congelo", location: "congelo", born: "2026-12-20", origine: lot, maj: 1,
    });
    const jeu = await relire();
    await poser(base, jeu, 0, plat);
    await reglerParts(base, jeu, 0, 4);
  };

  test("rien avant le geste ; après, la fiche le propose et la cuisson prend ce qu'on a cuisiné", async () => {
    await poserPourQuatre();
    expect(ligne(await relire())).toBeNull();

    await declarer(noeud, base, MARDI);
    const jeu = await relire();
    expect(ligne(jeu)).toMatchObject({ choisi: false, quantite: { amount: quatre, unit: unite } });
    await faireMaison(base, jeu, 0, achat, true);
    const id = await terminer(await relire());
    expect(await auDepot()).toEqual([boite - quatre]);
    await annulerCuisson(base, id);
    expect(await auDepot()).toEqual([boite]);

    await reglerCuisine(base, cleDuCreneau(jeu, 0)!, 6);
    expect(ligne(await relire())).toMatchObject({ choisi: true, quantite: { amount: six, unit: unite } });
    await terminer(await relire());
    expect(await auDepot()).toEqual([boite - six]);
  });

  test("« On ne l'a plus » referme la ligne ; le repas posé tient, et se cuisine comme avant", async () => {
    await poserPourQuatre();
    await declarer(noeud, base, MARDI);
    const jeu = await relire();
    await faireMaison(base, jeu, 0, achat, true);
    await reglerCuisine(base, cleDuCreneau(jeu, 0)!, 6);

    const rendues = await rendre(ceQuiSeRend(await relire()), base);
    const sans = await relire();
    expect(ligne(sans)).toBeNull();
    expect([sans.choix[0], sans.parts[0], sans.aCuisiner![0]]).toEqual([plat, 4, { plat, parts: 6 }]);
    const calc = calculer(sans);
    expect(calc.maison).toEqual([]);
    expect([...calc.panier.values()].map((l) => l.id).concat([...calc.aVerifier.keys()])).toContain(achat);
    const id = await terminer(sans);
    expect(await auDepot()).toEqual([boite]);
    expect(await base.evenements.get(id)).not.toHaveProperty("maison");
    await annulerCuisson(base, id);

    // « Annuler » : le savoir-faire revient, et le choix du repas avec lui.
    await remettre(rendues, base);
    expect(ligne(await relire())).toMatchObject({ choisi: true, quantite: { amount: six } });
  });

  test("la sauvegarde aller-retour garde le savoir-faire, le choix, les parts et la boîte entamée", async () => {
    await poserPourQuatre();
    await declarer(noeud, base, MARDI);
    const jeu = await relire();
    await faireMaison(base, jeu, 0, achat, true);
    await reglerCuisine(base, cleDuCreneau(jeu, 0)!, 6);
    const id = await terminer(await relire());

    const neuf = new Base(`on-sait-faire-neuf-${n}`);
    await neuf.open();
    const lue = lireSauvegarde(JSON.stringify(await exporterBase(base)), neuf.tables.map((t) => t.name));
    if (lue.sorte !== "ok") throw new Error(lue.raison);
    await restaurer(lue.sauvegarde, neuf);
    expect((await lireAcquisitions(neuf)).map((a) => [a.noeud, a.le])).toEqual([[noeud, "2026-12-29"]]);
    expect(ligne(await relire(neuf))).toMatchObject({ choisi: true, quantite: { amount: six, unit: unite } });
    expect(await auDepot(neuf)).toEqual([boite - six]);
    // Et la cuisson restaurée se défait encore exactement.
    await annulerCuisson(neuf, id);
    expect(await auDepot(neuf)).toEqual([boite]);
    await neuf.delete();
  });
});
