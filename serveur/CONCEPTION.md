# La boîte aux lettres — Claude parle à l'app (T214)

Demandé le 21/12 : plutôt qu'une IA dans l'app, parler ou dicter à l'app Claude
— « remplis mon panier Carrefour avec la liste », « ajoute du lait », « ce soir
j'ai fait les lasagnes avec des courgettes surgelées, pour quatre » — dans la
même conversation que le connecteur Carrefour. La couche serveur est permise,
« tant qu'elle est correctement protégée et documentée ».

La sécurité, telle qu'elle est construite, est dans [`SECURITE.md`](SECURITE.md).

## Le problème, et ce qu'on ne fait pas

L'app vit dans l'IndexedDB du téléphone ; Claude ne peut pas y écrire. On NE
synchronise PAS le journal : c'est le gros morceau (conflits, deux téléphones,
données de santé des enfants, sauvegarde), et rien ici ne l'exige. Une boîte
aux lettres suffit, dans les deux sens :

- **l'app y dépose** deux instantanés : la liste de courses et, depuis T228, la
  cuisine (le stock, les plats prêts, le menu de la semaine, les plats
  faisables) ;
- **Claude y dépose** des *propositions* typées, par un connecteur MCP ;
- **l'app les relève** et les montre en cartes ; rien n'entre au journal sans
  un doigt. La boîte ne connaît ni le journal, ni les prix.

**Pourquoi la cuisine, et pas dès le début** (T228). La première version ne
laissait sortir que la liste : le moins possible, tant que rien n'avait servi.
Mais « il reste trois œufs », « qu'est-ce que je peux faire avec les
poireaux ? » ou « mets les lasagnes samedi » demandent de connaître le stock et
le menu ; sans eux, Claude devine. Ce qui reste au téléphone n'a pas changé :
le journal, les prix, qui mange quoi.

Le téléphone reste la source de vérité. Le serveur ne décide rien : il garde
des lettres.

## Ce qui quitte le téléphone

| donnée | sens | durée |
|---|---|---|
| la liste de courses (le texte « Copier pour Carrefour » et ses articles : id, nom, quantité, rayon) | app → boîte | remplacée à chaque envoi ; effacée si rien n'arrive pendant 30 jours |
| la cuisine : chaque ingrédient avec ce qu'il en reste, sa porte et le jour du comptage ; les plats prêts ; le menu des sept jours ; les plats faisables et ce qui leur manque (T228) | app → boîte | remplacée à chaque envoi ; effacée si rien n'arrive pendant 30 jours |
| les propositions dictées (courtes : un nom de plat, des articles, un jour) | Claude → boîte → app | effacées 7 jours après traitement ; une proposition jamais traitée, après 30 jours |
| les jetons OAuth du connecteur | boîte | hachés (SHA-256) ; accès 1 h, rafraîchissement 30 jours, tournant |

Opt-in : rien ne part tant que le foyer n'a pas allumé « Claude » dans l'app ;
l'éteindre efface la boîte (`DELETE /api/boite`). Sans la clé de l'appareil,
rien ne part.

## Les morceaux

`serveur/` — Node 22, TypeScript, sans dépendance native. Une image à part
(`ghcr.io/chapellu/intendance-boite`), un Deployment à une réplique (stratégie
`Recreate`), un volume `local-path` (sauvegardé chaque nuit par Velero, comme
`terrain`). Le stockage est un fichier JSON de quelques kilo-octets.

**Une écriture atomique ne suffit pas** (revue Codex) : deux propositions
déposées à la même seconde liraient le même état, et la dernière effacerait
l'autre. Toutes les mutations passent par une file unique dans le processus ;
chacune écrit un temporaire, le synchronise (`fsync`), le renomme, puis
synchronise le dossier. Une écriture ratée rend une erreur à l'appelant —
jamais un « c'est noté » pour une lettre perdue.

### Les routes (même hôte, `intendance.chapellu.fr`)

