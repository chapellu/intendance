# La boîte aux lettres (T214)

Le connecteur MCP qui laisse l'app Claude parler à l'intendance : Claude lit la
liste de courses, le stock et le menu, et dépose des propositions (« ajoute du
lait », « il reste trois œufs », « mets les lasagnes samedi », « ce soir j'ai
fait le dahl pour quatre ») ; l'app les relève et le foyer les valide d'un
doigt.

- Pourquoi, et ce qu'on ne fait pas : [`CONCEPTION.md`](CONCEPTION.md)
- Ce qui est protégé, et comment : [`SECURITE.md`](SECURITE.md)
- Le banc des petits modèles : [`eval/README.md`](eval/README.md)

## Développer

```sh
cd serveur
npm ci
npm test            # vitest : OAuth de bout en bout, outils, API, disque, journaux
npm run typecheck
```

Un serveur local, en développement (bouclage OAuth permis, jeton fixe) :

```sh
mkdir -p /tmp/boite/cles && echo "une-cle-de-dev-assez-longue" > /tmp/boite/cles/telephone
BOITE_MODE=developpement BOITE_JETON_DEV="$(openssl rand -hex 24)" \
BOITE_URL=http://127.0.0.1:8080 BOITE_DONNEES=/tmp/boite/donnees \
BOITE_CLES=/tmp/boite/cles BOITE_CATALOGUE=../public/cuisine-data.json \
npm run dev
```

## La configuration

| variable | défaut | |
|---|---|---|
| `BOITE_MODE` | `production` | `developpement` permet le bouclage et le jeton fixe |
| `BOITE_URL` | `https://intendance.chapellu.fr` | l'URL publique ; `https` exigé en production |
| `BOITE_DONNEES` | `/data` | le dossier de `boite.json` (le volume) |
| `BOITE_CLES` | `/cles` | le Secret `intendance-cle` monté, un fichier par appareil |
| `BOITE_CATALOGUE` | `/app/cuisine-data.json` | le catalogue de l'app |
| `BOITE_REDIRECTIONS` | `https://claude.ai/api/mcp/auth_callback` | les redirections OAuth permises, exactes, séparées par des virgules |
| `BOITE_JETON_DEV` | — | développement seulement ; le serveur refuse de démarrer s'il est posé en production |
| `PORT` | `8080` | |

## Déployer

Les manifestes sont dans `k8s/` (`boite.yaml`, `httproute-boite.yaml`,
`securitypolicy-boite.yaml`) ; le CI construit l'image
`ghcr.io/chapellu/intendance-boite` et épingle son tag, Flux applique — une
fois [`deploiement/activer.patch`](deploiement/activer.patch) appliqué (voir
[`deploiement/README.md`](deploiement/README.md)).

Puis, dans claude.ai : Réglages → Connecteurs → Ajouter un connecteur
personnalisé → `https://intendance.chapellu.fr/mcp`. La page de connexion
demande la clé de l'appareil (celle qu'on colle dans l'app pour allumer
« Claude »). Le connecteur est ajouté au compte : il n'y a rien à refaire dans
l'app Claude du téléphone.
