// L'API DE L'APP — `/api/boite/…`, derrière la clé de l'appareil.
//
// LA CLÉ EST VÉRIFIÉE DEUX FOIS. La passerelle la vérifie (`SecurityPolicy`
// `intendance-boite-api`) et la laisse passer (`sanitize: false`) ; le serveur
// la revérifie ici. Sans ce second contrôle, n'importe quel pod du cluster
// parlerait à la boîte sans clé (revue Codex de la CONCEPTION).
//
// Ce que l'app y fait : déposer la liste et la cuisine, relever les propositions, dire ce
// qu'elle en a fait, couper Claude, tout effacer.

import express, { type NextFunction, type Request, type Response, type Router } from "express";
import * as z from "zod";
import type { Boite } from "./boite.js";
import type { Cles } from "./cles.js";
import { Cuisine } from "./cuisine.js";
import { journaliser } from "./journal.js";
import type { Limiteur } from "./limites.js";
import type { Fournisseur } from "./oauth.js";

export const ENTETE_CLE = "x-intendance-cle";

const Liste = z.object({
  version: z.string().min(1).max(64),
  jour: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  texte: z.string().max(20_000),
  lignes: z
    .array(
      z.object({
        id: z.string().max(80).optional(),
        nom: z.string().min(1).max(120),
        quantite: z.string().max(40).optional(),
        rayon: z.string().max(40).optional(),
      }),
    )
    .max(300),
});

const Traitement = z.object({ statut: z.enum(["acceptee", "refusee"]) });

type AvecAppareil = Request & { appareil?: string };

export function routeurApi({
  boite,
  cles,
  fournisseur,
  limiteur,
}: {
  boite: Boite;
  cles: Cles;
  fournisseur: Fournisseur;
  limiteur: Limiteur;
}): Router {
  const r = express.Router();

  r.use((req: AvecAppareil, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store");
    if (!limiteur.prendre(`api:${req.ip}`, 120, 60_000)) {
      res.status(429).json({ erreur: "trop de requêtes" });
      return;
    }
    const a = cles.verifier(req.get(ENTETE_CLE));
    if (!a) {
      journaliser("api.cle-refusee", {});
      res.status(401).json({ erreur: "clé d'appareil absente ou refusée" });
      return;
    }
    req.appareil = a.appareil;
    next();
  });
  // Un stock plein et deux cents plats faisables font trente kilo-octets ; la
  // borne laisse de l'air, et seule cette route l'a.
  r.use("/cuisine", express.json({ limit: "256kb" }));
  r.use(express.json({ limit: "64kb" }));

  r.get("/etat", (_req, res) => {
    const e = boite.lu;
    res.json({
      liste: e.liste ? { version: e.liste.version, envoyeeLe: e.liste.envoyeeLe } : null,
      cuisine: e.cuisine ? { version: e.cuisine.version, envoyeeLe: e.cuisine.envoyeeLe } : null,
      enAttente: e.propositions.filter((p) => p.statut === "en-attente").length,
      connexions: fournisseur.connexionsVivantes(),
    });
  });

  r.put("/liste", async (req, res) => {
    const l = Liste.safeParse(req.body);
    if (!l.success) {
      res.status(400).json({ erreur: "liste illisible", detail: l.error.issues.slice(0, 3).map((i) => i.path.join(".")) });
      return;
    }
    if (boite.lu.liste?.version === l.data.version) {
      res.json({ version: l.data.version, envoyeeLe: boite.lu.liste.envoyeeLe, inchangee: true });
      return;
    }
    const envoyeeLe = await boite.muter((e, t) => {
      e.liste = { ...l.data, envoyeeLe: t };
      return t;
    });
    res.json({ version: l.data.version, envoyeeLe });
  });

  r.put("/cuisine", async (req, res) => {
    const c = Cuisine.safeParse(req.body);
    if (!c.success) {
      res.status(400).json({ erreur: "cuisine illisible", detail: c.error.issues.slice(0, 3).map((i) => i.path.join(".")) });
      return;
    }
    const avant = boite.lu.cuisine;
    if (avant?.version === c.data.version) {
      res.json({ version: c.data.version, envoyeeLe: avant.envoyeeLe, inchangee: true });
      return;
    }
    const envoyeeLe = await boite.muter((e, t) => {
      e.cuisine = { ...c.data, envoyeeLe: t };
      return t;
    });
    res.json({ version: c.data.version, envoyeeLe });
  });

  r.get("/propositions", (_req, res) => {
    res.json({
      maintenant: boite.maintenant(),
      propositions: boite.lu.propositions.filter((p) => p.statut === "en-attente"),
    });
  });

  r.post("/propositions/:id", async (req, res) => {
    const t = Traitement.safeParse(req.body);
    if (!t.success) {
      res.status(400).json({ erreur: "statut : acceptee ou refusee" });
      return;
    }
    const id = String(req.params.id);
    const issue = await boite.muter((e, maintenant) => {
      const p = e.propositions.find((x) => x.id === id);
      if (!p) return null;
      // Rejouer le même accusé ne change rien : l'app peut le renvoyer après une coupure.
      if (p.statut === "en-attente") {
        p.statut = t.data.statut;
        p.traiteeLe = maintenant;
      }
      return p.statut;
    });
    if (issue === null) {
      res.status(404).json({ erreur: "proposition inconnue" });
      return;
    }
    res.json({ id, statut: issue });
  });

  r.post("/deconnecter", async (req: AvecAppareil, res) => {
    const revoquees = await fournisseur.toutRevoquer();
    journaliser("api.deconnecter", { appareil: req.appareil, revoquees });
    res.json({ revoquees });
  });

  /** Éteindre « Claude » : la boîte se vide — liste, cuisine, propositions, connexions. */
  r.delete("/", async (req: AvecAppareil, res) => {
    await fournisseur.toutRevoquer();
    await boite.muter((e) => {
      e.liste = null;
      e.cuisine = null;
      e.propositions = [];
      e.clients = {};
      e.jetons = {};
    });
    journaliser("api.effacer", { appareil: req.appareil });
    res.json({ efface: true });
  });

  return r;
}
