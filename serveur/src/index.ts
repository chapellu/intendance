// Le démarrage : la configuration, la boîte sur le disque, les clés, le
// catalogue — et un ménage par heure (les lettres traitées, les jetons échus).

import { creerApp } from "./app.js";
import { Boite } from "./boite.js";
import { Catalogue } from "./catalogue.js";
import { Cles } from "./cles.js";
import { lireConfig } from "./config.js";
import { journaliser } from "./journal.js";

const config = lireConfig();
const boite = await Boite.ouvrir(config.dossierDonnees);
const cles = new Cles(config.dossierCles);
const catalogue = Catalogue.charger(config.fichierCatalogue);
const { app } = creerApp({ config, boite, cles, catalogue });

const serveur = app.listen(config.port, () => {
  journaliser("demarrage", {
    mode: config.mode,
    port: config.port,
    recettes: catalogue.recettes.size,
    ingredients: catalogue.ingredients.size,
  });
});

const menage = setInterval(() => {
  boite.muter(() => undefined).catch(() => journaliser("menage.erreur", {}));
}, 3_600_000);

const arreter = () => {
  clearInterval(menage);
  serveur.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5_000).unref();
};
process.on("SIGTERM", arreter);
process.on("SIGINT", arreter);
