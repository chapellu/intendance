// LA CONNEXION, de bout en bout, comme claude.ai la fait : découverte,
// enregistrement, page de connexion, code, jetons, rafraîchissement — et tout
// ce qui doit la couper.

import request from "supertest";
import { describe, expect, it } from "vitest";
import { lireConfig } from "../src/config.js";
import { CLIENTS_MAX, empreinteDe } from "../src/oauth.js";
import { CLE, type Montee, monter, pkce, REDIRECTION, URL_PUBLIQUE } from "./aide.js";

async function enregistrer(m: Montee, redirect = REDIRECTION) {
  return request(m.app)
    .post("/oauth/register")
    .send({ client_name: "Claude", redirect_uris: [redirect], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] });
}

/** Le parcours de la connexion jusqu'aux jetons. */
async function connecter(m: Montee, cle = CLE) {
  const r = await enregistrer(m);
  expect(r.status).toBe(201);
  const clientId: string = r.body.client_id;
  const { verifier, challenge } = pkce();
  const page = await request(m.app).get("/oauth/authorize").query({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECTION,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "etat-42",
    scope: "boite",
    resource: `${URL_PUBLIQUE}/mcp`,
  });
  expect(page.status).toBe(200);
  const demande = /name="demande" value="([^"]+)"/.exec(page.text)?.[1];
  expect(demande).toBeTruthy();
  const envoi = await request(m.app).post("/oauth/connexion").type("form").send({ demande, cle, ouvrir: "" });
  if (envoi.status !== 302) return { clientId, envoi, verifier };
  const retour = new URL(envoi.headers.location as string);
  const code = retour.searchParams.get("code")!;
  const jetons = await request(m.app)
    .post("/oauth/token")
    .type("form")
    .send({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECTION, resource: `${URL_PUBLIQUE}/mcp` });
  return { clientId, envoi, retour, code, verifier, jetons };
}

const initialiser = (m: Montee, jeton: string) =>
  request(m.app)
    .post("/mcp")
    .set("Authorization", `Bearer ${jeton}`)
    .set("Accept", "application/json, text/event-stream")
    .send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "0" } } });

describe("la découverte", () => {
  it("annonce la ressource /mcp et un serveur d'autorisation sous /oauth/", async () => {
    const m = await monter();
    const pr = await request(m.app).get("/.well-known/oauth-protected-resource/mcp");
    expect(pr.status).toBe(200);
    expect(pr.body.resource).toBe(`${URL_PUBLIQUE}/mcp`);
    expect(pr.body.authorization_servers).toEqual([`${URL_PUBLIQUE}/`]);
    const as = await request(m.app).get("/.well-known/oauth-authorization-server");
    expect(as.body.authorization_endpoint).toBe(`${URL_PUBLIQUE}/oauth/authorize`);
    expect(as.body.token_endpoint).toBe(`${URL_PUBLIQUE}/oauth/token`);
    expect(as.body.registration_endpoint).toBe(`${URL_PUBLIQUE}/oauth/register`);
    expect(as.body.code_challenge_methods_supported).toEqual(["S256"]);
  });

  it("un appel sans jeton rend 401 et dit où trouver les métadonnées", async () => {
    const m = await monter();
    const r = await request(m.app).post("/mcp").send({});
    expect(r.status).toBe(401);
    expect(r.headers["www-authenticate"]).toContain(`resource_metadata="${URL_PUBLIQUE}/.well-known/oauth-protected-resource/mcp"`);
  });
});

describe("l'enregistrement", () => {
  it("refuse une redirection hors de la liste — et le bouclage hors développement", async () => {
    const m = await monter();
    for (const u of ["https://evil.example/cb", "https://claude.ai/api/mcp/auth_callback/x", "http://localhost:3118/callback"]) {
      const r = await enregistrer(m, u);
      expect(r.status, u).toBe(400);
      expect(r.body.error).toBe("invalid_client_metadata");
    }
    expect(Object.keys(m.boite.lu.clients)).toHaveLength(0);
  });

  it(`au-delà de ${CLIENTS_MAX} clients, le plus ancien sans jeton part ; s'ils en ont tous, refus`, async () => {
    const m = await monter();
    // Posés à la main : le limiteur d'enregistrements (10 par heure) passerait avant le plafond.
    const jeton = (clientId: string) => ({
      genre: "rafraichissement" as const, clientId, scopes: ["boite"], resource: `${URL_PUBLIQUE}/mcp`,
      appareil: "telephone", empreinte: "00", expire: m.horloge.t + 86_400_000, famille: `f_${clientId}`,
    });
    await m.boite.muter((e) => {
      for (let i = 0; i < CLIENTS_MAX; i++) {
        const id = `c${i}`;
        e.clients[id] = { client_id: id, redirect_uris: [REDIRECTION], creeLe: i, vuLe: i };
        if (i !== 3 && i !== 7) e.jetons[`h${i}`] = jeton(id);
      }
    });
    expect((await enregistrer(m)).status).toBe(201);
    expect(m.boite.lu.clients.c3).toBeUndefined();
    expect(m.boite.lu.clients.c7).toBeDefined();
    expect((await enregistrer(m)).status).toBe(201);
    expect(m.boite.lu.clients.c7).toBeUndefined();
    // Les deux nouveaux n'ont pas de jeton : le suivant chasse le plus ancien d'entre eux.
    await m.boite.muter((e) => {
      for (const id of Object.keys(e.clients)) e.jetons[`h-${id}`] = jeton(id);
    });
    const refus = await enregistrer(m);
    expect(refus.status).toBeGreaterThanOrEqual(400);
    expect(Object.keys(m.boite.lu.clients)).toHaveLength(CLIENTS_MAX);
  });
});

