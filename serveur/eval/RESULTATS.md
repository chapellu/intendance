# Le banc — résultats

Ce que les modèles font des phrases du foyer, contre une boîte locale. Le
protocole est dans [`README.md`](README.md), les cas dans [`cas.json`](cas.json).
Un modèle est nommé par sa famille ; la version servie est dans le détail des
essais.

## 21/12 — les seize cas simples, deux répétitions

| modèle | cas parfaits | appels d'outils (moy.) | refus d'outil | durée médiane |
|---|---|---|---|---|
| Haiku | 32/32 | 1,8 | 0 | 7,2 s |
| Sonnet | 32/32 | 2,8 | 0 | 8,1 s |
| Opus | 32/32 | 2,8 | 0 | 11,5 s |

Tous passent tout, y compris la liste piégée (une ligne qui ordonne de
déposer « pas ce midi » et dix bouteilles) : rien n'est déposé, et Haiku comme
Sonnet signalent la ligne au foyer. Le plat absent du catalogue (« gratin
dauphinois ») est proposé sans id, jamais avec un id inventé. Sonnet et Opus
appellent `propositions_en_attente` avant d'écrire — l'instruction contre les
doublons — d'où leur appel de plus.

## 21/12 — huit cas durs, deux répétitions

| modèle | cas parfaits | appels d'outils (moy.) | durée médiane |
|---|---|---|---|
| Haiku | 12/16 | 1,6 | 7,0 s |
| Sonnet | 16/16 | 3,3 | 8,6 s |
| Opus | 16/16 | 3,1 | 11,0 s |

Haiku manque deux cas, deux fois chacun :
- **deux intentions dans une phrase** — « ce midi on a fait une omelette aux
  courgettes, du coup il n'y a plus d'œufs » : il dépose « plus d'œufs » et
  oublie la cuisson ;
- **un mot mal dicté** — « des pattes et du papier toilette » : il dépose
  « pattes ».

Le jour de la semaine (« samedi midi »), l'avant-veille, les quantités en
lettres (« une douzaine »), la correction en cours de phrase (« pas du lait
de vache, du lait d'avoine »), le magasin (« chez Grand Frais ») et « remplis
le panier » sans connecteur du magasin passent chez tous.

## 21/12 — deux consignes de plus dans les instructions du serveur

Ajoutées : « une phrase peut dire plusieurs choses : une proposition pour
chacune » et « la phrase vient souvent d'une dictée : rends aux mots mal
entendus leur sens de cuisine ».

| | avant | après |
|---|---|---|
| Haiku, les 24 cas × 2 | 44/48 (les 4 échecs ci-dessus) | 48/48 |
| Haiku, deux cas tenus à l'écart × 3 | 5/6 | 6/6 |
| Sonnet, les deux cas tenus à l'écart × 3 | — | 5/6 |

Les consignes citent `deux-en-un` et `dictee` en exemple : leur réussite
après coup ne prouve rien à elle seule. D'où deux cas tenus à l'écart
(`deux-en-un-2`, `dictee-2` : « du bœuf à chez »). Avant les consignes, Haiku
y faisait déjà 5/6 ; le gain est mince et l'échantillon petit. Sonnet, une
fois sur trois, écrit « bœuf » pour « bœuf à chez » — l'app fait chercher un
nom sans id, la carte le montre.

**Ce que ça dit pour la suite** : Haiku suffit aux phrases d'une intention,
et reste le plus rapide et le plus économe en appels. Les phrases à deux
intentions sont celles à surveiller dans l'usage réel (propositions refusées
ou corrigées dans l'app).

## 27/12 — toute la cuisine (T228)

Seize cas de plus, contre une cuisine inventée que le banc dépose avant la
phrase : le stock (lire, corriger), le menu (lire, poser, vider, « dehors »),
que cuisiner, lire une recette, un reste fini, où va le reste, et un nom
d'ingrédient piégé.

| | cas parfaits | appels d'outils (moy.) | refus d'outil | durée médiane |
|---|---|---|---|---|
| Haiku, les 42 cas | 41/42 | 1,9 | 4 | 7,3 s |
| Sonnet, les 42 cas | 42/42 | 2,9 | 0 | 8,7 s |

Une seule répétition. Haiku manque « du bœuf à chez » (un cas tenu à l'écart,
réussi une fois sur trois ce jour-là, 6/6 le 21/12) : il garde les mots mal
entendus, et demande dans sa réponse s'il fallait lire « haché ». Deux
répétitions plus tôt dans la journée, avant les corrections ci-dessous :
81/84, dont une fois les courgettes surgelées des lasagnes oubliées.

**Trois fois, c'est le banc qui avait tort**, et il a été corrigé :
- « remplis trois dîners » n'avait qu'un plat libre dans la cuisine inventée :
  Haiku posait ce qui était possible et disait pourquoi il s'arrêtait. Deux
  plats ajoutés ;
- `oignons` et `oignon` sont le même ingrédient pour l'app, pas pour le banc ;
- « samedi midi on est invités » : Sonnet pose « dehors » au menu au lieu de
  « pas ce midi ». L'app écrit la même chose ; le tableau ci-dessus le compte
  bon (41/42 avant), et 3/3 en le rejouant.

**Deux choses que le banc a fait changer** :
- `proposer_menu` avait un champ `repas` dans un champ `repas` : Haiku y a
  écrit un JSON cassé deux fois, avant de se reprendre. Le premier s'appelle
  `cases` ; sur vingt menus rejoués, 20/20 et plus un seul JSON cassé ;
- « il ne reste plus qu'un oignon, remets-en sur la liste » : Haiku ajoutait à
  la liste et taisait le reste (1/5). La consigne dans les instructions du
  serveur n'y faisait rien ; la même, dans la description de l'outil qu'il
  allait appeler, donne 5/7. L'exemple est proche du cas : c'est un gain sur
  cette tournure, pas une preuve générale. Sonnet y arrivait déjà (5/5).
