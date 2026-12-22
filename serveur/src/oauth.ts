// LA CONNEXION DU CONNECTEUR — OAuth 2.1, un seul foyer (CONCEPTION, SECURITE).
//
// claude.ai exige OAuth pour un connecteur distant. Le serveur est son propre
// serveur d'autorisation : les gestionnaires du SDK MCP font le protocole
// (métadonnées, enregistrement dynamique, PKCE S256, échange de jetons,
// révocation) ; ce fichier tient ce qui est à nous :
//
// - QUI A LE DROIT : la page de connexion demande une clé d'appareil — celle du
//   Secret `intendance-cle`, la même que l'app colle pour `/prive/`. Aucun
//   secret nouveau à distribuer.
// - CE QUI EST GARDÉ : des empreintes. Un jeton n'est jamais écrit tel quel.
// - CE QUI COUPE : un jeton porte l'appareil et l'empreinte de la clé qui l'a
//   ouvert ; chaque usage la compare au Secret du moment. Changer la clé coupe
//   tout ce qu'elle avait ouvert.
// - LA LIGNÉE : un rafraîchissement sert une fois. Rejoué dans la minute, il
//   rend la même paire (Claude rafraîchit sur un 401 ET avant l'échéance : deux
//   appels croisés ne doivent pas déconnecter le foyer) ; plus tard, toute la
//   lignée tombe — quelqu'un d'autre l'a eu entre les mains.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import express, { type Request, type Response, type Router } from "express";
import { rateLimit } from "express-rate-limit";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import {
  InvalidClientMetadataError,
  InvalidGrantError,
  InvalidScopeError,
  InvalidTargetError,
  InvalidTokenError,
  TooManyRequestsError,
} from "@modelcontextprotocol/sdk/server/auth/errors.js";
import { authorizationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/authorize.js";
import { clientRegistrationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/register.js";
import { revocationHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/revoke.js";
import { tokenHandler } from "@modelcontextprotocol/sdk/server/auth/handlers/token.js";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { mcpAuthMetadataRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import type {
  OAuthClientInformationFull,
  OAuthMetadata,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import type { Boite, Etat, Jeton } from "./boite.js";
import { nouvelId } from "./boite.js";
import type { Appareil, Cles } from "./cles.js";
import type { Config } from "./config.js";
import { journaliser } from "./journal.js";
import { pageDeConnexion } from "./page.js";

export const PORTEE = "boite";
/** claude.ai ajoute `offline_access` quand les métadonnées l'annoncent ; on l'accepte. */
const PORTEES_CONNUES = new Set([PORTEE, "offline_access"]);

export const DUREE_ACCES_S = 3600;
export const DUREE_RAFRAICHISSEMENT_MS = 30 * 86_400_000;
const DUREE_CODE_MS = 10 * 60_000;
const DUREE_DEMANDE_MS = 10 * 60_000;
const GRACE_REJEU_MS = 60_000;
export const CLIENTS_MAX = 10;

export const empreinteDe = (jeton: string): string => createHash("sha256").update(jeton, "utf8").digest("hex");
const jetonNeuf = (): string => randomBytes(32).toString("base64url");

const memeRessource = (a: string, b: string): boolean => {
  const net = (s: string) => {
    const i = s.indexOf("#");
    return (i === -1 ? s : s.slice(0, i)).replace(/\/$/, "");
  };
  return net(a) === net(b);
};

const BOUCLAGE = new Set(["localhost", "127.0.0.1", "[::1]"]);
const estBouclage = (uri: string): boolean => {
  try {
    const u = new URL(uri);
    return u.protocol === "http:" && BOUCLAGE.has(u.hostname);
  } catch {
    return false;
  }
};

type Demande = { clientId: string; params: AuthorizationParams; scopes: string[]; expire: number };
type Code = Appareil & {
  clientId: string;
  codeChallenge: string;
  redirectUri: string;
  scopes: string[];
  resource: string;
  expire: number;
};
type Rejeu = { clientId: string; jetons: OAuthTokens; jusqua: number };

export class Fournisseur implements OAuthServerProvider {
  /** En mémoire : un redémarrage les perd, et la connexion se refait. */
  private demandes = new Map<string, Demande>();
  private codes = new Map<string, Code>();
  private rejeux = new Map<string, Rejeu>();
  readonly urlMcp: string;

  constructor(
    private readonly boite: Boite,
    private readonly cles: Cles,
    private readonly config: Config,
  ) {
    this.urlMcp = `${config.urlPublique}/mcp`;
  }

  private get maintenant(): number {
    return this.boite.maintenant();
  }

  /* ── Les clients (RFC 7591) ─────────────────────────────────────────── */

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: (id: string) => this.boite.lu.clients[id],
      registerClient: (client) => this.enregistrer(client as OAuthClientInformationFull),
    };
  }

  redirectionPermise(uri: string): boolean {
    return this.config.redirections.includes(uri) || (this.config.bouclage && estBouclage(uri));
  }

  private async enregistrer(client: OAuthClientInformationFull): Promise<OAuthClientInformationFull> {
    const refusees = client.redirect_uris.filter((u) => !this.redirectionPermise(String(u)));
    if (client.redirect_uris.length === 0 || refusees.length > 0) {
      journaliser("oauth.enregistrement-refuse", { raison: "redirection" });
      throw new InvalidClientMetadataError("redirect_uri non permise par cette boîte");
    }
    const grants = client.grant_types ?? ["authorization_code"];
    if (grants.some((g) => g !== "authorization_code" && g !== "refresh_token")) {
      throw new InvalidClientMetadataError("grant_types : authorization_code et refresh_token seulement");
    }
    const nom = (client.client_name ?? "connexion").slice(0, 60);
    return this.boite.muter((e, maintenant) => {
      const ids = Object.keys(e.clients);
      if (ids.length >= CLIENTS_MAX) {
        const vivants = new Set(Object.values(e.jetons).map((j) => j.clientId));
        const libre = ids
          .filter((id) => !vivants.has(id))
          .sort((a, b) => (e.clients[a]?.vuLe ?? 0) - (e.clients[b]?.vuLe ?? 0))[0];
        if (!libre) throw new TooManyRequestsError("trop de connexions enregistrées : déconnecte Claude depuis l'app");
        delete e.clients[libre];
      }
      const garde = { ...client, client_name: nom, creeLe: maintenant, vuLe: maintenant };
      e.clients[client.client_id] = garde;
      journaliser("oauth.enregistrement", { client: client.client_id });
      const { creeLe: _c, vuLe: _v, ...rendu } = garde;
      return rendu;
    });
  }

  /* ── L'autorisation : la page de connexion ─────────────────────────── */

  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response): Promise<void> {
    if (params.resource && !memeRessource(params.resource.href, this.urlMcp)) {
      throw new InvalidTargetError("cette boîte ne sert que " + this.urlMcp);
    }
    const demandees = (params.scopes ?? []).filter(Boolean);
    const inconnues = demandees.filter((s) => !PORTEES_CONNUES.has(s));
    if (inconnues.length) throw new InvalidScopeError(`portée inconnue : ${inconnues.join(" ")}`);
    const scopes = demandees.includes(PORTEE) ? demandees : [PORTEE, ...demandees];

    this.nettoyer();
    if (this.demandes.size >= 50) throw new TooManyRequestsError("trop de connexions en cours");
    const id = nouvelId("d_", 24);
    this.demandes.set(id, { clientId: client.client_id, params, scopes, expire: this.maintenant + DUREE_DEMANDE_MS });
    pageDeConnexion(res, { demande: id, client: client.client_name ?? "connexion", redirection: params.redirectUri });
  }

  /** Le formulaire de la page : la clé ouvre, ou ne l'ouvre pas. */
  async connexion(req: Request, res: Response): Promise<void> {
    res.setHeader("Cache-Control", "no-store");
    const corps = (req.body ?? {}) as Record<string, unknown>;
    const idDemande = typeof corps.demande === "string" ? corps.demande : "";
    this.nettoyer();
    const demande = this.demandes.get(idDemande);
    if (!demande) {
      res.status(400).type("text/plain; charset=utf-8").send("Cette demande de connexion a expiré : recommence depuis Claude.");
      return;
    }
    const retour = new URL(demande.params.redirectUri);
    if (demande.params.state !== undefined) retour.searchParams.set("state", demande.params.state);

    if (corps.refuser !== undefined) {
      this.demandes.delete(idDemande);
      retour.searchParams.set("error", "access_denied");
      res.redirect(302, retour.href);
      return;
    }

    const appareil = this.cles.verifier(typeof corps.cle === "string" ? corps.cle : undefined);
    if (!appareil) {
      journaliser("oauth.cle-refusee", { client: demande.clientId });
      const client = this.boite.lu.clients[demande.clientId];
      pageDeConnexion(
        res,
        { demande: idDemande, client: client?.client_name ?? "connexion", redirection: demande.params.redirectUri },
        "Cette clé n'ouvre pas la boîte.",
      );
      return;
    }

    this.demandes.delete(idDemande);
    const code = jetonNeuf();
    this.codes.set(code, {
      ...appareil,
      clientId: demande.clientId,
      codeChallenge: demande.params.codeChallenge,
      redirectUri: demande.params.redirectUri,
      scopes: demande.scopes,
      resource: this.urlMcp,
      expire: this.maintenant + DUREE_CODE_MS,
    });
    journaliser("oauth.connexion", { client: demande.clientId, appareil: appareil.appareil });
    retour.searchParams.set("code", code);
    res.redirect(302, retour.href);
  }

  private nettoyer(): void {
    const t = this.maintenant;
    for (const [k, v] of this.demandes) if (v.expire <= t) this.demandes.delete(k);
    for (const [k, v] of this.codes) if (v.expire <= t) this.codes.delete(k);
    for (const [k, v] of this.rejeux) if (v.jusqua <= t) this.rejeux.delete(k);
  }

  /* ── Les jetons ─────────────────────────────────────────────────────── */

  async challengeForAuthorizationCode(client: OAuthClientInformationFull, code: string): Promise<string> {
    const c = this.codes.get(code);
    if (!c || c.clientId !== client.client_id || c.expire <= this.maintenant) {
      throw new InvalidGrantError("code d'autorisation inconnu ou expiré");
    }
    return c.codeChallenge;
  }

  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    code: string,
    _verifier?: string,
    redirectUri?: string,
    resource?: URL,
  ): Promise<OAuthTokens> {
    const c = this.codes.get(code);
    // Un code sert une fois, même mal présenté.
    this.codes.delete(code);
    if (!c || c.clientId !== client.client_id || c.expire <= this.maintenant) {
      throw new InvalidGrantError("code d'autorisation inconnu ou expiré");
    }
    // OAuth 2.1 § 4.1.3 : la redirection de l'autorisation se répète, à
    // l'identique (revue Codex). Le SDK la laisse facultative ; pas nous. Si le
    // client de claude.ai l'omettait, l'événement le dirait au déploiement.
    if (redirectUri !== c.redirectUri) {
      journaliser("oauth.echange-refuse", { client: c.clientId, raison: redirectUri === undefined ? "sans-redirection" : "redirection" });
      throw new InvalidGrantError("redirect_uri absente ou différente de celle de l'autorisation");
    }
    if (resource && !memeRessource(resource.href, c.resource)) throw new InvalidTargetError("ressource inattendue");
    if (!this.cles.toujoursValide(c)) throw new InvalidGrantError("la clé de l'appareil a changé");
    return this.boite.muter((e, maintenant) => {
      const client = e.clients[c.clientId];
      if (client) client.vuLe = maintenant;
      return this.emettre(e, maintenant, { ...c, famille: nouvelId("f_") });
    });
  }

  private emettre(
    e: Etat,
    maintenant: number,
    j: Omit<Jeton, "genre" | "expire" | "remplaceLe"> & Partial<Pick<Jeton, "expire">>,
  ): OAuthTokens {
    const acces = jetonNeuf();
    const rafraichissement = jetonNeuf();
    const base = {
      clientId: j.clientId,
      scopes: j.scopes,
      resource: j.resource,
      appareil: j.appareil,
      empreinte: j.empreinte,
      famille: j.famille,
    };
    e.jetons[empreinteDe(acces)] = { ...base, genre: "acces", expire: maintenant + DUREE_ACCES_S * 1000 };
    e.jetons[empreinteDe(rafraichissement)] = {
      ...base,
      genre: "rafraichissement",
      expire: maintenant + DUREE_RAFRAICHISSEMENT_MS,
    };
    return {
      access_token: acces,
      token_type: "Bearer",
      expires_in: DUREE_ACCES_S,
      refresh_token: rafraichissement,
      scope: j.scopes.join(" "),
    };
  }

  private static revoquerLaFamille(e: Etat, famille: string): void {
    for (const [h, j] of Object.entries(e.jetons)) if (j.famille === famille) delete e.jetons[h];
  }

  async exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
    scopes?: string[],
    resource?: URL,
  ): Promise<OAuthTokens> {
    const h = empreinteDe(refreshToken);
    this.nettoyer();
    if (resource && !memeRessource(resource.href, this.urlMcp)) throw new InvalidTargetError("ressource inattendue");

    // LE REJEU SE DÉCIDE DANS LA FILE (revue Codex). Deux rafraîchissements
    // croisés du même jeton entrent l'un après l'autre dans `muter` ; si la
    // réponse du premier n'était mémorisée qu'après, le second trouverait le
    // jeton déjà remplacé et révoquerait la lignée. Elle l'est donc dans la même
    // section, et oubliée si l'écriture échoue.
    type Issue = { erreur: string } | { portee: true } | { jetons: OAuthTokens };
    const issue = await this.boite
      .muter((e, maintenant): Issue => {
        const rejeu = this.rejeux.get(h);
        if (rejeu && rejeu.clientId === client.client_id && rejeu.jusqua > maintenant) return { jetons: rejeu.jetons };
        const j = e.jetons[h];
        if (!j || j.genre !== "rafraichissement" || j.clientId !== client.client_id) {
          return { erreur: "jeton de rafraîchissement inconnu" };
        }
        if (j.remplaceLe !== undefined) {
          Fournisseur.revoquerLaFamille(e, j.famille);
          journaliser("oauth.rejeu-revoque", { client: j.clientId });
          return { erreur: "jeton de rafraîchissement déjà utilisé : connexion révoquée" };
        }
        if (!this.cles.toujoursValide(j)) {
          Fournisseur.revoquerLaFamille(e, j.famille);
          return { erreur: "la clé de l'appareil a changé" };
        }
        const demandees = scopes?.filter(Boolean) ?? j.scopes;
        if (demandees.some((s) => !j.scopes.includes(s))) return { portee: true as const };
        // Gardé deux jours pour reconnaître un rejeu ; au-delà, il n'est plus
        // qu'inconnu. Sans cette borne, un rafraîchissement par heure laisserait
        // sept cents empreintes par mois dans la boîte.
        j.remplaceLe = maintenant;
        j.expire = Math.min(j.expire, maintenant + 2 * 86_400_000);
        const c = e.clients[j.clientId];
        if (c) c.vuLe = maintenant;
        const jetons = this.emettre(e, maintenant, { ...j, scopes: demandees });
        this.rejeux.set(h, { clientId: client.client_id, jetons, jusqua: maintenant + GRACE_REJEU_MS });
        return { jetons };
      })
      .catch((err: unknown) => {
        this.rejeux.delete(h);
        throw err;
      });
    if ("portee" in issue) throw new InvalidScopeError("portée plus large que celle accordée");
    if ("erreur" in issue) throw new InvalidGrantError(issue.erreur);
    if (!("jetons" in issue)) throw new InvalidGrantError("échange impossible");
    return issue.jetons;
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const dev = this.config.jetonDeveloppement;
    if (dev && token.length === dev.length && timingSafeEqual(Buffer.from(token), Buffer.from(dev))) {
      return {
        token,
        clientId: "developpement",
        scopes: [PORTEE],
        expiresAt: Math.floor(this.maintenant / 1000) + DUREE_ACCES_S,
        resource: new URL(this.urlMcp),
        extra: { par: "développement" },
      };
    }
    const j = this.boite.lu.jetons[empreinteDe(token)];
    if (!j || j.genre !== "acces" || j.expire <= this.maintenant) throw new InvalidTokenError("jeton inconnu ou expiré");
    if (!this.cles.toujoursValide(j)) throw new InvalidTokenError("la clé de l'appareil a changé");
    const client = this.boite.lu.clients[j.clientId];
    return {
      token,
      clientId: j.clientId,
      scopes: j.scopes,
      expiresAt: Math.floor(j.expire / 1000),
      resource: new URL(j.resource),
      extra: { par: client?.client_name ?? "connexion" },
    };
  }

  async revokeToken(client: OAuthClientInformationFull, request: OAuthTokenRevocationRequest): Promise<void> {
    const h = empreinteDe(request.token);
    const j = this.boite.lu.jetons[h];
    // RFC 7009 : un jeton inconnu se « révoque » sans erreur.
    if (!j || j.clientId !== client.client_id) return;
    await this.boite.muter((e) => Fournisseur.revoquerLaFamille(e, j.famille));
    journaliser("oauth.revocation", { client: client.client_id });
  }

  /** « Déconnecter Claude » : tous les jetons, toutes les demandes en cours. */
  async toutRevoquer(): Promise<number> {
    this.demandes.clear();
    this.codes.clear();
    this.rejeux.clear();
    return this.boite.muter((e) => {
      const n = Object.values(e.jetons).filter((j) => j.genre === "rafraichissement" && !j.remplaceLe).length;
      e.jetons = {};
      return n;
    });
  }

  /** Les connexions vivantes : une lignée dont le dernier rafraîchissement n'a pas servi. */
  connexionsVivantes(): { par: string; vueLe: number }[] {
    const e = this.boite.lu;
    return Object.values(e.jetons)
      .filter((j) => j.genre === "rafraichissement" && j.remplaceLe === undefined && j.expire > this.maintenant)
      .map((j) => ({ par: e.clients[j.clientId]?.client_name ?? "connexion", vueLe: e.clients[j.clientId]?.vuLe ?? 0 }));
  }
}

