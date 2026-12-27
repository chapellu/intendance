# La boîte aux lettres — sécurité (T214)

Ce que la boîte protège, comment, et ce qu'elle ne protège pas. La conception
(le pourquoi) est dans [`CONCEPTION.md`](CONCEPTION.md) ; ce document est
l'inventaire de ce qui est construit, avec le fichier qui le tient et le test
qui le vérifie.

## Ce que la boîte détient

| donnée | où | combien de temps |
|---|---|---|
| la liste de courses (texte et lignes : nom, quantité, rayon) | `/data/boite.json` | remplacée à chaque envoi ; effacée après 30 jours sans envoi |
| la cuisine (T228) : le stock en phrases (« 3 œufs », au frigo, compté le…), les plats prêts, le menu des sept jours, les plats faisables | `/data/boite.json` | remplacée à chaque envoi ; effacée après 30 jours sans envoi |
| les propositions de Claude (un plat, des articles, un jour, la phrase entendue) | `/data/boite.json` | 7 jours après traitement ; 30 jours si jamais traitées |
| les clients OAuth enregistrés (nom, redirection) | `/data/boite.json` | 10 au plus |
| les jetons OAuth | `/data/boite.json`, **empreintes SHA-256 seulement** | accès 1 h ; rafraîchissement 30 jours, 2 jours une fois échangé |
| les demandes de connexion et les codes d'autorisation | mémoire | 10 minutes ; perdus au redémarrage |

Elle ne détient PAS : le journal, les prix, les références du magasin, ni qui
mange quoi (les parts de chacun, les données des enfants). Le menu dit
« personne ne mange à la maison » un midi ou un soir : c'est une absence, et
elle est lisible de toute conversation connectée. L'écran « Claude » énumère ce
qui part avant qu'on l'allume. Le téléphone reste la source de vérité.
Éteindre « Claude » dans l'app efface tout (`DELETE /api/boite`).

## Les trois portes

| porte | qui | serrure | fichier |
|---|---|---|---|
| `POST /mcp` | le connecteur claude.ai | jeton OAuth Bearer, portée `boite`, ressource `https://intendance.chapellu.fr/mcp` | `src/app.ts` |
| `/.well-known/oauth-*`, `/oauth/*` | la connexion du connecteur | publiques ; la page de connexion exige une clé d'appareil | `src/oauth.ts` |
| `/api/boite/*` | l'app | clé d'appareil (`x-intendance-cle`), vérifiée par la passerelle ET par le serveur | `src/api.ts`, `k8s/securitypolicy-boite.yaml` |

Le reste de l'hôte est l'app (nginx) ; les routes de la boîte sont des chemins
exacts ou des préfixes étroits (`k8s/httproute-boite.yaml`). `/sante` n'est
pas routé : seules les sondes de kubelet le voient.

## Les clés d'appareil

- Le Secret `intendance-cle` (chiffré SOPS, `k8s/cle.enc.yaml`), une entrée
  par appareil — la même clé que l'app colle pour `/prive/`. Monté en lecture
  seule, mode `0440`, pour le seul groupe du conteneur.
- Le serveur n'en garde que les empreintes et les compare en temps constant
  (`src/cles.ts`). Une clé de moins de 16 caractères est ignorée.
- Le dossier est relu toutes les 10 secondes au plus : une clé changée ou
  retirée est vue au plus tard une minute après (le temps que kubelet
  rafraîchisse le volume).

## La connexion OAuth

Le protocole est celui des gestionnaires du SDK MCP (`@modelcontextprotocol/
sdk`), montés sous `/oauth/` ; la politique est la nôtre (`src/oauth.ts`).

- **Enregistrement dynamique (RFC 7591)** : la redirection doit être
  exactement `https://claude.ai/api/mcp/auth_callback` — celle du web, du
  bureau et des apps mobiles selon la documentation des connecteurs. Le
  bouclage (`http://localhost`, Claude Code) n'est permis qu'en
  développement. 10 enregistrements par heure ; 10 clients au plus, le plus
  ancien sans jeton vivant part, sinon refus. *Test :
  `test/oauth.test.ts` « l'enregistrement ».*
- **Autorisation** : PKCE S256 obligatoire (le SDK), redirection comparée à
  celle de l'enregistrement (le SDK), ressource RFC 8707 refusée si ce n'est
  pas `/mcp`, portées connues seulement (`boite`, `offline_access`). À
  l'échange du code, la redirection doit être répétée à l'identique (OAuth 2.1
  § 4.1.3 ; le SDK la laisse facultative). *Test : « l'échange du code exige
  la redirection de l'autorisation ».*
- **La page de connexion** (`src/page.ts`) dit qui demande et vers quel site
  la connexion revient ; elle demande la clé de l'appareil. Pas de script ;
  `Content-Security-Policy` sans rien d'autre que la page et le site de
  retour, `frame-ancestors 'none'` et `X-Frame-Options: DENY` contre le
  détournement de clic, `no-store`, `no-referrer`. La demande voyage par un
  identifiant opaque gardé côté serveur : le formulaire ne porte ni le
  client, ni la redirection, ni le défi PKCE, qu'on pourrait falsifier.
- **Force brute** : 5 essais par minute et par IP, 20 en tout ; chaque échec
  est journalisé (sans la clé). Derrière le répartiteur du nœud, l'IP vue
  peut être la même pour tous : la borne par IP devient alors commune, et la
  borne globale tient de toute façon. Les clés sont longues et aléatoires.
