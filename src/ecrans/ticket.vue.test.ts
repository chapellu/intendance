import { describe, expect, test } from "vitest";
import { achatDuTicket } from "./ticket.vue";

describe("ce que le ticket a coûté", () => {
  const rangees = [{ net: 2.1 }, { net: 3.2 }, { net: 10.05 }];
  test("le total imprimé quand il a été lu", () => {
    expect(achatDuTicket({ totalImprime: 15.4 }, rangees)).toEqual({ montant: 15.4, lignes: 3 });
  });
  test("sinon la somme de toutes les lignes, hors cuisine comprises", () => {
    expect(achatDuTicket({ totalImprime: null }, rangees)).toEqual({ montant: 15.35, lignes: 3 });
  });
});
