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
