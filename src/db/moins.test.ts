// T230 — le réglage « en prendre moins » et son refus, dans `reglages`.

import { beforeEach, describe, expect, test } from "vitest";
import { base } from "./schema";
import { accepterMoins, lireMoins, refuserMoins } from "./planchers";

beforeEach(async () => {
  await base.reglages.clear();
});

describe("en prendre moins", () => {
  test("accepter pose le réglage, annuler le retire", async () => {
    const defaire = await accepterMoins(base, "yaourt-nature");
    expect([...(await lireMoins(base)).actifs]).toEqual(["yaourt-nature"]);
    await defaire();
    expect((await lireMoins(base)).actifs.size).toBe(0);
  });

  test("refuser retient le nombre de réponses ; annuler l'efface", async () => {
    const defaire = await refuserMoins(base, "yaourt-nature", 2);
    expect((await lireMoins(base)).refus.get("yaourt-nature")).toBe(2);
    await defaire();
    expect((await lireMoins(base)).refus.size).toBe(0);
  });

  test("annuler une acceptation rend le refus d'avant ; revenir au `jusqua` écrit un refus", async () => {
    await refuserMoins(base, "yaourt-nature", 2);
    const defaire = await accepterMoins(base, "yaourt-nature");
    expect((await lireMoins(base)).refus.size).toBe(0);
    await defaire();
    expect((await lireMoins(base)).refus.get("yaourt-nature")).toBe(2);
    await accepterMoins(base, "yaourt-nature");
    await refuserMoins(base, "yaourt-nature", 3);
    const l = await lireMoins(base);
    expect(l.actifs.size).toBe(0);
    expect(l.refus.get("yaourt-nature")).toBe(3);
  });
});
