// La configuration vient de l'environnement — rien d'autre. Le Deployment la
// pose (`k8s/boite.yaml`) ; les tests la fabriquent.
//
// UN JETON DE DÉVELOPPEMENT NE DÉMARRE PAS EN PRODUCTION. Le banc des petits
// modèles (`eval/`) parle au serveur local avec un jeton fixe ; si la variable
// traîne dans un manifeste, le serveur refuse de démarrer plutôt que d'ouvrir
// une porte sans clé.

export type Config = {
  /** `production` ou `developpement`. */
  mode: "production" | "developpement";
  port: number;
  /** L'URL publique, sans barre finale : `https://intendance.chapellu.fr`. */
  urlPublique: string;
  /** Le dossier du volume : `boite.json` y vit. */
  dossierDonnees: string;
  /** Le Secret `intendance-cle` monté : un fichier par appareil. */
  dossierCles: string;
  /** La même `cuisine-data.json` que l'app. */
  fichierCatalogue: string;
  /** Les redirections OAuth permises, exactes. */
  redirections: string[];
  /** Le bouclage (`http://localhost:*`, Claude Code) — en développement seulement. */
  bouclage: boolean;
  /** Développement seulement : un jeton d'accès fixe pour le banc. */
  jetonDeveloppement?: string;
};

export const REDIRECTION_CLAUDE = "https://claude.ai/api/mcp/auth_callback";

export function lireConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const mode = env.BOITE_MODE === "developpement" ? "developpement" : "production";
  const jetonDeveloppement = env.BOITE_JETON_DEV || undefined;
  if (jetonDeveloppement && mode === "production") {
    throw new Error("BOITE_JETON_DEV est posé en production : refus de démarrer.");
  }
  if (jetonDeveloppement && jetonDeveloppement.length < 32) {
    throw new Error("BOITE_JETON_DEV doit faire au moins 32 caractères.");
  }
  const urlPublique = (env.BOITE_URL ?? "https://intendance.chapellu.fr").replace(/\/+$/, "");
  const url = new URL(urlPublique);
  if (mode === "production" && url.protocol !== "https:") {
    throw new Error("BOITE_URL doit être en https en production.");
  }
  return {
    mode,
    port: Number(env.PORT ?? 8080),
    urlPublique,
    dossierDonnees: env.BOITE_DONNEES ?? "/data",
    dossierCles: env.BOITE_CLES ?? "/cles",
    fichierCatalogue: env.BOITE_CATALOGUE ?? "/app/cuisine-data.json",
    redirections: (env.BOITE_REDIRECTIONS ?? REDIRECTION_CLAUDE)
      .split(",")
      .map((r) => r.trim())
      .filter(Boolean),
    bouclage: mode === "developpement",
    jetonDeveloppement,
  };
}