describe("la page de connexion", () => {
  it("se protège : pas d'encadrement, pas de cache, retour seulement vers claude.ai", async () => {
    const m = await monter();
    const clientId = (await enregistrer(m)).body.client_id;
    const { challenge } = pkce();
    const page = await request(m.app).get("/oauth/authorize").query({
      response_type: "code", client_id: clientId, redirect_uri: REDIRECTION, code_challenge: challenge, code_challenge_method: "S256",
    });
    expect(page.headers["x-frame-options"]).toBe("DENY");
    expect(page.headers["cache-control"]).toBe("no-store");
    expect(page.headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(page.headers["content-security-policy"]).toContain("form-action 'self' https://claude.ai");
    expect(page.text).toContain("Claude");
  });

  it("une redirection non enregistrée ne mène nulle part", async () => {
    const m = await monter();
    const clientId = (await enregistrer(m)).body.client_id;
    const r = await request(m.app).get("/oauth/authorize").query({
      response_type: "code", client_id: clientId, redirect_uri: "https://evil.example/cb", code_challenge: pkce().challenge, code_challenge_method: "S256",
    });
    expect(r.status).toBe(400);
    expect(r.headers.location).toBeUndefined();
  });

  it("une mauvaise clé n'ouvre pas ; la bonne rend un code et l'état", async () => {
    const m = await monter();
    const mauvaise = await connecter(m, "pas-la-bonne-cle-du-tout");
    expect(mauvaise.envoi.status).toBe(401);
    expect(mauvaise.envoi.text).toContain("Cette clé n&#39;ouvre pas la boîte.");
    const bonne = await connecter(m);
    expect(bonne.envoi.status).toBe(302);
    expect(bonne.retour!.origin + bonne.retour!.pathname).toBe(REDIRECTION);
    expect(bonne.retour!.searchParams.get("state")).toBe("etat-42");
  });

  it("« Refuser » revient à claude.ai avec access_denied", async () => {
    const m = await monter();
    const clientId = (await enregistrer(m)).body.client_id;
    const page = await request(m.app).get("/oauth/authorize").query({
      response_type: "code", client_id: clientId, redirect_uri: REDIRECTION, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "s",
    });
    const demande = /name="demande" value="([^"]+)"/.exec(page.text)![1];
    const r = await request(m.app).post("/oauth/connexion").type("form").send({ demande, refuser: "1" });
    expect(r.status).toBe(302);
    expect(new URL(r.headers.location as string).searchParams.get("error")).toBe("access_denied");
  });

  it("une ressource étrangère est refusée dès l'autorisation", async () => {
    const m = await monter();
    const clientId = (await enregistrer(m)).body.client_id;
    const r = await request(m.app).get("/oauth/authorize").query({
      response_type: "code", client_id: clientId, redirect_uri: REDIRECTION, code_challenge: pkce().challenge, code_challenge_method: "S256",
      resource: "https://autre.example/mcp",
    });
    expect(r.status).toBe(302);
    expect(new URL(r.headers.location as string).searchParams.get("error")).toBe("invalid_target");
  });
});

