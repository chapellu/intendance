// LES JOURNAUX NE DISENT RIEN DE CE QU'ILS VOIENT PASSER.
//
// Un parcours complet — connexion, clé refusée, jetons, outils, API — et pas
// une ligne qui porte la clé, un jeton, le code d'autorisation ou un mot d'une
// proposition ou de la liste.

import request from "supertest";
import { describe, expect, it } from "vitest";
import { ENTETE_CLE } from "../src/api.js";
import { capterLeJournal } from "../src/journal.js";
import { CLE, monter, pkce, REDIRECTION, URL_PUBLIQUE } from "./aide.js";

describe("les journaux", () => {
  it("ne portent ni clé, ni jeton, ni code, ni contenu", async () => {
    const lignes: string[] = [];
    const rendre = capterLeJournal((l) => lignes.push(l));
    try {
      const m = await monter();
      const clientId = (
        await request(m.app).post("/oauth/register").send({ client_name: "Claude", redirect_uris: [REDIRECTION], token_endpoint_auth_method: "none" })
      ).body.client_id;
      const { verifier, challenge } = pkce();
      const page = await request(m.app).get("/oauth/authorize").query({
        response_type: "code", client_id: clientId, redirect_uri: REDIRECTION, code_challenge: challenge, code_challenge_method: "S256", state: "s",
      });
      const demande = /name="demande" value="([^"]+)"/.exec(page.text)![1];
      await request(m.app).post("/oauth/connexion").type("form").send({ demande, cle: "mauvaise-cle-essayee-123" });
      const ok = await request(m.app).post("/oauth/connexion").type("form").send({ demande, cle: CLE });
      const code = new URL(ok.headers.location as string).searchParams.get("code")!;
      const jetons = (
        await request(m.app).post("/oauth/token").type("form").send({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: REDIRECTION })
      ).body;
      await request(m.app)
        .post("/mcp")
        .set("Authorization", `Bearer ${jetons.access_token}`)
        .set("Accept", "application/json, text/event-stream")
        .send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "proposer_plus_de", arguments: { ingredients: [{ nom: "pistaches-secretes" }] } } });
      await request(m.app).put("/api/boite/liste").set(ENTETE_CLE, CLE).send({ version: "v", texte: "framboises-confidentielles", lignes: [] });
      await request(m.app).post("/oauth/token").type("form").send({ grant_type: "refresh_token", refresh_token: jetons.refresh_token, client_id: clientId });

      expect(lignes.length).toBeGreaterThan(8);
      const tout = lignes.join("\n");
      for (const secret of [CLE, "mauvaise-cle-essayee-123", code, verifier, jetons.access_token, jetons.refresh_token, "pistaches", "framboises", demande!]) {
        expect(tout, secret.slice(0, 12)).not.toContain(secret);
      }
      expect(tout).toContain('"ev":"oauth.cle-refusee"');
      expect(tout).toContain('"ev":"proposition"');
      expect(URL_PUBLIQUE).toBeTruthy();
    } finally {
      rendre();
    }
  });
});