- **Les jetons** : 32 octets aléatoires, gardés en empreinte. Un code sert une
  fois (même mal présenté), dix minutes au plus. *Test : « un code sert une
  fois ».*
- **Liés à la clé** : un jeton garde l'appareil et l'empreinte de la clé qui
  l'a ouvert ; l'accès comme le rafraîchissement la comparent au Secret du
  moment. Changer la clé coupe tout ce qu'elle avait ouvert. *Test :
  « changer la clé de l'appareil coupe l'accès ET le rafraîchissement ».*
- **Rafraîchissement tournant** (exigé par claude.ai pour un client public) :
  un jeton de rafraîchissement sert une fois. Rejoué dans la minute, il rend
  la même paire — Claude rafraîchit sur un 401 et avant l'échéance, deux
  appels peuvent se croiser ; au-delà, toute la lignée est révoquée et
  l'événement journalisé (`oauth.rejeu-revoque`). Le rejeu se décide dans la
  file des mutations, pas après : deux rafraîchissements simultanés ne
  révoquent pas la lignée. *Tests : « le rafraîchissement tourne… », « deux
  rafraîchissements croisés… ».*
- **Révocation** : RFC 7009 (`/oauth/revoke`, la lignée entière) ;
  « déconnecter Claude » dans l'app (`POST /api/boite/deconnecter`, tous les
  jetons) ; changer la clé.

## Le connecteur MCP

- Transport Streamable HTTP **sans état** : un serveur neuf par requête,
  réponses JSON, `GET`/`DELETE` refusés. Aucune session à détourner.
- **Lire ou proposer, jamais écrire au journal** (`src/outils.ts`). Une
  proposition attend un doigt dans l'app, qui la revalide contre son propre
  catalogue et la passe par les gestes existants. C'est la barrière contre
  l'injection (un nom de produit ou une note qui donne des ordres à Claude) :
  rien de ce qu'un texte ferait dire au modèle n'entre sans confirmation en
  clair.
- **Validation** (zod) : 120 caractères par champ, 200 pour la phrase
  entendue, 20 articles, des ids qui existent au catalogue (un id inventé est
  refusé avec la consigne de chercher), un jour à quinze jours au plus.
- **Bornes** : 50 propositions en attente, 60 écritures par heure et par
  connexion, 64 Kio par requête.
- **Une seule boîte pour le foyer** : toute conversation connectée voit la
  liste, la cuisine et les propositions des autres. C'est voulu (un foyer) ; l'app le dit.

## L'API de l'app

- La passerelle exige la clé (`SecurityPolicy` `intendance-boite-api`) et la
  laisse passer (`sanitize: false`) ; le serveur la revérifie. Sans ce second
  contrôle, n'importe quel pod du cluster parlerait à la boîte.
- 120 requêtes par minute et par IP ; 64 Kio ; liste de 300 lignes au plus.
- `PUT /cuisine` accepte 256 Kio (un stock entier en fait une trentaine), après
  la vérification de la clé ; chaque tableau et chaque champ est borné
  (`src/cuisine.ts`) : 400 lignes de stock, 100 plats prêts, 60 cases, 250
  plats.
- Accuser une proposition est idempotent : l'app peut le renvoyer après une
  coupure sans rien changer.

## Le stockage

- Une file unique de mutations dans le processus ; chacune écrit un
  temporaire (mode `0600`), le synchronise, le renomme, synchronise le
  dossier. Deux requêtes simultanées ne s'effacent pas. *Test :
  `test/boite.test.ts` « cent dépôts simultanés ».*
- Un fichier illisible au démarrage arrête le pod plutôt que d'être écrasé ;
  Velero a la sauvegarde de la nuit.

## Les journaux

Une ligne JSON par événement : méthode, chemin sans requête, statut, durée ;
les événements de la connexion avec l'id du client et le nom de l'appareil.
Jamais un corps, un jeton, une clé, un code, ni un mot d'une proposition ou de
la liste. *Test : `test/journal.test.ts`, un parcours complet passé au crible.*

## Le conteneur

Image à part (`ghcr.io/chapellu/intendance-boite`), Node 22 Alpine, uid 1000,
système de fichiers en lecture seule sauf `/data`, toutes les capacités
retirées, `seccomp` par défaut, pas de jeton de compte de service, une
réplique en `Recreate`.

## Le développement

`BOITE_MODE=developpement` permet le bouclage et un jeton d'accès fixe
(`BOITE_JETON_DEV`, 32 caractères au moins) pour le banc des petits modèles
(`eval/`). En production, un `BOITE_JETON_DEV` posé fait refuser le
démarrage, et `BOITE_URL` doit être en `https`. *Test : « le jeton de
développement ne démarre pas en production ».*

## Ce qui n'est pas protégé

- **Un téléphone déverrouillé** porte la clé : qui l'a ouvre la boîte. Changer
  la clé (le Secret) coupe tout.
- **Le compte Claude** : qui ouvre la conversation connectée lit la liste, le
  stock et le menu, et propose. Ce que Claude a lu reste dans la conversation,
  selon les réglages du compte ; vider la boîte ne l'en retire pas. Les propositions se refusent ; « déconnecter Claude » coupe.
- **La disponibilité** : un seul nœud, une réplique. Si la boîte ne répond
  pas, Claude le dit et l'app aussi ; rien ne se perd côté téléphone.

## Signaler

Une faille : une issue privée (« Security advisories ») sur le dépôt.
