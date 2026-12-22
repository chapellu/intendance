// Le service worker — ce qui fait qu'une cuisine sans réseau ouvre quand même.
//
// CE FICHIER EST UN MODÈLE, PAS LE WORKER LIVRÉ. `plugin.ts` y injecte la liste
// des fichiers du build et une version, puis écrit `dist/sw.js`. Il ne passe
// donc ni par Rollup ni par TypeScript, et n'importe rien : un worker est un
// autre monde que la page — pas de `import.meta.env`, pas de JSX, pas de
// module de l'app. Ce qu'il sait, il le reçoit sous forme de constantes.
//
// LA STRATÉGIE TIENT EN UNE PHRASE. Le build est un ENSEMBLE FINI, connu au
// moment où on le construit : on le met en cache EN ENTIER à l'installation, on
// le sert depuis le cache, et on ne devine rien. Surtout pas de « je garde ce
// que j'ai servi » : ce qu'une visite n'a pas demandé est précisément ce qui
// manquera le jour sans réseau, et on ne l'apprendrait qu'à ce moment-là.
//
// LA NAVIGATION EST TOUJOURS LA MÊME PAGE, et c'est le routeur en dièse de T7
// qui le permet : `#/cuisine/semaine` ne quitte jamais `/index.html`. Un lien
// profond ouvert hors ligne n'a donc besoin d'aucune réécriture côté serveur —
// ce qui était déjà l'argument du dièse, et qui se paie ici en une ligne.
//
// LA VERSION EST DANS LE NOM DU CACHE. Un cache par build, l'ancien effacé à
// l'activation : rien ne se « met à jour » en place, donc rien ne peut se
// retrouver à moitié à jour — un JS neuf avec un JSON vieux d'un mois.

const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = `intendance-${VERSION}`;
// T138 — l'OCR (worker, cœur WebAssembly, français) n'est PAS précaché : ~12 Mo
// pour un scan par semaine. Il entre dans ce cache-ci au premier scan, et y
// reste d'une version de l'app à l'autre tant que ses fichiers ne changent pas.
const OCR = `intendance-ocr-${"__OCR__"}`;

self.addEventListener("install", (e) => {
  e.waitUntil(
    (async () => {
      const c = await caches.open(CACHE);
      // `cache: "reload"` court-circuite le cache HTTP du navigateur. Sans lui,
      // on peut précacher l'index.html de la version PRÉCÉDENTE, encore frais
      // dans le cache du navigateur — et livrer un service worker neuf qui sert
      // l'ancienne app pour toujours.
      await c.addAll(PRECACHE.map((f) => new Request(f, { cache: "reload" })));
    })(),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== CACHE && k !== OCR) await caches.delete(k);
      // Prendre la main tout de suite : sans ça, la toute première visite reste
      // non contrôlée, et l'app ne serait hors-ligne qu'au chargement suivant —
      // « installée mais pas encore utilisable » est le pire des deux états.
      await self.clients.claim();
    })(),
  );
});

// LE REMPLACEMENT EST UNE DÉCISION, ET ELLE APPARTIENT AU DOIGT. Un worker qui
// s'installe ne prend jamais la place du sien de lui-même : il attend que la
// page le lui demande (bandeau « une nouvelle version est prête »). Sauter
// l'attente d'office échangerait le code sous une page en train de servir, au
// milieu d'une saisie de parts ou d'une recette ouverte.
self.addEventListener("message", (e) => {
  if (e.data === "passe") void self.skipWaiting();
});

// T82 — TOUCHER LE BANDEAU DU MINUTEUR RAMÈNE À L'APP, il ne l'ouvre pas une
// seconde fois. `focus()` sur un client existant plutôt qu'`openWindow` : on a
// posé le téléphone au milieu d'une recette, et retrouver l'app sur l'écran
// d'ouverture — avancement perdu de vue, étape à rechercher — serait pire que
// pas de bandeau du tout. `openWindow` ne sert que le cas où plus rien n'est
// ouvert, où il n'y a justement plus rien à préserver.
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    (async () => {
      const ouverts = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of ouverts) if ("focus" in c) return c.focus();
      return self.clients.openWindow("/");
    })(),
  );
});

// CE QUI N'EST PAS DE L'APP, SUR LE MÊME HÔTE : le réseau seul, jamais ce worker.
// Tout chemin routé ailleurs que vers nginx (`k8s/httproute-*.yaml`) doit être
// ici — sinon une navigation y reçoit la page d'accueil, sans un mot d'erreur.
const AU_RESEAU = [
  // T179 — servi derrière une clé (en-tête) ; la copie vit dans la base.
  "/prive",
  // T216 — la boîte aux lettres répond en direct, derrière la même clé.
  "/api",
  // T219 — le connecteur de Claude. `/oauth/authorize` est une PAGE, ouverte par
  // claude.ai : le worker y répondait par l'app, et la clé ne se demandait pas.
  "/oauth",
  "/mcp",
  "/.well-known",
];

self.addEventListener("fetch", (e) => {
  const requete = e.request;
  if (requete.method !== "GET") return;

  const url = new URL(requete.url);
  // Une autre origine ne fait pas partie du build : on ne s'en mêle pas. L'app
  // n'en appelle aucune (les polices sont auto-hébergées depuis T2), et le jour
  // où elle le ferait, la laisser passer est le bon comportement par défaut.
  if (url.origin !== self.location.origin) return;

  if (AU_RESEAU.some((c) => url.pathname === c || url.pathname.startsWith(`${c}/`))) return;
  if (url.pathname.startsWith("/ocr/")) return e.respondWith(servirOcr(url.pathname, requete));
  e.respondWith(servir(requete.mode === "navigate" ? "/index.html" : url.pathname, requete));
});

// Gardé au premier passage — la seule exception à « on ne garde pas ce qu'on a
// servi », et elle est bornée : les fichiers connus de `/ocr/` — tesseract, et
// depuis T160 les deux chunks de pdf.js (`/ocr/pdf/`, voir `vite.config.ts`).
async function servirOcr(cle, requete) {
  const c = await caches.open(OCR);
  const connue = await c.match(cle);
  if (connue) return connue;
  const r = await fetch(requete);
  if (r.ok) await c.put(cle, r.clone());
  return r;
}

async function servir(cle, requete) {
  const c = await caches.open(CACHE);
  const connue = await c.match(cle);
  if (connue) return connue;
  // Hors de l'ensemble fini : on demande au réseau, et on n'invente pas de
  // réponse. Hors ligne, l'échec est le message juste — un 404 déguisé en page
  // d'accueil coûterait une heure à diagnostiquer.
  return fetch(requete);
}
