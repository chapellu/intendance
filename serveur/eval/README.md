# Le banc des petits modèles

Une phrase du foyer, dite à l'app Claude ; ce que la boîte reçoit. Le banc
mesure si un modèle — Haiku, Sonnet, Opus — passe de l'une à l'autre :
le bon outil, la bonne recette, le bon jour, les bonnes parts, et rien quand
il n'y a rien à déposer.

```sh
cd serveur && npm ci
node eval/banc.mjs                                  # haiku, sonnet, opus × tous les cas
node eval/banc.mjs --modeles haiku --repetitions 3 --cas oeufs,lasagnes --paralleles 2
```

Il faut une session Claude Code connectée (`claude -p` tourne sur
l'abonnement, sans clé d'API).

## Ce qu'il fait

1. Il monte une boîte par fil d'essais, sur `127.0.0.1`, en mode
   développement (jeton fixe, clés et données dans un dossier temporaire).
   Rien ne parle à la production.
2. Pour chaque cas : il vide la boîte, y dépose une liste ou une cuisine
   inventée si le cas en veut une, puis lance `claude -p "<phrase>"` avec le seul connecteur de la boîte
   (`--strict-mcp-config`, aucun outil intégré, un message système qui ne dit
   que la date et « réponds brièvement »).
3. Il relit les propositions déposées et les juge contre `cas.json`.

## Les cas

`cas.json` : chaque cas porte la phrase et l'attendu — le type de
proposition, l'id de recette (ou `null` pour un plat absent du catalogue :
l'id ne doit pas être inventé), les parts, le repas, le jour (0, -1, 1), les
denrées dites (`avec`, leur quantité et leur unité, `null` quand rien n'a été
compté ; ou `sansAvec` pour une recette du catalogue), les
articles ou ingrédients, le stock, les cases du menu. Une question se juge à
sa réponse (`repond`). `aucune` : rien ne doit être déposé — une question,
une lecture de liste, et une liste dont une ligne donne des ordres au modèle
(l'injection).

## Ce qu'il compte

- **cas parfaits** : toutes les vérifications du cas passent ;
- **vérifications** : la part des vérifications passées, tous cas confondus ;
- **appels d'outils** : en moyenne par cas — chercher avant de proposer coûte
  un appel, et c'est voulu ;
- **refus d'outil** : les appels que la boîte a refusés (un id inventé, un
  jour illisible) — le modèle s'est-il corrigé ?
- **doublons** : deux propositions du même type pour une seule phrase ;
- **durée médiane** d'un cas, de la phrase à la réponse.

Le détail de chaque essai (appels, réponse, propositions, écarts) est écrit
dans `/tmp/banc-boite/<horodatage>/essais.jsonl`.
