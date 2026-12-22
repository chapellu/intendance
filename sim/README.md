# Une année simulée

Une année de cuisine menée par l'app, au doigt, contre le build de production —
pour voir ce que le stock devient sur 365 jours, pas sur un parcours.

```
npm run build && npx vite preview --port 4193 --strictPort &
PROFILE=/tmp/profil OUT=/tmp/annee node sim/vider.mjs   # jour 0 : les deux lots retirés, les sept zones relevées à zéro
PERSONA=moi PROFILE=/tmp/profil OUT=/tmp/annee node sim/annee.mjs 365
python3 sim/bilan.py /tmp/annee > bilan.json
python3 sim/repas.py /tmp/annee [/tmp/annee2 …]        # les cinq repas, côte à côte
npx vite-node sim/croyance.ts /tmp/annee                # ce que l'app croit du fond, face à la cuisine
python3 sim/fond.py                                     # le fond mesuré au catalogue (sans navigateur)
```

`annee.mjs` reprend où il s'est arrêté (`etat.json`). Le monde réel — ce qu'il
y a VRAIMENT au frigo et au placard — est tenu à côté de l'app, et c'est une
approximation : une boîte de reste vaut deux parts, chaque denrée se tient dans
une seule unité (la première du corpus) et une recette qui la dit autrement se
convertit (`versBase` : « 300 g de poireau » ne vide pas un stock en pièces).