| chemin | qui | protection |
|---|---|---|
| `/mcp` | le connecteur (claude.ai) | jeton OAuth (Bearer), vérifié par le serveur |
| `/.well-known/oauth-protected-resource/mcp`, `/.well-known/oauth-authorization-server`, `/oauth/register`, `/oauth/authorize`, `/oauth/connexion`, `/oauth/token`, `/oauth/revoke` | la connexion OAuth 2.1 du connecteur | publiques par nature ; la page de connexion exige une clé d'appareil |
| `/api/boite/…` | l'app | la clé d'appareil (`x-intendance-cle`), vérifiée par la passerelle ET par le serveur |

**La passerelle ne retire pas la clé sur `/api/boite`** (revue Codex). Sur
`/prive/`, `sanitize: true` l'arrête à Envoy, et c'est juste : nginx n'en fait
rien. Ici le serveur la revérifie — sinon n'importe quel pod du cluster
parlerait à la boîte sans clé. Sa propre `SecurityPolicy`, `sanitize: false`.

### La connexion (OAuth 2.1, un seul foyer)

claude.ai exige OAuth pour un connecteur distant, et des jetons de
rafraîchissement tournants pour un client public. Le serveur est son propre
serveur d'autorisation, avec les gestionnaires du SDK MCP montés sous
`/oauth/` : métadonnées (RFC 8414, RFC 9728), enregistrement dynamique
(RFC 7591 — claude.ai s'y rabat quand le serveur n'annonce pas CIMD), code
d'autorisation avec PKCE S256 obligatoire, rafraîchissement, révocation.

- **La page de connexion demande une clé d'appareil** — celle que le foyer a
  déjà collée dans l'app (`Secret intendance-cle`, monté en lecture seule,
  une entrée par appareil). Aucun secret nouveau à distribuer. Comparaison en
  temps constant ; 5 essais par minute et par IP, 20 en tout.
- **Le jeton est lié à la clé qui l'a ouvert** (revue Codex). Il garde le nom
  de l'appareil et l'empreinte de sa clé ; chaque appel la compare au Secret
  du moment. Changer ou retirer une clé coupe tout de suite (le temps que
  kubelet rafraîchisse le volume, une minute) les connexions qu'elle avait
  ouvertes — accès comme rafraîchissement.
- **Redirection permise** : `https://claude.ai/api/mcp/auth_callback`, exacte
  (la doc des connecteurs : c'est celle du web, du bureau et des apps
  mobiles). Le bouclage `http://localhost` (Claude Code) seulement en
  développement.
- **Enregistrements** : 10 clients au plus ; au-delà, le plus ancien sans
  jeton vivant part, et s'il n'y en a pas, l'enregistrement est refusé.
