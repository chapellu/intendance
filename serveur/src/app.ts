// L'APPLICATION EXPRESS — les trois portes, chacune avec sa serrure :
//
//   /mcp                  jeton OAuth (Bearer), lié à la clé qui l'a ouvert
//   /.well-known, /oauth  publiques par nature ; la connexion exige une clé
//   /api/boite            la clé d'appareil, à la passerelle et ici
//
// Le transport MCP est SANS ÉTAT : un serveur et un transport neufs par
// requête, des réponses JSON. Rien à garder entre deux appels — la boîte est
// sur le disque — et rien à perdre quand le pod redémarre.

import express, { type NextFunction, type Request, type Response } from "express";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { routeurApi } from "./api.js";
import type { Boite } from "./boite.js";
import type { Catalogue } from "./catalogue.js";
import type { Cles } from "./cles.js";
import type { Config } from "./config.js";
import { journalDesAcces, journaliser } from "./journal.js";
import { Limiteur } from "./limites.js";
import { Fournisseur, PORTEE, routeurOAuth } from "./oauth.js";
import { creerServeurMcp } from "./outils.js";

export function creerApp({
  config,
  boite,
  cles,
  catalogue,
}: {
  config: Config;
  boite: Boite;
  cles: Cles;
  catalogue: Catalogue;
}) {
  const app = express();
  app.disable("x-powered-by");
  // Derrière Envoy : un saut. L'IP du client est le dernier X-Forwarded-For.
  app.set("trust proxy", 1);
  app.use(journalDesAcces);

  const fournisseur = new Fournisseur(boite, cles, config);
  const limiteur = new Limiteur(boite.maintenant);

  app.get("/sante", (_req, res) => {
    res.json({ ok: true });
  });

  app.use(routeurOAuth(fournisseur, config));

  const urlMcp = new URL(fournisseur.urlMcp);
  const porteur = requireBearerAuth({
    verifier: fournisseur,
    requiredScopes: [PORTEE],
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(urlMcp),
    expectedResource: urlMcp,
  });

  app.post("/mcp", porteur, express.json({ limit: "64kb" }), async (req: Request & { auth?: AuthInfo }, res: Response) => {
    const serveur = creerServeurMcp({ boite, catalogue, limiteur, auth: req.auth });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void serveur.close();
    });
    try {
      await serveur.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch {
      journaliser("mcp.erreur", {});
      if (!res.headersSent) {
        res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "erreur interne" }, id: null });
      }
    }
  });
  // Sans état : pas de flux à ouvrir (GET), pas de session à fermer (DELETE).
  app.all("/mcp", (_req, res) => {
    res.status(405).set("Allow", "POST").json({ jsonrpc: "2.0", error: { code: -32000, message: "POST seulement" }, id: null });
  });

  app.use("/api/boite", routeurApi({ boite, cles, fournisseur, limiteur }));

  app.use((_req, res) => {
    res.status(404).json({ erreur: "rien ici" });
  });
  // Un corps trop gros ou illisible : une réponse courte, jamais la pile.
  app.use((err: { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const statut = err.status && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (statut === 500) journaliser("erreur", { type: err.type ?? "inconnue" });
    res.status(statut).json({ erreur: statut === 413 ? "requête trop grosse" : statut === 500 ? "erreur interne" : "requête illisible" });
  });

  return { app, fournisseur };
}
