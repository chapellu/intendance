// Ce qu'il faut pour monter une boîte dans un test : un dossier neuf, des clés
// d'appareil comme kubelet les présente (un fichier par entrée, un `..data` à
// ignorer), le vrai catalogue de l'app et une horloge qu'on avance à la main.

import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { creerApp } from "../src/app.js";
import { Boite } from "../src/boite.js";
import { Catalogue } from "../src/catalogue.js";
import { Cles } from "../src/cles.js";
import { lireConfig } from "../src/config.js";

export const CLE = "cle-du-telephone-" + "x".repeat(24);
export const JETON_DEV = "jeton-de-developpement-" + "y".repeat(24);
export const REDIRECTION = "https://claude.ai/api/mcp/auth_callback";
export const URL_PUBLIQUE = "http://localhost:8080";

const CATALOGUE = Catalogue.charger(new URL("../../public/cuisine-data.json", import.meta.url).pathname);

// L'horloge part de MAINTENANT : `requireBearerAuth` du SDK compare
// l'échéance du jeton à la vraie heure, pas à la nôtre.
export async function monter({ dev = false, maintenant = Date.now() } = {}) {
  const racine = mkdtempSync(join(tmpdir(), "boite-"));
  const dossierCles = join(racine, "cles");
  mkdirSync(dossierCles);
  mkdirSync(join(dossierCles, "..data"));
  writeFileSync(join(dossierCles, "telephone"), CLE + "\n");
  const horloge = { t: maintenant };
  const config = lireConfig({
    BOITE_MODE: "developpement",
    BOITE_URL: URL_PUBLIQUE,
    BOITE_DONNEES: join(racine, "donnees"),
    BOITE_CLES: dossierCles,
    BOITE_REDIRECTIONS: REDIRECTION,
    ...(dev ? { BOITE_JETON_DEV: JETON_DEV } : {}),
  });
  // Sans bouclage : les tests de la connexion sont ceux de la production.
  config.bouclage = false;
  const boite = await Boite.ouvrir(config.dossierDonnees, () => horloge.t);
  const cles = new Cles(dossierCles, 0);
  const { app, fournisseur } = creerApp({ config, boite, cles, catalogue: CATALOGUE });
  return {
    app,
    boite,
    cles,
    config,
    fournisseur,
    horloge,
    catalogue: CATALOGUE,
    changerLaCle: (nouvelle: string) => writeFileSync(join(dossierCles, "telephone"), nouvelle),
    avancer: (ms: number) => {
      horloge.t += ms;
    },
  };
}

export type Montee = Awaited<ReturnType<typeof monter>>;

/** Écoute sur un port libre, pour le client MCP du SDK. */
export async function ecouter(app: Montee["app"]): Promise<{ url: string; fermer: () => Promise<void> }> {
  const s = app.listen(0);
  await new Promise<void>((ok) => s.once("listening", () => ok()));
  const { port } = s.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, fermer: () => new Promise((ok) => s.close(() => ok())) };
}

/** Une petite cuisine : un stock, un reste, une semaine qui part de `jour`. */
export const cuisine = (jour: string, plus: Record<string, unknown> = {}) => ({
  version: "c1",
  jour,
  stock: [
    { id: "oeufs", nom: "œufs", reste: "4 pièces", ou: "au frigo" },
    { id: "poireau", nom: "poireau", reste: "3 pièces", ou: "au frigo", vu: jour },
    { id: "pates-lasagne", nom: "plaques à lasagne", reste: "1 boîte", ou: "au placard" },
  ],
  prets: [{ ref: "lot-7", nom: "soupe de courge", reste: "4 portions", ou: "au congélo", depuis: jour }],
  menu: [
    { jour, repas: "dejeuner", etat: "libre" },
    { jour, repas: "diner", etat: "cuisine", recette: "lasagnes", titre: "Lasagnes", parts: 4 },
  ],
  plats: [
    { id: "lasagnes", titre: "Lasagnes", minutes: 50, manque: [] },
    { id: "omelette-inventee", titre: "Omelette", manque: ["lait"] },
  ],
  ...plus,
});

export function pkce() {
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}