- **Rafraîchissement tournant, réutilisation détectée** : un jeton de
  rafraîchissement sert une fois. Présenté de nouveau dans la minute (deux
  appels croisés — Claude rafraîchit à la fois sur un 401 et avant
  l'échéance), il rend la même paire ; plus tard, toute sa lignée est révoquée.
- **Révoquer** : « déconnecter Claude » dans l'app (`POST
  /api/boite/deconnecter`) révoque tous les jetons ; changer la clé aussi.

### Les outils du connecteur

Lecture :
- `lire_la_liste` — l'instantané : date, texte prêt pour Carrefour, articles.
  Dit quand l'app ne l'a jamais envoyé, et l'âge s'il a plus d'un jour.
- `chercher_recette(texte)` — 5 recettes du catalogue (id, titre, parts) ;
- `chercher_ingredient(texte)` — 5 ingrédients (id, nom). « Spaghetti » rend
  « pâtes (spaghetti) » : l'id est celui des pâtes, la sorte reste dans le nom ;
- `lire_le_stock(cherche?, ou?)` — ce qu'il reste, porte par porte, et les
  plats prêts avec leur ref (T228) ;
- `lire_le_menu` — les sept jours, midi et soir (T228) ;
- `que_cuisiner(avec?)` — les plats que le stock permet, dans l'ordre de l'app,
  avec les deux ingrédients qui manquent au plus (T228) ;
- `lire_une_recette(recette)` — la fiche entière, pour cuisiner en écoutant
  (T228) ;
- `propositions_en_attente` — ce que l'app n'a pas encore relevé.

**L'app calcule, le serveur répète** (T228). « Il reste 3 œufs » est un journal
rejoué, « faisable » passe par les filtres de l'app : les refaire ici donnerait
deux réponses à la même question. L'instantané arrive en phrases courtes, avec
l'heure du calcul ; Claude la redit, et prévient si l'app n'a pas été ouverte du
jour.

Le catalogue est public (il est servi par le site) ; le serveur embarque la
même `cuisine-data.json` que l'image de l'app.

Écriture — **des propositions, jamais des faits** :
- `proposer_a_la_liste(articles[])` — « ajoute du lait » ;
- `proposer_cuisson(plat, recette?, parts?, repas?, jour?, remplacements[]?, reste?, note?)`
  — `reste` dit où il va : frigo, congélo, rien (T228) ;
- `proposer_pas_ce_midi(jour?)` ;
- `proposer_plus_de(ingredients[])` — « il n'y a plus d'œufs » ;
- `proposer_achats(articles[], ou?)` — le frais pris au marché, hors liste ;
- `proposer_stock(constats[])` — « il reste trois œufs » : ce qui RESTE, jamais
  ce qui a été pris (T228) ;
- `proposer_menu(repas[])` — poser un plat, vider une case, « on mange
  dehors », sur les sept jours que l'app montre (T228). Poser, c'est une
  `recette` à cuisiner OU un `pret` (la ref d'un reste ou d'une boîte que
  `lire_le_stock` donne) à manger tel quel ; un seul des deux ;
- `proposer_reste_fini(restes[])` — par la ref que `lire_le_stock` donne
  (T228) ;
- `annuler_proposition(id)` — seulement une proposition encore en attente.

Chaque proposition garde la phrase entendue (`dit`, 200 caractères) : la carte
la montre, c'est ce qui permet de juger une proposition mal comprise. Un id
inconnu du catalogue est refusé avec la consigne de chercher d'abord — c'est
ce qui laisse un petit modèle se corriger. Un jour hors de quinze jours autour
d'aujourd'hui est refusé. Chaque écriture rend la proposition rangée, le jour
en toutes lettres, et rappelle qu'elle attend l'app.

Bornes : 20 articles, 120 caractères par champ texte, 50 propositions en
attente, 60 écritures par heure et par connexion, 64 Kio par requête (256 Kio
pour l'instantané de la cuisine, que seule la clé d'appareil peut déposer).

### L'app

- **« Claude » dans les réglages** : l'interrupteur, la clé (déjà là pour
  `/prive/`), « déconnecter Claude ». Le texte dit qu'il n'y a **qu'une boîte
  pour le foyer** : toute conversation connectée voit la liste et les
  propositions de toutes les autres (revue Codex).
- **L'envoi de la liste** : à l'ouverture, au retour au premier plan, et
  quand la liste change (une fois par minute au plus). L'envoi porte une
  version (l'empreinte du contenu) ; le serveur rend celle qu'il garde, et
  l'app n'envoie pas deux fois la même. L'écran dit « liste envoyée à 18 h 02 »
  — ou « pas envoyée : la boîte ne répond pas ».
- **L'envoi de la cuisine** (T228) : aux mêmes moments, et une fois par minute
  au plus. Un envoi sans réponse repart la minute d'après ; vider la boîte
  attend les envois en vol, pour qu'aucun ne la remplisse juste après. Il se calcule seulement quand il va partir : un quart de seconde de
  calcul n'a rien à faire à chaque geste.
- **La relève** : à l'ouverture et au retour au premier plan — c'est ce qui
  marche sur un iPhone, où une app de l'écran d'accueil suspendue ne relève
  rien (revue Codex) — et chaque minute tant qu'elle est visible. On ne promet
  pas de notification : l'écran dit l'heure de la dernière relève. Le cockpit
  porte « Claude propose : N » ; l'écran des propositions montre chaque carte
  en clair, avec « Ajouter / Noter » et « Non ».
- **La validation est dans l'app** : un id inconnu du catalogue local ne passe
  pas ; un nom sans id se cherche (la recherche de T202) et se choisit d'un
  doigt. Accepter appelle les gestes qui existent : `journaliserCuisson`
  (remplacements compris, T167), `pasCeMidi` (T206), `jeNenAiPlus` (T207),
  une entrée hors liste (comme un ticket). La proposition n'est marquée
  traitée qu'après le geste écrit au journal ; une boîte injoignable la
  laisse en attente, et la carte reviendra — le geste, lui, ne se rejoue pas
  (l'app garde les ids traités).
- **Chaque carte dit l'avant et l'après, et s'écrit d'un doigt** (T228) :
  « œufs : 8 œufs → 3 œufs », « samedi soir : Lasagnes (à la place de…) »,
  « Le reste : 800 g au frigo ». Une quantité se lit dans l'unité de la denrée
  — « une douzaine d'œufs » n'est pas douze boîtes, « trois tranches de
  jambon » se comptent en tranches — et une sorte ne touche que la sienne. Ce
  que l'app ne sait pas mesurer, la carte le dit et n'écrit rien.
- **Une quantité vaut à l'heure où elle a été dite** (T228) : « il reste trois
  œufs », dicté à midi et accepté après l'omelette du soir, est daté de midi ;
  l'omelette se retire ensuite.
- **« Ajouter à la liste »** est T215 (#119) : la liste se calcule (plan,
  planchers, fond), et une ligne voulue à la main est une clé
  `a-acheter|<ingrédient>` dans les réglages de l'app — pas un événement du
  journal : sa sortie de liste se DÉDUIT des entrées au stock déjà
  journalisées (même ingrédient, après l'ajout). Accepter une proposition
  `a-la-liste` appelle `ajouterALaListe(…, par: "Claude")`, et la ligne dit
  « ajouté par Claude ». Le geste existe d'abord sans Claude, sur l'écran
  des courses (« + À acheter »).

## Les menaces, et ce qui les tient

Le détail est dans [`SECURITE.md`](SECURITE.md). En bref :

- **Un jeton volé** lit la liste, le stock et le menu, et dépose des
  propositions : il n'écrit pas au journal. Les propositions se voient et se refusent ; « déconnecter Claude »
  et le changement de clé le coupent.
- **L'injection** (un nom de produit, une note, un texte de recette qui donne
  des ordres) : les outils ne font que lire la boîte et le catalogue, ou
  proposer. La barrière est la confirmation en clair dans l'app, pas le
  balisage du texte.
- **La force brute sur la connexion** : clés longues et aléatoires, 5 essais
  par minute et par IP, 20 en tout, journal des échecs (sans la clé).
- **L'enregistrement dynamique abusé** : plafond de clients, redirection
  exacte, PKCE.
- **Le serveur compromis** : il ne tient que la liste, la cuisine et les
  propositions en attente. Pas de clé d'API : le modèle tourne chez Claude, sur l'abonnement.
- **La boîte en panne** (passerelle, DNS, nœud) : Claude le dit à la
  conversation, l'app dit « la boîte ne répond pas » ; rien ne se perd côté
  téléphone, qui n'attend rien d'elle.
- **Les journaux** : méthode, chemin, statut, durée. Jamais un corps, un jeton
  ni une clé.

## Mesurer avant d'y croire

- **Les petits modèles** (`serveur/eval/`) : un jeu de phrases du foyer
  (« ajoute du lait », « j'ai fait les lasagnes avec des courgettes surgelées
  pour quatre », « on mange chez mamie ce midi », « plus d'œufs »,
  « j'ai pris des poireaux au marché »…), chacune avec la proposition
  attendue. Le banc lance `claude -p --model <modèle>` contre le serveur local
  (jeton de développement, refusé en production), relit la boîte, et compte :
  bonne proposition, bon id, bonnes parts, remplacements, appels d'outils,
  durée. Haiku, Sonnet, Opus côte à côte.
- **L'usage** : propositions acceptées, refusées, corrigées avant d'être
  acceptées.

## Les marches

1. Le serveur (boîte, OAuth, outils, API de l'app), ses tests, son image, ses
   manifestes, sa documentation de sécurité.
2. L'app : « Ajouter à la liste » (T215, #119), l'envoi de la liste, l'écran
   des propositions.
3. Le banc des petits modèles.
4. Le déploiement (après « fusionne ») : la connexion depuis claude.ai — la
   revue Codex le rappelle, rien ne garantit que le client de claude.ai prenne
   les réponses du SDK telles quelles : un connecteur vierge, la connexion,
   un appel d'outil, un rafraîchissement, et les requêtes relevées si ça
   casse —, un essai de bout en bout, la liste dans le panier Carrefour.