Variables : `PERSONA=moi` (le foyer sans semaine planifiée, décidé à 15 h),
`FLUX=passe` (l'autre chemin de décision), `SEED` (le hasard), `DEBUT`
(premier jour, `2026-10-16` par défaut — les routines ne comptent qu'à partir de
`creneaux.routines.depuis`), `URL` (le build visé).

## Le jour 0 : le fond posé, la cuisine pleine

Le foyer cuisine « au par » : un fond tenu, rechargé par la liste du mercredi et
du samedi. Au jour 0, « Suivre ces N essentiels » pose les planchers du fond d'un
doigt, et la cuisine réelle reçoit exactement ce que l'app suit désormais (« En
garder N » veut dire « j'en ai »), plus les deux bocaux de l'apéro, posés à la
main. **Un passage dont `notes.jsonl` dit « fond — pas de bouton » n'a pas de
fond : ses chiffres ne valent rien.**

## Les cinq repas, pour les quatre (`PERSONA=moi`)

- **petit-déjeuner** — la routine des enfants (`petit-dejeuner-des-enfants`) et
  une part de pain maison ; sans pain, un porridge pour les adultes ;
- **midi** — les restes du frigo pour les quatre (`partsDuMidi`) ; le week-end, le
  midi que le cockpit propose de cuisiner ; sinon une omelette, hors app ;
- **la fournée** — celle que « Ce soir » propose, faite le mercredi, le week-end,
  ou quand le pain manque ;
- **goûter** — la routine (`gouter-des-enfants`) et une part de la fournée ;
- **dîner** — la pause de 15 h, « Je lance ça » ; un repli (pâtes, gnocchis) se
  mange VRAIMENT au placard, et sans eux le soir est compté « RIEN » ;
- **dessert** — un soir sur deux à peu près, un yaourt ou un fruit pour trois ;
- **apéro** — le vendredi et le samedi de temps en temps, toujours avec des
  invités ; un bocal fini se dit « Fini » au stock.

Chaque dimanche, le journal de l'app et la cuisine réelle sont exportés
(`OUT/journal/<jour>.json`) ; `croyance.ts` rejoue le journal avec le code de
l'app et compte, denrée du fond par denrée du fond, ce qu'elle « croit à tort »
(au-dessus du plancher, la cuisine vide) et ce qu'elle « oublie ».
`journal-export.mjs <profil> <jour> <fichier>` sort le même journal d'un profil
arrêté, pour le rejouer à la main.

## Le chaos (`CHAOS=1|2|3`)

Sans lui, l'année simulée se confirme elle-même : le foyer faisait chaque geste
à l'heure, mangeait au gramme ce que dit la recette, achetait exactement la
liste et répondait juste à chaque question. `CHAOS` sépare ce qui se passe dans
la cuisine de ce qu'on dit à l'app (rien, trop tard, ou faux). `PERSONA=moi`
seulement ; `CHAOS=0` (défaut) ne change rien.

| Nature | Ce qui se passe | Ce que l'app apprend |
|---|---|---|
| `trou` | l'app n'est pas ouverte pendant plusieurs jours ; dîners de mémoire, courses de mémoire | rien, puis l'app rouverte telle quelle |
| `conjointe` | l'autre adulte cuisine un plat connu, large | rien |
| `change-avis` | « Je lance ça », puis un reste ou des pâtes | le plat reste posé |
| `oubli-cuisson` | cuisiné fiche lue, sans guide ni sortie | rien |
| `reponse-fausse` | une question de stock répondue de mémoire | la réponse fausse |
| `drive-absent`, `drive-format`, `livraison-ratee` | l'article manque, change de format, la livraison arrive à moitié | tout est rangé comme la liste le dit |
| `range-tard` | « Ranger au stock » touché le lendemain ou aux courses suivantes | en retard |
| `impulsif` | un paquet du fond pris hors liste | rien |
| appétit, restes | la recette mangée ±, la boîte plus ou moins pleine que la sortie ne le dit | la sortie |
| garde, `reste-tourne` | chaque achat a sa durée ; un reste tourne avant sa date | « Fini », parfois |
| `midi-dehors` | les restes du frigo ne sont pas mangés au midi | rien (l'app les croit mangés), sauf « pas ce midi » avec `GESTES=1` |
| `grignotage` | un yaourt, une pomme, du fromage hors repas | rien |
| `malade` | des épisodes d'un à quatre jours ; l'app peu ouverte | rien |

Les taux par niveau sont en tête d'`annee.mjs` (`NIVEAUX`) : des ordres de
grandeur, à recaler sur l'usage réel (la sauvegarde T203 en donne le journal).
Chaque tirage dépend de (`CHAOS_SEED`, jour, nature) seulement : un chaos de
plus ne rebat pas les autres. Chaque accident est noté (`notes.jsonl`, type
`chaos`) et compté (`etat.json`, `compte.chaos`), qu'il ait changé quelque
chose ou non.

```
PERSONA=moi CHAOS=2 SEED=1 CHAOS_SEED=1 PROFILE=… OUT=/tmp/runs/c2-s1 node sim/annee.mjs 91
python3 sim/chaos.py /tmp/runs        # les niveaux côte à côte (lance croyance.ts au besoin)
```

### Les gestes du foyer (`GESTES=1`)

Le chaos seul mesure une app que personne ne reprend. Avec `GESTES=1`, le foyer
corrige parfois ce qu'il voit — une fois sur un au niveau 0, 0,6 au niveau 1,
0,4 au niveau 2, 0,2 au niveau 3 (`TAUX_GESTE`), tiré comme le chaos :

| Il voit | Il le dit |
|---|---|
| un manque réel devant une carte « rien à acheter » | « il en manque ? » sur la carte du soir, puis la puce de la denrée (T207) ; la carte se recalcule, il relit la main |
| un midi dehors | « pas ce midi » sur la ligne « Midi » du cockpit, à 11 h (T206) |

Chaque geste est noté (`notes.jsonl`, type `geste`) et compté
(`compte.gestes`) ; `chaos.py` les résume par niveau.

```
PERSONA=moi CHAOS=2 GESTES=1 SEED=1 CHAOS_SEED=1 PROFILE=… OUT=/tmp/runs-g/c2-s1 node sim/annee.mjs 91
```

`croyance.ts` mesure aussi les restes, en présence par (type, endroit) — ce
que l'écran dit : « fantômes » (un reste que l'app croit au frigo ou au
congélo, que la cuisine n'a pas), « invisibles » (l'inverse) — et, avec
`--sous journal-retour`, l'état au retour d'un trou puis une semaine après.
Compter lot contre boîte inventait des fantômes : l'app range trois lots d'un
repas là où la cuisine a une boîte de trois parts.