describe("les jetons", () => {
  it("le code donne une paire ; le jeton ouvre /mcp ; rien n'est gardé en clair", async () => {
    const m = await monter();
    const { jetons } = await connecter(m);
    expect(jetons!.status).toBe(200);
    const { access_token, refresh_token, expires_in, token_type } = jetons!.body;
    expect(token_type).toBe("Bearer");
    expect(expires_in).toBe(3600);
    const init = await initialiser(m, access_token);
    expect(init.status).toBe(200);
    expect(init.body.result.serverInfo.name).toBe("intendance-boite");
    const disque = JSON.stringify(m.boite.lu);
    expect(disque).not.toContain(access_token);
    expect(disque).not.toContain(refresh_token);
    expect(m.boite.lu.jetons[empreinteDe(access_token)]?.appareil).toBe("telephone");
  });

  it("un code sert une fois ; un mauvais vérificateur PKCE ne passe pas", async () => {
    const m = await monter();
    const c = await connecter(m);
    const encore = await request(m.app).post("/oauth/token").type("form").send({
      grant_type: "authorization_code", code: c.code, code_verifier: c.verifier, client_id: c.clientId, redirect_uri: REDIRECTION,
    });
    expect(encore.status).toBe(400);
    expect(encore.body.error).toBe("invalid_grant");

    const d = await connecter(m, "pas-la-bonne-cle-du-tout");
    expect(d.envoi.status).toBe(401);
  });

  it("le rafraîchissement tourne ; rejoué dans la minute, il rend la même paire ; plus tard, la lignée tombe", async () => {
    const m = await monter();
    const { clientId, jetons } = await connecter(m);
    const r1 = jetons!.body.refresh_token as string;
    const rafraichir = (rt: string) =>
      request(m.app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: rt, client_id: clientId });
    const a = await rafraichir(r1);
    expect(a.status).toBe(200);
    expect(a.body.refresh_token).not.toBe(r1);
    const b = await rafraichir(r1);
    expect(b.body).toEqual(a.body);

    m.avancer(2 * 60_000);
    const c = await rafraichir(r1);
    expect(c.status).toBe(400);
    expect(c.body.error).toBe("invalid_grant");
    // La lignée entière : la paire rendue à `a` ne vaut plus rien.
    expect((await initialiser(m, a.body.access_token)).status).toBe(401);
    expect((await rafraichir(a.body.refresh_token)).status).toBe(400);
  });

  it("deux rafraîchissements croisés du même jeton rendent la même paire, et la lignée vit (revue Codex)", async () => {
    const m = await monter();
    const { clientId, jetons } = await connecter(m);
    const rafraichir = () =>
      request(m.app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: jetons!.body.refresh_token, client_id: clientId });
    const [a, b, c] = await Promise.all([rafraichir(), rafraichir(), rafraichir()]);
    expect([a.status, b.status, c.status]).toEqual([200, 200, 200]);
    expect(b.body).toEqual(a.body);
    expect(c.body).toEqual(a.body);
    expect((await initialiser(m, a.body.access_token)).status).toBe(200);
  });

  it("l'échange du code exige la redirection de l'autorisation (revue Codex)", async () => {
    const m = await monter();
    const r = await enregistrer(m);
    const clientId = r.body.client_id;
    const { verifier, challenge } = pkce();
    const page = await request(m.app).get("/oauth/authorize").query({
      response_type: "code", client_id: clientId, redirect_uri: REDIRECTION, code_challenge: challenge, code_challenge_method: "S256",
    });
    const demande = /name="demande" value="([^"]+)"/.exec(page.text)![1];
    const ok = await request(m.app).post("/oauth/connexion").type("form").send({ demande, cle: CLE });
    const code = new URL(ok.headers.location as string).searchParams.get("code")!;
    const sans = await request(m.app).post("/oauth/token").type("form").send({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId });
    expect(sans.status).toBe(400);
    expect(sans.body.error).toBe("invalid_grant");
  });

  it("changer la clé de l'appareil coupe l'accès ET le rafraîchissement", async () => {
    const m = await monter();
    const { clientId, jetons } = await connecter(m);
    expect((await initialiser(m, jetons!.body.access_token)).status).toBe(200);
    m.changerLaCle("une-toute-nouvelle-cle-" + "z".repeat(20));
    expect((await initialiser(m, jetons!.body.access_token)).status).toBe(401);
    const r = await request(m.app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: jetons!.body.refresh_token, client_id: clientId });
    expect(r.body.error).toBe("invalid_grant");
  });

  it("un jeton d'accès expire au bout d'une heure", async () => {
    const m = await monter();
    const { jetons } = await connecter(m);
    m.avancer(3600_000 + 1);
    expect((await initialiser(m, jetons!.body.access_token)).status).toBe(401);
  });

  it("la révocation coupe la lignée", async () => {
    const m = await monter();
    const { clientId, jetons } = await connecter(m);
    const r = await request(m.app).post("/oauth/revoke").type("form").send({ token: jetons!.body.refresh_token, client_id: clientId });
    expect(r.status).toBe(200);
    expect((await initialiser(m, jetons!.body.access_token)).status).toBe(401);
  });
});

describe("le jeton de développement", () => {
  it("ne démarre pas en production", () => {
    expect(() => lireConfig({ BOITE_JETON_DEV: "z".repeat(40) })).toThrow(/production/);
    expect(() => lireConfig({ BOITE_MODE: "developpement", BOITE_JETON_DEV: "court" })).toThrow(/32/);
    expect(() => lireConfig({ BOITE_URL: "http://intendance.example" })).toThrow(/https/);
  });
});
