// Les acquisitions déclarées : le geste s'écrit daté, se rend, s'annule, et une
// base d'avant la table s'ouvre sans rien perdre.

import Dexie from "dexie";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { declarer, lireAcquisitions, remettre, rendre } from "./acquisitions";
import { Base } from "./schema";

let b: Base;
let n = 0;
beforeEach(async () => {
  b = new Base(`acquisitions-${++n}`);
  await b.open();
});
afterEach(async () => {
  await b.delete();
});

describe("le geste", () => {
  test("« On l'a » s'écrit avec son jour, et redéclarer garde le premier", async () => {
    await declarer("gaufrier", b, new Date(2026, 11, 20, 23, 30));
    await declarer("gaufrier", b, new Date(2026, 11, 27, 8, 0));
    expect(await lireAcquisitions(b)).toEqual([{ noeud: "gaufrier", le: "2026-12-20", maj: new Date(2026, 11, 20, 23, 30).getTime() }]);
  });

  test("« On ne l'a plus » retire ce qu'on lui passe, et « Annuler » le remet tel quel", async () => {
    await declarer("bocaux-a-joint", b, new Date(2026, 11, 1));
    await declarer("lacto-fermentation", b, new Date(2026, 11, 2));
    await declarer("gaufrier", b, new Date(2026, 11, 3));
    const avant = await lireAcquisitions(b);
    const rendues = await rendre(["bocaux-a-joint", "lacto-fermentation", "inconnu"], b);
    expect(rendues.map((a) => a.noeud)).toEqual(["bocaux-a-joint", "lacto-fermentation"]);
    expect((await lireAcquisitions(b)).map((a) => a.noeud)).toEqual(["gaufrier"]);
    await remettre(rendues, b);
    expect(await lireAcquisitions(b)).toEqual(avant);
  });
});

test("une base v6, sans la table, s'ouvre en v7 sans erreur et garde ses données", async () => {
  const nom = `acquisitions-v6-${n}`;
  const v6 = new Dexie(nom);
  v6.version(6).stores({ creneaux: "cle, jour", reglages: "cle" });
  await v6.open();
  await v6.table("reglages").put({ cle: "parts", valeur: 3, maj: 1 });
  v6.close();

  const v7 = new Base(nom);
  await v7.open();
  expect(v7.verno).toBe(7);
  expect(await lireAcquisitions(v7)).toEqual([]);
  expect(await v7.reglages.get("parts")).toEqual({ cle: "parts", valeur: 3, maj: 1 });
  await declarer("gaufrier", v7);
  expect(await v7.acquisitions.count()).toBe(1);
  await v7.delete();
});
