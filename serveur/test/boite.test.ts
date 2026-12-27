// LA BOÎTE SUR LE DISQUE — rien ne se perd, ce qui a fait son temps s'en va.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Boite, DUREES } from "../src/boite.js";

const dossier = () => mkdtempSync(join(tmpdir(), "boite-disque-"));

describe("la boîte", () => {
  it("cent dépôts simultanés : les cent sont là, et le restent après réouverture", async () => {
    const d = dossier();
    const b = await Boite.ouvrir(d);
    await Promise.all(
      Array.from({ length: 100 }, (_, i) =>
        b.muter((e, t) => {
          e.propositions.push({ id: `p_${i}`, type: "pas-ce-midi", jour: "2026-12-22", creeeLe: t, par: "x", statut: "en-attente" });
        }),
      ),
    );
    expect(b.lu.propositions).toHaveLength(100);
    expect((await Boite.ouvrir(d)).lu.propositions).toHaveLength(100);
  });

  it("une mutation qui lève ne laisse rien, et la file continue", async () => {
    const b = await Boite.ouvrir(dossier());
    await expect(
      b.muter((e) => {
        e.liste = { version: "v", envoyeeLe: 0, texte: "", lignes: [] };
        throw new Error("non");
      }),
    ).rejects.toThrow("non");
    expect(b.lu.liste).toBeNull();
    await b.muter((e, t) => void (e.liste = { version: "v2", envoyeeLe: t, texte: "", lignes: [] }));
    expect(b.lu.liste?.version).toBe("v2");
  });

  it("le ménage : liste de plus de 30 jours, traitées de plus de 7, en attente de plus de 30, jetons échus", async () => {
    const horloge = { t: Date.parse("2026-12-21T12:00:00Z") };
    const b = await Boite.ouvrir(dossier(), () => horloge.t);
    const t = horloge.t;
    await b.muter((e) => {
      e.liste = { version: "v", envoyeeLe: t, texte: "", lignes: [] };
      e.cuisine = { version: "c", envoyeeLe: t, jour: "2026-12-22", stock: [], prets: [], menu: [], plats: [] };
      e.propositions.push(
        { id: "traitee", type: "pas-ce-midi", jour: "2026-12-21", creeeLe: t, traiteeLe: t, par: "x", statut: "acceptee" },
        { id: "attente", type: "pas-ce-midi", jour: "2026-12-21", creeeLe: t, par: "x", statut: "en-attente" },
      );
      e.jetons.a = { genre: "acces", clientId: "c", scopes: [], resource: "r", appareil: "a", empreinte: "e", expire: t + 3600_000, famille: "f" };
    });
    horloge.t = t + DUREES.traitee + 1;
    await b.muter(() => undefined);
    expect(b.lu.propositions.map((p) => p.id)).toEqual(["attente"]);
    expect(b.lu.jetons).toEqual({});
    expect(b.lu.liste).not.toBeNull();
    expect(b.lu.cuisine).not.toBeNull();
    horloge.t = t + DUREES.liste + 1;
    await b.muter(() => undefined);
    expect(b.lu.liste).toBeNull();
    expect(b.lu.cuisine).toBeNull();
    expect(b.lu.propositions).toEqual([]);
  });

  it("un fichier illisible ne s'écrase pas en silence", async () => {
    const d = dossier();
    writeFileSync(join(d, "boite.json"), "{pas du json");
    await expect(Boite.ouvrir(d)).rejects.toThrow();
  });
});
