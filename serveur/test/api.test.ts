// L'API DE L'APP — derrière la clé, revérifiée par le serveur.

import request from "supertest";
import { describe, expect, it } from "vitest";
import { ENTETE_CLE } from "../src/api.js";
import { CLE, cuisine, type Montee, monter } from "./aide.js";

const api = (m: Montee) => ({
  get: (c: string) => request(m.app).get(`/api/boite${c}`).set(ENTETE_CLE, CLE),
  put: (c: string, corps: object) => request(m.app).put(`/api/boite${c}`).set(ENTETE_CLE, CLE).send(corps),
  post: (c: string, corps: object = {}) => request(m.app).post(`/api/boite${c}`).set(ENTETE_CLE, CLE).send(corps),
  del: (c: string) => request(m.app).delete(`/api/boite${c}`).set(ENTETE_CLE, CLE),
});

const LISTE = { version: "abc", jour: "2026-12-23", texte: "lait demi-écrémé x2\npoireaux x3", lignes: [{ id: "lait", nom: "lait demi-écrémé", quantite: "2", rayon: "crèmerie" }] };

describe("/api/boite", () => {
  it("sans la clé, ou avec une autre, rien", async () => {
    const m = await monter();
    expect((await request(m.app).get("/api/boite/etat")).status).toBe(401);
    expect((await request(m.app).get("/api/boite/etat").set(ENTETE_CLE, "une-cle-qui-n-existe-pas")).status).toBe(401);
    expect((await request(m.app).put("/api/boite/liste").send(LISTE)).status).toBe(401);
    expect(m.boite.lu.liste).toBeNull();
  });

  it("la liste se dépose ; la même version n'écrit rien", async () => {
    const m = await monter();
    const a = await api(m).put("/liste", LISTE);
    expect(a.status).toBe(200);
    expect(a.body.inchangee).toBeUndefined();
    m.avancer(60_000);
    const b = await api(m).put("/liste", LISTE);
    expect(b.body).toMatchObject({ version: "abc", inchangee: true, envoyeeLe: a.body.envoyeeLe });
    const etat = await api(m).get("/etat");
    expect(etat.body.liste).toEqual({ version: "abc", envoyeeLe: a.body.envoyeeLe });
  });

  it("une liste illisible ou trop grosse est refusée", async () => {
    const m = await monter();
    expect((await api(m).put("/liste", { ...LISTE, lignes: [{ nom: "" }] })).status).toBe(400);
    expect((await api(m).put("/liste", { ...LISTE, texte: "x".repeat(70_000) })).status).toBe(413);
  });

  it("la cuisine se dépose, même au-delà de 64 Kio ; la même version n'écrit rien", async () => {
    const m = await monter();
    expect((await request(m.app).put("/api/boite/cuisine").send(cuisine("2026-12-23"))).status).toBe(401);
    const grosse = cuisine("2026-12-23", {
      stock: Array.from({ length: 400 }, (_, i) => ({ id: `ingredient-${i}`, nom: "x".repeat(100), reste: "y".repeat(80) })),
    });
    expect(JSON.stringify(grosse).length).toBeGreaterThan(64 * 1024);
    const a = await api(m).put("/cuisine", grosse);
    expect(a.status).toBe(200);
    m.avancer(60_000);
    expect((await api(m).put("/cuisine", grosse)).body).toMatchObject({ inchangee: true, envoyeeLe: a.body.envoyeeLe });
    expect((await api(m).get("/etat")).body.cuisine).toEqual({ version: "c1", envoyeeLe: a.body.envoyeeLe });
    // Les bornes, et ce qui n'a rien à faire là.
    expect((await api(m).put("/cuisine", cuisine("demain"))).status).toBe(400);
    expect((await api(m).put("/cuisine", cuisine("2026-12-23", { prets: [{ nom: "sans ref" }] }))).status).toBe(400);
    expect((await api(m).put("/cuisine", cuisine("2026-12-23", { version: "c2", stock: [{ id: "a", nom: "a", reste: "1", prix: 3 }] }))).status).toBe(200);
    expect(m.boite.lu.cuisine!.stock[0]).toEqual({ id: "a", nom: "a", reste: "1" });
    expect((await api(m).del("")).body).toEqual({ efface: true });
    expect(m.boite.lu.cuisine).toBeNull();
  });

  it("les propositions se relèvent et se traitent une fois", async () => {
    const m = await monter();
    await m.boite.muter((e, t) => {
      e.propositions.push({ id: "p_1", type: "plus-de", ingredients: [{ nom: "œufs" }], creeeLe: t, par: "Claude", statut: "en-attente" });
    });
    const r = await api(m).get("/propositions");
    expect(r.body.propositions.map((p: { id: string }) => p.id)).toEqual(["p_1"]);
    expect((await api(m).post("/propositions/p_1", { statut: "acceptee" })).body).toEqual({ id: "p_1", statut: "acceptee" });
    // Rejouée après une coupure, la même réponse ; un autre avis ne la change pas.
    expect((await api(m).post("/propositions/p_1", { statut: "refusee" })).body.statut).toBe("acceptee");
    expect((await api(m).get("/propositions")).body.propositions).toEqual([]);
    expect((await api(m).post("/propositions/p_404", { statut: "acceptee" })).status).toBe(404);
    expect((await api(m).post("/propositions/p_1", { statut: "peut-etre" })).status).toBe(400);
  });

  it("déconnecter révoque tous les jetons ; effacer vide la boîte", async () => {
    const m = await monter();
    await api(m).put("/liste", LISTE);
    await m.boite.muter((e, t) => {
      e.jetons.h = { genre: "rafraichissement", clientId: "c", scopes: ["boite"], resource: "r", appareil: "telephone", empreinte: "00", expire: t + 1e6, famille: "f" };
      e.propositions.push({ id: "p_1", type: "pas-ce-midi", jour: "2026-12-22", creeeLe: t, par: "Claude", statut: "en-attente" });
    });
    expect((await api(m).post("/deconnecter")).body).toEqual({ revoquees: 1 });
    expect(m.boite.lu.jetons).toEqual({});
    expect(m.boite.lu.liste).not.toBeNull();
    expect((await api(m).del("")).body).toEqual({ efface: true });
    expect(m.boite.lu.liste).toBeNull();
    expect(m.boite.lu.propositions).toEqual([]);
  });
});