/** Les métadonnées et les points d'entrée OAuth, sous `/oauth/`. */
export function routeurOAuth(fournisseur: Fournisseur, config: Config): Router {
  const base = config.urlPublique;
  const metadonnees: OAuthMetadata = {
    issuer: `${base}/`,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
    revocation_endpoint_auth_methods_supported: ["none", "client_secret_post"],
    scopes_supported: [...PORTEES_CONNUES],
    service_documentation: "https://github.com/chapellu/intendance/blob/main/serveur/SECURITE.md",
  };

  // Derrière Envoy, l'IP du client est le dernier saut de X-Forwarded-For
  // (`trust proxy` = 1 dans `app.ts`).
  const parIp = rateLimit({
    windowMs: 60_000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: "Trop d'essais : attends une minute.",
  });
  const enTout = rateLimit({
    windowMs: 60_000,
    limit: 20,
    keyGenerator: () => "tout",
    standardHeaders: true,
    legacyHeaders: false,
    message: "Trop d'essais : attends une minute.",
  });

  const r = express.Router();
  r.use(
    mcpAuthMetadataRouter({
      oauthMetadata: metadonnees,
      resourceServerUrl: new URL(fournisseur.urlMcp),
      scopesSupported: [PORTEE],
      resourceName: "La boîte aux lettres de l'intendance",
      serviceDocumentationUrl: new URL(metadonnees.service_documentation!),
    }),
  );
  r.use("/oauth/authorize", authorizationHandler({ provider: fournisseur, rateLimit: { windowMs: 60_000, limit: 30 } }));
  r.post(
    "/oauth/connexion",
    parIp,
    enTout,
    express.urlencoded({ extended: false, limit: "4kb" }),
    (req, res) => void fournisseur.connexion(req, res),
  );
  r.use("/oauth/token", tokenHandler({ provider: fournisseur, rateLimit: { windowMs: 60_000, limit: 30 } }));
  r.use(
    "/oauth/register",
    clientRegistrationHandler({
      clientsStore: fournisseur.clientsStore,
      rateLimit: { windowMs: 60 * 60_000, limit: 10 },
      // Un client public : pas de secret qui expire à gérer.
      clientSecretExpirySeconds: 0,
    }),
  );
  r.use("/oauth/revoke", revocationHandler({ provider: fournisseur, rateLimit: { windowMs: 60_000, limit: 30 } }));
  return r;
}
