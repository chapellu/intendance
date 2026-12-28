# intendance — le vrai squelette

> **intendance** *n.f.* — la conduite d'une maison : ses stocks, ses plafonds,
> son approvisionnement, son calendrier. C'est ce que le modèle calcule ; le mot
> ne se réduit ni au jardin ni à la cuisine, et laisse la place aux facettes qui
> viendront. Dans le code, la coquille reste « la coquille » : le nom de l'app
> et le nom de son châssis n'ont pas à être le même mot.

> **Où ce backlog a été écrit.** Les vingt tickets ont été menés dans le
> monodépôt `chapellu/flagship`, où l'app vivait sous `apps/intendance`. Elle a
> depuis son propre dépôt, avec son historique. Les chemins en `apps/…` qu'on
> lit ci-dessous désignent donc `flagship` — ils n'ont pas été réécrits : ils
> disent où la décision a été prise.

**Ceci n'est pas un prototype.** `apps/proto-shell` répondait à une question de
design et sera supprimé ; ceci est l'app, sur la stack décidée par
[Workspace#6](https://github.com/chapellu/Workspace/issues/6) : **Vite + React +
TypeScript + Dexie**.

Le shell multi-facettes de [Workspace#36](https://github.com/chapellu/Workspace/issues/36) :
une seule app installée, portant les facettes de vie (cuisine, jardin, …). La
facette cuisine prend la forme de la **direction 1 « Le comptoir »** du canevas
Claude Design, déjà transcrite en vanilla dans `apps/proto-shell/comptoir.js` —
ce fichier est la **spécification exécutable** du port React : il a résolu, une
par une, toutes les questions de branchement au modèle.

## Ce qui change par rapport au proto

| Le proto | Le squelette |
|---|---|
| état en mémoire, perdu au rechargement | **Dexie**, l'état survit — c'est le point de bascule demandé |
| `semaine.js` en JS, sans types | modèle TypeScript, types dérivés de l'export |
| un `innerHTML` géant par écran | composants React, un écran par route |
| `offre()` recalculé à chaque rendu, cru très coûteux | mesuré : 1 ms, rien à mémoïser (T17) |
| pas de build, nginx sert des fichiers | build Vite, image, k8s, PWA installable |

## Ce que « persistance » veut dire ici

L'hypothèse, à corriger si elle est fausse : ce qui doit survivre au
rechargement, c'est **ce qu'un doigt a décidé**, pas ce qu'un calcul a déduit.

- **persisté** : la semaine posée (plat par créneau, repas sautés), les parts
  réglées, les courses cochées puis rentrées, le stock réel du foyer, les
  réglages du foyer ;
- **recalculé** : le panier, le chaînage, les manques, les offres, le bilan de
  rangement — tout ce que `calculer()` dérive. Persister un résultat de calcul,
  c'est se garantir qu'il divergera un jour de ses entrées.

## Les tickets

Un ticket = un commit qui laisse l'app fonctionnelle. `[ ]` à faire,
`[~]` en cours, `[x]` fait.

### Fondations

- [x] **T1 — Squelette Vite + React + TS.** `apps/intendance` : Vite 5, React 18, TS
      en `strict`, Vitest, scripts npm (`dev`, `build`, `test`, `typecheck`).
      Un `App.tsx` qui rend « Le comptoir » et rien d'autre. Critère : `npm run
      build` et `npm run typecheck` passent.
- [x] **T2 — Le système de design Organic.** `src/styles/organic.css` : les
      tokens et les primitives (`.btn`, `.card`, `.tag`, la coquille) portés
      depuis `apps/proto-shell/organic.css`, cette fois en `:root` — l'app n'a
      qu'un seul système de design, le scopage sur `.co` n'avait de raison
      d'être que la cohabitation. Polices **auto-hébergées** : le proto payait
      une requête Google à chaque chargement, une PWA hors ligne ne le peut pas.
- [x] **T3 — Les types du catalogue.** `src/model/types.ts` : `Plat`,
      `Ingredient`, `Emit`, `Accept`, `Foyer`, `Creneau`, `Stock`… dérivés de
      `cuisine-data.json`. Plus un chargeur qui valide à l'entrée : un export
      qui a dérivé doit échouer bruyamment, pas produire un écran faux.
- [x] **T4 — Le cœur du modèle.** Port TS de `Stock`, `prelever`, `provenance`,
      `facteur`, `calculer`, `bilanStockage`. Tests unitaires repris des
      contrôles du smoke : le bocal qui se vide au lieu de se dupliquer, la base
      absente qui ne part pas aux courses, les deux plafonds par espace.
      Plus `npm run parite`, qui joue les mêmes semaines dans les deux modèles
      et compare tout ce que `calculer` produit — un port se prouve par
      l'égalité, pas par ses propres tests.
- [x] **T5 — Le reste du modèle.** `offresSurproduction`, `gamelles`,
      `couverture`, `categorie`, `offre`, `main`, `articles`, `parRayon`,
      `minutesParJour`. Tests sur le scoring — c'est lui qui décide ce que
      l'écran propose. `npm run parite` couvre désormais les offres et leurs
      getters, les gamelles, la couverture, le score de chaque carte sur chaque
      créneau libre, la main tirée sur trois repioches, et l'enseigne des
      51 plats.
- [x] **T6 — Dexie.** `src/db/` : schéma versionné, couche d'accès, hooks
      `useLiveQuery`. Quatre tables : `creneaux` (le plat ET les parts, qui sont
      deux décisions sur le même créneau), `courses`, `stock`, `reglages`.
      **La clé d'un créneau est (jour, repas), jamais son index** — sinon une
      semaine qui roule déplace les plats de trois jours sans que rien
      n'échoue. Pas de migration vide en v1 : elle ne s'exécuterait sur aucune
      base et on la croirait testée. À la place, un test épingle la version et
      les tables, et rougira le jour où une table s'ajoute sans migration.
- [x] **T7 — La coquille et le routeur.** Barre du bas (cockpit · cuisine ·
      jardin), sous-nav cuisine, une route par écran. Routeur écrit sur place
      plutôt qu'importé : la navigation est un ensemble FINI et plat, et une
      union discriminée fait vérifier par le compilateur qu'aucun écran n'est
      oublié — ce qu'aucune chaîne `/cuisine/:vue` ne fera. Hash et non chemin :
      un lien profond marche sans que le serveur en sache rien, y compris hors
      ligne. **Un créneau se nomme (jour, repas) dans l'URL aussi**, pour la
      même raison qu'en base. Les dix écrans existent en carton daté de leur
      ticket : une route qui mène au blanc ne se distingue pas d'une route
      cassée.

### Les écrans (portés de `comptoir.js`, un par ticket)

- [x] **T8 — Aujourd'hui.** Ce soir, le geste du jour, l'offre en attente,
      demain. Sans défilement sur un 390 × 844 : mesuré à 666 px de contenu
      pour 666 px de vue. Le geste et le rappel sont des décisions et sont
      persistés, sous une clé qui porte le JOUR — « sortir la sauce du congélo »
      est fait pour aujourd'hui, pas pour toujours.
- [x] **T9 — La semaine.** Sept journées, midi/soir, le point sauge du
      chaînage, la plomberie au doigt. La case ouverte se désigne par
      (jour, repas) comme tout le reste — c'est un regard et pas une décision,
      donc rien en base, mais une fenêtre qui glisse à minuit déplierait la
      carte du voisin. Trois écarts assumés au proto, chacun parce que le proto
      avait tort : les trois chiffres sont NOMMÉS (« 22 articles », pas « 22 »),
      la routine se dit une fois pour la semaine au lieu de sept fois, et
      « Poser un plat » vise le premier créneau libre au lieu du dernier
      touché. Corrigé au passage : la coquille avait `min-height: 100dvh` —
      le premier écran plus long qu'un téléphone emportait la barre du bas
      hors de l'écran.
- [x] **T10 — À prévoir.** Déjà enchaîné / offres ouvertes, avec leurs
      réserves. Les deux gestes de l'écran sont le même geste : agrandir un lot
      comme prévoir une gamelle, c'est **régler les parts d'un créneau amont** —
      le modèle n'a pas d'autre levier, et c'est ce qui rend ces offres
      relisibles ailleurs. La gamelle écrit DEUX décisions (le dîner grossit, le
      midi part sur le reste) : une transaction, sinon un rechargement au mauvais
      moment laisse un dîner cuisiné pour six sans personne pour en manger la
      moitié. Le compte de la pastille vient désormais d'ici — une pastille qui
      annonce un autre nombre que la liste qu'elle ouvre est pire que pas de
      pastille. Deux bugs du proto corrigés, tous deux vus au navigateur :
      l'offre s'arrondissait au demi le PLUS PROCHE et laissait 33 g de sauce
      derrière elle (« en faire 1,36× » devenait « 1,02× » au lieu de
      disparaître) ; et le constat d'une gamelle réglée recomptait la gamelle
      une seconde fois — « 7,5 parts au lieu de 5 » sur un dîner cuisiné pour 5.
- [x] **T11 — Poser un plat.** Les trois chiffres épinglés, les cartes
      consomme/produit. L'écran central de la direction : tout le reste de
      l'app existe pour que ce choix-là soit informé. Le nombre de **repioches
      est persisté** — la main est déterministe en (créneau, repioches), donc
      sans ce compteur, quitter l'écran et revenir redonne la main qu'on venait
      de refuser ; ce n'est pas une décision sur la semaine, c'est la mémoire
      d'un refus. La route `cuisiner` gagne un plat optionnel :
      `#/cuisine/cuisiner/2026-08-22/diner/lentilles-mijotees` — « Fiche »
      s'ouvre sur le CANDIDAT, pas sur ce que le créneau porte encore.
      Mesuré au navigateur : une main sur une semaine pleine coûte 55 à 62 ms
      ici — dont 1 ms de modèle, le reste étant Dexie et le rendu (voir T17,
      qui a corrigé la prémisse de perf de ce backlog).
- [x] **T12 — En cuisine.** Mode guidé, une étape par écran, chauffe et
      minuteur, la liste d'ingrédients à un bouton. Seul écran hors coquille :
      ni barre du bas ni sous-navigation, on le lit à bout de bras. **Ce qui se
      persiste ici n'est pas une décision mais un AVANCEMENT** — où l'on en est
      dans la recette, et jusqu'à quand le minuteur court. C'est le seul état
      dont la perte fasse vraiment mal : un téléphone qui se verrouille à
      l'étape 5 sur 9 avec une casserole sur le feu. Le minuteur est une
      **échéance, pas un compteur** : le proto décrémentait une seconde par
      `setInterval`, ce qui est faux dès que l'onglet passe en arrière-plan —
      les navigateurs mobiles y ralentissent les timers à un battement par
      minute, c'est-à-dire exactement quand on repose le téléphone pour
      cuisiner. Vérifié en décalant l'horloge de la page de dix minutes sans
      laisser tourner un seul battement : le minuteur sonne.
      Quinze plats du catalogue n'ont pas d'étapes ; la fiche s'ouvre alors sur
      la liste d'ingrédients, ce qui est tout ce qu'on peut en dire.
- [x] **T13 — Courses.** Deux modes (magasin / maison), le hors-liste. Le
      premier écran de la direction qui vive sur la persistance : cocher,
      fermer, rouvrir. **La liste est calculée, les marques sont stockées** —
      aucun calcul ne peut retrouver ce qu'un doigt a mis dans un caddie. Le
      mode, lui, n'est PAS persisté : c'est un endroit où l'on se trouve, et
      rouvrir l'app trois jours plus tard sur « à la maison » parce qu'on y
      était samedi serait pire que le tap qu'on économise. Ajouté au proto :
      « Tout rentrer », le geste de vider le sac — on ne rentre pas douze
      articles un par un en tenant un cabas — et le compte des marques
      orphelines (voir ci-dessous). Corrigé au proto : son aide promettait
      qu'un article rentré « rejoint le stock et le plat qui l'attendait passe
      en trouvé », ce qu'il ne faisait pas. L'app non plus, et T15 a montré
      pourquoi ce n'est pas qu'un fil manquant — voir « Rentrer une course ne
      peut pas faire un lot » ci-dessous.
- [x] **T14 — Les parts.** Deux cibles de 64 px, pas de 0,5, l'aperçu de la
      semaine. Le levier le plus conséquent de l'app — les parts d'un créneau
      commandent le panier, les restes et le chaînage — et c'est le même que
      « À prévoir » actionne pour agrandir un lot ou prévoir une gamelle :
      rien de ce que l'app propose ne passe par un chemin qui ne se relise pas
      ici. **La taille du foyer s'écrit `null`**, jamais 2,5 : régler un
      créneau sur exactement le foyer n'est pas une décision sur ce créneau,
      c'est l'absence de décision, et y figer un chiffre priverait ce créneau
      du jour où un mangeur s'ajoute. **Le nombre bouge sous le pouce et la
      base suit** — deux cibles de 64 px sont faites pour être tapées vite, et
      sans ça deux taps rapprochés partent du même état, donc le second se
      perd ; vérifié au navigateur, cinq taps rapides font bien +2,5. Quatre
      écarts au proto : l'aperçu est CLIQUABLE (régler la semaine, c'est régler
      plusieurs créneaux d'affilée) et il contient le créneau courant, marqué,
      au lieu des six premiers de la semaine — on réglait un chiffre au-dessus
      d'une liste où il ne figurait pas ; la règle de crans suit toujours la
      valeur, alors que le proto la figeait sur foyer ± 2 et n'allumait plus
      rien à huit parts, c'est-à-dire exactement le soir où on la regarde ;
      « Cuisiné » dit POURQUOI il ne bouge pas quand on descend le nombre (un
      lot entier ne se coupe pas, un plat qui se garde se fait en entier) ; et
      le « – » se désactive au plancher au lieu de ne rien faire — un rond de
      64 px immobile se lit comme une panne. Corrigé au passage : la réserve
      annonçait « au-delà, ça ne tient pas » au moment précis où c'était déjà
      dépassé.
- [x] **T15 — L'inventaire.** Les catégories et leur fiabilité, les deux
      plafonds par espace, les lots. **La table `stock` est entrée dans le
      calcul** : `Jeu` porte désormais son propre stock, `calculer` et
      `bilanStockage` le lisent là, et `db/stock.ts` l'y repose depuis la base
      — `creerJeu` continue de l'amorcer avec `catalogue.stock` pour qu'un jeu
      sans base reste calculable, ce qui garde `npm run parite` au vert. Le fil
      est vérifié au navigateur de bout en bout : sur un dîner de pâtes qui
      chaîne sur le bocal du congélo, la liste de courses passe de **2 à 5
      articles** quand on retire le bocal, et le budget du congélo de 16 à 18
      places libres. Trois choses que le catalogue ne permettait pas et que la
      base demande : un lot peut être **constaté sans être pesé** (`qty` à
      `null` — le dépôt le sert en entier et le dit `approximatif`, au lieu de
      faire semblant de compter), une quantité sans unité ne chiffre rien, et
      une ligne du dépôt porte une `ref` opaque — la clé de base — pour que
      l'écran retrouve la ligne qu'un doigt touche **sans faire correspondre
      deux listes par leur index**, la même erreur que la clé d'un créneau.
      L'app attend l'amorce avant de dessiner : entre le premier rendu et la
      fin de l'écriture, la table est vide, et une cuisine vide n'est pas un
      état d'attente — c'est une réponse fausse, avec des manques qui
      apparaissent puis disparaissent. **Un seul geste, et il est réversible :
      « je n'en ai plus »**, parce que c'est le mensonge que la persistance
      rendait possible — un bocal mangé hors de l'app restait au congélo pour
      toujours et l'app continuait de chaîner dessus. Il ne s'offre que sur les
      lots CONSTATÉS : ce que la semaine produit est un résultat de calcul, et
      se retire en changeant la semaine. Le lot revient avec sa date de
      naissance, pas celle d'aujourd'hui — annuler une bévue ne doit pas
      rajeunir un bocal de trois semaines. Deux écarts au proto, tous deux
      parce que le proto se contredisait ou criait dans le vide : le compte
      d'un rangement disait « 3 lots » au-dessus d'une liste qui en montrait
      cinq (les mangés comptent, ils se disent), et « dégager une étagère »
      s'affichait sous les trois rangements en permanence — un impératif qui
      est toujours là ne se distingue plus, le jour où il compte. Il ne paraît
      maintenant que quand ça déborde ou qu'il reste moins d'une place.
      Corrigé au passage : un filtre de rangement dont on retire le dernier lot
      se relâche tout seul, au lieu de laisser l'écran sur une liste vide
      titrée d'un rangement qui n'est plus offert.
- [x] **T16 — Le cockpit.** La journée d'abord, les cartes de facette ensuite.
      L'écran d'ouverture de l'app : ce qu'on voit en la lançant n'est pas une
      facette, c'est la journée — sinon la cuisine devient la seule chose qui
      compte, et le jour où le jardin existe il faut rouvrir l'app ailleurs.
      **Le jardin ne produit aucune tâche, et c'est le principal écart au
      proto** : ses trois lignes (« semer la mâche », « observer le bac 2 »,
      « récolter le basilic ») viennent de `data.js`, écrites à la main pour le
      canevas. Aucun modèle ne les calcule, aucune base ne les porte, rien ne
      saurait dire qu'elles sont faites — et un cockpit qui réclame de semer la
      mâche tous les jours de l'année apprend à ne plus lire le cockpit. La
      facette garde sa carte et dit qu'elle n'a pas de modèle. **La pastille de
      la barre du bas est la liste elle-même**, comme celle de « À prévoir »
      depuis T10 : `App` monte la coquille dans un composant à part pour
      pouvoir lire la base au-dessus d'elle, plutôt que de deviner un compte
      que l'écran contredirait. Ajouté au proto : « Poser le dîner de ce soir »
      — le proto pré-remplissait sa semaine au démarrage et ne voyait donc
      jamais un créneau vide, alors que c'est le premier état d'une app qu'on
      installe ; et « on ne mange pas là » retire la ligne, parce que c'est une
      réponse et pas un trou. Le geste du jour a déménagé dans
      `aujourdhui.vue.ts` : deux écrans le disent maintenant, et deux écrans qui
      déduisent chacun de leur côté « sortir le bocal du congélo » finissent par
      le déduire différemment. Trois phrases du proto corrigées, toutes fausses
      pour la même raison — elles décrivaient un état sans le lire : « La
      semaine est posée jusqu'à dimanche » était écrit en dur (faux dès le
      premier créneau vide, et son « dimanche » l'était dès qu'on ouvrait l'app
      un mardi — la fenêtre part d'aujourd'hui) ; « 14 créneaux » comptait les
      créneaux CHOISISSABLES de la semaine, une constante déguisée en chiffre,
      là où ce qui bouge est le nombre de créneaux répondus ; et la ligne des
      courses annonçait « rien de rentré au stock » quel que soit le nombre
      d'articles rentrés — elle lisait les cochés et concluait sur les rentrés.
      Corrigé au navigateur : sur une semaine vide, la carte cuisine affichait
      « 0 article » et « 0 min de cuisine » en pastilles — trois choses à lire
      pour n'en dire aucune. Vérifié au navigateur sur une semaine de cinq
      plats : trois tâches, pastille à 3, et chaque ligne ouvre l'écran qui y
      répond.

### Trouvé en portant, à décider

- [ ] **Le modèle écrit du français.** `Offre.combien`, `deQuoi` et
      `reserves()` rendent des phrases toutes faites — « en faire 1.36× », « un
      lot ne se coupe pas : 0.5 portion(s) de plus à ranger ». Elles portent le
      point décimal anglais et un pluriel entre parenthèses ; l'écran les
      repasse par `virgules()` faute de mieux, parce que la parité avec le proto
      se joue sur ces chaînes exactes. À trancher : le modèle rend-il des
      NOMBRES et l'écran les phrases, ou garde-t-il la parole ? Le premier est
      plus propre et casse la parité ; le second demande d'y écrire un français
      correct. À faire quand `apps/proto-shell` disparaîtra, pas avant.

- [ ] **Le catalogue configure la main, le code l'ignore.** `equilibre.main`
      porte `taille: 5`, `cooldown_jours: 10` et `garantir: [express, souche,
      derive]` ; `main()` code en dur une taille de 4 et les mêmes trois
      enseignes, et ne lit jamais le cooldown. Le port garde ce comportement,
      sinon la parité ne voudrait rien dire. Reste à trancher : la
      configuration a-t-elle raison, ou faut-il la retirer du catalogue ?

- [ ] **Rentrer une course ne peut pas faire un lot.** T15 a branché la table
      `stock` sur le calcul, et la promesse du proto — « l'article rejoint le
      stock, et le plat qui l'attendait passe en trouvé » — reste pourtant
      intenable. Ce n'est pas un fil qui manque, c'est que les deux bouts ne
      parlent pas de la même chose : une ligne de courses est un INGRÉDIENT
      (`oignon`, `pâtes longues`, 140 identifiants), un lot du dépôt est une
      SORTIE de plat (`sauce-bolognaise`, `lentilles-vertes-cuites`, 40 types),
      et les `accepts` ne visent que les secondes. Sur les 140 identifiants
      d'ingrédient du catalogue, un seul coïncide avec un `accepts.type`
      (`parures-legumes`), et il ne s'achète pas. La règle du modèle le dit
      d'ailleurs autrement : une base manquante est `absent`, « à cuisiner
      d'avance », et `absent` ne produit pas de ligne de courses — on n'achète
      nulle part 250 g de lentilles *cuites*. Trancher : ou bien rentrer une
      course écrit un lot d'ingrédient BRUT que le dépôt ne sait pas encore
      servir (et il faudrait alors que `calculer` prélève aussi sur les
      ingrédients, ce qui est une autre modèle), ou bien la phrase du proto
      était fausse et il faut la retirer d'où elle traîne encore. Question pour
      le modèle Python.

- [ ] **Rien n'efface les marques de courses quand la semaine tourne.** Un
      article coché la semaine dernière garde sa marque, et la liste peut
      mentir par omission — la pire façon de mentir pour une liste de courses.
      T13 les compte et offre « Repartir de zéro » plutôt que d'effacer tout
      seul : effacer ce que quelqu'un a coché est un geste qui lui appartient.
      Reste à trancher s'il faut une règle automatique — et alors la table
      `courses` a besoin d'un marqueur de semaine, ce qu'elle n'a pas (elle
      porte `maj`, un horodatage, et la fenêtre de sept jours glisse chaque
      jour : « avant lundi » ne veut rien dire ici).

- [x] **Le catalogue n'a pas de nom lisible pour ce qu'il produit.** (Fait en
      T194, voir plus bas.) Un `emit`
      porte un `type` (`lentilles-vertes-cuites`, `puree-lentilles-carottes`) et
      une catégorie d'équilibre porte un id (`legumineuse`) — jamais de libellé.
      Les écrans les affichent donc tels quels, identifiants compris : « apporte
      legumineuse, qui manque », « puree-lentilles-carottes » — alors que les
      INGRÉDIENTS, eux, portent un `nom` lisible, ce qui prouve que le format
      sait le faire. Les
      dé-tiretiser produirait du faux français (« puree » sans accent), ce qui
      est pire qu'un jeton qui s'assume. C'est une donnée qui manque au modèle
      Python : un `label` par type et par catégorie, et les huit écrans en
      profitent le même jour.

- [ ] **Un lot congelable posé cette semaine vieillit au frigo.** `calculer`
      range TOUTE sortie avec `location: "frigo"` — le lot n'est pas encore AU
      congélo, il refroidit — mais du coup il sort de la fenêtre de fraîcheur au
      bout de `fenetreFrigo` jours, alors que son `espace` dit congélo. Un plat
      très en aval ne le trouve donc plus. Épinglé par un test dans
      `calcul.test.ts` : le changer sera une décision, pas un effet de bord.
      C'est une question pour le modèle Python, pas pour l'app.

### Le reste

- [x] **T17 — Perf. LA PRÉMISSE ÉTAIT FAUSSE, il n'y a rien à optimiser.**

      Ce backlog a répété pendant onze tickets que poser quatorze créneaux
      coûtait 13,7 s au proto et que le squelette devrait mémoïser `offre()`.
      Remesuré, ce chiffre **ne se reproduit pas** : le préremplissage complet
      de la page du proto, re-rendus compris, prend **111 ms** au navigateur, et
      son modèle seul **57 ms**. Le calcul n'a jamais été cher. Le 13,7 s
      mesurait très probablement une attente réseau — c'est une hypothèse, pas
      un fait ; ce qui est établi, c'est que la mesure d'origine était fausse et
      qu'aucune décision ne doit s'appuyer dessus.

      **Le modèle, mesuré** (`npm run perf`, ajouté par ce ticket et
      indépendant du proto, donc il lui survivra) :

      | | |
      |---|---|
      | `calculer()` sur une semaine pleine | 0,06 ms |
      | `offre()` — un créneau, 29 candidats | 1,0 ms |
      | `main()` — l'offre plus le tirage | 1,0 ms |
      | poser les 14 créneaux d'affilée | 12 ms |

      Le modèle du proto fait le même travail dans le même temps (11 ms) : les
      deux implémentations sont à égalité, ici comme sur la parité.

      **L'app, mesurée** — build de production, ralentissement CPU appliqué par
      CDP (`Emulation.setCPUThrottlingRate`), ×6 valant à peu près un téléphone
      d'entrée de gamme :

      | | ×1 | ×4 | ×6 |
      |---|---|---|---|
      | ouvrir « Poser » (chargement complet compris) | 100 ms | 422 ms | 643 ms |
      | repiocher (Dexie, jeu reconstruit, main, rendu) | 61 ms | 86 ms | 90 ms |
      | changer d'écran | 36 ms | 106 ms | 174 ms |

      Tout tient sous le seuil de l'instantané. **Aucune mémoïsation n'est
      ajoutée** : elle coûterait une invalidation à tenir juste, pour un
      problème qui n'existe pas. Le seul point à surveiller est l'ouverture à
      froid, qui n'est pas du calcul mais du chargement — c'est donc **T18** qui
      la fera baisser, avec son service worker, et pas une optimisation du
      modèle.

      Le banc navigateur n'est pas commité : Playwright n'est pas encore une
      dépendance du projet. Il le devient en **T20**, qui reprendra ces trois
      mesures.

- [x] **T18 — PWA.** Manifeste, service worker, installable, utilisable hors
      ligne — l'app se juge sur l'écran d'accueil d'un iPhone, pas dans Safari.

      Le worker précache le BUILD ENTIER à l'installation (16 fichiers :
      document, code, styles, quatre polices, catalogue, icônes) et le sert
      depuis le cache. Pas de « je garde ce que j'ai servi » : ce qu'une visite
      n'a pas demandé est exactement ce qui manquera le jour sans réseau, et on
      ne l'apprendrait qu'à ce moment-là. Écrit à la main plutôt que par
      Workbox, pour la même raison que le routeur de T7 : l'ensemble est fini,
      plat et connu à la fin du build.

      Vérifié hors ligne dans un vrai Chromium, réseau coupé pour de bon : la
      semaine, « À prévoir », « Poser », les courses et le cockpit s'ouvrent,
      les polices comprises — et par LIEN PROFOND rechargé, ce que seul le
      routeur en dièse rend possible sans réécriture côté serveur.

      **Ce que ça fait gagner** (même build, même écran, CPU ×4, médiane de
      cinq ouvertures à froid) :

      | réseau | sans worker | avec worker |
      | --- | --- | --- |
      | local, aucun bridage | 616 ms | 666 ms |
      | 4G lente (1,6 Mb/s, 150 ms) | 2 211 ms | 613 ms |

      Sur `localhost`, le worker ne gagne RIEN — il coûte même un peu. C'est la
      suite exacte de T17 : sur une boucle locale, l'ouverture n'est pas du
      réseau. Sur un vrai réseau, elle l'était pour les trois quarts, et il ne
      reste que le plancher — 613 ms d'analyse, d'exécution et de premier rendu,
      identiques dans les deux cas. Le prochain gain, s'il en faut un, se prend
      là (326 ko de JS en un seul morceau), pas sur le transport.

      **Une nouvelle version ne prend jamais la place de l'ancienne toute
      seule** : elle s'installe à côté, la page l'annonce d'un bandeau, un doigt
      la fait passer. Remplacer d'office échangerait le code sous une page en
      train de servir. Le chemin complet est joué en vrai (installation,
      « déploiement » d'une seconde version, bandeau, bascule, ancien cache
      effacé) — c'est la partie du ticket qui pouvait le plus silencieusement
      être fausse.

      Le worker n'existe qu'en production, et `npm run dev` désinscrit celui
      qu'une prévisualisation aurait laissé sur le même port : un cache qui sert
      pendant qu'on code fait perdre une heure, toujours passée à chercher
      ailleurs.

- [x] **T19 — Déploiement.** Dockerfile, `k8s/intendance`, workflow d'image, rrset
      DNS, listener Gateway. À côté de `proto-shell`, pas à sa place :
      `intendance.chapellu.fr` en plus de `proto.chapellu.fr`, les deux vivants.

      L'image a deux étages — Node construit, nginx sert — et la finale ne
      contient ni Node, ni `node_modules`, ni les sources : 83 Mo, et rien à
      exécuter côté serveur. `npm run build` typecheckant avant de construire,
      un code qui ne compile pas ne produit pas d'image du tout.

      **Le cache, en une règle** : ce dont l'URL porte l'empreinte se garde un
      an, tout le reste se revalide. Vérifié sur l'image qui tourne :

      | | Cache-Control |
      | --- | --- |
      | `/assets/index-*.js`, `*.css` | `public, max-age=31536000, immutable` |
      | `/`, `/sw.js`, le manifeste, le catalogue, polices, icônes | `no-cache` |

      `/sw.js` est le cas qui commandait : c'est le seul fichier que le
      navigateur va rechercher tout seul pour savoir s'il existe une nouvelle
      version. Sous un cache long, il ne serait jamais revérifié et l'app
      resterait sur sa version pour la durée de ce cache — sans que rien
      n'échoue nulle part.

      **La compression se paie une fois, au build** (`gzip -9` + `gzip_static`)
      et pas à chaque première visite : le nœud est un ARM à un cœur. Mesuré sur
      l'image : le JS passe de 326 ko à 106 ko, le catalogue de 183 ko à 24 ko —
      et ce dernier est demandé à chaque ouverture à froid tant que le service
      worker n'est pas posé. Le manifeste, que nginx servait en
      `application/octet-stream`, a désormais son vrai type.

      **Vérifié pour de bon** : l'image construite ici, puis lancée, sert la PWA
      entière — installation du worker, la semaine, les écrans, hors ligne,
      polices comprises. Elle produit la même version de précache que le build
      local (`7c43e922…`) : le conteneur reconstruit exactement le même `dist/`.

      **Ce qui ne se vérifie pas d'ici** : le cluster. Flux, le listener du
      Gateway, le certificat et le rrset sont déclaratifs et ne se prouvent
      qu'à l'apply — ils reprennent trait pour trait ce qui fait tourner le
      blog et le prototype, et c'est tout ce qu'on peut en dire avant que ça
      tourne.

      **Le CI teste avant de publier**, ce que le workflow du prototype ne
      faisait pas : typecheck, tests et parité passent d'abord, l'image part
      ensuite. Une image sur GHCR avec des tests rouges n'a rien à y faire.
- [x] **T20 — E2E.** Playwright sur les parcours qui comptent : poser une
      semaine, la retrouver après rechargement, cocher des courses et les
      rentrer.

      **Contre le build de production, en 390 × 844.** C'est la seule façon de
      tester ce que T18 promet : le service worker n'existe qu'en production, et
      « l'app s'ouvre sans réseau » n'a aucun sens contre un serveur qui
      recompile à chaque requête. Six parcours, quatorze secondes :

      - poser un plat au doigt et le retrouver après rechargement ;
      - sauter un repas, le retrouver sauté, y remanger — et vérifier au passage
        que le PLI ne survit pas au rechargement quand le SAUT, lui, survit :
        c'est l'hypothèse de persistance du projet, jouée pour de bon ;
      - un lien profond vers un jour sorti de la semaine, qui doit le DIRE ;
      - cocher un article au magasin, le rentrer à la maison, le retrouver
        rentré — avec le contrôle qui compte : cocher ne range rien ;
      - hors ligne pour de bon (`setOffline`), trois liens profonds rechargés,
        la semaine posée toujours là, les polices comprises ;
      - une seconde version « déployée » sous le serveur : le bandeau paraît,
        l'ANCIENNE continue de servir tant qu'on n'a pas dit oui, puis la
        nouvelle prend la place et l'ancien cache disparaît.

      Le dernier est celui qui justifie la dépendance à lui seul : un chemin de
      mise à jour cassé ne fait RIEN — pas d'écran blanc, pas de bouton mort,
      juste une app qui reste sur sa version et personne pour s'en apercevoir.

      **Aucune écriture directe en base dans les parcours.** Semer une semaine
      dans IndexedDB gagnerait dix secondes et poserait des plats que l'app n'a
      jamais acceptés : le jour où « poser » casserait, les parcours des courses
      resteraient verts. Ce qu'un doigt fait, le doigt le fait.

      **Un piège rencontré, et gardé en commentaire** : désigner une case par
      son texte (« la première qui dit *à poser* ») alors que le test change ce
      texte — le localisateur se déplace alors sur la case suivante et le test
      vérifie tranquillement autre chose. On désigne la case OUVERTE, qui est
      unique.

      **Les mesures de T17 et T18 sont commitées** : `npm run banc`, à côté de
      `npm run perf`. Ce n'est PAS un test — un seuil de performance dans un CI
      partagé mesure le voisin, rougit un jour sur trois, s'élargit, et finit
      par ne plus rien dire. Le banc imprime ; c'est au lecteur de conclure.

      Le CI lance les parcours sur x86_64 et non sur ARM comme le reste : ici on
      teste un comportement de navigateur, pas l'image déployée, et Playwright y
      livre son Chromium sans discussion.

- [x] **T21 — Le garde-manger.** `catalogue/garde-manger.yaml` : les rangements
      physiques du foyer, et la matière première dedans. Relevé du 2026-08-26 —
      sept zones, 53 denrées, 205,7 L mesurés.

      **CE QUI MANQUAIT, ET POURQUOI AUCUN DES DEUX OBJETS EXISTANTS NE POUVAIT
      LE PORTER.** `stock.yaml` porte les SORTIES DE CUISINE, indexées sur les
      types que les recettes `emit` et `accept` : y mettre une conserve de maïs
      demandait de lui donner `kind: base`, ce qui la faisait entrer dans le
      graphe de chaînage — et le planificateur aurait proposé d'« enchaîner » une
      boîte de conserve. `rayons.placard` marque ce qu'on possède TOUJOURS, sans
      quantité ni endroit : il sait qu'on a du sel, jamais qu'on a quatre boîtes
      de maïs de 285 g. Le modèle savait donc ce que la cuisine d'hier avait
      laissé, et ce que le placard pouvait porter — pas ce qu'il y avait dedans.

      **UNE ZONE N'EST PAS UN `Espace`, ELLE S'Y RATTACHE.** `Espace` (frigo ·
      congelo · placard) dit COMMENT ça vieillit, ce dont la fenêtre de fraîcheur
      a besoin. Les sept rangements de ce foyer tombent tous sur `placard`, et
      avec eux les seules informations qui décident vraiment de ce qu'on peut y
      mettre : 17 cm de hauteur utile sur l'étagère ouverte, la lumière du jour
      qui y tombe, l'humidité sous l'évier.

      **DEUX GRANDEURS SE DÉRIVENT ET NE SE SAISISSENT JAMAIS** : `volumeL` des
      cotes et de la forme, `poidsG` des quantités. `forme: demi-lune` applique
      π/4 — compter les plateaux d'angle en boîte donnait 67 L pour un plateau
      qui en porte 53, et un budget de rangement faux d'un cinquième déborde sans
      prévenir.

      **LE VÉRIFICATEUR ATTRAPE DES ERREURS DE CUISINE, PAS DE SAISIE.**
      `sensible` sur une denrée, `exposition` / `hygrometrie` / `chaleur` sur une
      zone : c'est leur confrontation qui dit que les pignons de pin sont en
      pleine lumière à côté de la bouilloire. `incompatibles` dit que les pommes
      de terre ne doivent pas voisiner avec les alliacées — la seule perte ACTIVE
      du relevé. C'est la première sortie de `verifier.py` qui se corrige en
      déplaçant quelque chose plutôt qu'en éditant un fichier, et l'export ne
      publie que celles-là : « le tiroir à épices n'a pas de cotes » s'adresse à
      qui tient le corpus, pas à qui habite la cuisine.

      **LES ALERTES SE GROUPENT PAR GESTE.** Une ligne par (denrée × agression)
      donnait sept alertes pour trois problèmes — les pignons comptaient double,
      et le sous-évier répétait « humide » sous quatre légumes qu'on sort du même
      mouvement. Sept lignes ne se lisent pas ; trois, si.

      **LE GARDE-MANGER EST DESCRIPTIF, ET LE RESTE POUR L'INSTANT.** Rien ne le
      décrémente quand on cuisine, donc `provenance()` continue de lire
      `rayons.placard` — voir ci-dessous.

- [x] **T22 — L'anti-gaspi.** Le garde-manger entre dans le score : la
      proposition remonte les plats qui mangent ce qui se perd.

      **TROIS URGENCES, ET AUCUNE DATE.** Le relevé n'en porte pas — ni DLC, ni
      DLUO, ni date d'ouverture — et en inventer une pour pouvoir compter dessus
      donnerait un chiffre qui a l'air juste et ne l'est jamais. Ce que le relevé
      sait, c'est le CONDITIONNEMENT et l'ENDROIT : un sachet ouvert n'oppose
      plus de barrière, un légume frais ne se garde pas, une denrée rangée là où
      elle s'abîme se dégrade en ce moment. `haute` / `moyenne` / `basse` se
      dérivent de ces trois faits, et on peut aller les vérifier de l'œil. Sur le
      vrai stock : 5 hautes, 10 entamées, 38 scellées.

      **ON NE PAIE QUE CE QUI EST À RISQUE.** *Utiliser* le placard est déjà
      récompensé, et ailleurs : un ingrédient de placard ne crée pas de ligne de
      courses, donc `article_marginal` ne monte pas. *Sauver* le placard est ce
      qui manquait. Une conserve tient trois ans et ne mérite aucun coup de
      pouce ; la payer ferait gagner les plats à longue liste d'épicerie.

      **UN SEUL BONUS PAR PLAT, ET C'EST LA MESURE QUI L'A DÉCIDÉ.** La première
      version cumulait par ingrédient. Comptés sur le corpus : l'oignon paraît
      dans **42 %** des 86 plats, l'ail dans **19 %**. Le cumul donnait donc +10
      à presque tout ce qui contient les deux, et le haut de la proposition
      répétait « sauve ce qui se perd : oignon, ail » huit fois de suite — un
      terme qui se déclenche partout ne départage rien, et récompenser la
      longueur d'une liste d'ingrédients est exactement ce que
      `article_marginal` a été écrit pour empêcher.

      **CE QUE LE MODÈLE NE SAIT PAS FAIRE, ET QUI EST ÉCRIT DANS LE CODE.** Un
      aromate n'est pas sauvé parce qu'un plat le cite : l'oignon sera mangé de
      toute façon. Distinguer un oignon pris sur un filet de 800 g de pommes de
      terre prises sur deux kilos demanderait des quantités que le relevé ne
      porte pas pour le frais (`par_unite: null`). D'où le partage assumé : le
      score NUDGE, et `aSauver()` DÉSIGNE — la liste « À manger en premier »
      nomme les pommes de terre et l'épeautre sans se laisser noyer par les
      aromates.

      **DEUX LISTES, DEUX GESTES.** « À déplacer » dit de ranger autrement ; « À
      manger en premier » dit de cuisiner. Le même oignon peut être dans les
      deux — il est mal rangé ET il court — et ce n'est pas une redite.

      **LA PARITÉ EST PARTIE AVEC.** `scripts/parite.mjs` et
      `reference/proto-semaine.js` sont supprimés, et l'étape retirée du CI. Ils
      prouvaient que le port disait la même chose que `apps/proto-shell` ; à
      partir du moment où le scoring tient compte du garde-manger, que le proto
      ignore, la parité ne pouvait plus qu'échouer — et un contrôle qui DOIT
      échouer n'en est plus un. Voir « Sortie » : la moitié `flagship` du
      démontage reste à faire.

- [x] **T23 — La seconde issue : conserver.** Le garde-manger se branche sur
      `conservation.yaml`, et l'anti-gaspi cesse de n'avoir qu'une réponse.

      **LE MODÈLE LE SAVAIT DÉJÀ, PERSONNE NE L'ÉCOUTAIT.** T22 ne connaissait
      qu'une sortie pour une denrée qui court : la cuisiner ce soir.
      `conservation.yaml` porte l'autre depuis le prototype, et l'énonce mieux
      que ce ticket ne le ferait : « l'aliment a une horloge, et le transformer
      remet l'horloge à zéro — mais seulement si on a le séchoir, et seulement si
      on a appris à s'en servir. » On ne mange pas six kilos de pommes de terre
      parce qu'ils germent.

      **`applique_a` DORMAIT DEPUIS SON ÉCRITURE** — déclaré dans
      `conservation.yaml`, lu par personne. Ce ticket en est le premier
      consommateur, et il a fallu le compléter : sans lui le modèle proposait de
      mettre de la farine « en bocal sous pression ». Pas dangereux, seulement
      absurde — mais un conseil absurde apprend à ignorer les conseils, y compris
      celui qui compte.

      **LE FRIGO N'EST PAS UNE CONSERVATION DE MATIÈRE PREMIÈRE.** Sa fenêtre est
      `household.fridge_window_days`, l'horloge des RESTES : un sachet de farine
      ne périme pas en quatre jours parce qu'on l'a mis au frais. D'où
      `applique_a: [plat]` sur cette méthode. Ranger un ingrédient au froid est
      un choix de RANGEMENT, que les zones portent déjà, pas une transformation.

      **LA SÉCURITÉ EST UN FILTRE, PAS UNE NOTE DE BAS DE PAGE.** `acidite` vaut
      `basse` par défaut, comme `defaut_acidite` de `conservation.yaml` — et ce
      défaut est un choix de sécurité : le bain-marie sur un aliment peu acide en
      bocal à température ambiante produit exactement le milieu anaérobie où
      prolifère C. botulinum. Aucune denrée du relevé n'est déclarée acide, donc
      le bain-marie n'est proposé sur aucune. Un test le verrouille.

      **`conserve_mal`, L'ÉCHAPPATOIRE ASSUMÉE.** Une pomme de terre crue
      congelée devient farineuse et noircit ; le modèle général ne peut pas le
      deviner. Une règle générale avec une exception écrite vaut mieux qu'une
      règle spéciale par denrée. C'est la seule du relevé — et elle fait de la
      pomme de terre la seule denrée qui n'a vraiment qu'une sortie.

      **ON NE PROPOSE QU'UN VERROU, ET SEULEMENT S'IL EST SPÉCIFIQUE.** Le
      sous-vide marche sur à peu près tout, donc il était le premier verrou des
      treize denrées : la même phrase treize fois de suite n'est plus une phrase.
      Ne reste que ce qui dit quelque chose de CETTE denrée — lacto-fermenter un
      oignon, sécher de l'ail. Et jamais présenté comme un achat : c'est un nœud
      de compétence, la règle de #29.

      Résultat sur le vrai stock : le congélateur, que le foyer possède, répond
      pour douze des treize denrées à risque. Les alliacées gagnent en plus un
      nœud à débloquer — lacto-fermentation, bocaux à joint caoutchouc.

- [x] **T24 — Le garde-manger entre dans la liste de courses.** `provenance()`
      lit enfin le relevé : l'app ne fait plus acheter ce qu'on a déjà.

      **UNE ERREUR DE T22, TROUVÉE EN VÉRIFIANT.** Le commentaire de
      `gardeManger.ts` justifiait le fait de ne rien payer aux conserves en
      disant qu'utiliser le placard était « déjà récompensé, parce qu'un
      ingrédient de placard ne crée pas de ligne de courses ». Vrai du sel et de
      l'huile — les vrais `rayons.placard`. FAUX des 45 ingrédients du
      garde-manger, rangés dans `rayons.épicerie` : `provenance()` les disait
      `courses`, ils produisaient une ligne d'achat, et un plat qui puisait dans
      le stock était donc PÉNALISÉ de 0,4 par `article_marginal` au lieu d'être
      neutre. La conclusion tenait, la raison était fausse.

      **`aVerifier` ÉTAIT DÉJÀ LE BON ENDROIT, ET JE L'AVAIS SOUS LES YEUX.** Le
      ticket précédent disait qu'il fallait un modèle de consommation avant de
      brancher `provenance()` — sinon quatre boîtes de maïs suppriment la ligne
      pour toujours, y compris le jour où il n'en reste aucune. Mais la liste
      « à vérifier » ne promet aucune quantité : son contrat est « va voir avant
      d'acheter », pas « tu en as assez ». Aucune consommation n'a besoin d'être
      suivie pour dire ça, et c'est exactement vrai.

      **DEUX PROVENANCES, PAS UNE.** `placard` est une APPARTENANCE — on a
      toujours du sel, la quantité ne se pose pas. `garde-manger` est un STOCK
      RELEVÉ qui s'épuise. Les fondre ferait passer le second pour le premier, et
      c'est le genre de raccourci qui fait rentrer du magasin sans le maïs.
      L'écran des courses les affiche donc en deux blocs distincts.

      **UNE PROVENANCE OUBLIÉE DANS UN TOTAL.** `plan.py` énumère l'ordre
      d'affichage à la main ; `garde-manger` y manquait, donc onze lignes sur
      quarante-et-une ne se comptaient nulle part et le détail ne totalisait plus.

      Mesure sur le cas qui a motivé le ticket : `chili-sin-carne` passe de six à
      quatre lignes de courses — le maïs et l'oignon quittent le panier pour
      « vous en avez, vérifiez la quantité ».

### Trouvé en portant, à décider

- [ ] **Un aromate n'est pas sauvé parce qu'un plat le cite.** La limite connue
      de T22, à lever le jour où le frais sera quantifié. Il faudrait comparer ce
      qu'on A à ce qu'un plat PREND — un oignon sur un filet, contre 800 g de
      pommes de terre sur deux kilos. `garde-manger.yaml` porte déjà
      `par_unite`, mais il est `null` sur tout le frais : personne ne pèse un
      filet d'oignons en le rangeant. Peut-être la bonne réponse est-elle une
      bande plutôt qu'un poids — « un filet », « une main » —, comme `qty_band`
      compte des repas plutôt que des grammes.

### Le stock qui descend ([Workspace#42](https://github.com/chapellu/Workspace/issues/42))

Le contrat de décrément et de réconciliation, grillé les 30 et 31 août 2026. Il
part de quatre constats faits dans ce dépôt, et chacun est un trou :

1. **Aucun événement « cuisiné » n'existe.** `Aujourdhui.tsx:182` — « Fait ✓ »
   est un booléen dans `reglages`. Ni date, ni plat, ni parts, ni historique.
2. **Le retrait au dépôt n'est jamais engagé.** `depot.prelever()` est appelé
   *dans* `calculer()` (`calcul.ts:218`) : une projection recalculée à chaque
   rendu. Le bocal n'est jamais retiré de la base.
3. **Rentrer une course ne crée aucun lot.** `courses.ts:35` bascule
   `rentre: true` et s'arrête, alors que le commentaire du fichier promet que
   « c'est seulement là que le stock change ». `ajouterLot()` n'est appelé de
   nulle part dans ce flux.
4. **`corrigerLot` est mort.** Appelé nulle part hors tests. `Stock.tsx` sait
   ajouter et retirer un lot, pas en corriger un ; le garde-manger n'a aucune
   édition dans l'app.

Et le chiffre qui donne sa forme à tout le reste : le garde-manger porte **45
ids distincts sur 53 lots, dont 31 non chiffrés** ; les recettes nomment **175
ids décrémentables** une fois retirées les 18 lignes `seasoning` et les lignes
`base` ; **l'intersection fait 17**, et ce sont exactement les féculents, les
légumineuses et les fonds de placard. Répartition des 175 par rayon : **61
épicerie, 57 primeur, 23 hors rayon**, 17 crèmerie, 9 boucherie, 5 frais, 3
poissonnerie. Un faible recouvrement n'est pas une panne du modèle : le primeur
ne s'estime jamais et le frais court ne se parie pas sans avoir vu, donc les
classes comptées **sont** l'épicerie.

- [x] **T25 — Le journal d'événements, et le niveau dérivé.** Trois sortes
      d'événements persistés — cuisiné, observation, entrée — et **plus aucun
      niveau stocké** : le garde-manger et le dépôt se rejouent depuis le
      journal.

      C'est la discipline que `db/schema.ts` s'est déjà écrite, appliquée là où
      elle ne l'était pas : cuisiner est une décision d'un doigt, le niveau est
      un calcul. Et c'est la réponse à l'objection de `garde-manger.yaml` — « un
      chiffre qu'on croirait tenu à jour alors que rien ne le tient » — non pas
      en rendant le chiffre plus juste, mais en le **datant**. Trois choses
      tombent gratuitement : contredire l'estimation devient un événement
      ordinaire, annuler un « fait » touché par erreur devient possible, et « je
      n'ai rien vu depuis » devient calculable.

- [x] **T26 — L'événement cuisiné : trois effets, deux dates, une couture.**
      Il ne se déclenche que **sur un créneau posé** et porte deux dates plus
      les parts figées.

      Le jour cuisiné vient gratuitement de `DecisionCreneau.jour` — aucune
      saisie. Le jour de saisie est le seul qui puisse dire « je n'ai rien vu
      depuis ». Les parts se figent parce que `parts: null` veut dire « les
      parts du foyer, quelles qu'elles soient au moment du calcul », et qu'un
      foyer qui grandit ne doit pas changer rétroactivement ce qui a été mangé.

      Il engage **les trois effets** : retrait au garde-manger, retrait au
      dépôt, et **création des lots que le plat `emit`**. Le troisième ferme la
      boucle que la carte cite mot pour mot — « si je déstocke la dernière
      bolognaise alors il faut encourager d'en refaire pour restocker » —
      impossible tant que cuisiner une bolognaise n'en produit pas.

      **LA CONSÉQUENCE À CONSTRUIRE : l'événement est la couture entre le fait
      et la projection.** Avant lui le dépôt est constaté, après lui il est
      projeté. `calculer()` doit donc **cesser de projeter les créneaux
      passés**, sinon la sauce est comptée deux fois — une fois parce qu'on l'a
      faite, une fois parce que la semaine prévoit de la faire.

      Cuisiner hors plan **ne se journalise pas** : c'est le plus souvent du
      hors-catalogue, donc sans id, sans rien à décrémenter ni à produire. Le
      trou que ça laisse — un plat du catalogue cuisiné sans créneau, dont les
      bocaux n'atteignent jamais le dépôt — se referme par le relevé de T32, pas
      en élargissant l'événement.

- [x] **T27 — Rentrer crée un lot, et ce lot porte son poids.**
      `courses.rentrer()` appelle enfin `ajouterLot()`.

      **Le poids appartient au lot, pas à l'ingrédient**, et le relevé le
      prouve : `thon-boite` existe en 140 g **et** 160 g, `petits-pois-carottes`
      en 465 g **et** 530 g. Donc : le lot porte le poids que son canal lui a
      donné (une liste de courses les porte déjà, ça ne coûte rien) ; le défaut
      par ingrédient est **dérivé** — le dernier poids vu pour cet id, jamais
      écrit à la main, donc **aucun des 61 ids d'épicerie à remplir** ; sans
      poids, pas de chiffre, et T28 s'applique.

      Apparier « Panzani Torsades 500 g » à l'id `pates` n'appartient pas à ce
      ticket : c'est le même problème *propose-puis-valide* que les `apports`, et
      il est traité par [Workspace#44](https://github.com/chapellu/Workspace/issues/44).

- [x] **T28 — Deux modes de décrément, choisis par le lot.** Un lot chiffré perd
      des grammes ; **un lot non chiffré avance son `etat`** (`sec` → `entame`).
      Aucun poids inventé.

      Ce n'est pas un pis-aller déguisé : `etat: entame` porte déjà l'information
      utile dans les mots du modèle — « la barrière est rompue, l'horloge
      tourne » — et `garde_manger.py:76` la lit **déjà** pour faire monter
      `urgence` à `moyenne`. Cuisiner des pâtes rend donc le paquet plus
      pressant, ce qui remonte au score par `placardDuPlat`, sans un gramme
      inventé.

      Ordre de service, tranché par le fichier lui-même (« LE BOCAL EST UN
      DISTRIBUTEUR, pas une réserve ») : **l'entamé avant le scellé**, donc le
      distributeur avant la réserve. `farine` et `concentre-tomate` portent déjà
      les deux.

      **Jamais sous zéro, jamais un lot qu'on n'a pas constaté.** Une ligne qui
      ne trouve rien est un **no-op DIT**, compté et montré : la carte du plat
      annonce « je suis 3 des 11 ingrédients ». C'est ce qui empêche de croire le
      placard au-delà des 17 ids qu'il couvre, et ce qui rend visible que le
      relever davantage sert à quelque chose.

      Le mode non chiffré est **permanent, pas transitoire** : trois des quatre
      canaux — marché, casier Côté Champs, panier vert — livrent du non choisi et
      non pesé, et le vrac (« le bocal EST le stock ») ne le sera jamais.

- [x] **T29 — L'unité scellée part en entier ; son reste devient un lot court.**
      Ouvrir une `conserve` ou un `bocal` scellé consomme **l'unité d'achat** —
      4 boîtes de maïs deviennent 3.

      C'est le comportement réel : on vide la boîte pour ne pas garder 85 g
      impossibles à passer. Mais **au-delà d'environ ⅓ de l'unité, le reste
      devient un lot neuf** en frais court, donc `urgence: haute`, donc le score
      va chercher un plat qui le mange. 85 g de maïs, non ; 600 g de crème sur
      800, oui.

      Le seuil est une **fraction, pas un plancher absolu** : 100 g de crème et
      100 g de concentré de tomate ne sont pas la même quantité de cuisine. Et il
      **se tranche tout seul** — #34 interdit toute confirmation par repas, « ce
      serait de la comptabilité déguisée ».

- [x] **T30 — La classe dérivée, et trois états de confiance.** Les cinq classes
      de #34 n'existent dans aucun fichier. Elles se **dérivent**, avec une
      surcharge — la discipline que `garde_manger.py` a déjà employée pour
      `urgence`, et pour la même raison : ce qu'un relevé sait vraiment, c'est le
      conditionnement et l'endroit, et les deux se vérifient de l'œil.

      | Classe | Dérivation |
      |---|---|
      | fond de placard | `rayons.placard`, déjà listé |
      | congélateur | `espace: congelo` |
      | fruits & légumes | `rayon: primeur` |
      | frais court | `etat: frais` hors primeur, + crèmerie / boucherie / poissonnerie, + les restes de T29 |
      | épicerie comptable | tout le reste en placard (`conserve` / `sec` / `bocal`) |
      | **non suivi** | **aucun rayon — 23 des 175 ids** |

      Les 23 sans rayon **ne décrémentent rien, et l'app le dit**. Leur inventer
      une classe serait se tromper là où ça coûte le plus, puisque la classe
      commande la précision ; ils remontent d'eux-mêmes dans le « je suis 3 des
      11 » de T28.

      **La confiance est trois états dérivés** — `sûr` / `probable` / `inconnu` —
      avec le chiffre et la date toujours lisibles dessous. Pas un score
      numérique : ce serait le chiffre qu'on croirait parce qu'il a été calculé.

      **L'asymétrie qui la commande : une observation pose l'estimation et
      restaure la confiance ; un décrément déplace l'estimation et la dépense.**
      Cuisiner n'est **pas** une observation — ça éloigne le chiffre de la
      dernière chose vue de ses yeux. La vitesse de dépense est celle des
      tolérances par classe de #34, inchangées.

- [x] **T31 — La dérive, apprise, qui élargit le doute sans bouger le chiffre.**
      Le « forfait hebdomadaire calibré sur l'historique de commande » de #34 ne
      survit pas tel quel : aucun historique de commande n'existe ici, et
      Workspace#41 a supprimé la semaine à quoi il s'accrochait.

      Il devient un **terme de dérive dérivé du journal** : entre deux
      observations d'une même denrée, ce que les décréments connus n'expliquent
      pas. **Démarrage à froid à zéro**, donc le premier jour se comporte comme
      s'il n'y avait pas de dérive ; le terme n'existe qu'à partir de la seconde
      observation. Rien n'est jamais saisi.

      Comme cuisiner hors plan ne se journalise pas (T26), la dérive absorbe
      **tout ce que le journal ne voit pas**, cuisine hors catalogue comprise.
      D'où le nom : un *forfait* laisse croire à une habitude stable, et ça n'en
      est pas une.

      **Et elle ne doit pas bouger le chiffre.** Un niveau qui descend sans que
      rien de constaté ait été mangé est de la consommation inventée. La dérive
      fait **tomber la confiance plus vite** : le taux de dégradation de T30
      cesse d'être une constante par classe et devient **appris par ingrédient**.
      Les denrées qui dérivent atteignent `inconnu` plus tôt, donc l'app demande
      plus tôt, donc T33 les fait remonter. La cuisine hors catalogue produit une
      **question au bon moment**, jamais un faux chiffre.

- [x] **T32 — Le relevé par zone — garde-manger ET dépôt.** Trois gestes, tous
      des observations au sens de T30 : la **réponse** à une question (un
      ingrédient), la **correction** spontanée (un ingrédient), le **relevé**
      (une zone entière).

      **Les corrections portent sur un ingrédient, jamais sur un lot.** C'est ce
      qu'un œil voit en ouvrant un placard : on compte des boîtes de maïs, pas
      *le lot n°17*. Par lot, il faudrait connaître une structure que l'app a
      inventée — et qui cache déjà, pour `farine` et `concentre-tomate`, une
      réserve pesée derrière un distributeur non pesé. La réconciliation suit
      l'ordre de service de T28 : l'entamé absorbe l'écart avant le scellé.

      **Un relevé est exhaustif sur sa zone** : ce qui n'y est pas n'y est plus —
      zéro, pas silence. C'est le seul geste capable de dire « il n'y en a plus »
      sans énumérer les absents ; l'alternative laisse pourrir les fantômes,
      c'est-à-dire exactement la façon dont le relevé du 26/08 vieillit. **La
      zone est la clôture** — le garde-manger en porte déjà six — donc aucun
      bouton « terminé ». Un relevé restaure la confiance sur **toute la zone**,
      pas seulement sur les lignes touchées : un quart d'heure achète des
      semaines de silence.

      **Le dépôt reçoit le même geste** — « clairement tout le stockage est
      vérifiable, frigo, congélateur, placard… ». C'est ce qui referme le trou de
      T26 : un plat du catalogue cuisiné hors plan met des bocaux au congélo dont
      l'app n'entend jamais parler, et aucun relevé de placard ne les rattraperait
      puisqu'ils vivent au dépôt. Un congélateur est **plus** facile à relever
      qu'un placard : petit, compté en repas, ouvert tous les jours. Ça donne
      aussi enfin un appelant à `corrigerLot`.

- [x] **T33 — Le déclencheur : à la proposition, toujours si l'ingrédient est
      central.** Évalué **au moment où l'app propose**, avant qu'un doigt pose
      quoi que ce soit.

      C'est la seule position où la réponse a encore un effet : découvrir en
      cuisinant qu'il n'y a plus de lentilles ne change aucune décision, ça
      constate un échec. Posée à la proposition, elle **retire ou substitue** le
      plat avant qu'il soit proposé. Corollaire : une question ne porte jamais sur
      ce qu'on vient de cuisiner.

      **La centralité vient du rayon**, avec une surcharge `central: true` par
      ligne. Boucherie / poissonnerie / crèmerie et les féculents d'épicerie sont
      centraux ; le primeur et le reste sont secondaires. On ne fait pas une
      bolognaise sans viande, on la fait très bien sans persil. La dériver des
      `apports` serait plus juste en principe mais réclame une table
      `viande-rouge → boeuf-hache` qui est du jugement, donc de la saisie
      déguisée. La surcharge ne coûte rien là où elle compte :
      [Workspace#47](https://github.com/chapellu/Workspace/issues/47) dicte déjà
      les 15 plats du répertoire, elle s'y pose au passage.

      **Central + confiance basse → on demande, toujours. Secondaire → on parie,
      en silence.**

      **CECI RÉVISE LE PLAFOND DE ~5 DE #34, DÉLIBÉRÉMENT.** Ce plafond défendait
      contre un *rituel qui balayait la semaine entière*. Workspace#41 a supprimé
      le rituel ; l'utilisateur supprime le plafond (31/08/2026) : « Si
      l'ingrédient est central pose la question. […] Les questions ne sont pas
      gênantes dans l'absolu car elles demandent juste de savoir s'il faut acheter
      ou si le stock est suffisant. »

      **Le gouvernail n'est plus un compteur, c'est la qualité des
      propositions.** Une question n'irrite que si elle porte sur ce qu'on
      n'aurait pas dû proposer. Et la boucle est auto-limitante, ce qui en fait
      une **promesse réfutable** : chaque réponse est une observation, qui
      restaure la confiance, qui supprime les questions suivantes — donc le volume
      doit décroître à l'usage, et s'il ne décroît pas, ce design est faux.

      **Forme de la question : trois états** — « des lentilles : oui / il en reste
      peu / non » —, le vocabulaire de signalement déjà retenu par #34, avec une
      quantité libre optionnelle pour qui veut être précis. Une quantité par
      défaut obligerait à peser pour répondre, donc on ne répondrait pas, donc
      l'app cesserait de demander. `il en reste peu` est l'état qui gagne sa
      place : il n'interdit pas le dahl, il interdit d'y **compter dessus deux
      fois dans la même passe**.

      **Ordre, quand plusieurs se disputent la place : celle qui débloque le plus
      de propositions** — l'ingrédient présent dans le plus de plats candidats.
      Pas « la plus incertaine d'abord », qui trie sur l'ignorance et non sur
      l'utilité : la denrée la plus incertaine peut n'être réclamée par aucun plat
      proposé.

      **Le démarrage à froid est protégé par le crescendo**, pas par un plafond :
      la semaine 1 pose trois dîners, donc trois plats de central à interroger. La
      première passe **est** le relevé, par un autre chemin.

      **Au-delà du budget, on parie en le disant.** Retirer des plats ferait
      rétrécir les propositions à mesure que la confiance vieillit — la pire façon
      d'échouer pour un outil dont le travail est que le dîner ait lieu.
      Substituer en silence produit un plat qu'on ne peut pas contredire. Parier
      à voix haute garde la règle de #34 tout en respectant celle de la carte :
      l'estimation doit être visible et contredisable. Un pari raté tombe sur le
      plan B, à parité d'effort avec des nouilles — #30 a déjà payé ce filet.

      **Fait.** `src/model/questions.ts`, `src/ecrans/questions.vue.ts`, la
      question devant la main dans `Poser.tsx`, et `rayons.centraux` au
      catalogue. Ce que le portage a appris, en trois points :

      **La centralité est de la DONNÉE, et elle a deux formes.** `centraux
      .rayons` porte la règle — boucherie, poissonnerie, crèmerie sont centraux
      en entier, et le dire par rayon reste vrai quand un id s'y ajoute.
      `centraux.ids` porte l'exception : l'épicerie mélange le riz et le
      vinaigre balsamique, donc ses 24 féculents se nomment un par un. La
      surcharge `central: true` par ligne existe, est exportée, et **aucune
      recette ne l'emploie encore** — elle attend le répertoire de
      [Workspace#47](https://github.com/chapellu/Workspace/issues/47), comme
      prévu. `verifier.py` refuse un rayon ou un id inconnu : une faute de
      frappe y serait silencieuse et l'app se mettrait simplement à parier.

      **`non` et `peu` sont UN SEUL mécanisme, pas deux.** Une réponse laisse un
      budget de tirage sur la passe — `oui` infini, `peu` un, `non` zéro — et un
      plat sort dès qu'un de ses centraux a épuisé le sien. Ça rend « il n'en
      reste pas » et « il n'en reste plus beaucoup » exactement aussi chers à
      écrire, et le retrait reste **de portée passe, jamais un bannissement** :
      la passe suivante repropose si le placard a bougé. Faute d'objet passe
      avant T49, « la même passe » est **le jour** — les réponses saisies
      aujourd'hui gouvernent les propositions d'aujourd'hui.

      **Le trou trouvé À LA MESURE, et il valait le ticket.** La promesse
      réfutable de T33 — « le volume de questions doit décroître à l'usage » — a
      été mesurée sur le corpus réel avant d'être crue, et elle était **fausse** :
      passe 1 seize questions, passe 2 les seize mêmes. `rejouer` ne projetait
      que les ingrédients PORTANT DES LOTS, donc toute observation sur un
      ingrédient qui n'en a pas — c'est-à-dire toute la viande et tout le
      poisson, qui ne sont dans aucun relevé de placard — tombait par la trappe.
      D'où `Rejeu.vus`, la seconde carte : `parIngredient` dit ce qui EST LÀ
      (promesse épinglée par les tests du relevé exhaustif), `vus` dit **de quoi
      on a des nouvelles**, absences constatées comprises. Et son corollaire :
      une cuisson dépense désormais la confiance même quand elle ne trouve aucun
      lot à retirer — il n'y a pas d'estimation à déplacer, mais il y a une
      croyance, et elle vient d'être mangée. Sans elle, une réponse valait pour
      toujours. Mesuré après correction : **16 → 0 → 6**, et c'est un test.

      Reste vrai et non résolu : **le démarrage à froid coûte seize questions
      pour trois dîners.** Le backlog l'annonçait (« la première passe EST le
      relevé, par un autre chemin ») et l'usage tranchera si c'est tenable ;
      c'est le seul chiffre de ce ticket qu'aucune mesure ne peut valider à la
      place de l'utilisateur.

### Trouvé en grillant #42, à faire

- [ ] **Le pari ne mène qu'à L'INVENTAIRE, pas à sa propre question.** La ligne
      « je compte sur : carottes — à vérifier » est visible et datée, donc
      contredisable au sens de #34 ; mais la contredire demande d'ouvrir
      L'inventaire et d'y retrouver la ligne. Le geste juste serait d'ouvrir la
      question à trois états sur place, ce qui est le même composant que celui
      que T33 vient d'écrire. Petit, et laissé de côté pour ne pas mélanger deux
      surfaces dans un ticket qui en installait déjà une.

- [ ] **Compléter `rayons.yaml` pour les 23 ids sans rayon.** Le vocabulaire des
      recettes a poussé plus vite que la table des rayons. Tant qu'ils n'en ont
      pas, T30 les classe `non suivi` et ils ne décrémentent rien — ce qui est le
      bon défaut, mais pas une fin. C'est de la saisie, pas une décision.

### Ce que T25–T32 laissent derrière eux

Ils sont cochés, et ces trois manques sont réels — les écrire ici vaut mieux que
de les laisser croire faits.

- [ ] **La carte d'un plat ne dit pas encore « je suis 3 des 11 ingrédients ».**
      Le modèle le SAIT — `retirer()` rend `effet: "aucun"` sur chaque ligne
      qu'il ne suit pas, et `Rejeu.retraits` les porte toutes — mais rien ne
      l'affiche. C'est le no-op DIT de T28, et c'est précisément ce qui doit
      rendre visible que relever davantage sert à quelque chose. Sans l'écran,
      le placard reste cru au-delà de ce qu'il couvre.
- [ ] **Le relevé du dépôt n'a pas d'écran.** `releverDepot()` existe et est
      testé ; l'inventaire n'expose que le relevé des zones du garde-manger.
      C'est pourtant le geste qui referme le trou de T26 — un plat du catalogue
      cuisiné hors plan met des bocaux au congélo dont l'app n'entend jamais
      parler.
- [ ] **`corrigerLot` est toujours sans appelant.** T32 devait lui en donner un ;
      le relevé du dépôt supprime des lots (`bulkDelete`) au lieu d'en corriger
      la quantité. Corriger « il reste 300 g et non 700 » demande un écran qui
      n'existe pas encore, et c'est le même que celui du point précédent.
- [ ] **La dérive ne se voit nulle part.** Elle est apprise, testée, et elle fait
      tomber la confiance plus vite — mais aucun écran ne dit « cette denrée
      part plus vite que ce que je vois ». **T33 lui a donné sa première
      sortie** : elle fait arriver les questions plus tôt, et la question dit
      « pas vu depuis le 26/08 ». Elle reste néanmoins invisible EN TANT QUE
      dérive — l'écran montre la conséquence, jamais la cause.

## Les niveaux de réserve — [Workspace#43](https://github.com/chapellu/Workspace/issues/43)

Le contrat du plancher, grillé en français les 31/08 et 01/09/2026, seize
décisions. T25–T32 ont construit le stock qui descend, ce qui est le socle dont
tout ce qui suit dépend.

**Les deux moitiés sont posées.** T34–T38 ont fait le congélateur — des portions,
rechargées en cuisinant, qui poussent un plat. T39–T41 et T46 ont fait le
garde-manger — des unités d'achat, rechargées en achetant, qui poussent une ligne
de courses. C'est T41 qui les tient séparées, et il ne reste du bloc que ce qui
module un plancher déjà posé : la saison (T42), le mois de fermeture (T43), le
retrait d'un plancher démenti (T44) et le niveau de réappro (T45).

**LE MOT EST `plancher`, ET CE N'EST PAS UN DÉTAIL.** « Réserve » est déjà pris
dans ce foyer : `docs/cuisine/stock.md` appelle ainsi le PAQUET derrière le
bocal distributeur — un objet physique, pas une cible. La cible s'appelle donc
`plancher`, mot que `equilibre.yaml` emploie déjà dans exactement ce sens.

- [x] **T34 — Le plancher se pose sur ce qu'un plat PRODUIT.** Jamais sur la
      recette : `pain-rassis` est émis par 5 recettes, `reste-roti` par 2, et une
      recette en émet souvent deux ou trois. Un plancher sur la recette voudrait
      dire qu'un poulet rôti au citron ne recharge pas le même `poulet-cuit`
      qu'un poulet rôti nature. Le plat producteur est dérivé, et quand plusieurs
      rechargent un type, ils partagent le bonus.

- [x] **T35 — Deux populations, deux plafonds.** Un pot-au-feu met trois choses
      en stock d'un coup : `bouillon-pot-au-feu` (`base` — un ingrédient, il ne
      fait pas un dîner, il en accélère un), `viande-pot-au-feu` (`reste-plat` —
      un dîner), `legumes-pot-au-feu` (`congelo: false`, il reste au frigo). Donc
      « un pot-au-feu d'avance » n'est pas une phrase que le modèle peut tenir.
      Le corpus porte **13 `kind: base`** — exactement les 13 types que quoi que
      ce soit `accepts` — contre **58 `reste-plat`**. Plafonds séparés, parce que
      le congélateur fait 18 places et que si les bocaux de bouillon mangent les
      tiroirs, il n'y a plus de soir qu'on sauve.

- [x] **T36 — Plancher par type, ET plancher de secours mutualisé.**
      L'utilisateur : « si je déstocke la dernière bolognaise il faut encourager
      d'en refaire ». Mais le pur par-type ne tient pas l'arithmétique — 68 types
      × 1 = 68 portions pour 18 places. Donc les deux, à deux métiers : un
      plancher par type qui dit *reconstitue celui-là*, et un plancher de secours
      qui garde `congelateur.plancher: 4` **en lui ajoutant la diversité** :
      ≥ 4 portions réparties sur **≥ 3 types distincts**. L'objection tuait le
      compteur SANS diversité, pas le compteur. Le plancher de secours n'est pas
      saisonnier — un soir s'effondre aussi en juillet.

- [x] **T37 — Propose-puis-valide, à la deuxième cuisson.** Sur 68 types, un
      réglage à la main ne sera jamais fait, et `equilibre.yaml` dit de son
      propre 4 : « valeur posée à vue, à régler à l'usage ». Aucun type n'a de
      plancher tant qu'il n'a pas été cuisiné **deux fois** — le journal de T25
      le sait — et à la seconde l'app propose `plancher: 1`, le dit, et attend.
      **Démarrage à froid : zéro plancher**, donc aucun bonus inventé en
      semaine 1.

- [x] **T38 — Le plafond éteint le bonus ; être au-dessus ne coûte rien.**
      Congélateur plein → le bonus de reconstitution ne paie plus rien quels que
      soient les déficits par type, et l'app nomme le type sur-représenté
      (« 7 portions de ratatouille sur 18 »). Au-dessus de son plancher, **aucun
      malus** : un plancher est un seuil, pas une bande.

- [x] **T39 — Le plancher du garde-manger porte sur l'ingrédient.** Cohérent avec
      T32 (les corrections sont par ingrédient, jamais par lot) et avec ce qu'un
      œil compte en ouvrant un placard. `model/plancherGardeManger.ts`, à côté de
      `plancher.ts` et **pas dedans** : même mot, autre objet — celui-ci compte
      des **unités d'achat** et se recharge en achetant, l'autre compte des
      portions et se recharge en cuisinant. L'unité est celle du relevé
      (`EtatIngredient.unites`) : `pates` porte quatre lots au placard et **un**
      plancher. Se pose à la main sur « L'inventaire ».

- [x] **T40 — `usage: apero`, et c'est la preuve du mécanisme.** L'apéro n'existe
      nulle part aujourd'hui : ni dans `rayons.ordre` (`primeur, boucherie,
      poissonnerie, crèmerie, frais, épicerie`), ni comme nature. Ce n'est pas un
      rayon — les fruits secs s'achètent en épicerie, le rayon dit *où on
      l'achète* — ni un plat : `creneaux.yaml` fait 21 créneaux et rien d'autre.
      C'est un **usage posé sur des denrées** — `fruits-secs-melange`,
      `graines-courge`, `tomates-sechees`, `terrine-campagne`, `guacamole`,
      `pignons-pin` sont déjà là. Jamais distribué comme carte, ne marque aucun
      score, **ne produit que des lignes de courses**. S'il marche, c'est que le
      plancher est bien indépendant du scoring.
      **La preuve est plus forte que prévu, et elle est mesurée :** ces six
      denrées sont citées par **zéro** des 86 recettes. Aucune ne peut donc
      gagner un point par accident — si elles paraissent à l'écran, c'est que le
      plancher a marché seul. Et elles ne sont pas un cas isolé : **28 des 45
      ingrédients du garde-manger** ne sont cités par aucune recette. Plus de la
      moitié du placard est invisible au scoring, et l'apéro n'est que le cas
      nommé de ce trou-là.

- [x] **T41 — Aucun arbitrage cuisiner/acheter : l'objet dicte le canal.** Un
      type du dépôt ne se recharge que par la cuisine (→ bonus de score) ; une
      denrée du garde-manger que par l'achat (→ ligne de courses). La bolognaise
      n'a l'air ambiguë que parce que les deux existent, et le catalogue les
      distingue **déjà** : `sauce-bolognaise` (base cuisinée, congélo) et
      `sauce-bolognaise-bocal` (bocal acheté, 300 g, garde-manger) sont deux ids.
      **« Ce qui est sous son plancher » EST la liste Carrefour.**
      Fondu **dans les rayons**, pas en section à part : un rayon se traverse une
      fois. Deux détails que le ticket ne pouvait pas prévoir — un ingrédient que
      la semaine réclame **déjà** n'ouvre pas une seconde ligne (il annote la
      sienne, sinon on achèterait deux fois), et l'unité `unité` a dû naître pour
      la clé de course : aucune des **744** lignes d'ingrédients du corpus ne
      l'emploie, donc aucun état coché/rentré ne peut se marcher dessus.
      `sousLeurPlancher` ne reçoit ni plats ni poids : l'absence de score s'y lit
      **dans la signature**, et un test épingle les clés de la ligne pour que ça
      le reste.

- [ ] **T42 — La saison se pose sur le plancher, pas sur le plat.** « L'hiver de
      la soupe, l'été de la glace ». Or `saison` est un champ de PROVENANCE : il
      est niché sous `source:` à côté de `page:` et `encoding:` — c'est le
      chapitre du livre de Chioca —, il est **absent de `_repertoire.yaml`**
      (aucun des 15 plats du foyer n'en porte), présent sur 64 des 72 fichiers,
      et **lu nulle part**. Le promouvoir coûterait une saisie sur 86 recettes ;
      poser une **fenêtre de validité sur le plancher** en coûte une dizaine.
      Hors fenêtre, un plancher ne vaut rien : ni bonus, ni ligne de courses.
      ⚠ Le plancher soupe est le plus fragile : 8 soupes et veloutés au corpus,
      mais 9 plats hiver et 10 automne contre 26 été.
      [Workspace#48](https://github.com/chapellu/Workspace/issues/48) en est donc
      un vrai préalable.

- [ ] **T43 — Le mois de fermeture inverse le plancher.** Fin septembre le
      plancher glace s'éteint et il reste des portions qui ne valent plus rien et
      occupent des tiroirs dont le plancher soupe a besoin. Dans le **dernier
      mois** de sa fenêtre, un plancher cesse de payer la reconstitution et paie
      l'écoulement, majoré, en disant pourquoi — « la saison des glaces se
      termine, il en reste 3 ». Pas de suppression, pas d'alerte : un plat qui
      remonte dans la main au bon moment.

- [ ] **T44 — Un plancher que les faits contredisent se retire.** Symétrique de
      T37 : sous son seuil depuis longtemps, rien ne le recharge, le plat a été
      proposé et écarté plusieurs fois → l'app propose de le supprimer, même
      geste que sa création en sens inverse. **Un plancher est une hypothèse sur
      des habitudes.**

- [ ] **T45 — Deux nombres : le plancher, et le niveau de réappro.** Un plancher
      dit *que* tu es en dessous, pas *combien* mettre dans le caddie — et
      Carrefour est rare et gros : « on ne fonctionne pas en flux tendu à faire
      les courses tous les jours ». Plancher maïs à 2, il en reste 1 : racheter 1
      te remet en dessous à la première boîte ouverte. Il faut donc un **niveau
      de réappro** au-dessus du plancher. Il se **propose tout seul** — ce qui se
      consomme entre deux grosses courses, que le journal de T25 sait mesurer —
      donc toujours un seul chiffre à valider. **Pas de symétrique au dépôt** :
      une soirée de cuisine produit ce qu'elle produit (`portions_eq`).

- [x] **T46 — Un plancher n'existe que sur ce que l'app sait compter.** Épicerie
      comptable, fond de placard, congélateur. **Interdit** sur primeur, frais
      court et les 23 ids sans rayon : T30 dit que les fruits & légumes ne
      s'estiment pas du tout et que le frais court ne se parie jamais sans
      l'avoir vu, donc « toujours 3 oignons » serait une cible que l'app est
      structurellement incapable d'évaluer — et le premier endroit où elle
      réclamerait des courses à tort. **Position de départ, pas frontière
      acquise** : l'utilisateur a dit « ok pour le moment on verra à l'usage ».
      *Pris en avance de T42–T45, parce que T39 ne peut pas exister sans lui :
      sans barrière, le premier plancher posable est l'oignon.* La barrière est
      la **classe** de T30, jamais une liste d'ids — elle suit donc le corpus au
      lieu de vieillir à côté. **Ce que la mesure a corrigé :** sur le relevé du
      26/08 elle ne mord **que sur le primeur**. 45 ingrédients distincts, dont
      40 `epicerie`, 1 `fond-de-placard` (`farine`) et 4 `fruits-legumes` — ail,
      échalote, oignon, pomme de terre. **Zéro `frais-court`, zéro `non-suivi`** :
      les 23 ids sans rayon sont des ids de *recettes*, et aucun n'est dans un
      placard. Elle attrape donc précisément, et seulement, les quatre denrées que
      la prose du ticket nommait. Ce qui est écarté est **nommé à l'écran avec sa
      raison** : un bouton absent sans un mot ressemble à une panne.

- [x] **T47 — UNE SEULE ÉCHELLE : la vie qui reste.** C'est la correction de
      l'utilisateur, et elle unifie trois mécaniques en une. `ecoule_frigo: 5` et
      `ecoule_congelo: 3` classent par **endroit**, et l'endroit n'est qu'un
      proxy grossier de l'urgence : « si j'ai une bolognaise un peu vieille au
      congélateur c'est plus urgent qu'un truc frais au frigo ». Les deux
      constantes sont **supprimées comme paire** et remplacées par un seul poids
      `ecoule`, modulé par la **fraction de vie consommée** du lot. Reconstituer
      devient une valeur **constante**, écouler une valeur **qui monte avec le
      temps** : tôt dans la vie d'un lot reconstituer gagne, tard écouler gagne,
      et l'arbitrage cesse d'être une règle. `article_marginal: -0.4` fait déjà
      payer un plat de reconstitution pour chaque article qu'il ajoute au panier,
      donc reconstituer un bouillon (qui n'exige rien) bat naturellement
      reconstituer une bolognaise (qui exige de la viande).

      **Fait le 09/09/2026.** `src/model/ecoulement.ts` (le barème unique),
      `LigneChaine.fraction` dans `calcul.ts`, `bonusPlacard` réduit à
      `placardDuPlat` (la collecte, sans notation), et `scoring.ts` qui verse les
      deux stocks dans **une seule somme plafonnée**. Plus `npm run ecoulement`,
      étendu au dépôt et à la rampe.

      **L'EXEMPLE DU TICKET EST FAUX, ET DE DEUX FAÇONS.** Le grief — « ça classe
      par endroit » — est juste ; l'illustration ne l'est pas.

      - **La paire ne faisait pas ce que le catalogue annonçait.** Lue dans
        `equilibre.yaml` elle se lit « 5 au frigo, 3 au congélo », donc le frigo
        gagne. Lue dans `semaine_model._score`, les deux tests sont
        **indépendants** : `ecoule_frigo` tombe sur n'importe quel lot
        préexistant et `ecoule_congelo` **s'ajoute** quand ce lot est au
        congélateur. Le congélo valait donc **8 contre 5** — l'inverse de ce que
        le fichier annonçait depuis le prototype. Le foyer avait déjà ce qu'il
        demandait, et personne ne pouvait le savoir en lisant le catalogue.
      - **Ce que la paire ne savait vraiment pas faire est dans l'adjectif, pas
        dans le lieu :** « une bolognaise un peu **vieille** ». Un bocal congelé
        hier touchait les mêmes 8 points qu'un bocal de quatre mois, et un reste
        du frigo à son dernier jour les mêmes 5 qu'un reste de la veille. Le
        défaut n'est pas que l'endroit soit mal classé, c'est que **l'âge
        n'entrait nulle part** — et c'est exactement ce que la fraction répare.

      **LE PLAFOND EST PARTAGÉ, ET C'EST LA VRAIE DIFFICULTÉ DU TICKET.** Laisser
      le placard plafonner de son côté et le dépôt du sien aurait fait **six**
      articles là où T59 en promet trois, sans qu'aucune ligne ne change de sens
      ni qu'aucun écran ne rougisse. D'où `bonusPlacard` → `placardDuPlat`, qui a
      perdu sa notation en route : un seul endroit trie, coupe et note.

      **LES LOTS DE LA SEMAINE COMPTENT COMME CEUX DE L'AMORCE**, et ce n'est pas
      un débordement de périmètre : leur appliquer deux barèmes ferait revenir par
      l'**origine** exactement ce que le ticket chasse par l'**endroit**. C'est
      d'ailleurs le cas le plus visible — **la paire abandonnée ne le notait pas
      du tout**, elle ne payait que le stock antérieur à la semaine. Mesuré sur
      des lentilles mijotées posées lundi soir : la carte qui les mange vaut
      **+1,3 puis +2,5 puis +3,8 puis +5,0** du mardi au vendredi, dit « sauve ce
      qui se perd » au dernier jour, et disparaît le samedi — le frigo est DUR
      (T58). C'est la rampe entière, sur le corpus réel.

      **LE POINT DE BASCULE TOMBE SUR `SEUIL_URGENT`, ET C'EST UN CONSTAT.** Avec
      `ecoule: 5`, écouler passe devant `plancher_type` (3) à 0,60 de vie
      consommée, et devant `plancher_congelo` (4) comme `chaine_couverte` (4) à
      **0,80** — le seuil « urgent » de T57. Les quatre nombres ont été posés à
      vue, à des mois d'écart, sans que personne vise cet alignement : c'est à
      relire plutôt qu'à recopier si l'un d'eux bouge, et un test le tient sur les
      poids pour qu'on le relise.

      **CE QUE ÇA CHANGE, MESURÉ.** Au premier dîner, 8 cartes sur 64 écoulent
      quelque chose. Le maximum d'articles par plat passe de **1 à 2**
      (`pates-bolognaise` : un paquet de pâtes ouvert + le bocal de l'amorce),
      donc **le plafond de trois ne mord toujours pas** — il mordra quand une
      semaine posée laissera deux restes derrière elle en plus d'un paquet
      ouvert. Et un seul article ne peut jamais passer devant
      `proteine_manquante` : il faudrait une fraction de 1,20 quand elle plafonne
      à 1.

      **LE PROTOTYPE PYTHON GARDE LE FORFAIT**, et c'est écrit dans son code : il
      n'a pas d'horloge par lot — une fenêtre de foyer et un `_stock_has` binaire
      — donc moduler par un âge qu'il lit mal donnerait un chiffre plus faux que
      le forfait. Il lit désormais `ecoule` au lieu de la paire disparue. **L'app
      est en avance sur le modèle de référence sur ce terme**, ce qui n'était
      jamais arrivé ; `catalogue/README.md` dit depuis longtemps que les deux
      doivent fusionner.

- [ ] **T48 — Le trou de portage est plus large qu'annoncé.** `scoring.ts` ne lit
      que neuf poids : `proteine_manquante`, `proteine_saturee`,
      `famille_legume_neuve`, `repetition_feculent`, `repetition_profil`,
      `chaine_couverte`, `chaine_manquante`, `mal_transporte`,
      `article_marginal`, plus `ecoule` via `ecoulement()` (les `ecoule_placard_*`
      y ont fusionné en T57/T59, la paire `ecoule_frigo`/`ecoule_congelo` en T47).
      Sont parsés et **jamais lus** : `plancher_congelo`, `ecoule_frigo`,
      `ecoule_congelo`, `congelateur.plancher`, `main.taille` (le code code 4 en
      dur), `main.cooldown_jours`. Ce n'est pas une série d'oublis épars — c'est
      toute la moitié « stock et congélateur » du score qui n'a jamais été
      portée. T36 et T47 en reprennent trois ; les trois autres restent.
      ⚠ **Cette liste est incomplète — voir l'audit de T47 plus bas.**

      **T52 en a rendu trois au catalogue** — `main.taille` (5 au lieu du 4 en
      dur), `main.cooldown_jours` (branché sur le journal des cuissons, faute de
      source exportée), et `main.garantir`, qui n'était pas dans cette liste
      parce que le code le recopiait à l'identique. Un réglage mort qui donne
      par hasard la bonne réponse reste un réglage mort : il aurait divergé au
      premier changement du catalogue, et en silence. **Restent
      `plancher_congelo`, `ecoule_frigo`, `ecoule_congelo` et
      `congelateur.plancher`** — c'est-à-dire exactement la moitié congélateur,
      celle que T36 et T47 reprennent.

      **T36 en a rendu deux de plus** : `plancher_congelo` et
      `congelateur.plancher` sont lus, et le premier paie enfin quelque chose.
      **Restent `ecoule_frigo` et `ecoule_congelo`**, que T47 supprimera comme
      paire — ils attendent l'horloge de Workspace#50, pas un branchement.

      **T47 les a supprimés, ET CE TICKET N'EST PAS CLOS POUR AUTANT : SA LISTE
      ÉTAIT INCOMPLÈTE.** Audit refait le 09/09/2026 en balayant `src/**` clé par
      clé, plutôt qu'en relisant la prose ci-dessus. Restent **quatre réglages
      parsés et jamais lus**, dont ce ticket n'en nommait **aucun** :

      - `hors_budget: -4` — le modèle Python pénalise un plat qui déborde le
        budget de temps du créneau ; l'app n'a pas de budget de temps du tout.
        C'est une fonctionnalité manquante, pas un branchement oublié.
      - `anticipation_ratee: -5` — « le trempage était pour hier soir ». Demande
        les échéances et l'agenda, et
        [Workspace#48](https://github.com/chapellu/Workspace/issues/48) n'a pas
        tranché ; l'agenda est d'ailleurs un mécanisme du **shell**, pas de la
        cuisine.
      - `congelateur.portions_par_tiroir: 6` — les plafonds d'espace se lisent en
        fait sur `foyer.espaces`, qui les porte déjà. Doublon, pas oubli.
      - `congelateur.reste_ne_compte_pas_dans_les_plafonds: true` — **le cas T52 à
        l'identique** : `couverture()` implémente le comportement **en dur**
        (`surReste`) sans lire le drapeau. Un réglage mort qui donne par hasard la
        bonne réponse reste un réglage mort, et celui-ci a survécu à deux audits
        pour cette raison exacte.

      **La leçon vaut plus que la liste :** ce ticket a été écrit en relisant le
      code et il s'est trompé trois fois de suite sur son propre inventaire (les
      trois de T52, puis ceux-ci). Le prochain qui le reprend commence par
      **balayer les clés**, pas par relire ce paragraphe.

### Ce que les planchers ont coûté et appris

**Fait le 07/09/2026** : `src/model/plancher.ts`, `src/db/planchers.ts`, la
section « Ce qu'on veut toujours avoir » de « L'inventaire », et le branchement
dans `offre()`. Plus `npm run planchers`, un script qui IMPRIME les chiffres du
corpus au lieu de les figer en assertions — même partage que `npm run perf` :
les promesses vont dans les tests, les tailles dans un script qu'on relance.

**TROIS DES FAITS DE CORPUS SUR LESQUELS #43 S'APPUYAIT SONT FAUX**, et c'est la
mesure qui l'a dit, pas la relecture.

- **« `pain-rassis` est émis par 5 recettes » : il est émis par ZÉRO.** Trois
  types sont `accepts` sans que rien ne les produise — `pain-rassis`,
  `kasha-cuit`, `pois-chiches-cuits`. Le modèle n'a pas eu à prévoir le cas :
  dériver le producteur (T34) suffit à les écarter, puisqu'un type sans
  producteur n'a aucun plat à encourager. L'exemple canonique du ticket était
  faux ; l'argument qu'il servait tient quand même, sur `reste-roti` et
  `carcasse-volaille`, produits chacun par deux recettes. **Seuls 4 types sur 74
  sortent de plusieurs recettes**, et c'est peu — mais c'est exactement le cas
  où un plancher sur la recette aurait fabriqué deux réserves pour un seul
  bocal.
- **« Les 13 `kind: base` sont exactement les 13 types acceptés » : non.** 12
  types `base`, 14 types acceptés, 9 en commun. Cinq types acceptés ne sont pas
  des bases, trois bases ne sont acceptées nulle part.
- **Les tailles ont bougé** : 78 emits (et non 69), 74 types distincts (68), 50
  congelables (46), sur 46 des 86 plats. **48 types peuvent porter un
  plancher** — ce sont les congelables — ce qui rend l'arithmétique de T36 moins
  brutale qu'annoncé, mais pas moins vraie : 48 planchers à une portion
  réclameraient 48 places pour les 18 qui existent.

**CE QUE LE BRANCHEMENT DÉPLACE VRAIMENT**, mesuré sur un dîner du lundi, 64
cartes jouables :

- à l'amorce le congélateur porte **2 portions d'un seul type** — donc sous le
  plancher de secours par les deux conditions à la fois ;
- un plancher `sauce-bolognaise` à 3 fait passer son producteur de la
  **32ᵉ à la 16ᵉ place** ; le même plancher à 2, que le bocal existant satisfait,
  ne le bouge pas d'un rang ;
- un plancher `reste-roti` à 1 fait monter **ses deux producteurs ensemble** —
  36ᵉ → 22ᵉ et 33ᵉ → 16ᵉ. Ils ne se partagent pas le bonus, ils l'ont tous les
  deux, et c'est la promesse de T34 rendue visible.

**LE PLANCHER DE SECOURS PAIE 40 CARTES SUR 64, ET C'EST BEAUCOUP.** Sur un
congélateur vide, tout plat qui congèle quelque chose touche le bonus — 46 des
86 plats du corpus. Le terme ne départage donc presque rien en semaine 1 : il
dit « cuisine quelque chose qui se garde », ce qui est utile une fois et
constant ensuite. C'est la mécanique telle que #43 la décrit, et la condition de
diversité est ce qui la rattrape dès que le tiroir se remplit — mais **si le
volume de questions de T33 devait décroître, celui-ci doit s'ÉTEINDRE**, et
c'est à l'usage qu'on le verra. S'il ne s'éteint pas, c'est `plancher_congelo`
qu'il faut rouvrir.

**Une divergence assumée avec l'argument de #43, écrite ici pour qu'elle se
voie.** Le plancher de secours compte **toutes** les portions du congélateur,
bases comprises — c'est la lettre de §C (« ≥ 4 portions sur ≥ 3 types ») et le
sens que `congelateur.plancher` avait déjà. Mais §B dit dans la même page qu'un
bouillon « ne fait pas un dîner, il en accélère un » : à le suivre, le secours
ne devrait compter que les dîners. Les deux lectures sont défendables, la
seconde n'a pas été retenue — les deux plafonds de T35 empêchent déjà les bases
de manger les tiroirs. **À trancher à l'usage.**

**Ce que ça a coûté ailleurs.** `Savoir` gagne un champ obligatoire
(`planchers`), donc trois fichiers de test ont été touchés pour y écrire
`planchers: []` — c'est-à-dire « démarrage à froid », ce qui est une affirmation
et pas du bruit. Et `equilibre.yaml` gagne quatre nombres (`diversite_min`,
`plafond_apports`, `plafond_diners`, `plancher_type`), tous **posés à vue**,
dans le registre que le fichier emploie déjà pour son propre 4.

### Trouvé en marge de T47, et noté au passage

**LE LOT DE LENTILLES DE L'AMORCE EST HORS JEU DEPUIS T54, ET RIEN NE LE DIT.**
`stock.yaml` porte 400 g de `lentilles-vertes-cuites` nées le 06/08 ; le type
tient **4 jours** au frigo, et le frigo est DUR depuis T58. Sur la semaine de
référence des tests (17/08) le lot a **douze jours** : il sort du jeu, sans un
mot, et le seul stock vivant de l'amorce est le bocal de bolognaise. Ce n'est pas
un bug — c'est exactement ce que T54 et T58 demandent — mais **c'est une amorce
qui vieillit toute seule** : elle a été écrite quand le frigo n'avait pas
d'horloge. `npm run ecoulement` l'affiche maintenant en clair (⛔ HORS JEU). À
trancher : rafraîchir les dates de `stock.yaml`, ou assumer que l'amorce montre
aussi ce qui est périmé.

**LA RESTRICTION DES PLANCHERS AU CONGÉLATEUR N'EST PLUS DÉFENDUE PAR CE QUI LA
DÉFENDAIT.** Voir juste en dessous : sa condition de réouverture est remplie.

### Laissé ouvert par T34–T38

- **Un plancher ne compte que ce qui est AU CONGÉLATEUR.** Les 400 g de
  lentilles cuites de l'amorce sont au frigo et ne comptent pour aucun plancher.
  C'était volontaire — un reste qui tient trois jours n'est pas une réserve, et le
  poser en cible ferait réclamer de cuisiner tous les trois jours — et c'était une
  restriction, pas une vérité : « elle se rouvre avec l'horloge de T54 ».
  ⚠ **T54 est fait, et personne n'a rouvert.** Chaque type porte sa fenêtre
  depuis Workspace#50 ; le frigo est devenu comptable. La restriction tient
  toujours dans le code et n'est plus adossée qu'à un choix que rien n'a
  réexaminé. `planchables()` le dit maintenant dans son en-tête.
- **On ne peut pas défaire un plancher accepté.** Le refus s'écrit et tient ;
  l'acceptation, elle, n'a pas de bouton pour revenir en arrière. C'est T44 —
  « un plancher que les faits contredisent se retire » — et tant qu'il n'existe
  pas, un plancher posé un jour d'enthousiasme réclame pour toujours.
- **Le geste d'acceptation n'a pas de parcours e2e.** Il en faudrait deux
  cuissons à travers l'écran, ce qui double le plus long parcours de la suite.
  Seule la moitié négative est épinglée bout en bout — *une seule cuisson ne
  propose rien* —, et c'est la moitié qui protège du bruit.
- **`article_marginal` fait bien payer un plat de reconstitution** pour ce qu'il
  ajoute au panier, comme §K l'annonçait, mais **ça n'a pas été mesuré
  séparément** : reconstituer un bouillon devrait battre reconstituer une
  bolognaise, et personne n'a vérifié de combien.
- **La proposition ne dit pas ce qu'un plancher COÛTERAIT en places.** Accepter
  cinq planchers à 1 sur 18 places est possible et personne n'en avertit ; les
  plafonds de T35 éteignent le bonus mais ne refusent pas la décision.

## Le rail de planification — [Workspace#45](https://github.com/chapellu/Workspace/issues/45)

Tranché sur prototype le 03/09/2026 : trois variantes du rail montées côte à
côte dans la coquille réelle (branche `proto/rail-45`, à jeter), et **A, « Le
fil »**, l'emporte. Le prototype est la source primaire ; ce qui suit est ce
qu'il faut en garder.

**CE QUI A ÉTÉ ÉCARTÉ COMPTE AUTANT.** B distribuait sans horizon jusqu'à
« j'arrête », C faisait de l'horizon une sélection sur la grille des vingt-et-un
créneaux. Les deux montraient la main PENDANT qu'elles posaient une question —
un bandeau, un tiroir — et c'est ce qui les a perdues : répondre change la main
qui suit, donc les cartes affichées à ce moment-là sont des cartes qu'on sait
fausses.

- [x] **T49 — L'écran du fil.** Un écran d'ouverture qui demande **combien de
      repas**, en crans (1 / 3 / 5 / 7 / 14) et non en champ libre : ça se répond
      du pouce. Puis le rail avance **linéairement, plein écran, un pas à la
      fois**, en réutilisant `main()` créneau par créneau — c'est un rail, pas un
      solveur de semaine (Workspace#41 range le solveur hors périmètre). Les
      points de progression en haut sont des **boutons** : on retourne à *jeudi
      déjeuner*, on ne recule pas « d'un », donc pas de bouton « précédent ».
      L'itinéraire est les N premiers créneaux `choisi` encore indécis, dans
      l'ordre chronologique.

- [x] **T50 — Une question est un PAS du fil.** Une seule file, pas deux : la
      question prend l'écran, porte son propre point de progression, et la main
      attend derrière elle. Elle naît au moment de la proposition, sur un
      ingrédient **central** du plat proposé — ni assaisonnement, ni `base`, une
      base ne s'achète pas — et seulement si `journal.confiance()` n'est pas
      `sur`. Pas de plafond : Workspace#42 a supprimé les ~5 de #34, et le
      gouverneur est ici mesurable — le doute s'épuise en étant répondu. Mesuré
      sur un journal de démo (six dîners sur douze jours, aucune observation
      depuis le relevé du 26/08) : **une passe de trois créneaux lève une à deux
      questions.**

- [x] **T51 — Le vide silencieux, et PAS un troisième état.** « Je ne planifie
      pas ce repas » n'entre pas dans le modèle. Deux raisons : choisir N met
      déjà hors du plan tout ce que l'horizon ne couvre pas, sans qu'un doigt
      clique ni que rien s'écrive ; et le trou n'était pas dans le modèle mais
      dans l'écran — un créneau vide ne râle que parce que « La semaine »
      l'affiche « à poser ». C'est donc `semaine.vue.ts` qui change : ne montrer
      que ce qui est posé ou sauté, le reste ne dit rien. `SAUTE` garde son sens
      exact — *on ne mange pas là*, une décision —, le vide redevient une
      décision pas encore prise. Revoir dans la foulée `prochainVide` (le bouton
      du bas a encore besoin d'une cible) et ce que `calc.manques` réclame. Le
      bouton « Je ne planifie pas celui-là » du fil **n'écrit rien** : il
      raccourcit la passe, c'est de la navigation.

- [x] **T52 — `equilibre.main` enfin lu.** Tranché ici plutôt que renvoyé au
      backlog : `main()` prend `taille` du catalogue (**5**) au lieu du `4` en
      dur, et honore `cooldown_jours: 10`. Le cooldown n'a **aucune source
      exportée** — `catalogue/historique.yaml` existe mais `export_json.py` ne le
      met pas dans `cuisine-data.json`. La source honnête est le journal des
      cuissons (`sorte: "cuisine"`), déjà en base et déjà l'entrée du rejeu du
      placard : un plat cuisiné dans les 10 jours sort du paquet. Reprend deux
      des trois réglages morts que T48 recense.

- [~] **T53 — La fin de la passe : deux canaux, pas une liste.** **TOMBÉ**, voir « Ce que #44 corrige dans les tickets déjà posés » : une seule
      liste dans `rayons.ordre`, la seule section qui survit étant la réserve
      (T61). Ce que T49 a construit à la place est une fin de passe qui ne
      récapitule rien et renvoie à la liste existante — *la cérémonie pose des
      créneaux, les créneaux font la liste*. Le ticket reste ici barré plutôt
      que supprimé : ce qu'il proposait a été jugé, pas oublié. Le
      récapitulatif ferme le fil sur **le frais** (marché du vendredi, casier
      Côté Champs, panier vert — non choisi, à manger dans les jours) et **la
      réserve** (Carrefour — sec, boîte, congelé, ça se planifie). C'est le
      partage de Workspace#41 : une seule liste fusionnée est la raison pour
      laquelle la liste se lit mal. Le prototype le fabrique en découpant
      `parRayon` sur `{primeur, boucherie, poissonnerie, crèmerie, frais}` contre
      le reste ; c'est le partage qui est validé, pas cette implémentation.

### Ce que le fil a coûté et appris

**Fait le 07/09/2026**, en une passe : `src/model/fil.ts`, `src/ecrans/fil.vue.ts`,
`src/ecrans/Fil.tsx`, la route `#/cuisine/fil` à deux formes, et
`src/ui/Cartes.tsx` — la question et la carte extraites de `Poser.tsx` plutôt que
recopiées, parce que deux écrans qui proposent le même plat doivent en dire
exactement la même chose.

**L'ITINÉRAIRE SE PERSISTE, ET C'EST UNE EXCEPTION ASSUMÉE À LA RÈGLE DE TÊTE.**
« Persisté : ce qu'un doigt a décidé ; recalculé : tout ce que `calculer`
dérive. » L'itinéraire a l'air d'un calcul — « les N premiers créneaux indécis »
— mais il n'est pas dérivable après coup : cette phrase change de sens à chaque
plat posé, donc le recalculer ferait glisser le rail sous le doigt. Poser le
premier ferait du deuxième le premier, et les points de progression se
renuméroteraient à chaque geste. Ce qu'on garde est donc bien une **décision** :
la liste que choisir l'horizon a arrêtée, à l'instant où on l'a choisi. Un test
l'épingle en montrant qu'un itinéraire recalculé, lui, aurait bougé.

**Un bug de routeur dormait depuis T7, et le fil lui a donné son premier
appelant.** `aller(route, remplacer)` passait par `history.replaceState`, qui
change l'URL **sans émettre `hashchange`** — l'événement auquel `useRoute`
s'abonne. Le chemin `remplacer` n'avait jamais servi : la reprise d'une passe est
la première redirection de l'app, et elle affichait un écran blanc pendant que la
barre d'adresse annonçait la bonne route. Corrigé en `location.replace`. Le
symptôme visible était trois parcours e2e à trente secondes de timeout chacun ;
la suite est passée de 44 s à 14 s une fois la cause retirée.

**T51 a rendu la case vide muette, donc introuvable.** Les parcours désignaient
un créneau libre par son texte — `hasText: "à poser"` — c'est-à-dire exactement
la phrase que ce ticket supprime. D'où `.co-slot.libre` : l'état existe toujours,
il est simplement devenu silencieux, et un sélecteur doit pouvoir le nommer
autrement que par ce qu'il raconte.

**Le bouton du bas de « La semaine » lance désormais une passe** au lieu de viser
la première case libre. `prochainVide` survit — il décide s'il y a une passe à
lancer — mais il n'est plus une cible : c'est l'horizon qui choisit où l'on
atterrit. Poser un plat isolément reste possible en dépliant la case.

Vérifié aussi, et sans changement nécessaire : **`calc.manques` ne réclamait déjà
rien sur un créneau vide** (`if (!joue(rid)) return`). La réclamation venait
entièrement de l'écran, ce que #45 soupçonnait sans l'avoir mesuré.

### Laissé ouvert par #45

- **`nature: optionnel` perd une partie de sa raison d'être.**
  `catalogue/creneaux.yaml` l'a inventée parce que « `choisi` fait d'un créneau
  vide un TROU ». T51 supprime cet argument ; il ne reste que « où le rail a le
  droit d'atterrir ». À revoir, pas tranché.
- **Les crans de l'horizon** (1/3/5/7/14) sont posés à vue, comme le `4` de
  `congelateur.plancher` avant eux. Seul l'usage les réglera.
- **La fin de passe ne récapitule rien.** T53 est tombé et T61 n'existe pas
  encore : l'écran de fin compte les repas posés et renvoie à la liste, sans
  savoir dire ce qui vient d'y entrer. C'est honnête et c'est maigre.
- **« Pas celui-là » ne survit pas au rechargement**, par construction : il
  n'écrit rien, donc il n'y a rien à retrouver. À l'usage, un créneau écarté
  trois fois de suite dira peut-être quelque chose que le modèle devrait
  entendre — mais l'entendre demanderait de l'écrire, et c'est précisément ce
  que T51 refuse.
- **Une seule passe à la fois** (`CLE_FIL` est une clé unique). Deux fils
  concurrents seraient deux rails sur la même semaine et rien ne dirait lequel
  gagne ; ça n'a pas été jugé, juste tranché au plus simple.

## Une horloge pour chaque stock — [Workspace#50](https://github.com/chapellu/Workspace/issues/50)

Grillé en français les 04–05/09/2026. Le modèle tient en une phrase : **tout
stock a une horloge, toutes les horloges se lisent sur le même axe 0–1, et cet
axe n'a que deux mots.** C'est le dénominateur que l'écoulement de
Workspace#43 §K attendait pour exister.

**CE QUE LES CHIFFRES ONT CHANGÉ EN COURS DE ROUTE**, parce que rien de ce qui
suit ne s'est décidé sur la seule lecture du code :

- **Le dénominateur existait déjà, deux fois et dans la mauvaise forme.**
  `conservation.yaml` porte `congeler.fenetre: {unite: mois, valeur: 3}`, plus
  12 mois pour le bocal, 6 pour la lacto et le séchage, ×2,5 pour le sous-vide.
  `export_json.py` **jette `fenetre`** côté dépôt — le type `Conservation` ne
  l'a pas — et le **stringifie** côté garde-manger (`ConservationDenree.fenetre:
  string`, « 3 mois »). Affichable, jamais calculable. Même mode d'échec que
  `historique.yaml` et que les cinq réglages morts de T48.
- **L'app promet une durée qu'elle n'applique pas.** `gardeFrigo` va jusqu'à la
  ligne de dépôt et n'est lu que par `Semaine.tsx:191` et `Aujourdhui.tsx:110`,
  qui écrivent « 3 j au frigo ». L'expiration, elle, lit `foyer.fenetreFrigo` :
  **4 jours pour tout le monde**. L'app dit 3 et périme à 4.
- **L'horloge manquante du congélateur est un court-circuit d'une ligne** —
  `depot.ts:225`, `ligne.location === "congelo" || age <= this.fenetre`.
- **`bonusPlacard` est en pratique un bonus de +5 pour « contient un oignon ».**
  5 denrées `haute` sur 53 ; la cinquième (pignons) n'est dans **aucun** plat ;
  et **40 plats sur 86** contiennent oignon ou ail. ⚠ **La raison écrite ici —
  « 4 le sont parce qu'elles sont sous l'évier » — est fausse, et T60 s'est
  cassé les dents dessus** : ces quatre légumes sont `etat: frais`, et
  `urgence()` tranche sur le frais avant de regarder la zone. Le constat tenait,
  son explication non, et le remède qu'elle a dicté était un no-op.

- [x] **T54 — Le frigo compte par plat, plus par foyer.** `gardeFrigo` (78
      valeurs saisies à la main, de 0 à 7 jours) devient l'horloge réelle ;
      `foyer.fenetreFrigo` retombe au rang de **défaut**. Supprime au passage
      l'incohérence entre ce que l'écran promet et ce que le modèle applique —
      deux écrans écrivaient « 3 j au frigo » pendant qu'il périmait à 4.

      **CE QUE LE TICKET N'AVAIT PAS PRÉVU : UN LOT CONSTATÉ NE DÉCLARE RIEN.**
      La table `stock` porte un type, une quantité et une date de naissance,
      jamais un `frigo_days` — donc « lire la valeur de la ligne » aurait laissé
      la moitié du dépôt sur le défaut du foyer, et le ticket n'aurait été fait
      qu'à moitié, en silence. La fenêtre d'un lot constaté est donc **dérivée de
      son type**, comme `producteurs()` dérive qui recharge quoi. Mesuré : 74
      types émis, **un seul** dont les producteurs divergent (`reste-roti`, 3 ou
      4 jours) — on retient le plus court, entre deux avis sur la vie d'un reste
      le prudent est celui qui ne rend malade personne.

      **`frigo_days: 0` NE VEUT PAS DIRE « À ÉLIMINER », ET C'EST LA MESURE QUI
      L'A DIT.** Les trois emits à zéro jour du corpus sont trois **desserts
      glacés** — glace au chocolat, muffins, crème glacée — tous `congelo: true`.
      Zéro jour de frigo veut dire « ça n'a aucune vie au frigo » : personne ne
      fait refroidir une glace. Leur appliquer une fenêtre nulle les aurait fait
      **disparaître le lendemain de leur cuisson**, alors qu'ils sont exactement
      ce qu'on garde au congélateur. Leur horloge est donc celle du congélateur.
      ⚠ Ça ne referme PAS « un lot congelable posé cette semaine vieillit au
      frigo » : un congelable à 3 jours vieillit toujours au frigo, parce que
      `ajouter()` l'y range. Seul le cas où la fenêtre est **nulle** est traité,
      c'est-à-dire celui où le corpus dit explicitement non.

      **Ce que ça resserre, remesuré** (`npm run horloges`) : sur les 78 emits,
      69 resserrés, 4 inchangés, 5 allongés. Mais le chiffre qui compte est celui
      des **28 non-congelables**, les seuls dont la vie se joue entièrement là :
      **25 resserrés, 1 inchangé, 2 allongés** (les deux yaourts, qui passent de
      4 à 7 jours).

- [x] **T55 — Le congélateur a une horloge, forfait 3 mois.** Le court-circuit
      `location === "congelo"` est retiré : un bocal de 2019 n'est plus
      proposable pour l'éternité. La fenêtre est celle que `conservation.yaml`
      portait déjà — **90 jours**, et il a d'abord fallu que l'export cesse de la
      jeter. Forfait et non par type : congeler *aplatit* les différences, son
      mode d'échec est la qualité et non la sécurité, et cinquante nombres posés
      à vue seraient cinquante faux nombres.

      **LA DONNÉE ÉTAIT LÀ, SOUS DEUX FORMES, ET AUCUNE NE SE CALCULAIT.**
      `export_json.py` **jetait** `fenetre` côté dépôt (le type `Conservation` ne
      la portait pas) et la **stringifiait** côté garde-manger (« 3 mois »).
      Affichable, jamais comparable — le mode d'échec exact de `historique.yaml`
      et des cinq réglages morts de T48. D'où `fenetre_jours()`, le pendant
      calculable de `_fenetre()` : les deux coexistent parce que l'une s'affiche
      et l'autre se compare, et la conversion (`JOURS_PAR_MOIS = 30`) vit **une
      seule fois**, côté Python. Un mois de trente jours n'est ni exact ni grave :
      `conservation.yaml` revendique des « CHIFFRES NON SOURCÉS » en tête, et ils
      ne servent qu'à réordonner des dîners.

      **`null` SUR UN MULTIPLICATEUR.** Le sous-vide porte `×2,5` : il rallonge
      le froid d'un facteur, il ne donne pas de fenêtre à lui. Écrire « 2,5 j »
      inventerait une durée que personne n'a saisie, et l'horloge s'en servirait
      sans le dire. Les sept méthodes sortent donc à 4, 90, —, 360, 360, 180, 180.

      **L'ABSENCE DE FENÊTRE ÉCHOUE BRUYAMMENT**, comme le chargeur du catalogue
      échoue sur un export qui a dérivé. Se rabattre sur un nombre écrit dans le
      code rendrait au congélateur le silence dont ce ticket vient de le sortir :
      il aurait l'air d'avoir une horloge, elle ne viendrait plus du corpus, et
      rien ne le dirait.

- [x] **T56 — Une date par lot, et aucun écran pour la saisir.** `dluo`
      optionnel sur la ligne de dépôt, qui **gagne sur la fenêtre du type**
      quand il est là — c'est le seul nombre vrai de toute l'horloge, les autres
      sont des ordres de grandeur posés à vue. L'ordre est la règle : la mesure
      bat le forfait, le forfait bat le défaut.

      **AUCUN ÉCRAN NE LA DEMANDE, ET C'EST LE TICKET.** Elle n'arrive que
      gratuitement — scan, événement `entree` du journal. Une date se saisit une
      fois par curiosité puis plus jamais, et le modèle se retrouve avec un champ
      que trois lots portent. La fenêtre du type reste donc le cas **normal**,
      pas le repli.

      **NI INDEX NI MIGRATION.** Dexie n'indexe que ce que `SCHEMAS` déclare et
      stocke l'objet tel quel : un champ optionnel non indexé s'ajoute sans
      version, et les lots déjà écrits restent lisibles — ils n'en ont pas, ce
      qui est exactement leur état. Elle se compte **depuis la naissance du lot**
      et non depuis aujourd'hui, sinon la fraction de vie consommée repartirait
      de zéro chaque matin.

- [x] **T57 — Un axe, deux mots.** Les urgences du garde-manger se **projettent**
      sur le même axe 0–1 que la fraction du dépôt : `haute` = 1,0,
      `moyenne` = 0,4, `basse` **hors échelle**. Ces valeurs ne sont pas
      inventées — avec `ecoule: 5` elles reproduisent exactement
      `ecoule_placard_urgent: 5` et `ecoule_placard_entame: 2`, donc **le placard
      ne bouge pas**, il gagne une échelle. `garde_manger.py` **garde ses trois
      urgences et ses zéro date** : son objection (« inventer une échéance pour
      pouvoir compter dessus serait le genre de chiffre qui a l'air juste et ne
      l'est jamais ») tient, et le relevé ne porte ni DLC, ni DLUO, ni date
      d'ouverture. L'affichage prend les seuils de **Don't Starve** — 50 % et
      20 % de vie restante, soit 0,5 et 0,8 de vie consommée — et **jette sa
      jauge** : le dénominateur de Don't Starve est une constante de jeu, le
      nôtre est deviné. Trois points, deux mots : rien / **à manger** /
      **urgent**. **L'absence de marque EST l'état frais**, comme *Fresh* n'a
      pas de préfixe dans le jeu.

      **`basse` EST HORS ÉCHELLE, PAS À ZÉRO**, et le typage l'impose (`null`).
      Zéro l'aurait fait entrer dans les sommes de T59 comme un terme nul — vrai
      par accident, faux dès qu'on aurait voulu compter les articles sauvés.

      **CE QUE LA MARQUE AJOUTE À LA PHRASE DE T58, SANS LA REMPLACER.** Elles ne
      parlent pas du même lot : `horloge` est une phrase réservée au congelé
      dépassé, qui dit *pourquoi il est encore là* ; la marque est un état, porté
      par tout lot **encore en jeu**, qui dit *où il en est*. D'où une règle que
      le ticket n'avait pas prévue : **un reste de frigo périmé ne porte AUCUNE
      marque**. « urgent » veut dire « mange-le maintenant » ; l'écrire sur ce
      que le modèle vient de refuser de proposer pour raison de sécurité serait
      exactement le contraire du service. Frigo dur, congélateur mou, jusque dans
      les mots.

      **Mesuré** (`npm run ecoulement`) : sur 3 mois ça prévient à J+45 puis
      J+72 ; sur le défaut du foyer à J+2 et J+3,2 ; sur la carcasse de volaille
      à **J+1 et J+1,6** — elle franchit les deux seuils dans sa première
      journée. C'est cette dernière ligne qui justifie de n'afficher aucun
      pourcentage : il serait faux à la décimale près. Seul le franchissement se
      dit.

- [x] **T58 — Frigo dur, congélateur mou.** Passé sa fenêtre un reste de frigo
      **sort du jeu**, comme avant : c'est une question de sécurité. Passé trois
      mois un bocal congelé **reste jouable**, sa fraction plafonne à 1, et l'app
      le **dit**. Refuser de proposer une bolognaise de quatre mois, c'est
      fabriquer de l'archéologie de congélateur.

      **LE PLAFOND N'EST PAS UNE COMMODITÉ D'AFFICHAGE.** Sans lui la fraction
      d'un lot mou monterait à 1,7 puis 4,2, et le score grimperait sans fin sur
      un bocal que personne ne mange — l'inverse exact du service rendu.

      **L'HORLOGE NE PARLE QUE QUAND ELLE A QUELQUE CHOSE À DIRE.** Un seul cas
      produit une phrase, le congelé dépassé : « au congélateur depuis 245 j,
      au-delà des 90 prévus — encore bon à jouer ». Elle informe, elle ne barre
      pas la ligne et n'offre aucun geste. Un reste de frigo périmé, lui, n'a
      **pas** de phrase, parce qu'il n'est plus là : il n'y a rien à dire d'un
      lot qu'on ne propose plus. C'est la leçon de « dégager une étagère » en
      T15 — un impératif qui est toujours affiché ne se distingue plus le jour
      où il compte.

      **En jours, pas en mois** : la conversion vit une seule fois, côté Python.
      La refaire à l'écran donnerait deux constantes libres de diverger, pour
      gagner un « 4 mois » à la place d'un « 128 j ».

- [x] **T59 — Le score cumule, plafonné à trois articles.** `ecoule: 5`, somme
      des fractions sur **au plus trois** articles, **pas de dégressivité**.
      **La règle « un seul bonus par plat » de `gardeManger.ts:122` est
      abandonnée** : un plat qui sauve trois choses vaut mieux qu'un plat qui en
      sauve une. L'objection d'équilibrage — plafond +15 quand
      `proteine_manquante` vaut 6 — a été soulevée et **écartée** pour trois
      raisons qui valent d'être relues avant de la ressortir : le levier de
      correction est le nombre `ecoule` lui-même et non un mécanisme de plus
      (`equilibre.yaml` : « valeur posée à vue, à régler à l'usage ») ; le mode
      d'échec redouté est déjà défendu trois fois (`repetition_profil: -4`,
      `repetition_feculent: -3`, `cooldown_jours: 10` depuis T52) ; et surtout
      **la domination est le cahier des charges** — Workspace#41 demande
      d'encourager « au maximum » l'utilisation des stocks, donc l'écoulement
      passant devant la protéine manquante n'est pas un déséquilibre, c'est
      l'app qui fait son travail. **Débloque T47.**

      **L'ARGUMENT QUE LA RÈGLE ABANDONNÉE PORTAIT ÉTAIT JUSTE ; SON REMÈDE
      VISAIT À CÔTÉ.** Le commentaire de `bonusPlacard` défendait le forfait par
      le bruit du cumul : l'oignon dans 42 % des plats, l'ail dans 19 %, donc
      +10 sur presque tout. Vrai — mais ce qui bruitait n'était pas le cumul,
      c'était que le frais ubiquitaire soit payé **du tout**. T60 le retire à la
      source, et le remède n'a plus rien à soigner.

      **LE PLAFOND NE MORD PAS ENCORE, et c'est un fait sur le placard, pas sur
      la règle.** Mesuré : **aucun des 86 plats n'écoule plus d'UN article** —
      le placard n'offre plus que des paquets entamés, à 0,4, et aucune recette
      n'en cite deux. Le terme plafonne donc en pratique à **2 points**, sous
      `proteine_manquante: 6`. Conséquence pour le garde-fou « le placard
      départage, il ne commande pas » : il ne se lit **plus sur les poids** — la
      lecture « 5 < 6 donc il départage » est morte le jour où le terme s'est mis
      à cumuler — il se **mesure sur le corpus**, et son test tombera le jour où
      T47 versera le dépôt dans la même somme. C'est exactement ce qu'on lui
      demande.

      **Les plus pressés d'abord** quand il y en a plus de trois, à égalité par
      nom : le plafond doit couper la queue de la liste, pas retenir ce que
      l'ordre des lignes de la recette met en tête — ce serait un fait sur la
      rédaction du fichier, pas sur ce que le plat sauve. Et **tous les sauvés
      restent nommés**, même au-delà du plafond : la phrase dit ce que le plat
      sauve, le score dit ce que ça vaut ; n'en nommer que trois ferait mentir
      la première pour justifier le second.

- [x] **T60 — Assainir la source du bonus placard.** L'intention est tenue et le
      résultat annoncé est atteint — **plus aucune denrée `haute` ne paie**, et
      le score pousse **9 plats sur 86 (10 %) au lieu de 50 (58 %)**. Mais
      **AUCUN DES DEUX GESTES DEMANDÉS N'AURAIT RIEN FAIT**, et c'est la mesure
      qui l'a dit, pas la relecture.

      **(a) « Une denrée qu'aucun plat ne consomme sort du score » ÉTAIT DÉJÀ
      VRAI**, par la forme de la boucle et non par un filtre : `bonusPlacard`
      part des lignes du **plat** et cherche dedans, jamais l'inverse. Les quatre
      `moyenne` hors recette — cracotte, krisprolls, blé-lentilles, farine
      d'épeautre — ne pouvaient rien bruiter. Le ticket décrivait un filtre à
      écrire ; il n'y en avait pas à écrire. Une propriété vraie par accident se
      perd au premier refactor, donc **un test l'épingle** désormais, et elles
      restent dans la liste « à sauver », qui est faite pour être lue.

      **(b) « L'artefact du sous-évier est déplacé, pas neutralisé » VISAIT LA
      MAUVAISE CAUSE.** Le ticket affirmait que 4 des 5 `haute` le sont « parce
      qu'elles sont sous l'évier ». Mesuré, les quatre légumes sont
      `etat: frais`, et `urgence()` tranche sur le frais **avant même de regarder
      la zone** : ils seraient tout aussi `haute` dans une cave sèche. Retirer
      « la cause zone » aurait donc laissé le +5 sur l'oignon **intact**, et le
      ticket clos à tort. Le seul `haute` purement dû à sa zone est le sachet de
      pignons — qui n'est dans aucun plat, donc n'avait jamais rien payé.

      **CE QUI A ÉTÉ FAIT À LA PLACE, EN UNE RÈGLE : le score ne paie que la
      barrière rompue** (`etat: entame`). C'est la seule horloge du placard que
      cuisiner arrête, et `garde_manger.py` le disait déjà mot pour mot. Les deux
      exclusions du ticket y tombent ensemble, plus la vraie. L'argument de fond
      est celui que `gardeManger.ts` écrivait en tête depuis T22 : un terme qui
      tire sur 42 % du corpus ne départage rien, quel qu'en soit le motif.

      **L'APP N'ARRÊTE PAS DE LE DIRE, ELLE ARRÊTE DE LE PAYER.** Le frais reste
      dans « À manger en premier » ; le mauvais rangement reste le geste « pomme
      de terre, oignon… — dans un endroit humide (sous-évier) », qui existe
      depuis T31 et que ce ticket n'a donc pas eu à créer. La note de l'écran,
      elle, devenait fausse — « Poser un plat remonte les recettes qui les
      mangent » ne vaut plus que pour les paquets entamés — et a été réécrite.

      **Conséquence, confirmée** : en régime normal le signal ne vient plus du
      placard mais du **dépôt**, c'est-à-dire de l'horloge de T54–T55.

      ⚠ **CE QUE ÇA NE FERME PAS.** Le vrai axe n'est pas l'état, c'est
      l'ubiquité. Le mesurer demanderait de comparer *ce qu'on a* à *ce qu'un
      plat prend*, et le relevé ne porte pas les quantités du frais
      (`par_unite: null`). L'état est le meilleur proxy disponible ; il coûte une
      courgette fraîche qui, elle, mériterait d'être payée — et on la perdra sans
      le voir jusqu'à ce que les quantités existent.

### Trouvé en marge de #50, et corrigé au passage

**UN PLAT SANS ÉTAPES NE POUVAIT JAMAIS ÊTRE TERMINÉ.** « Terminer » est le seul
endroit de l'app où le stock descend, et il ne vivait que dans le mode guidé de
`Cuisiner.tsx` : les **15 plats du corpus sans `steps`** — la bolognaise, le
poulet rôti, la quiche aux poireaux, les lasagnes — s'ouvraient sur leur liste
d'ingrédients et **rien ne les journalisait jamais**. Un trou dans la promesse
centrale de T25–T32, resté invisible parce que le parcours e2e tirait toujours
une carte qui, elle, avait des étapes. Bouché : la fiche sans étapes porte le
même bouton « Terminer » et le même événement.

**ET LE PARCOURS `stock-descend` MENTAIT SUR CE DONT IL AVAIT BESOIN.** Il
affirmait tenir « quel que soit le plat que Poser a tiré » ; sa seconde promesse
— la confiance du placard se dépense — n'a de sens que si le plat **touche** le
garde-manger, ce que **24 des 86 plats** ne font pas. Il passait par un effet de
bord du classement : l'ancien bonus placard remontait les plats à oignon en tête
de la main. T60 ayant cessé de payer l'oignon, il a tiré une quiche aux poireaux
et il est tombé. `poserUnPlat` prend désormais un filtre, dérivé du corpus et non
recopié à la main, et repioche jusqu'à trouver — un parcours qui dépend d'une
propriété doit la demander, sans quoi il teste la chance qu'il a eue.

**Les deux se sont vus le même jour, et pour la même raison** : changer un
classement change ce qu'un parcours traverse. C'est un argument pour garder ces
huit parcours, pas contre.

### Laissé ouvert par #50

- **Les barèmes de stérilisation.** Toutes les fenêtres ci-dessus sont posées à
  vue, comme `equilibre.yaml` avant elles — elles ne font que réordonner des
  dîners. Une exception délibérément non ouverte : `conservation.yaml` documente
  le risque *C. botulinum*, et là un mauvais nombre blesse quelqu'un plutôt
  qu'un classement. NCHFP est la référence nommée. Mais `bocal-sous-pression`
  est `acquis: false` — ça se lèvera avec l'autocuiseur, pas avant.

## Deux surfaces d'approvisionnement — [Workspace#44](https://github.com/chapellu/Workspace/issues/44)

**Le partage n'est pas entre canaux, il est entre la demande planifiée et
l'approvisionnement tout court.** Le ticket demandait « deux surfaces de
courses », la réserve et le frais ; la proposition a été **refusée** :

> *« I think we need to differentiate the ceremony that choose menu and the
> ingredients list that is generated from the rest. The fact that I go to casier
> or a grocery not planned just fill the stock. You are not the only input of it
> et c'est pour ça que j'ai insisté pour consommer le stock d'abord. »*

La cérémonie pose des créneaux, les créneaux font la liste. **Tout le reste est
de l'approvisionnement** — le casier, une épicerie non prévue, le panier vert,
le marché quand rien n'était planifié : *« ça remplit juste le stock »*. Un
canal est un endroit où l'on va, jamais un écran de l'app.

**Et le test permanent que ce ticket ajoute au principe directeur** :
*« encourager une meilleure alimentation, pas augmenter drastiquement ma
consommation ni exploser mon budget »*. **Un mécanisme qui fait monter ce qu'on
achète ou ce qu'on mange a échoué, même s'il est par ailleurs juste.**

### Ce que #44 corrige dans les tickets déjà posés

- **T53 tombe.** Le récapitulatif à deux canaux — *le frais* contre *la
  réserve* — était hérité : #45 ne l'avait pas tranché sur ses propres preuves,
  il le tenait des notes de Workspace#41, qui le tenaient de Workspace#35.
  L'utilisateur : *« as we have not yet integrated channels keep stuff
  simple »*. **Une seule liste, dans `rayons.ordre`, comme aujourd'hui.** La
  seule section qui survit est la **réserve** (T61) et c'est une section par
  *raison*, pas par canal ; qu'elle soit surtout de l'épicerie est une
  coïncidence.
- **T27 se défait, et c'est du code en production.** Rentrer une course crée
  aujourd'hui un lot (`courses.rentrer()` → `entrerAuStock()` → événement
  `entree`) : c'est T25–T32, mergé. La liste redevient un **aide-mémoire** qui
  ne touche plus au stock. **Ordre imposé : T63 avant T62**, sinon l'app se
  retrouve sans aucun moyen de faire entrer de la nourriture.
- **T56 est exaucé.** Il disait « une date par lot, et aucun écran pour la
  saisir — elle n'arrivera que gratuitement ». L'entrée EST cet écran, et la
  date y est effectivement gratuite : les pastilles donnent aujourd'hui, un
  ticket porte sa propre date d'achat.

- [ ] **T61 — La liste n'existe que s'il y a un plan.** Pas de vue permanente
      « ce qui aiderait » à consulter avant de sortir : c'est un écran de
      suggestions d'achat sans repas derrière, exactement la forme qui fait
      grossir un budget. Dans un rayon, la seule aide honnête est *« voilà ce que
      tu as déjà »* — l'inventaire, déjà construit.

      **Les planchers achètent, mais dans cette liste-là**, en une section
      **réserve**. #43 avait tranché que « ces planchers sont sous leur niveau »
      *est* la liste Carrefour ; ce qu'ils n'obtiennent pas, c'est un écran à
      eux. Ce qui leur fait passer le test du budget est un nombre, pas une
      préférence : le `niveau de réappro` de T45 est dérivé de **ce qui a
      réellement été consommé entre deux grosses courses**. Une ligne de plancher
      ne peut donc que restituer ce qui a été mangé — elle est structurellement
      incapable de faire grossir le placard. Un plan qui ne manque de rien mais
      laisse quatre denrées sous leur plancher donne une liste réduite à cette
      seule section : c'est normal, un plan a eu lieu.

- [ ] **T62 — La liste ne touche plus le stock.** *« The list is an help for
      grocery, what actually restock is the scanning of the tickets or
      articles. »* `courses.rentrer()` et `rentrerLesCoches()` cessent d'appeler
      `entrerAuStock()` ; **seule une entrée crée un lot**. Le contrat de T27
      survit intact — le lot porte le poids que son canal lui a donné, le défaut
      par ingrédient reste dérivé du dernier poids vu — et il est même **mieux
      servi**, parce qu'un code-barres ou une ligne de ticket porte un vrai poids
      d'emballage là où la liste portait une estimation tirée d'une recette.

      Conséquence : `coché` redevient de l'ergonomie de magasin sans aucun sens
      pour le stock, et comme la liste n'existe que tant qu'un plan existe, **il
      meurt avec elle**. La question des marques orphelines de T13 disparaît
      plutôt qu'elle n'est résolue. **Ne pas faire avant T63.**

- [ ] **T63 — L'entrée : un geste sur « L'inventaire », des pastilles.** Pas un
      quatrième onglet : l'inventaire est déjà *« le seul écran qui parle du
      dépôt lui-même »*, et une arrivée y voisine naturellement avec le relevé de
      T32 — même écran, même famille de verbes, tous deux disant « voilà ce
      qu'il y a ». Un onglet de plus annoncerait l'approvisionnement comme un
      mode de l'app, ce que T61 refuse.

      **Des pastilles** : une liste courte d'ids `primeur`, ordonnée par ce qui
      est plausible ce mois-ci et par ce qu'on a déjà reçu, **une pastille = un
      lot**, plus une **recherche**. Poids et prix en **champs optionnels** —
      *« simple to get started »*. C'est le chemin **principal du marché**, pas
      un repli : tout est dématérialisé sauf lui, et le seul ticket qu'il donne
      est le pire à lire (court, parfois manuscrit) alors qu'un retour de marché
      fait huit articles de primeur. Sert aussi au panier vert, au jardin et aux
      cadeaux.

- [ ] **T64 — La table apprise : un EAN et un libellé mènent au même id.** Un
      EAN est un nombre, une ligne de ticket est une chaîne, les deux doivent
      atteindre `pates` ou `tomates`. **Une seule table, deux clés.** Open Food
      Facts (ODbL) ne fait que pré-remplir marque, libellé et poids net pour que
      la question soit répondable : il ne connaît rien au vocabulaire du
      catalogue et n'en connaîtra jamais rien.

      **La première rencontre demande une fois** — « Panzani Torsades 500 g →
      c'est quoi ? » avec une liste courte — **et retient pour toujours**. L'EAN
      s'apparie exact ; le libellé s'apparie **flou**, parce que « TOMATES
      GRAPPE » devient « TOM GRAPPE VRAC » le mois suivant : un inconnu propose
      l'id confirmé le plus proche et demande un tap. **La table converge au lieu
      de grossir** — c'est la seule raison pour laquelle un ticket finit par
      battre la saisie. Sans réseau ou sans réponse d'OFF, on retombe sur les
      pastilles de T63.

- [ ] **T65 — L'import du ticket dématérialisé.** Tout est dématérialisé sauf le
      marché. La facture Drive de Carrefour est **lignée en EAN13** (Workspace#29)
      : c'est un **fichier**, donc ni OCR, ni caméra, ni serveur — la plus grosse
      course du mois rentre sans un seul scan. Le ticket de caisse dématérialisé
      en magasin relève du même chemin, à confirmer par Workspace#49.

- [ ] **T66 — Toute arrivée est datée, et le frais gagne enfin une horloge.**
      L'entrée pose la date d'arrivée et le lot atterrit **au garde-manger** ;
      pas de troisième magasin. C'est la date gratuite que T56 attendait : les
      pastilles donnent aujourd'hui, un ticket porte sa date d'achat — donc
      photographier un ticket et le traiter huit jours plus tard **ne fausse
      rien**.

      Ça ne rouvre pas #50, ça atteint la moitié qu'il ne pouvait pas atteindre :
      l'épicerie garde ses trois urgences projetées (T57), mais une arrivée
      périssable cesse d'être figée à une `urgence` dérivée de la zone, **qui ne
      peut pas décroître** — sans quoi l'app crie en mars à propos d'un poireau
      arrivé en septembre. Coût : une fenêtre de vie sur les ~57 ids `primeur`,
      par la méthode propose-puis-valide des `apports`. **Et l'en-tête de
      `garde-manger.yaml` se corrige** : il ne porte plus seulement du « non
      périssable à l'échelle de la semaine » — c'était déjà faux avec les pommes
      de terre sous l'évier.

- [ ] **T67 — Le mode de décrément suit la classe, pas le nombre.** T28 choisit
      le mode selon qu'un chiffre existe. Donnez-lui « TOMATES 1,240 kg » et il
      se met à retrancher des grammes de recette à vos tomates : de la
      comptabilité au gramme, que Workspace#41 exclut, obtenue par la porte de
      derrière.

      **La précision suit le canal, pas le rayon** : quand un canal pèse, on le
      croit (ce qui assouplit « les fruits & légumes ne sont jamais estimés » de
      T30) ; quand il ne pèse pas, `par_unite: null` comme avant. Mais
      *« I will always use full tomatoes not exact weight »*, donc **deux
      nombres, deux métiers** : le **poids** sert à l'historique de prix (T68) et
      au registre de ce qui est entré, **il ne pilote jamais un décrément** ; la
      **quantité de stock** du primeur est ce que l'œil compte — des unités
      entières, ou l'`etat` quand personne ne compte.

- [ ] **T68 — L'historique de prix au kilo, enregistré tout de suite, exploité
      par rien.** Un ticket est le seul objet de tout ce modèle qui sache ce que
      les choses coûtent. **On enregistre le prix sur le lot ; on ne score jamais
      dessus** — scorer le prix ferait choisir la nourriture bon marché contre la
      bonne, ce qui rate l'autre moitié du brief.

      L'objet demandé est un **historique par ingrédient et par unité** — une
      série en €/kg — et **pas** un coût par plat : *« more as an help for future
      grocery to follow prices like how much cost a kilo of tomatoes and when it
      is a good deal »*. C'est un sous-produit d'un chemin qu'on construit de
      toute façon, et il ne se reconstitue pas après coup : on le capture dès le
      premier jour. T67 est ce qui le rend possible — sans poids, pas de €/kg.

- [ ] **T69 — Une entrée n'ajoute que ; elle ne dit jamais « c'est tout ».**
      *« You are not the only input of it. »* Seul le relevé par zone (T32) peut
      affirmer une absence. Six articles scannés sur vingt, c'est une course
      à moitié connue : le reste ressort en confiance qui baisse et en questions
      à la proposition, **jamais en zéro faux**. C'est ce qui garde l'app fausse
      du bon côté — elle demande au lieu d'acheter. Une ligne analysée qui ne
      s'apparie à rien et qu'on n'enseigne pas est un **no-op déclaré** : compté,
      montré, sans lot inventé (T28).

- [ ] **T70 — Après une entrée, l'app se tait.** Aucune re-proposition, aucune
      notification, aucune cérémonie poussée — Workspace#41 l'exclut et une
      relance trois jours plus tard est exactement ça. L'écran de revue se termine
      sur **une ligne qu'on peut ignorer**, et il n'y a **jamais de seconde
      sollicitation**. La vraie réaction est invisible et c'est la bonne : les
      nouveaux lots portent une horloge (T66), donc la passe suivante du rail
      propose autour d'eux toute seule.

- [ ] **T71 — Le lecteur de ticket photographié. Serveur, et pas urgent.** Le
      filet de sécurité quand un magasin ne dématérialise pas. L'app n'a pas de
      back-end, mais vm-main fait tourner un cluster k8s avec Flux et des secrets
      SOPS-age : c'est un coût, pas une impossibilité — *« it can be the first
      server side component but nothing urgent »*. Ce qui le porte est la
      justesse : un écran de revue plein de « TOMAT » déplace le travail au lieu
      de l'économiser.

      **Rien n'est urgent dans le temps** : *« I can take the picture of my
      receipt whenever and wherever I want and always process it when I have
      internet »*. La photo se prend hors ligne en un tap, l'analyse attend le
      réseau — et T66 fait que la date reste juste. **Quoi qu'il lise le ticket,
      sa sortie atterrit dans un écran de revue : elle est proposée, jamais
      crue.**

### Laissé ouvert par #44

- **Le signal « bonne affaire ».** T68 enregistre sans exploiter, et c'est
  délibéré : juger un bon prix demande une référence que seuls quelques mois de
  tickets du foyer peuvent fournir, plus une courbe saisonnière par-dessus. En
  inventer une maintenant donnerait un nombre sûr de lui avec rien derrière.
  *« Start recording data now and the exploitation will come later. »*
- **Le panier vert.** Mis sur le chemin des pastilles **parce qu'**il est prépayé
  et peut ne rien remettre de lisible — mais *« I hope to have a paper with the
  details of what is inside but I'm not sure »*. Parti en recherche sur
  Workspace#49 ; si un papier existe, ce canal change de chemin.
- **Les fenêtres de vie du primeur elles-mêmes.** T66 en a besoin sur ~57 ids :
  même problème que les `apports`, et même goulot — c'est du jugement, pas de
  l'extraction.

## Le chargeur cesse de jeter — [Workspace#41](https://github.com/chapellu/Workspace/issues/41), écart de port n° 2

**L'export est plus riche que l'app, et l'app jette la différence en un seul
endroit.** Le premier écart de port était celui des cinq réglages parsés et
jamais lus (#43, #45, #50) ; celui-ci est de la même espèce mais il se voit à
l'usage, et c'est l'utilisateur qui l'a trouvé en cuisinant, pas un test :

> *« J'ai fait les lentilles et si j'avais suivi bêtement les étapes j'aurais
> attendu 30 minutes que les lentilles soient cuites avant de faire cuire les
> carottes et la quantité à préparer n'est pas affiché dans l'écran. »*

`lentilles-mijotees` porte pourtant `parallel_with: lancer-mijotage` sur l'étape
des carottes, et le texte de l'étape commence par *« Pendant le mijotage : »*.
Le champ est écrit à la main, **validé** par `verifier.py:74`, lu par
`compile.py:304`, exclu de la somme des gestes par `anticipation.py:188`,
exporté sous `enParallele` par `export_json.py:149` — et `Etape` dans
`src/model/types.ts` ne le déclare pas. Le guide a donc fait attendre un temps
que sa propre donnée disait de ne pas attendre.

La mesure, sur les **630 étapes** de `public/cuisine-data.json` (`npm run
chargeur`) :

| Champ exporté | Étapes | Ce que c'est | Lu par l'app |
|---|---|---|---|
| `uses` | **126** | les clés de **ligne** qu'une étape consomme — donc la quantité de l'étape, une fois mise à l'échelle | non |
| `enParallele` | **50** | l'étape avec laquelle celle-ci tourne | non |
| `attente` / `attenteRaison` | **42** / 37 | du temps mort qui a une raison — trempage 720 min, prise au frais 240, repos 10 | non |
| `rattrapage` | **6** | le repli quand l'anticipation a été manquée, avec son `cout_min` et son `effet` honnête | non |
| `ref` | **28 lignes** | la clé de ligne que `uses` vise, quand un plat porte deux fois le même id | non |

**CE TABLEAU A ÉTÉ MESURÉ AVANT LA PR #20**, qui a ajouté 52 entrées, et trois
de ses quatre comptes étaient faux quand ce bloc a été écrit : 419 étapes pour
630, 86 plats pour 138, `enParallele` 42 pour 50, `attente` 30 pour 42. `uses`
(126) et `rattrapage` (6) tenaient par coïncidence — les recettes de #20
n'apportent ni l'un ni l'autre. Les valeurs ci-dessus sont celles du 2026-09-14.

**La cinquième ligne ne figurait pas au ticket, et c'est la plus coûteuse.**
`uses` cite des clés de LIGNE (`ref`), pas des clés d'ACHAT (`id`) — parce
qu'onze plats portent deux lignes d'un même ingrédient, la farine de la pâte et
celle de la crème. `ingredient()` ne lisait pas `ref` : sur 357 références,
**29 réparties sur 9 plats** ne tombaient sur aucun `id`. Livrer `uses` sans
`ref`, c'était livrer un lien mort sur un plat sur quinze, et aucun test ne
l'aurait dit puisque le champ n'existait pas encore. Trouvé en écrivant
`chargeur.test.ts`, pas en relisant le code.

**CE BLOC NE DESSINE RIEN.** Il n'ajoute pas une ligne à l'écran de cuisine, et
c'est sa seule raison de pouvoir être pris maintenant : *comment* montrer deux
étapes simultanées, où mettre la quantité d'une étape et quoi faire d'un
trempage de douze heures sont trois questions ouvertes sur
[Workspace#57](https://github.com/chapellu/Workspace/issues/57) et
[#58](https://github.com/chapellu/Workspace/issues/58). Aucune d'elles ne peut
être répondue par un écran qui n'a pas la donnée. On rend donc la donnée
disponible et testée, et les écrans suivent quand la carte a tranché — le même
ordre que T46 avant T42–T45.

- [x] **T72 — Le modèle d'étape retrouve ses quatre champs.** `Etape` déclare
      `uses`, `enParallele`, `attente`, `attenteRaison`, `attenteSouple` et
      `rattrapage` ; `chargerEtape` les lit. Rien d'autre ne change.

      **Un cinquième champ s'est ajouté en cours de route : `Ingredient.ref`**,
      sans quoi `uses` ne se résout pas — voir plus haut. Ce n'est pas un
      élargissement du ticket, c'est la même faute : un champ que l'export porte
      et que le chargeur jette.

      **`uses` est `string[] | null` et PAS `string[]`.** `[]` dit « rien à
      verser ici » — on remue, on enfourne ; `null` dit « la recette n'a pas
      encore le lien ». Mesuré : 406 `null`, 98 `[]`, 126 qui citent. Aplatir
      les deux premiers ferait promettre à un écran qu'une étape ne consomme
      rien alors qu'on l'ignore — exactement le mensonge plausible que ce
      chargeur existe pour attraper. `export_json.py` le disait déjà en
      commentaire ; c'est maintenant tenu des deux côtés.

      **`enParallele` se vérifie dans `plat()`, pas dans `etape()`** : une étape
      seule ne peut pas savoir si sa cible existe. Un id mort ne lèverait rien,
      il produirait un appariement silencieusement vide — le bug d'origine,
      revenu par une autre porte. Éprouvé non vide : le test falsifie un lien et
      attend le refus.

      **Le chargeur traduit un `cout_min` en `coutMin`**, seul snake_case que
      l'export laisse passer, parce qu'`export_json.py` recopie l'objet YAML du
      rattrapage tel quel au lieu de le recomposer champ par champ. Corrigé côté
      chargeur plutôt qu'en amont : c'est là qu'est la frontière, et le ticket
      avait promis de ne rien régénérer.

      **Une règle du corpus réapprise en rougissant.** « Deux lignes d'un même
      id portent toujours deux `ref` » est faux : `petits-pots-creme-glacee` et
      `quiche-faisselle-cebettes` doublent un id sans porter le moindre `uses`.
      `verifier.py:231` ne réclame un `ref` que là où une étape cite une ligne —
      sans citation, rien n'a besoin d'être distingué. Onze plats doublent un
      id, neuf ont des `uses`, et la promesse ne porte que sur ces neuf.

      Portes : typecheck, 578 tests (11 nouveaux), build, 18 e2e,
      `catalogue:verifie` 0 erreur. `npm run chargeur` imprime les tailles et le
      témoin : sur `lentilles-mijotees`, 47 min de somme brute contre 32 hors
      étapes parallèles, pour un plat déclaré à 40 — l'écart que l'utilisateur a
      payé en attendant. **Le bloc ne le répare pas**, il rend la donnée
      lisible ; le guide est Workspace#57.

      **Pas d'union, et c'est la règle du fichier qui le dit** : *« UNE UNION EST
      UNE PROMESSE QUE L'EXPORT NE CHANGERA PAS »*, donc on n'en fait que là où
      le code BRANCHE sur la valeur. `attenteRaison` (`trempage`,
      `refroidissement`, `prise-au-frais`, `repos`) reste `string` — le jour où
      le corpus en gagne une cinquième, l'app doit l'afficher, pas planter.
      `rattrapage` est un objet, pas une chaîne : `{action, coutMin, effet}`.

      **`uses` garde son nom anglais.** Tout le reste du modèle miroite la clé
      JSON (`porteAssaisonnement`, `enfantDes`) et renommer ici en `consomme`
      ferait de cette ligne la seule à mentir sur sa source. Le coût est une
      incohérence de langue déjà présente dans l'export ; le corriger est un
      geste de corpus, pas de chargeur.

      **Une promesse à tenir par un test, et une seule qui vaille :**
      `enParallele` **désigne une étape du même plat, et une étape antérieure**.
      `verifier.py` le garantit à l'écriture, mais rien ne le garantit à la
      lecture, et une référence pendante casserait silencieusement le premier
      écran qui s'en sert — c'est-à-dire pas celui-ci, donc personne ne le
      verrait. Le test balaie les 86 plats et résout les 42 références. Deuxième
      promesse, du même genre bon marché : chaque id de `uses` existe dans les
      `ingredients` du plat.

      Mesurer AVANT d'écrire le compte dans le test : les 126 / 42 / 30 / 6
      ci-dessus viennent de `public/cuisine-data.json` au 2026-09-12 et
      bougeront dès que #47 dictera les 15 plats du répertoire. Un test qui
      **imprime** les tailles à côté de ses promesses vieillit mieux qu'un test
      qui les code en dur.

- [x] **T73 — La provenance traverse l'export, et se lit sur la fiche.**
      *« L'origine je parlait de la provenance (auteur, ouvrage, url) »*
      (2026-09-12,
      [Workspace#56](https://github.com/chapellu/Workspace/issues/56)). Le
      `source:` des recettes n'est **pas exporté du tout** : c'est le seul champ
      de ce bloc qui manque des deux côtés.

      Mesuré le 2026-09-14 : **117 plats sur 138 portent un `source:`** (le
      ticket disait 65 sur 86, d'avant la PR #20), et les 21 autres sont
      exactement les plats du foyer — les 15 de `_repertoire.yaml` plus
      `gratin-de-pates-tomates`, `lentilles-mijotees`, `omelette-courgettes`,
      `ratatouille-minute`, `reste-de-la-veille`, `veloute-de-courgettes`.
      **Ce fait-là a survécu à 52 recettes de plus, à l'identique** — c'est le
      seul du bloc que la mesure n'a pas démenti. Sur les 117 : `author` 117,
      `work` 117, `encoding` 117, `source_id` 116, `page` 112, `saison` 64,
      `url` **5**.

      **`work` est déjà une phrase affichable, page comprise** — *« La cuisine
      bio du quotidien, Terre vivante, p. 116 »*. Donc pas de gabarit à
      composer : `author` + `work`, et l'`url` quand elle existe. `page` reste
      structuré et non affiché — il double `work`.

      **Les 21 plats du foyer disent « recette du foyer »**, ils ne se taisent
      pas. Le silence se lirait comme une donnée manquante alors que c'est une
      réponse : ces plats n'ont pas de source parce qu'ils sont à nous. (Retenu
      contre l'autre option — ne rien afficher — parce qu'un champ vide sur un
      quart du catalogue ressemble à un bug.)

      **CRÉDITER N'EST PAS REPUBLIER, et c'est ce qui autorise ce ticket.** Le
      cadre de Workspace#26 interdit de recopier la prose et les photos, jamais
      de nommer l'auteur ; les 65 recettes portent d'ailleurs chacune la trace
      de leur conformité dans `encoding: re-worded structured steps; no original
      prose or photos`. Les 5 `url` pointent là où #26 a délibérément laissé la
      prose — *« les étapes restent donc à leur place — sur le blog, derrière le
      champ `url` »* : y renvoyer est le comportement voulu.

      **`saison` arrive gratuitement avec le bloc, et ne doit rien piloter.**
      64 valeurs entrent dans le modèle ; Workspace#41 a tranché que la
      saisonnalité roule sur le plancher (#43) et pas sur la planification. Donc
      un no-op **déclaré** : parsé, jamais lu par le score. L'écrire en
      commentaire, sinon le prochain lecteur le branchera en croyant bien faire.

      **La porte qui mord ici : `catalogue:verifie`.** Toucher
      `export_json.py` oblige à régénérer `public/cuisine-data.json` **et à le
      committer** — la porte compare au JSON commité, et elle rougit jusque-là.
      Ce n'est pas une panne.

      **Fait. Le code dit `credit()`, pas `provenance`** : le mot était déjà
      pris par `provenanceIngredient`, qui répond à une tout autre question —
      d'où sort un ingrédient, du placard ou des courses. L'utilisateur dit
      « provenance » pour l'auteur ; deux sens du même mot dans un même fichier
      se confondent toujours à la relecture.

      **Le crédit FERME la fiche, il ne l'ouvre pas.** On vient y lire des
      quantités, pas une bibliographie. Il est discret et lisible — créditer à
      demi ne crédite pas — et il ne prend la place de rien.

      **`page` et `source_id` restent hors de l'export.** `work` porte déjà la
      page ; deux orthographes du même nombre finissent par diverger, et
      `source_id` est une clé de corpus, pas une chose à lire. Sortent :
      `auteur`, `ouvrage`, `url`, `saison`.

- [x] **T74 — La vaisselle du plat, en tête de fiche.** *« J'aimerai bien aussi
      que tu m'indique quel outil utiliser et de quelle taille. »* La moitié de
      la réponse est déjà calculée et jamais montrée : `plat.vaisselle` est
      résolu sur **44 plats sur 86**, avec la taille dans le libellé —
      `sauteuse 28 cm` (30), `cocotte 7,5 L` (12),
      `casseroles 2,6 L / 1,6 L` (2).

      Aujourd'hui l'écran montre `chauffeDe()` à la place, qui écrase `needs` en
      un niveau de feu et **jette l'ustensile** : `simmer-large` devient « Feu
      vif » et la cocotte de 7,5 L que ça désigne disparaît.

      Une ligne « à sortir avant de commencer », sur la fiche et non sur
      l'étape. **Ça ne préjuge pas de
      [Workspace#57](https://github.com/chapellu/Workspace/issues/57) ni de
      [#59](https://github.com/chapellu/Workspace/issues/59)** : l'outil *par
      étape* demande une règle de résolution (quel ustensile quand trois
      portent la même capacité, et lequel selon la taille du lot) et cette
      règle n'est pas tranchée. Le `vaisselle` du plat, lui, est déjà résolu par
      le compilateur — on l'affiche, on ne le calcule pas.

      **À MESURER AVANT D'ÉCRIRE UNE PHRASE SUR `facteurMax`** : la fiche dit
      déjà *« on en cuisine M »*, et `vaisselle.facteurMax` dit à partir de quel
      facteur le lot ne tient plus dans le récipient. Avant d'ajouter un
      avertissement, chercher **qui lit déjà `facteurMax`** — si `calcul.ts`
      plafonne l'échelle en amont, le cas ne peut pas se produire et la phrase
      serait un ornement. Le dépôt s'est déjà trompé quatre fois en croyant un
      commentaire plutôt que le code.

      Les 42 plats sans `vaisselle` ne montrent rien. Silence délibéré, pas
      oubli : le compilateur n'a pas trouvé d'ustensile à nommer, et en inventer
      un serait pire que se taire.

      **Fait — et la mesure exigée a bien changé le ticket.** `facteurMax` est
      lu à TROIS endroits, et deux l'écrivent déjà à l'écran :
      `parts.vue.cuisson()` dit « ⚠ Ça ne tient pas dans {label} — ×N au plus »
      et `offres.reserves()` dit « il faut deux tournées ». L'avertissement
      n'était donc pas à ajouter, il existait — et `vaisselle.label` était déjà
      affiché, **mais seulement quand ça déborde**. Ce qui manquait n'était pas
      l'alerte : c'était le nom de l'ustensile QUAND TOUT VA BIEN. La tête de
      fiche ne dit donc rien du débordement ; en faire un troisième libellé du
      même fait était précisément l'ornement que le ticket redoutait.

      Mesuré : **66 plats sur 138** portent une vaisselle (le ticket disait
      44 sur 86) — `sauteuse 28 cm` (49), `cocotte 7,5 L` (15),
      `casseroles 2,6 L / 1,6 L` (2). Les 72 autres se taisent.

      **Un bug latent réparé au passage, et c'est `ref` qui le permet.** La
      liste d'ingrédients de la fiche portait `key={x.id}` : sur les onze plats
      qui doublent un id — la farine de la pâte et celle de la crème — React
      recevait deux fois la même clé. Rien ne pouvait le corriger avant T72,
      puisque la clé qui les distingue n'existait pas côté app.

      Portes pour T73 + T74 : typecheck, 588 tests (10 nouveaux), build,
      **21 e2e** (3 nouveaux, `fiche-provenance.spec.ts`), `catalogue:verifie`
      0 erreur avec le JSON régénéré et commité.

### Laissé ouvert par ce bloc

- **Tout l'affichage du modèle d'étape.** T72 rend `uses`, `enParallele`,
  `attente` et `rattrapage` lisibles par l'app et n'en montre aucun. Le guide
  reste un curseur linéaire qui additionne des minutes superposées : sur
  `lentilles-mijotees`, trois étapes de 30 + 15 + 2 face à un plat déclaré à
  40 min dont 10 actives, donc un « reste 47 min » faux. C'est Workspace#57.
- **La quantité par étape**, qui est `uses` × le facteur que l'écran tient déjà.
  Workspace#58 doit d'abord dire si elle s'affiche toujours ou à la demande —
  la thèse de l'écran est que *« tout ce qui n'est pas l'étape en cours est du
  bruit »*, et la quantité, elle, **est** l'étape en cours.
- **L'outil par étape**, gaté sur la règle de résolution de Workspace#59.
- **L'alarme du minuteur.** Zéro occurrence de son, de vibration ou de
  notification dans tout `src/` : elle n'a jamais été câblée. Le modèle du
  minuteur est sain — une échéance, pas un compteur, précisément pour survivre
  à un téléphone verrouillé — seul l'avertissement manque, et ce qu'un PWA peut
  faire écran verrouillé se mesure sur le téléphone avant de se promettre :
  Workspace#61.
- **La validation d'une cuisson sans créneau**, qui est la cause du stock qui ne
  descend pas et qui touche au modèle, pas au chargeur : Workspace#60.

### Le vocabulaire ne nommait que ce qu'on cuisine — T75

**Un troisième écart de port, trouvé par un ticket de caisse.** Les deux
premiers venaient de l'export ; celui-ci vient de la maison. Un ticket Grand
Frais réel (samedi 2026-09-12, 12 articles, 71,74 €, transcrit dans
`chapellu/Workspace`, `docs/supply/tickets/`) a été résolu à la main contre les
272 ids d'ingrédient du catalogue : **7 lignes sur 11 ne tombaient sur aucun
id** — melon, raisin de table, mirabelle, framboise, nectar de mangue, rôti de
veau, saucisson sec.

Aucune n'est un oubli de saisie. Ce sont toutes des choses **qu'on ne cuisine
pas** : des fruits mangés crus, de l'apéro, et une viande qu'aucun des 138 plats
n'emploie. C'est la définition d'un vocabulaire de RECETTES — il ne nomme que ce
qui passe par une casserole, et il laisse sans nom la moitié d'un panier. Or
`rayons.yaml` dit lui-même, depuis le premier jour, qu'il est *« the cheap
stand-in for the typed ingredient vocabulary the corpus actually needs »*, et le
relevé du 26/08 avait déjà dû l'élargir une première fois pour que le
garde-manger puisse pointer vers les mêmes mots que la liste de courses.

**Ce ticket est la seconde fois, et la première où c'est une ARRIVÉE qui nomme.**
Sans ces ids, la table apprise de Workspace#44 (clé EAN exacte, clé libellé
floue) n'a, sur un canal sans EAN, **aucune cible vers laquelle converger** pour
la moitié d'un ticket : ce n'est pas un problème d'appariement, c'est un manque
de vocabulaire, et il se règle par de la saisie.

- [x] **T75 — Le vocabulaire nomme ce qui entre dans la maison.** Sept ids
      ajoutés à `rayons.yaml` : `melon`, `framboises`, `raisins`, `mirabelles`
      au primeur, `roti-veau` et `saucisson-sec` à la boucherie, `nectar-mangue`
      à l'épicerie — première boisson du vocabulaire, rangée là faute de rayon
      pour elles, comme les cueillettes sont au primeur faute de rayon
      « cueillette ».

      **Ces ids ne servent aucune recette, et c'est le point.** `raisins` et
      `mirabelles` sont le frais dont `raisins-secs` et `pruneaux` sont le sec —
      deux produits, deux lignes de courses, même règle que
      `tomates`/`tomates-sechees`. `roti-veau` n'est PAS aliasé sur `roti-porc` :
      le catalogue ne cuisine aucun veau, et un rôti de veau ne répond pas à une
      recette qui veut du porc.

      Le lecteur existe déjà : `contexte().rayonDe()` rend `null` sur un id
      inconnu, et `verifier_garde_manger` refuse une denrée que le vocabulaire
      ne nomme pas — donc ces sept produits **ne pouvaient pas être stockés**
      avant ce ticket. `src/model/vocabulaire.test.ts` épingle le ticket entier
      comme corpus : sur l'export d'avant, il rougit sur exactement ces 7 lignes.

      **La douzième ligne reste non résolue, exprès.** `MELANGE VITALITE + 500`
      est coupé à 22 caractères et vise trois ids existants qui ne désignent pas
      la même chose (`fruits-secs-melange`, `fruits-secs-panaches`,
      `cocktail-fruits`). Le test épingle l'ambiguïté au lieu de la trancher :
      choisir ici serait une décision déguisée en saisie, et c'est le travail de
      T64 — avec une question à l'utilisateur, pas une heuristique.

      **Ce que ce ticket NE fait pas** : il ne range rien dans un stock. Le
      relevé du garde-manger reste daté du 2026-08-26 et le rester est ce qui le
      rend honnête ; les douze articles du 12 septembre n'ont toujours pas
      d'endroit où exister tant que le bloc T61–T71 n'est pas construit.

## Un plat proposé est un plat qu'on peut faire — écart de port n° 3

**Trouvé à l'usage, à l'heure de cuisiner, et pour la deuxième fois :**

> *« J'ai un autre soucis. Tu m'as encore fourni une recette sans étapes.
> Corrige moi ça tout de suite. »* (14/09/2026, devant `gnocchis-poelees`)

**Le mot qui compte est « encore ».** #50 avait déjà croisé ces plats-là — *« un
plat sans étapes ne pouvait jamais être terminé »* — et avait réparé le **bouton**
sans voir que le trou était la **recette**. La fiche s'ouvrait donc proprement,
journalisait proprement, et ne disait toujours pas comment faire le plat.

**Deux causes indépendantes, et il fallait les deux pour arriver à l'écran.**

**1. Quinze plats étaient entrés « niveau plan » et y étaient restés.**
`_repertoire.yaml` a été saisi exprès sans étapes — *« pour planifier et faire
les courses, on n'a pas besoin de la recette »* — et c'est ce raccourci qui a
permis d'atteindre les trente plats sans lesquels le choix ne veut rien dire. La
dette était **visible** : `verifier.py` l'imprime à chaque passage dans sa
dernière ligne (« 138 recettes · 123 cuisinables, 15 au niveau plan »). Elle
n'était réclamée par personne.

**2. L'app savait, et ne s'en servait pas.** `catalogue.py` le dit en une ligne
depuis le début — *« a plan-level entry has no steps: it can be planned, not
cooked »* —, `export_json.py:241` sort le booléen, `catalogue.ts:301` le lit,
`types.ts:252` le déclare. **Personne ne le lisait.** Il traverse la frontière
depuis le 2026-08-19 (T3, le ticket qui a construit le chargeur) : vingt-six
jours de donnée portée jusqu'à l'écran et ignorée une fois arrivée. C'est
exactement l'écart de port n° 2, refait un cran plus haut — T72 rattrapait les
champs d'une étape, celui-ci rattrape le champ qui dit s'il y a des étapes.

- [x] **T76 — Les quinze plats du répertoire reçoivent leurs étapes.** 62
      étapes écrites sur les quinze, `uses:` compris, ce qui fait passer le
      corpus de **630 à 692 étapes**, `uses` de 126 à **179**, `enParallele` de
      50 à **58**, et les plats au niveau plan de 15 à **0** (`npm run
      chargeur`, `npm run catalogue:verifie`).

      **Le temps déclaré est devenu vérifiable, et il vérifie.** Sur les quinze,
      la somme des étapes **hors parallèle** tombe exactement sur le
      `time_min_total` déjà annoncé — 25 pour les gnocchis, 80 pour le poulet,
      45 pour la soupe. Ce n'est pas une coïncidence, c'est la contrainte qu'on
      s'est donnée en les écrivant : un plat dont les étapes ne totalisent pas
      ce que la carte promet fabrique la plainte des lentilles, où le guide
      annonce 40 min et fait attendre 47.

      **ÉCRIRE LES ÉTAPES A FAIT TOMBER UNE ERREUR QUE LEUR ABSENCE CACHAIT.**
      `chili-sin-carne` s'est vu refuser au chargement : *« le lot courant (×1 de
      6 parts) ne tient pas dans casseroles 2,6 L / 1,6 L »*. Le contrôle de
      contenance ne s'arme qu'à partir des `needs:` des étapes — pas d'étapes,
      pas de récipient, pas de contrôle : les quinze plats passaient parce qu'ils
      ne demandaient rien. Et le refus était **juste dans sa mécanique et faux
      dans sa conclusion** : la casserole ne tient pas six parts de chili, mais
      elle ne tient jamais le chili — elle tient le riz posé à côté.
      `charge_partielle: true` est précisément le champ écrit pour ça, et il est
      posé sur les cinq casseroles annexes (les quatre riz, le panier vapeur du
      brocoli). Dix autres recettes du corpus l'employaient déjà.

      **Ce que ces étapes sont, et ce qu'elles ne sont pas.** Les quinze plats
      sont **les plats du foyer** — ce sont exactement les 15 des 21 sans
      `source:` de T73. Personne d'autre n'a de version à créditer, donc ces
      gestes sont des **hypothèses de travail**, au même titre que les quantités
      que l'en-tête du fichier annonce déjà comme « à corriger par
      l'utilisateur ». Elles sont écrites pour être contredites geste par geste,
      pas pour faire autorité. Aucune composition n'a été touchée : pas un
      ingrédient ajouté, pas une quantité changée — la béchamel des lasagnes se
      monte donc farine-dans-le-lait-froid, sans beurre, parce que c'est ce que
      la liste de courses porte.

- [~] **T77 — `cuisinable` cesse d'être décoratif.** *Filtre posé le 14/09,
      **retiré le 15/09** : l'utilisateur a choisi le troisième chemin. Ce qui
      survit du ticket, c'est que le champ soit lu — il l'est, par la carte et
      par la fiche, et le chargeur refuse maintenant un export où il contredit
      `steps`. Ce qui tombe, c'est le filtre.*

      **POURQUOI LE FILTRE ÉTAIT LE MAUVAIS OUTIL, alors qu'il citait T33 pour
      se justifier.** T33 dit qu'on ne montre pas un plat qu'on ne peut pas
      **exécuter**. Un plat sans recette écrite s'exécute très bien : ce sont
      les plats du foyer, la maison sait les faire. Ce qui manque est le
      pas-à-pas, pas le dîner. Le ticket a lu « qu'on ne peut pas exécuter »
      comme « dont l'app n'a pas les étapes », et ce n'est pas la même chose.

      Et T33 dit par ailleurs l'inverse, explicitement, sur les paris :
      *« retirer ces plats ferait rétrécir les propositions à mesure que la
      confiance vieillit »*. Filtrer rétrécissait la semaine pour une lacune de
      saisie.

- [x] **T78 — Proposer en le disant.** *« Proposer en le disant »* (15/09/2026).
      Le troisième chemin, celui que T76 et T77 laissaient ouvert. Le filtre
      sort de `convient()` ; `sansRecette()` dans `cuisiner.vue.ts` le remplace,
      et c'est la **même règle pour les deux écrans** — la carte dans « Poser »
      et le fil, la fiche dans « Cuisiner ». Une seule fonction, parce que c'est
      exactement la raison d'être de `ui/Cartes.tsx` : *« deux écrans qui
      proposent le même plat en n'en disant pas la même chose »*.

      **CE QUI MANQUE EST LA RECETTE, PAS LE PLAT, et la phrase le dit dans cet
      ordre.** Le temps, les quantités et les apports viennent du même catalogue
      que les autres et ont passé le même `verifier.py`. « Plat incomplet »
      salirait des données qui ne le sont pas. Un test épingle le vocabulaire —
      la phrase doit parler de *recette*, *étapes* ou *pas-à-pas*, et jamais
      d'*incomplet*, d'*invalide* ou de *manquant* : c'est précisément ce que ce
      ticket décide, donc c'est ce qui doit rougir si quelqu'un le réécrit.

      **NI ALERTE NI BANDEAU.** Sur la carte, la mention partage la ligne du
      temps et du coût en articles — même taille, même gris : c'est une
      propriété du plat, pas un incident, et on la lit **avant** de poser, seul
      moment où elle change une décision. Sur la fiche, elle se pose entre le
      titre et les quantités, sur la surface neutre de `.co-sortir` — au-dessus,
      parce qu'un écran qui se tait sur ce qui lui manque se lit comme un écran
      cassé, et en bas près du bouton elle ressemblerait à un avertissement de
      dernière minute.

      **UNE SEULE VÉRITÉ, TENUE À LA FRONTIÈRE.** `sansRecette()` lit
      `cuisinable` et non `steps.length`, parce que c'est le catalogue qui porte
      la définition (`est_cuisinable()`) et que la redériver la ferait diverger
      le jour où elle bougera. Pour que ce choix soit sûr, `lireCatalogue` refuse
      désormais un export où les deux se contredisent — **dans les deux sens**,
      parce qu'ils mentent différemment : un plat qui a ses étapes et se déclare
      non cuisinable afficherait « sans recette écrite » au-dessus d'un guide
      complet ; l'inverse rouvre la plainte du 14/09.

      **LA PROMESSE DE CORPUS DE T77 A ÉTÉ RETIRÉE, ET C'EST LE CŒUR DE LA
      DÉCISION.** « Aucun plat ne peut se cuisiner sans étapes » interdisait de
      **livrer** une saisie « niveau plan ». La garder en même temps que
      l'affichage rendrait l'affichage inatteignable pour toujours — du code mort
      protégé par un test qui garantit qu'on ne l'atteindra jamais. Ce qui reste
      est plus faible et plus juste : le drapeau et les étapes disent la même
      chose. **La saisie en trente secondes redevient utilisable de bout en
      bout**, ce qui était son but.

      **Éprouvé jusqu'à l'œil, sur un catalogue truqué.** Le corpus n'a plus un
      seul plat sans étapes depuis T76 : un parcours écrit dessus serait vert
      sans rien traverser, et **le resterait si on retirait l'affichage**.
      `e2e/sans-recette.spec.ts` intercepte donc `/cuisine-data.json` et rend un
      corpus ramené au niveau plan — l'état dans lequel `_repertoire.yaml` a vécu
      un mois. Deux détails qui ont coûté : le **service worker** sert le vrai
      catalogue depuis son précache et rendrait le parcours vert pour la mauvaise
      raison (`test.use({ serviceWorkers: "block" })`), et **tous** les plats
      sont truqués plutôt qu'un seul, sinon le parcours dépendrait du score pour
      que le bon plat tombe dans la main — la dépendance cachée que #18 a déjà
      fait payer une fois.

- [x] **T79 — Un parcours ne code pas la date en dur.** Trouvé en faisant
      tourner les portes le 15 au matin : les **trois** tests de
      `fiche-provenance.spec.ts`, écrits et verts la veille, tombaient tous sur
      *« Le diner du 2026-09-14 est sorti de la semaine affichée »*. Rien n'avait
      changé dans l'app — le lien profond portait `/2026-09-14/`, et la semaine
      affichée se calcule autour d'aujourd'hui.

      C'est la faute que `parcours.ts` raconte déjà à propos de `convient` — *un
      parcours qui dépend d'une propriété doit la DEMANDER* — appliquée au temps.
      `aujourdhuiISO()` vit maintenant à côté d'elle, avec le même calcul local
      que `jourISO` côté app.

      **Un test qui pourrit pendant la nuit est pire qu'un test absent** : il
      était vert au moment d'ouvrir la PR #24, et rouge avant qu'elle soit
      relue.

### Ce que cet écart laisse ouvert

**Les trois chemins ont été écrits, et le troisième a gagné.** T76 donne leurs
étapes aux quinze ; T77 filtrait, et a été retiré ; T78 propose en le disant.
Le raccourci de saisie est de nouveau utilisable de bout en bout.

**Ce qui n'est PAS résolu : rien ne réclame jamais les étapes d'un plat entré au
niveau plan.** L'app le dit désormais à qui ouvre la fiche, ce qui est
honnête ; elle ne le dit à personne au moment où on pourrait y remédier, c'est-
à-dire à froid. Un plat peut donc rester « sans recette écrite » indéfiniment
sans que ça gêne assez pour être corrigé — c'est exactement ce qui s'est passé
pendant un mois, à ceci près que ça se voyait encore moins.

**Personne ne lit la dernière ligne de `verifier.py`.** Elle disait « 15 au
niveau plan » à chaque passage du CI, pendant vingt-six jours, et le CI était
vert — parce que c'est un compte, pas une erreur. Un chiffre qu'on imprime sans
qu'il fasse rougir quoi que ce soit est un chiffre qu'on cesse de lire. Le test
de `catalogue.test.ts` est ce qui le rend maintenant contraignant côté app ;
côté catalogue, la ligne reste décorative.

## Nommer le plat qu'on a déjà en tête

**Trouvé en relisant ce que l'app sait faire, le 15/09/2026 :**

> *« Est-ce que tu as rajouté l'option pour chercher une recette ? »*
> — puis, devant les deux formes proposées : *« Il me faudrait les deux mais
> commence par 1 et oui il faut montrer le détail je suis d'accord. »*

**Non. Et rien au backlog ne s'en approchait.** Le seul mot « recherche » écrit
jusqu'ici est celui de **T63**, qui porte sur les ids `primeur` d'une arrivée de
marché — l'entrée du stock, pas le choix du dîner.

**L'app est bâtie pour PROPOSER, et c'est son cœur.** « Poser » tire **quatre
cartes sur cent trente-huit plats**, avec une garantie de variété et un score
qui dit ce que chacune coûte ici. Le Fil enchaîne ces mains créneau par créneau.
C'est le bon outil pour *« qu'est-ce qu'on mange »*, et c'est toute la promesse
du comptoir.

**Mais « je sais déjà ce que je veux faire » n'a AUCUN chemin.** Aucun écran ne
liste les cent trente-huit plats, et rien ne permet d'en taper le nom. Envie de
gnocchis ce soir : repiocher jusqu'à ce qu'ils tombent — et ils peuvent ne
jamais tomber, puisque le score les écarte peut-être exprès, pour un ingrédient
dit absent ou un féculent déjà servi. **L'outil ne dit pas non ; il ne dit
rien**, ce qui est la façon la plus coûteuse de refuser.

- [x] **T80 — Chercher, dans « Poser ».** Un champ au-dessus des cartes, la
      recherche prend la place de la main tant qu'elle dure, et **le plat trouvé
      est une carte entière** — ce qu'il consomme, ce qu'il produit, ce qu'il
      ajoute au panier — avec le bouton pour le poser.

      **ON MONTRE LE PLAT ÉCARTÉ, ET ON DIT POURQUOI** (*« oui il faut montrer le
      détail »*). C'est la règle de T78 appliquée à la recherche : on ne retire
      pas ce que quelqu'un vient de NOMMER. Quatre raisons possibles, dites en
      toutes lettres sur la carte — *« c'est déjà le dîner de jeudi »*, *« prévu
      pour le goûter, pas pour le dîner »*, *« vous avez dit qu'il n'y avait plus
      de bœuf haché »*, *« cuisiné il y a moins de 10 jours »* — et le bouton
      devient **« Poser quand même »** sans jamais se désactiver. Le taire
      laisserait croire que le plat n'existe plus ; le montrer sans le poser
      serait un filtre poli, c'est-à-dire le chemin que T78 a écarté.

      **UN SEUL ENDROIT DIT POURQUOI UN PLAT N'EST PAS PROPOSÉ.** `offre` portait
      son prédicat dans sa chaîne ; il est coupé en `comptoir(jeu, choix, slot)`,
      qui rend `ecarts` et `noter`, et `offre` filtre désormais **sur la liste
      que l'écran affiche**. Deux listes auraient divergé au ticket suivant, et
      la divergence se serait lue comme un écran qui ment sur sa propre décision.
      Un test tient l'équivalence dans les deux sens, sur les 138 plats, avec les
      deux ensembles vérifiés non vides. `noter` ne filtre rien, exprès : c'est
      ce qui permet de chiffrer un plat que l'offre a écarté.

      **LE COOLDOWN EST AJOUTÉ PAR LA RECHERCHE, PAS PAR LE COMPTOIR**, parce
      qu'il écarte de la **main** et non de l'**offre** — le mettre avec les
      autres aurait cassé l'équivalence ci-dessus. Et c'est souvent LUI la vraie
      réponse à « pourquoi ne me l'a-t-on jamais proposé ».

      **L'ORDRE NE DÉPEND PAS DU SCORE, ET C'ÉTAIT LA DÉCISION DU TICKET.**
      Trier les trouvailles par note aurait donné deux réponses différentes à la
      même question sur deux créneaux — l'inverse exact de ce qu'on attend d'une
      recherche, qu'on ouvre justement parce qu'on a déjà décidé. On trie par ce
      que la frappe dit (le titre commence par ce qu'on a tapé, puis son premier
      mot, puis le reste) et on départage alphabétiquement. Ce que le plat vaut
      ICI reste écrit sur sa carte, où il a toujours été.

      **Mesuré sur les 138 titres, et les seuils en viennent :** « salade » 11,
      « poulet » 7, « riz » 4, « gratin » 3, « gnocchi » 1 — d'où le plafond à
      **huit cartes**, qui ne coupe presque jamais et dit combien il a laissé
      quand il coupe. « a » en ramènerait **83** et « e » **34** — d'où les
      **deux caractères** minimum : une lettre ne cherche pas, elle feuillette.
      Par **début de mot** et non par sous-chaîne : « ri » vaut 7 plats par
      préfixe contre 24 par sous-chaîne, et les 17 autres sont des « grillées »,
      des « frisé », des « crémeux » — une liste qu'on ne s'explique pas est une
      liste qu'on cesse de lire. **Titres seulement** : chercher dans les
      ingrédients répondrait à « qu'est-ce que je peux faire avec ce qui me
      reste », qui est une autre question, et à laquelle la proposition répond
      déjà mieux en notant l'écoulement.

      **LE CHAMP PASSE DEVANT LA FILE DE QUESTIONS.** Le réserver aux créneaux
      sans question l'aurait retiré exactement quand il sert le plus : sur une app
      neuve, tout central est inconnu, donc la première passe EST une file de
      relevés. Quelqu'un qui sait déjà ce qu'il veut faire n'a aucune raison de
      les payer d'abord. La question n'est pas annulée, elle attend — elle revient
      dès que le champ est vide, et le parcours e2e le vérifie dans les deux sens.

      Le coût du découpage a été mesuré (`npm run perf`) : `offre()` passe de
      **8,5 à 8,7 ms** sur un créneau, soit 83 → 85 µs par carte. Dans le bruit.

- [x] **T81 — « Le répertoire » : les 138 plats, consultables.** La seconde
      moitié de la demande du 15/09 — *« il me faudrait les deux »*. T80 sert
      celui qui a un nom en tête ET un créneau sous les yeux ; il ne sert pas
      celui qui veut **voir ce que la maison sait faire**, ni relire une recette
      un dimanche après-midi sans rien planifier du tout.

      **CE N'EST PAS UN CINQUIÈME ONGLET PAR DÉFAUT, ET C'EST LA VRAIE QUESTION
      DU TICKET.** L'app a quatre facettes et T61 a refusé d'en ajouter une pour
      l'approvisionnement, au motif qu'un onglet annonce un MODE. Un répertoire
      consultable est le premier écran de l'app qui ne servirait **aucune
      décision de la semaine** — il se lit, il ne pose rien — et c'est
      précisément ce qui en fait une décision de **shell** et pas seulement un
      ticket de cuisine. À trancher avant d'écrire une ligne : est-ce une entrée
      de « La cuisine », un geste sur « Aujourd'hui », ou autre chose ?

      Ce que T80 lui laisse déjà tout fait : `trouver()` (la frappe, les
      accents, l'ordre), `comptoir()` (la carte d'un plat quelconque sur un
      créneau quelconque) et la fiche, qui sait déjà s'ouvrir sur un plat qui
      n'est posé nulle part — c'est ce que fait le bouton « Fiche » des cartes.

      **Reste ouvert, et à trancher dans le ticket :** filtrer par autre chose
      que le titre — protéine, temps, famille de légumes, « ce que je peux faire
      avec ce qui me reste ». La dernière est la plus demandée et la plus
      risquée : c'est la question à laquelle le score répond déjà, mieux, et la
      poser autrement ferait deux réponses concurrentes à la même question.

### Ce que T80 laisse ouvert

**La recherche est dans « Poser » et nulle part ailleurs.** Le Fil montre les
mêmes cartes, par le même composant, mais il enchaîne les créneaux plein écran et
un champ y poserait une autre question de rythme — *« un pas à la fois »*. À
reprendre quand T81 aura tranché où vit le répertoire, parce que les deux
écrans se répondent.

> **Fermé par T90 le 22/09, et pas par T81 :** attendre le répertoire supposait
> que « Poser » gardait une porte. T88 la lui a retirée cinq jours plus tard en
> cachant la grille, et la recherche est devenue inatteignable sans que rien ne
> le signale. Voir « La recherche suit là où l'on propose ».

**Rien ne dit qu'un plat n'a JAMAIS été proposé.** L'écart explique le créneau
qu'on regarde ; il ne dit pas qu'un plat est resté invisible six semaines
d'affilée parce qu'il note mal. C'est la même famille de trous que celui de
l'écart n° 3 — l'app est honnête quand on l'interroge, muette quand on ne
l'interroge pas.

## Le minuteur sonne pour de bon — [Workspace#61](https://github.com/chapellu/Workspace/issues/61)

**Dit le 14/09/2026, puis redemandé le 15 :**

> *« Le timer aujourd'hui ne déclenche aucune alarme c'est dommage. »*
> — et, pour cadrer la plateforme : *« l'app est installée en PWA sur mon
> iPhone ».*

**Mesuré, et c'était une omission complète.** `grep -rniE "new Audio|navigator
\.vibrate|new Notification|showNotification|AudioContext" src/` rendait **zéro
résultat**. Tout ce que produisait `m.sonne` était l'encart « Minuteur
terminé. » — visible par quelqu'un qui regarde déjà l'écran, c'est-à-dire par
quelqu'un qui n'avait pas besoin qu'on le prévienne. Pire, `useHorloge` arrête
délibérément son battement de 250 ms quand aucun minuteur ne court : **à la
seconde de l'échéance, l'app était conçue pour ne rien faire.**

**Et le minuteur, lui, est sain — le ticket ne le touche pas.** T12 range une
ÉCHÉANCE et pas un compteur, avec la raison écrite : *« le proto décrémentait
une seconde par `setInterval` ; c'est faux dès que l'onglet passe en
arrière-plan, où les navigateurs mobiles ralentissent les timers à un battement
par minute — le minuteur d'une cuisine, précisément quand on repose le
téléphone. »* L'état survit donc déjà à un verrouillage. **Rien ne l'annonçait.**
Ce bloc ajoute la moitié qui manquait, et elle seule.

**Le minuteur est offert partout : 692 étapes sur 692 portent des minutes.** La
médiane est courte, mais **74 étapes dépassent 15 min, 27 dépassent 30 min, 7
dépassent l'heure**, et la plus longue est le pain de mie en machine à **175
min**. C'est l'intervalle que l'alarme doit tenir — et c'est exactement
l'intervalle pendant lequel personne ne reste devant l'écran.

### Le problème est une contrainte de plateforme, pas un choix de conception

Sur un iPhone, une PWA en arrière-plan ou écran verrouillé voit son **JavaScript
gelé**. Un `setTimeout` de trente minutes n'est donc pas une alarme : c'est une
promesse tenue seulement dans le cas où l'on n'en avait pas besoin. Il faut que
quelque chose d'autre que le fil JS porte l'échéance. D'où **trois couches**, et
chacune existe pour une raison que les autres ne couvrent pas :

1. **La sonnerie est PROGRAMMÉE DANS LE GRAPHE AUDIO**, pas déclenchée à
   l'échéance. `oscillateur.start(t)` est honoré par le **thread audio**, qui
   n'est pas le thread JS : les bips sont posés à l'armement, à la seconde près,
   et ils partent même si plus une ligne de JavaScript ne s'exécute. C'est la
   seule couche qui mérite le mot « alarme ».
2. **Une veilleuse tient la sortie audio ouverte** — une boucle quasi muette
   (−90 dBFS, fabriquée en RIFF dans le code plutôt que livrée dans `public/`,
   où elle entrerait au précache). Un contexte audio qui ne produit rien se fait
   suspendre, et un contexte suspendu ne programme plus rien.
3. **Un bandeau système**, par le service worker, déclenché par la minuterie JS.
   Redondant quand tout va bien, et c'est le but : il rattrape le téléphone en
   silencieux et il **laisse une trace** — revenu dix minutes plus tard, on voit
   que ça a sonné.

**LA COUCHE 2 EST LE COÛT DU TICKET, ET IL EST RÉEL.** Le téléphone se croit en
train de lire de l'audio tant que le minuteur tourne : commandes sur l'écran
verrouillé, et une musique en cours peut se faire interrompre. Rien de moins
cher n'a été trouvé, et la raison est structurelle — **pour qu'un son sorte dans
trente minutes, la chaîne audio doit être vivante pendant ces trente minutes.**

- [x] **T82 — L'alarme du minuteur.** `src/pwa/alarme.ts` : le motif, le graphe,
      la veilleuse, le bandeau. La règle « quand armer » (`aArmer`) reste dans
      `cuisiner.vue.ts` avec le reste du minuteur ; seul le **comment sonner**
      est côté plateforme, dans le même dossier que le service worker et le
      manifeste — c'est le seul endroit du dépôt qui connaisse `AudioContext`.

      **Vingt-deux secondes — 32 bips, 5,8 s de son, le reste en blancs — et
      deux hauteurs qui alternent.** Une note tenue s'entend comme un appareil en panne — le frigo,
      la hotte — et une cuisine apprend en quelques jours à ne plus l'entendre ;
      un mur de son empêche de se parler par-dessus et se fait couper avant
      d'avoir servi. La durée est la raison d'être du ticket : l'encart de T12
      suffisait déjà à qui regardait l'écran, et ce qu'on ajoute ne sert qu'à
      celui qui est dans une autre pièce. **Elle s'éteint ensuite toute seule** —
      une alarme qu'on doit courir arrêter est une alarme qu'on désarme le
      lendemain.

      **AVANCER D'UNE ÉTAPE NE DÉSARME RIEN, et c'est la décision qui compte.**
      La clé du minuteur est par étape depuis T12 — *« pour qu'avancer dans la
      recette ne traîne pas la sonnerie de la précédente »* — mais ça vaut pour
      l'AFFICHAGE, pas pour l'alarme : lancer un mijotage puis passer à l'étape
      suivante est le cas **normal**, c'est même ce que « sans surveiller »
      invite à faire. L'alarme vit donc dans un module et non dans le composant,
      sans nettoyage au démontage. Ce qui la décroche, c'est la pause, le
      relancement, ou l'échéance atteinte — et `e2e/alarme.spec.ts` tient les
      deux sens : `annules` vaut **0** après un changement d'étape et **32**
      après une pause.

      **`armer` est idempotente sur l'échéance**, parce qu'elle est appelée deux
      fois : par le doigt, puis par l'effet qui voit le minuteur courir au
      montage. Sans ce garde-fou, le second appel désarmerait les bips que le
      premier venait de poser — et l'alarme n'existerait que dans le cas où
      personne ne regarde. C'est aussi ce qui permet le **réarmement partiel**
      d'une app rouverte sur un minuteur en cours : le bandeau se réarme sans
      geste, le son non, parce que la politique d'autoplay ne regarde pas
      l'intention mais la pile d'appels.

      **La permission se demande au PREMIER DOIGT SUR LE MINUTEUR**, pas à
      l'ouverture de l'app. iOS ne l'accorde que sous une interaction, et **un
      refus y est définitif** — il ne se redemande pas, il se répare dans les
      réglages du téléphone. Posée à l'ouverture, la question ressemblerait à une
      quête de permission ; posée là, elle a une réponse évidente.

      **`promesse()` DIT CE QUE LA PLATEFORME NE TIENT PAS, et se tait sinon.**
      C'est la doctrine de T78 appliquée à une capacité au lieu d'une lacune du
      corpus : on ne retire pas le minuteur là où il ne peut pas sonner, et on
      ne le laisse pas non plus promettre une alarme que le téléphone n'a pas.
      Trois aveux et un silence — bandeau refusé (« ça se répare dans les
      réglages »), bandeau **absent** (« installe l'app à l'écran d'accueil » :
      sur iOS l'API n'existe que dans une app installée, et dire
      « indisponible » présenterait comme une fatalité ce qui est à deux touches
      d'être levé), pas de son du tout, et **rien quand tout va bien** — parce
      qu'une ligne « alarme armée » affichée à chaque minuteur serait lue trois
      fois puis jamais plus, sur un écran qui se lit à bout de bras.

      **« Arrêter » ne remet pas le minuteur à zéro** : il fait taire, et le
      minuteur reste « terminé », relançable par son propre bouton comme avant.
      Le bouton vit dans l'encart qui annonce la fin et pas dans la barre du
      bas, dont les deux boutons font avancer la recette.

      **PAS DE `navigator.vibrate` : il n'existe pas sur iOS Safari**, et c'est
      le seul téléphone de la maison. Une ligne qui ne peut pas s'exécuter sur
      l'appareil visé n'est pas une couche de secours, c'est du code mort qu'on
      croirait vivant le jour où l'alarme ne sonne pas.

      **Ce qui se teste, et ce qui ne se teste pas.** Aucun test de ce dépôt ne
      peut vérifier qu'un son sort d'un iPhone verrouillé : c'est WebKit et
      l'interrupteur de sonnerie qui en décident. Ce qui se vérifie est le motif
      (`sonnerie()` est pure), les aveux (`promesse()` aussi), la règle
      d'armement (`aArmer`), et — dans un vrai navigateur — que **les bips sont
      posés à l'instant du doigt, décalés de la durée de l'étape**. C'est la
      thèse du ticket, et c'est ce parcours qui doit rougir si quelqu'un
      « simplifie » un jour tout ça en un `setTimeout` qui joue un son.

      Portes : typecheck, **629 tests** (15 nouveaux), build, **29 e2e** (3
      nouveaux, `alarme.spec.ts`), `catalogue:verifie` 0 erreur — le catalogue
      n'est pas touché.

### Ce que ce bloc NE promet pas

**RIEN ICI NE SURVIT À UNE APP TUÉE PAR LE SYSTÈME.** Si iOS récupère la mémoire
de la PWA, les trois couches meurent ensemble. L'échéance, elle, reste en base
et l'écran la retrouve — mais personne n'aura été prévenu. Le seul mécanisme qui
tienne ce cas est une notification **poussée par un serveur**, donc un serveur de
push pour un minuteur de cuisine. Workspace#61 le pose comme *« la grosse réponse
à la petite question »* ; on ne l'écrit pas tant que la petite n'a pas été
mesurée.

**ET RIEN N'A ÉTÉ MESURÉ SUR L'IPHONE DE LA MAISON.** Le dépôt exige qu'une
affirmation chiffrée se mesure avant de s'écrire ; les affirmations de ce bloc
sur le comportement d'iOS sont des **décisions de conception appuyées sur le
comportement documenté de WebKit**, pas des relevés. Workspace#61 reste ouvert et
se réduit maintenant à une liste de choses à essayer, téléphone en main, minuteur
d'une minute lancé :

1. **Écran verrouillé** — ça sonne, ou pas ?
2. **App en arrière-plan, écran allumé** — ça sonne ?
3. **Interrupteur physique sur silencieux** — ça sonne quand même ? (C'est ce que
   `audioSession.type = "playback"` est censé obtenir, et c'est le bon compromis
   pour une alarme : se taire parce qu'un interrupteur est sur silencieux serait
   la pire des deux erreurs.)
4. **Le bandeau arrive-t-il**, et le toucher ramène-t-il à l'étape en cours ?
5. **Que devient une musique en cours** pendant les trente minutes de veilleuse ?
   C'est le coût annoncé plus haut ; s'il est insupportable à l'usage, la
   réponse n'est pas de retirer la veilleuse (ce serait retirer l'alarme) mais
   de rendre l'armement explicite — un minuteur « qui sonne » distinct d'un
   minuteur « qui compte ».

**La seconde horloge n'a toujours pas d'alarme.** 42 étapes portent une
`attente` — trempage à 720 min, prise au frais à 240 — et elle ne passe pas par
le minuteur : elle décide à quelle heure s'y mettre, pas quand revenir. Une
notification le lendemain matin est un autre mécanisme que des bips dans trente
minutes ; ça reste du ressort de Workspace#57, avec la donnée.

## Le guide règle ce qu'il faut régler — T83 et T84

**Dit le 15/09/2026, captures d'écran de la sauce bolognaise à l'appui :**

> *« Tu mets en permanence un timer alors que je n'ai pas besoin de timer pour
> couper des légumes. »* (étape 1)
> *« Sur l'étape 2 il me manquerait la casserole à utiliser. Inspire toi du
> fonctionnement du thermomix et des étapes des accessoires. »*

**Les deux retours sont le même défaut vu des deux côtés : l'écran montre ce
qu'il a plutôt que ce que l'étape demande.** Il posait un minuteur sur les 692
étapes du corpus parce que les 692 portent des minutes, et il ne nommait aucun
ustensile alors que la table de résolution voyage dans l'export depuis T74. Le
modèle du Thermomix que l'utilisateur donne en référence dit exactement ça : la
machine n'affiche un réglage que quand il y a un réglage, et elle nomme
l'accessoire au moment où la main doit l'attraper.

- [x] **T83 — Le minuteur ne s'affiche que quand le temps agit sur le plat.**
      La condition était `e.minutes > 0`, c'est-à-dire **692 étapes sur 692** :
      un minuteur partout est un minuteur nulle part.

      **LA RÈGLE N'EST PAS « Y A-T-IL DES MINUTES ? » MAIS « LE TEMPS AGIT-IL
      SUR LE PLAT ? »** Les 8 minutes d'un émincé sont une **estimation** —
      celle qui sert à `anticipation.py` pour dire à quelle heure s'y mettre ;
      les 40 minutes d'un mijotage sont une **cuisson**, et la dépasser change
      le plat. Un chronomètre ne sait mesurer que la seconde.

      Trois façons pour le temps d'agir, toutes déjà déclarées dans le modèle :
      la **chauffe** (`chauffeDe(e).niveau > 0`), l'**attente** (la seconde
      horloge — un trempage, une pousse, une prise au frais, et
      `attenteSouple: false` dit même que la dépasser abîme) et
      **`surveille: false`** (on s'en va : c'est précisément le cas où il faut
      être rappelé, et le seul champ qui le déclare).

      **Mesuré : 317 étapes gardent leur minuteur, 375 le perdent.** Aucune des
      375 n'est une cuisson — ce sont des tailles, des façonnages, des montages,
      des assaisonnements de fin. L'invariant est épinglé dans les deux sens par
      un test sur le corpus entier : toute étape qui perd son minuteur est sans
      feu, sans attente et surveillée.

      **On cache le chronomètre, pas la durée.** Les minutes restent écrites
      sous le geste : les retirer aurait résolu la plainte en supprimant
      l'information, ce qui est l'autre façon de se tromper. Le parcours e2e le
      vérifie explicitement.

      **UN OUBLI TROUVÉ EN ÉCRIVANT LA RÈGLE, et c'est elle qui l'a rendu
      visible.** `grill` et `gaufrier` tombaient en « Sans feu » — faux devant
      une résistance de voûte à 240 °C — et la nouvelle condition leur aurait
      donc retiré le minuteur au passage. Les deux entrent dans la table de
      chauffe. `machine-a-pain` reste dehors : ce foyer n'en a pas, et
      `compile.py` marque déjà ces 3 étapes « aucune solution avec l'équipement
      du foyer ».

- [x] **T84 — L'outil de l'étape, résolu par le foyer.** Workspace#59, que T74
      avait explicitement laissé ouvert faute d'une règle de résolution.

      **LA RÈGLE EXISTAIT ; ELLE VIVAIT DU MAUVAIS CÔTÉ DU MUR.**
      `resolve_capability()` l'applique depuis #29, `compile.py` l'imprime sur
      le plan texte (*« Chauffer l'huile — cocotte 7,5 L »*), `export_json.py`
      en publie la table complète dans **`foyer.outils`** — et le chargeur la
      jetait. Même geste que les six champs d'étape de T72, même réparation :
      l'app lisait `pan-fry` et n'avait aucun moyen de dire « sauteuse 28 cm ».
      La refaire côté JS l'aurait fait diverger de celle que le plan texte
      imprime ; on la lit, on ne la recalcule pas — et l'indirection capacités →
      outils de #29, celle qui permet à une recette écrite pour une autre
      cuisine de compiler contre celle-ci, reste intacte.

      **CE QUE LE TICKET AJOUTE VRAIMENT À LA RÉSOLUTION : UNE SEULE RÈGLE, ET
      C'EST LA QUESTION 2 DE #59.** Quand une étape déclare deux capacités, **le
      récipient l'emporte sur l'appareil**. `bake` + `gratin-vessel` résout sur
      le four ET sur les plats à gratin ; nommer le four serait dire deux fois
      la même chose, puisque la case d'à côté affiche déjà « Chauffe : Four ».
      Les deux lignes sont complémentaires — l'une dit la source de chaleur,
      l'autre dit dans quoi on met. Quatre étapes du corpus déclarent plusieurs
      besoins : c'est peu, mais la règle qui les départage doit se dire plutôt
      que se subir. L'`id` de l'outil sort donc aussi de l'export, parce que
      c'est lui qui dit si l'outil retenu figure dans `vaisselle`, la liste des
      équipements à contenance.

      **LA RÉÉCRITURE L'EMPORTE SUR LE LIBELLÉ.** Un repli ne se résume pas à
      son nom : *« au petit blender, en 2–3 fois, par impulsions courtes »* est
      l'instruction, *« petit blender du mixeur plongeur »* n'en est que le
      sujet. 44 étapes sont dans ce cas, et l'écran ne met en gras que les noms.

      **LE COUTEAU N'ÉTAIT PAS DANS L'INVENTAIRE, ET L'ÉCRAN L'A RÉVÉLÉ.** Une
      fois la ligne affichée, les 25 tailles de légumes annonçaient *« au petit
      blender, en 2–3 fois, par impulsions courtes »* sur une prose qui dit
      « émincer » et « tailler en petits dés ». La cause n'était pas la règle de
      résolution mais `household.yaml` : `couteau` figurait dans la chaîne de
      repli de `chop-coarse` et **nulle part dans `equipment`**, or
      `resolve_capability()` ne retient que les outils possédés — la chaîne le
      sautait donc et tombait sur le blender. Tranché par l'utilisateur le
      15/09 : le couteau est déclaré, et passe devant le blender dans la chaîne
      (le blender hache, il ne taille pas ; il reste derrière, pour une purée de
      racines). Le commentaire d'`export_json.py` disait depuis toujours que la
      réécriture retenue était *« au couteau, sur une planche »* — il avait
      raison sur l'intention et tort sur les faits, et rien ne pouvait le voir
      tant que l'outil par étape ne s'affichait pas.

      **Mesuré : 318 étapes nomment un outil, 374 se taisent** — 370 n'ont aucun
      `needs` (un montage, un assaisonnement, un service) et 4 en portent un que
      ce foyer ne possède pas (le gaufrier, la machine à pain). Le silence est
      celui de T74, délibéré : nommer un ustensile qu'on n'a pas serait pire que
      se taire.

      **Une ligne pleine largeur au-dessus des réglages, et pas une troisième
      case.** « casseroles 2,6 L / 1,6 L » ne tient pas dans un tiers de 390 px,
      et une case qui ne se touche pas n'a rien à faire dans une rangée de
      commandes. Les trois derniers blocs de l'écran sont ceux sur lesquels la
      main part — le récipient qu'on attrape, le feu qu'on règle, le minuteur
      qu'on lance — et les garder ensemble en bas les met dans le pouce.

      Portes pour T83 + T84 : typecheck, **645 tests** (16 nouveaux : 14 sur la vue cuisine, 2 sur le chargeur), build,
      **31 e2e** (2 nouveaux, `etape-outil.spec.ts`, plus le plat témoin de
      `alarme.spec.ts` qui ne peut plus se choisir sur `minutes > 0` seul),
      `catalogue:verifie` 0 erreur avec le JSON régénéré et commité.

### Ce que ce bloc laisse ouvert

- **`deltaMin` n'est appliqué nulle part côté app.** Un repli coûte des minutes
  — 3 pour le petit blender — et `compile.py` les ajoute (`eff_time`) là où
  `export_json.py` publie `time_min` brut. L'app affiche donc 8 min là où le
  plan texte en annonce 11, sur 44 étapes. Ce n'est pas un défaut introduit
  ici, c'est un désaccord que T84 rend visible en affichant enfin le repli à
  côté de la durée. Le corriger touche `avancement()` et la somme du plat, donc
  Workspace#57.
- **L'outil se répète à chaque étape** plutôt que de n'apparaître que lorsqu'il
  change. C'est ce que fait le Thermomix, et c'est ce qui survit à une reprise
  au milieu de la recette — mais sur un plat qui mijote en quatre étapes dans la
  même cocotte, la ligne est lue une fois puis ignorée. À mesurer à l'usage.
- **La quantité par étape** reste Workspace#58, inchangée : `uses` × le facteur
  que l'écran tient déjà.

## Le geste, et le pourquoi du geste — T85 et T86

**Dit le 15/09/2026, après T83–T84 :**

> *« Tu n'es pas limité qu'à 4 étapes. Tu peux mieux faire en terme
> d'accompagnement pour les recettes je suis sûr. Tu peux ajouter des tips,
> etc… »*

**MESURÉ AVANT DE PROPOSER, ET LA MESURE A RETOURNÉ LA DEMANDE.** Il ne manquait
pas de conseils au corpus : **196 étapes sur 692 en portaient déjà un**, soudé à
l'action après un « : » ou un « — ». *« Goûter et saler en fin de cuisson,
jamais au début : la sauce réduit de moitié et le sel, lui, ne réduit pas. »* Il
manquait un **endroit où les mettre** — et faute de cet endroit, le conseil
atterrissait dans `action`, que le guide rend en **Caprasimo 27 px**. La moitié
du gros titre de la capture d'écran n'était pas l'instruction.

Et *« pas limité à 4 étapes »* était plus juste que la formule ne le laissait
croire : le problème n'était pas que la bolognaise ait quatre étapes, c'est que
**241 actions sur 692 enchaînaient trois gestes ou plus**. Médiane 98
caractères, troisième quartile 145, **maximum 405**.

- [x] **T85 — `astuce:`, un champ d'étape de premier rang.** Il traverse tout :
      `verifier.py` le valide, `compile.py` lui donne sa ligne sous le geste,
      `export_json.py` l'émet, le chargeur le lit, l'écran le rend.

      **EN CORPS DE TEXTE, SUR UNE BARRE D'ACCENT — NI TITRE, NI ENCART.** Le
      geste se lit à bout de bras et doit tenir en un coup d'œil ; le pourquoi
      se lit après, une fois qu'on sait quoi faire, et n'a pas à peser le même
      poids typographique. Pas un encart coloré non plus : un encart dit
      « attention », et une astuce ne prévient de rien.

      **`MAX_ACTION = 160` EST MESURÉ, PAS CHOISI**, et il a rougi sur 131
      étapes le jour de sa création. C'est ce qui en faisait une liste de
      travail et non un bruit de fond — la leçon de `verifier.py` sur les
      chiffres imprimés sans seuil, appliquée à lui-même. Il est à zéro.

- [x] **T86 — Le corpus entier repris : 744 étapes, 229 astuces.**

      | | avant | après |
      |---|---|---|
      | étapes | 692 | **744** |
      | astuces | 0 (196 soudées) | **229** |
      | action, médiane | 98 car. | **80** |
      | action, q3 | 145 car. | **107** |
      | action, maximum | **405** car. | **160** |
      | actions > 160 car. | 131 | **0** |
      | plats à ≤ 4 étapes | 65 | **55** |

      **LES QUINZE PLATS DU RÉPERTOIRE ONT EU DROIT À DE LA PROSE NEUVE**, et
      eux seuls : c'est la « première fournée » que l'utilisateur a demandée —
      ce qu'on cuisine vraiment. Pourquoi l'eau des poireaux doit partir dans la
      poêle plutôt que dans la pâte, pourquoi le curry grille dans le gras chaud
      et pas dans la sauce, pourquoi la louche d'eau des pâtes se prélève AVANT
      d'égoutter. Sur les 123 recettes d'ouvrage, **rien n'a été inventé** : la
      prose de l'autrice a été déplacée, jamais complétée. La frontière est
      celle de la carte #26 — le procédé se réencode, la prose ne se réécrit
      pas, et inventer des conseils par-dessus une recette signée serait la
      franchir dans l'autre sens.

      **La bolognaise passe de 4 à 6 étapes** et sa seconde étape — six lignes
      de titre sur la capture — en fait deux, dont un « faire blondir » qui a
      enfin ses trois minutes à lui.

### Le garde, et les trois fois où il a eu raison

`catalogue/garde_etapes.py` (`npm run etapes`) compare le corpus du disque à une
référence git, recette par recette, et n'autorise que ce qui ne perd rien :
minutes, minutes sans surveillance, attente, `uses`, `needs`, portes
d'assaisonnement, rattrapages, gestes d'enfant, et **toute référence d'id** —
`parallel_with`, `plan_b`, `baby_portion.depuis`, qui désignent des étapes par
leur nom et cassent en silence quand on en renomme une.

Il a arrêté la campagne trois fois, et **les trois fois la règle était trop
raide plutôt que la modification fausse** — ce qui est la bonne façon pour un
garde d'avoir tort :

1. **Le préchauffage extrait.** Isoler un préchauffage d'une étape composite
   fait monter les minutes sans surveillance. Assoupli d'une quantité mesurée :
   45 étapes du corpus préchauffent, celles qui le font SEULES coûtent 1 ou
   2 minutes, jamais plus. Au-delà, c'est une cuisson qui bascule.
2. **Le geste d'enfant dédoublé.** *« Poser les cornichons puis appuyer sur la
   tranche du dessus »* est deux gestes : quand l'étape se coupe, la tâche suit
   des deux côtés. Un `kid` peut désormais se multiplier, jamais disparaître.
3. **`uses:` oublié sur la moitié neuve d'un recoupage** — celui-là, c'est
   `verifier.py` qui l'a dit, et sa règle était juste : dès qu'une étape porte
   un `uses:`, la couverture doit être totale, sinon l'écran affiche une partie
   des quantités en ayant l'air de toutes les afficher.

Portes : typecheck, **648 tests** (3 nouveaux), build, **32 e2e** (1 nouveau),
`catalogue:verifie` 0 erreur et **0 avertissement de longueur** (6 restent, tous
antérieurs et sans rapport), `npm run etapes` 0 casse sur 138 recettes.

### Ce que ce bloc laisse ouvert

- **195 actions enchaînent encore trois liaisons ou plus** (241 avant). Ce ne
  sont plus des paragraphes — aucune ne dépasse 160 caractères — mais « saler,
  poivrer et mélanger » reste trois verbes sur une ligne. Les couper encore
  produirait des étapes d'une demi-minute, et le seuil ne sait pas distinguer
  un enchaînement de gestes d'une liste d'ingrédients. À juger à l'usage, pas à
  la mesure.
- **Les 123 recettes d'ouvrage n'ont pas d'astuce neuve**, par choix de licence
  autant que de méthode. Si l'usage montre qu'il en manque, c'est un ticket à
  part — et il faudra dire où passe la frontière entre « repère de cuisson » et
  « prose de l'autrice ».
- **`astuce` ne pilote rien.** Elle s'affiche et c'est tout : ni le score, ni
  l'anticipation, ni le plan B ne la lisent. C'est délibéré — un no-op déclaré,
  comme `saison` en T73 — mais ça mérite d'être écrit plutôt que découvert.

## Le stock plutôt que les jours — T87 et T88, écart de port n° 4

**Dit le 20/09/2026, deuxième journée d'usage réel, capture à l'appui :**

> *« Est-ce que tu peux cacher pour le moment cet agenda de la semaine. Ça ne me
> sert à rien actuellement et ça me complique plus les choses. Je me retrouve
> dans des situations où je réponds à des questions sur les stocks et j'ai des
> propositions de recettes. Je clique pour les poser le soir plutôt que le midi
> et hop on me repose des questions. J'ai quitté le flow au milieu et je ne peux
> plus les rejouer… j'aimerais plutôt me focus sur un flow autour de la gestion
> des stocks que sur des jours. Sur l'origine des ingrédients j'ai aussi des
> aberrations comme le screen qui me dit que l'ingrédient doit forcément venir
> du congélateur. »*

**DEUX DEMANDES, ET LA SECONDE EST UN BUG QUE LA PREMIÈRE RENDAIT VISIBLE.** La
capture montre une carte de burgers de lentilles qui annonce « 250 g du
congélo » en « PAS ASSEZ ». Ce n'est pas une formule maladroite : c'est la base
qui croyait le bocal au congélateur.

**LE MÉCANISME, ET IL ÉTAIT ÉCRIT EN TOUTES LETTRES AU-DESSUS DU CODE FAUTIF.**
`model/depot.ts` distingue depuis toujours `espace` — où ça SE RANGE, ce que le
budget de rangement compte — et `location` — où ça SE TROUVE, ce qui décide de
l'horloge. `LotStock` n'avait qu'un champ. `journaliserCuisson` y écrivait la
DESTINATION, sous un commentaire qui promettait l'inverse depuis T26 : *«
`location: "frigo"` et pas l'espace de destination : ce qu'on vient de cuisiner
refroidit au frigo, même quand ça se congèle. »* La phrase était vraie du modèle
et fausse de la base, et rien ne les comparait.

**MESURÉ : 81 DES 126 EMITS DU CORPUS DÉCLARENT `espace: congelo`** — près des
deux tiers de ce qu'on cuisine entrait au congélateur d'un clic sur « fait ». Et
`espace: congelo` ⟺ `congelo: true` sur les 126, sans une exception : le champ ne
portait aucune information que le drapeau ne portait déjà, ce qui explique que
personne ne l'ait relu. La conséquence coûteuse n'est pas la phrase de la carte
mais **l'horloge** : ces lots couraient sur les 90 jours du congélateur alors que
la médiane de leurs `gardeFrigo` est de **3 jours**. Un reste de trois jours qui
en vit quatre-vingt-dix ne remonte jamais comme urgent, donc ne se mange jamais à
temps — le contraire exact de ce que T47 et T57 avaient construit.

- [x] **T87 — La base apprend où sont ses lots.** `LotStock.location`, optionnel
      et sans migration (même geste que `dluo` : Dexie n'indexe que ce que
      `SCHEMAS` déclare). `journaliserCuisson` l'écrit à `frigo`, l'amorce le
      recopie du catalogue — c'est le seul endroit de l'app où les deux champs
      valent la même chose, parce que l'amorce EST un relevé. `auModele` le
      transmet au dépôt, avec repli sur `espace` pour les lots d'avant.

      **ON NE RÉÉCRIT PAS LES LOTS DÉJÀ EN BASE.** Personne ne sait si le bocal
      de mardi a fini au congélateur ou sur une étagère ; le deviner à leur
      place fabriquerait la même certitude fausse dans l'autre sens. Le repli
      les laisse là où leur amorce disait qu'ils étaient.

      **TROIS CORRECTIFS QUI TOMBENT AVEC.** `raconte()` ne connaissait que deux
      espaces et rangeait tout le reste en « du frigo (J-n) », bocal du placard
      compris — un `Espace` est une union fermée justement pour que le troisième
      cas ne se perde pas dans un `else`. L'inventaire groupait ses trois
      entêtes sur `espace`, c'est-à-dire qu'il envoyait chercher au congélateur
      ce qui refroidit sur le plan de travail ; ce sont des PORTES qu'on va
      ouvrir, elles se groupent sur `location`. Et `releverDepot` interrogeait
      l'index `espace` : relever le congélateur le soir aurait effacé le bocal
      cuisiné le matin sans l'avoir jamais vu.

- [x] **T88 — Les jours se cachent derrière un interrupteur.** `nav/jours.ts`,
      un seul drapeau. S'éteignent : la sous-navigation « Aujourd'hui · La
      semaine · À prévoir », le sous-titre « semaine du 17 au 23 septembre », la
      barre de points du fil, le nom du jour en tête de chaque pas, et la
      pastille de la facette cuisine. S'allument à la place : **« Proposer ·
      Stock · Courses »**, une boucle et non un calendrier — ce qu'on a, ce
      qu'on peut en faire, ce qu'il faut aller chercher. L'inventaire n'était
      jusqu'ici atteignable que par le lien « à vérifier » d'une carte,
      c'est-à-dire seulement quand l'app avait un doute.

      **ON CACHE, ON NE SUPPRIME PAS, et la différence est tout le ticket.** Les
      créneaux restent le seul index du modèle : `choix[i]`, `parts[i]`,
      `gamelles`, la liste de courses qui dérive des repas posés, la clé
      `(jour, repas)` en base. Les arracher serait réécrire l'app pour un essai
      d'une semaine. Poser un plat continue donc de le poser SUR un créneau —
      celui où le fil en est — et plus rien ne le montre ni ne le demande. Les
      écrans éteints restent montés et leurs URL valides.

      **CE QUE L'AGENDA COÛTAIT, DIT PAR CELUI QUI L'A PAYÉ.** La barre de
      points promettait de revenir sur un repas nommé ; en pratique elle offrait
      surtout d'en CHANGER au milieu d'une décision. Or une main est tirée pour
      un créneau : la toucher retirait les cartes qu'on regardait et relançait
      la file de questions du créneau d'à côté. Le choix du créneau n'était
      jamais la décision qu'on voulait prendre — c'était le prix d'entrée pour
      en prendre une autre.

      **`#/cuisine` EST DEVENU UNE PORTE, PAS UN ÉCRAN.** Il désignait
      « Aujourd'hui » en dur, si bien qu'éteindre les jours aurait fait du lien
      le plus court de l'app une impasse. Il suit `ENTREE_CUISINE`, et
      « Aujourd'hui » a désormais `#/cuisine/aujourdhui` — sans quoi `chemin` et
      `lireRoute` cesseraient d'être réciproques, ce que le test de
      l'aller-retour dit en une ligne.

      **LE LIBELLÉ DU BOUTON A DÉMÉNAGÉ DANS `phrases.ts`**, avec ses deux
      raisons : il change avec les jours (« Poser sur ce créneau » ne peut pas
      nommer une case qu'on ne montre nulle part — il dit « Je fais ça »), et
      **quatre parcours e2e le désignaient par son nom**. Un libellé recopié
      dans quatre `.spec.ts` est un libellé qu'on ne peut plus changer : le jour
      où il change, ce sont les parcours qui rougissent, et on croit à une
      régression de l'app.

### Ce que ce bloc laisse ouvert

- **Les offres et les gamelles ne sont plus atteignables.** « À prévoir » est
  éteint, et sa pastille avec lui — une pastille qui n'ouvre rien est pire
  qu'une pastille qui compte mal. Ce n'est pas une perte silencieuse : une
  gamelle est le midi de demain pris sur le dîner de ce soir, c'est-à-dire un
  objet de calendrier de part en part. S'il faut les garder sans les jours, il
  faudra d'abord dire ce qu'elles deviennent.
- **La liste de courses dérive toujours des créneaux posés**, donc du fil. C'est
  ce qui a fait préférer « poser en silence » à « cuisiner tout de suite » :
  journaliser la cuisson au clic aurait vidé les courses de leur source. La
  question revient entière le jour où le fil disparaît lui aussi.
- **`espace` ne porte plus aucune information que `congelo` ne porte déjà** —
  mesuré, les 126 emits sont d'accord deux à deux. Le jour où une recette voudra
  ranger au placard ce qui ne se congèle pas, c'est le corpus qu'il faudra
  regarder, pas le code.

## Le seuil se dit au lieu de s'attendre — T89

**Dit le 20/09/2026, en demandant comment on met en place la gestion de seuil :**

> *« Le plus simple ne serait il de pouvoir configurer ça depuis l'application
> ingrédients par ingrédients ? Voir même certaines recettes comme la
> bolognaise, les pâtes à tarte etc… »*

**LA MOITIÉ PLACARD ÉTAIT DÉJÀ FAITE, ET C'EST LA MOITIÉ DÉPÔT QUI MANQUAIT.**
T39 donne au garde-manger exactement ce que la demande décrit : une denrée, un
niveau, un − et un +, et la ligne part dans « Courses » sans qu'aucun plat ne la
réclame. Le congélateur, lui, n'avait que T37 — *l'app propose à la deuxième
cuisson, l'utilisateur confirme* — et rien d'autre. Sur une app neuve le journal
est vide : **il n'existait aucune suite de gestes menant à un plancher posé.**

**LES DEUX EXEMPLES TOMBENT PILE SUR LE MÉCANISME, ET C'EST MESURÉ.**
`sauce-bolognaise` (`kind: base`, congelable, un seul plat producteur),
`pate-brisee-portion` et `pate-a-pizza` sont des **types émis** planchables,
parmi **73** (`npm run planchers`). La demande dit « certaines recettes » ; le
modèle répond en types, comme T34 l'a tranché — un plancher sur la recette
voudrait dire qu'un poulet en cocotte ne recharge pas le même `reste-roti` qu'un
rôti roulé. Sur la bolognaise la distinction ne se voit pas, un seul plat la
produit. Sur la pâte à tarte elle donne **deux planchers au lieu d'un** — une
pâte brisée n'est pas une pâte à pizza — et `pate-a-pizza` est justement un des
**10 types que plusieurs recettes rechargent** : fougasse et pique-nique
remontent le même plancher, ce qu'un plancher par recette aurait rendu faux.

- [x] **T89 — Un plancher de dépôt se pose à la main.** `posablesAuDepot()` rend
      les 73 types congelables avec ce qu'il y en a, ce qui les recharge et leur
      population ; l'écran en fait la liste « Sur quoi ? », sous le même bouton
      « En ajouter » qu'au placard. Les planchers posés gagnent le − , le + et
      le « Ne plus suivre » que les denrées avaient depuis T39.

      **LE DÉMARRAGE À FROID NE VALAIT QUE POUR CE QUE L'APP DEVINE.** *« Un
      journal vide ne dit rien des habitudes de personne »* est vrai de la
      PROPOSITION et faux de la décision : « je veux toujours deux bolognaises
      d'avance » est une phrase entière, et la refuser tant qu'on n'a pas été
      observé deux fois fait attendre l'app pour apprendre ce qu'on est prêt à
      lui dire. Les deux voies coexistent — la proposition sert les 72 autres
      types, auxquels personne ne pensera jamais tout seul.

      **RETIRER, C'EST REFUSER — `niveau: null`, la même écriture que « Non
      merci ».** Cesser de suivre un type qu'on suivait est la réponse la plus
      informée qu'on puisse donner sur lui ; le reproposer à la cuisson suivante
      serait redemander ce qu'on vient d'entendre. Il n'y a donc pas de
      troisième valeur à inventer, et **T44 garde son objet entier** : ce n'est
      pas le geste de retrait qui lui manquait, c'est le moment où l'APP le
      propose.

      **UN REFUS N'EST PAS UN INTERDIT.** Un type écarté reste posable à la
      main, marqué « déjà écarté » et rangé en fin de liste. « Non merci » existe
      pour faire taire l'app ; en faire une porte fermée ferait payer très cher
      un geste qui ne demandait que le silence.

      **LE « − » S'ARRÊTE À UN, ET IL NE RETIRE PAS.** Au placard, descendre à
      zéro EST le retrait — rien n'y propose, donc effacer suffit. Ici zéro
      n'aurait pas ce sens : le retrait est un refus, et laisser un bouton de
      réglage décider « ne redemande jamais » au douzième appui serait faire
      prendre par un geste de réglage une décision qui a son propre bouton. Un
      plancher à zéro serait de toute façon pire qu'inutile : toujours tenu,
      jamais sous son seuil, il occuperait une ligne à prétendre qu'on suit
      quelque chose.

      **LES DEUX BOUTONS « EN AJOUTER » SE NOMMENT.** Deux boutons de même nom à
      trois écrans de distance se lisent très bien à l'œil — la section au-dessus
      dit laquelle — et sont indiscernables pour qui n'entend que le bouton,
      lecteur d'écran ou parcours. Le rangement va dans le nom accessible, pas
      dans le texte : « En ajouter au congélateur » déborderait la ligne du
      titre. `plancher-garde-manger.spec.ts` désigne le sien depuis ce ticket.

      **UN CHIFFRE PÉRIMÉ CORRIGÉ AU PASSAGE.** L'en-tête de `plancher.ts`
      annonçait « 50 des 78 emits se congèlent, sur 46 des 86 plats » — c'était
      vrai à T34 et le corpus a doublé depuis : **81 emits congelables sur 126,
      75 plats sur 138, 73 types planchables**. Le fichier prévient lui-même
      qu'on relira ses phrases en les croyant ; `npm run planchers` les imprime,
      et c'est lui qui fait foi.

      Portes : typecheck, **670 tests** (13 nouveaux : 8 sur `posablesAuDepot`,
      5 sur la vue), build, **36 e2e** (3 nouveaux, `plancher-depot.spec.ts`),
      `catalogue:verifie` 0 erreur.

### Ce que ce bloc laisse ouvert

- **Le frigo reste hors du plancher, et plus personne ne défend la barrière.**
  `plancher.ts` le dit de lui-même : sa restriction « seulement ce qui se
  congèle » tenait à ce que le frigo ne savait pas compter le temps, et T54 lui a
  donné une horloge. La condition de réouverture est remplie depuis ; ce ticket
  ne l'a pas rouverte parce qu'elle mérite sa propre décision, pas parce qu'elle
  tient encore.
- **T45 passe devant T42–T44.** Un plancher dit *que* tu es en dessous, jamais
  *combien* mettre dans le caddie — et maintenant que les planchers se posent
  sans attendre, il va y en avoir. Plancher maïs à 2, il en reste 1 : racheter 1
  remet sous le seuil à la première boîte ouverte.
- **73 types dans une seule liste à plat.** C'est le même choix qu'au placard et
  ses 41 denrées comptables, et il tiendra tant qu'on cherche un nom qu'on a déjà
  en tête. Le jour où il faudra PARCOURIR la liste, c'est par population qu'elle
  se coupera — « de quoi accélérer un soir » et « un dîner d'avance » sont déjà
  la phrase de chaque ligne.

## La recherche suit là où l'on propose — T90

**Dit le 22/09/2026, et c'est la deuxième fois que la demande est formulée :**

> *« Peux-tu ajouter une option pour chercher une recette dans proposer.
> Celle-ci a disparu. »*

**ELLE N'A PAS DISPARU, ELLE A PERDU SA PORTE.** Le champ de T80 est intact, ses
trois parcours sont verts, et `chercher()` n'a pas bougé d'une ligne : il vit
dans « Poser », et « Poser » ne s'ouvre que depuis une case de la grille. **T88 a
caché la grille.** Le seul chemin qui restait est « Posés › Changer », qui
suppose un plat DÉJÀ posé — c'est-à-dire l'inverse de la question qu'on se pose
en cherchant. Un écran vivant, testé, déployé, et zéro doigt capable de
l'atteindre.

**LE BACKLOG L'AVAIT ÉCRIT D'AVANCE, ET A QUAND MÊME LAISSÉ PASSER.** « Ce que
T80 laisse ouvert » disait, le 15/09 : *« La recherche est dans "Poser" et nulle
part ailleurs […] à reprendre quand T81 aura tranché où vit le répertoire. »*
C'était une bonne décision sous une hypothèse que personne n'a relue cinq jours
plus tard : que « Poser » garde une porte. **Motif à retenir, et c'est le même
que « Posés » le 21/09 :** un interrupteur qui éteint un écran éteint aussi tout
ce qui n'était atteignable que par lui, et rien dans le dépôt ne compte les
chemins. Deux fois en deux jours — l'agenda nommait les plats posés, la grille
ouvrait la recherche.

**LA QUESTION DE RYTHME AVAIT UNE RÉPONSE, ET C'EST L'USAGE QUI L'A DONNÉE.**
T80 hésitait à mettre un champ dans le fil parce que *« un pas à la fois »* est
une promesse de rythme. Elle interdit de FEUILLETER, pas de NOMMER : un champ
vide ne propose rien, ne pousse à rien et ne coûte pas une ligne d'écran ;
rempli, il répond exactement à la question du pas — *qu'est-ce que je mets là* —
par l'autre bout. Ce qui aurait cassé le rythme, c'est une liste de 138 plats,
et c'est T81, qui reste posé.

- [x] **T90 — Chercher, dans « Proposer ».** Le champ de T80, à l'identique, dans
      le pas du fil : même `aria-label`, même « Effacer », même place — devant la
      file de questions, à la place de la main tant que la frappe dure.

      **AUCUNE LIGNE DE MODÈLE.** `chercher()`, `trouver()`, `normaliser()`,
      `REQUETE_MIN`, `TROUVAILLES_MAX` et le cooldown ajouté hors comptoir sont
      ceux de T80, importés depuis `poser.vue`. Le ticket est un branchement
      d'écran, et c'est exactement ce que le découpage de T80 avait acheté : le
      jour où la recherche a dû changer d'écran, elle n'a rien eu à réapprendre.

      **LA FRAPPE NE SURVIT PAS AU PAS, ET C'EST LA SEULE VRAIE DÉCISION DU
      TICKET.** Dans « Poser » la question ne se posait pas : on quitte l'écran
      pour changer de créneau. Le fil, lui, enchaîne les pas SANS démonter le
      composant — poser le plat cherché et voir le pas suivant s'ouvrir sur la
      même requête, donc sur les mêmes cartes, aurait montré une main que
      personne n'a demandée, pour un repas qu'on n'a pas encore regardé. Une clé
      React sur le créneau le dit en un mot, et le parcours e2e le tient.

      **« REPIOCHER » DISPARAÎT SOUS UNE RECHERCHE.** Il changerait la main que
      les trouvailles cachent, et on ne s'en apercevrait qu'en effaçant le
      champ. Il ne s'affichait déjà pas sous une question, pour la même raison.

      Portes : typecheck, **694 tests** (aucun nouveau — le modèle n'a pas
      bougé, et la promesse neuve est un enchaînement d'écrans qu'aucun test
      unitaire ne monte), build, **42 e2e** (2 nouveaux dans
      `chercher.spec.ts`), `catalogue:verifie` 0 erreur.

### Ce que ce ticket laisse ouvert

- **L'écart « déjà posé » nomme un jour que l'app cache.** `comptoir()` écrit
  *« déjà posé — jeudi, dîner »*, et c'est maintenant lisible depuis un écran
  qui, lui, dit « À poser ». La phrase n'est pas fausse et son test porte une
  décision de T80 — *dire OÙ il l'est* — donc elle n'a pas été touchée ici :
  la réécrire est une décision de rédaction, pas un effet de bord d'un champ.
  `phrases.ts` et `Poses.tsx` montrent le patron du jour où on la prendra.
- **T81 reste posé, et il ne l'est pas moins.** Ce ticket sert celui qui a un nom
  en tête ET un pas sous les yeux. Voir ce que la maison sait faire, sans rien
  planifier, n'a toujours aucun écran.
- **Rien ne compte les chemins.** Les deux trous de T88 se sont vus à l'usage,
  quatre et six jours plus tard, parce qu'un humain les a cherchés. Un écran
  qu'aucun lien n'atteint plus est une chose qu'un test pourrait dire.

## Lire une recette n'est pas la cuisiner — T91

*« Quand je check la fiche d'une recette lors d'une passe, est-ce que je peux
avoir une vue résumé plutôt que la vue cuisine ? »* — 22/09/2026.

**LE BOUTON « FICHE » DES CARTES OUVRAIT LE MODE GUIDÉ.** Il l'ouvrait depuis
T11, et personne ne l'avait relu depuis : la route `cuisiner` nomme le plat
candidat (« la fiche s'ouvre depuis une carte qu'on n'a pas posée, pour la lire
avant de choisir »), mais l'écran au bout, lui, ne connaissait qu'un métier —
cuisiner. On arrivait donc sur l'étape 1 sur 9, en plein écran, hors de la
coquille, avec un minuteur et une chauffe, pour répondre à une question qui est
l'inverse de celle-là : *qu'est-ce qu'il y a dans ce plat, et est-ce que je le
pose ?*

**DEUX GESTES QUI N'ONT QUE L'ÉCRAN EN COMMUN, ET C'EST TOUT LE TICKET.** Lire
pour décider veut tout d'un coup d'œil — les quantités mises à l'échelle, ce
qu'il faut sortir, la suite des gestes, le temps — et rend la main tout de
suite. Cuisiner veut une étape à la fois, à bout de bras, et ne montre rien
d'autre. Le second est un couloir ; le premier est une page.

### Ce que l'URL disait déjà

**AUCUN CHAMP NOUVEAU, AUCUN ÉTAT DE PLUS.** `pourLire(platUrl, pose)` compare
le plat nommé dans l'URL à celui que le créneau porte : un plat nommé qui n'est
pas le sien est, par construction, un plat qu'on lit sans l'avoir posé. C'est
exactement la distinction que T11 avait écrite dans la route sans lui donner
d'écran — « En cuisine » ne nomme rien et laisse le créneau répondre, « Fiche »
nomme le candidat. Il n'y a donc rien à garder d'accord entre deux endroits, et
le lien profond d'un parcours tombe du bon côté tout seul.

### Ce que le résumé dit, et pourquoi dans cet ordre

Les quantités d'abord (elles étaient déjà là, derrière une bascule), puis le
déroulé, puis le crédit qui ferme la fiche — T73 tient toujours. Le déroulé ne
reprend que les gestes et leurs minutes : ni astuce, ni encart enfant, ni
chauffe. Le guide les donne au moment où ils servent ; les empiler ici rendrait
douze écrans en un seul, et la question n'est pas *comment on fait* mais *ce que
ça me demande*.

**« DONT 37 MIN SANS SURVEILLER » EST LA MOITIÉ DE LA DÉCISION.** Le corpus
porte `surveille` depuis toujours et le guide le dit étape par étape — donc trop
tard, puisque au moment de choisir on n'a pas ouvert les neuf écrans.
`tempsDuPlat()` le somme : « 1 h 10 » se lit comme un refus un mardi soir,
« 1 h 10, dont 55 min sans surveiller » est une autre phrase. Son `total` passe
par `avancement()` au lieu de refaire l'addition, pour qu'il n'y ait jamais deux
chiffres du même temps.

### Le guide reste à une poignée, et il le fallait

On peut vouloir faire un plat sans l'avoir posé — la cuisine ne demande pas la
permission du planning, et c'était déjà vrai avant ce ticket. Le résumé porte
donc un bouton secondaire, en bas, qui ouvre le pas-à-pas. **Ce qui change est
l'ordre :** le guide s'ouvre parce qu'on l'a demandé, au lieu d'accueillir
quelqu'un qui venait lire.

Ce n'est pas une politesse envers les parcours e2e, mais ce sont eux qui l'ont
rendu nécessaire : `alarme` et `etape-outil` ont besoin d'un plat PRÉCIS — une
étape sans minuteur suivie d'une cuisson qui en porte un — qu'aucune main tirée
par le score ne leur donnera. Ils passent par le lien profond, et maintenant par
la porte. Six parcours rouges ont dit en une fois ce qu'un ticket n'avait pas
vu : cette URL portait deux usages.

### Le bug que le ticket a trouvé en chemin

**« TERMINER » POUVAIT JOURNALISER UN PLAT QUE PERSONNE N'AVAIT POSÉ.** La garde
de T26 disait `if (i < 0) return` et se croyait en train de dire *« seulement
sur un créneau posé »* ; elle disait en fait *« seulement sur un créneau de la
semaine affichée »*, ce qui est vrai pendant toute une passe. Lire un candidat
sur le dîner de jeudi, c'était donc `i >= 0` — et le stock descendait pour avoir
feuilleté une recette. Le commentaire au-dessus annonçait le contraire depuis
des mois (« sans cette garde, feuilleter une recette viderait le placard »),
avec l'aplomb d'une chose vérifiée.

Le cas se touchait au doigt sur les plats sans étapes, dont la fiche s'ouvre
droit sur son bouton — et `sans-recette.spec.ts` l'affirmait même en toutes
lettres, en attendant « Terminer » sur une fiche ouverte par lien profond sur un
créneau vide. **Un parcours vert décrivait un bug.** Il pose maintenant le plat
avant de le terminer, comme dans la vraie vie.

La garde reste, exacte cette fois : un écran n'est pas un verrou, et c'est la
seule écriture irréversible de l'app.

- [x] **T91 — Le résumé d'une recette, quand on vient la lire.** `pourLire()` et
      `tempsDuPlat()` dans `cuisiner.vue`, un bloc `Deroule` et un `.co-etapes`
      dans la fiche, la garde de « Terminer » corrigée. `Ingredients` accueille
      un enfant pour que le déroulé se glisse AVANT le crédit — posé après, il
      passerait devant la bibliographie ; posé avant la liste, il couperait la
      lecture en deux.

      **LE RÉSUMÉ RESTE HORS COQUILLE**, comme le guide, et ce n'était pas
      évident : on le lit assis, pas les mains sales, donc la barre du bas ne
      dérangerait personne. Mais `pleinEcran()` ne voit que la route, et la
      route ne sait pas si le plat qu'elle nomme est celui du créneau — la
      réponse vit dans le jeu. Un écran dont le châssis dépend d'une donnée que
      le routeur n'a pas est une mécanique à deux vérités ; « Revenir » en tête
      suffit, et ramène là où la décision se prend.

      **LA DÉCISION RESTE SUR LA CARTE.** Pas de « Poser » dans le résumé : le
      geste appartient à la passe, qui sait ce qu'il coûte (les repioches, le
      pas suivant du fil, la destination après l'écriture). `Jouable` reçoit son
      `jouer` de l'écran qui l'affiche, et une fiche ouverte par une URL n'a
      personne pour le lui donner. On revient choisir là où l'on choisissait.

      Portes : typecheck, **702 tests** (8 nouveaux), build, **47 e2e** (4 de
      plus : 3 dans `fiche-resume.spec.ts`, et `sans-recette` scindé en deux —
      ce que la fiche DIT, et ce qu'elle termine une fois le plat posé),
      `catalogue:verifie` 0 erreur. `creneauPose()` et `ouvrirLeGuide()`
      rejoignent `parcours.ts` : trois fichiers refaisaient les mêmes gestes.

### Ce que ce ticket laisse ouvert

- **Le résumé ne sait pas d'où l'on vient.** Depuis le fil comme depuis
  « Proposer », il dit « Revenir » et compte sur l'historique. C'est juste, et
  c'est muet : rien à l'écran ne rappelle sur quel repas on était en train de
  décider.
- **T81 y gagne son écran, et ne l'a toujours pas.** Le répertoire consultable
  attendait « la fiche, qui sait déjà s'ouvrir sur un plat qui n'est posé nulle
  part » ; elle sait maintenant s'y ouvrir SANS proposer de le cuisiner, ce qui
  est exactement ce qu'un répertoire demande. Reste entière la question du
  ticket : où vit-il ?
- **Rien ne compte les chemins.** Encore, et T90 le disait déjà des deux trous
  de T88. Ici ce n'est pas un écran devenu inatteignable mais une URL qui
  portait deux usages sans que rien ne le dise ; ce sont six parcours rouges qui
  l'ont appris au ticket, ce qui est cher payé pour une chose qu'un inventaire
  des liens montrerait d'avance.
## Un plat ne remplit pas l'assiette tout seul — T92

**Dit le 22/09/2026, quatrième journée d'usage réel :**

> *« J'ai ajouté la recette des escalopes végétariennes mais il manque toujours
> les accompagnements, je n'ai pas un repas complet. »*

**LA RECETTE ÉTAIT ENTIÈRE ET L'ASSIETTE À MOITIÉ VIDE.** Les escalopes p. 39
s'arrêtent sur *« enfourner 10 min, jusqu'à ce qu'elles commencent à dorer »*, et
rien après. La même autrice, pour sa version du même plat — p. 96 de « 19h25 !
Qu'est-ce qu'on va manger ? » —, écrit une étape 6 : *« servir aussitôt avec une
salade verte et du riz »*. **Cette phrase-là n'avait aucun endroit où aller** :
ni dans `ingredients`, qui décrit ce qu'on met DANS le plat, ni dans une étape,
qui décrit un geste qu'on fait avant de servir.

**ET `apports` RÉPONDAIT QUE L'ASSIETTE ÉTAIT PLEINE.** C'est ce qui rend la
panne difficile à voir : les escalopes cochent les trois cases — œuf, avoine,
champignons — donc aucun contrôle du corpus n'avait rien à dire. Mesuré : leurs
120 g de flocons font **20 g de céréales sèches par personne**, là où le MÉMO
p. 97 de la même autrice en demande **50 à 100 g**. Quatre autres plats du corpus
déclarent un féculent qu'ils servent sous les 50 g secs. `apports` est une
couverture par CATÉGORIES — son propre en-tête le dit, dans `equilibre.yaml` —
et une catégorie cochée n'a jamais été une assiette remplie.

**L'AUTRE MOITIÉ DE LA MESURE EST PLUS BRUTALE : 43 des 138 plats** qui se posent
sur un déjeuner ou un dîner n'ont **ni féculent ni légumes déclarés** — le rôti,
la ratatouille, le velouté de potiron, le wok de légumes verts. Ceux-là, le
modèle les comptait déjà pour des dîners complets.

**LE CORPUS LE SAVAIT ET L'AVAIT ÉCRIT.** En tête de `tian-ratatouille-parmesan`,
depuis sa saisie : *« Le rôle d'un plat — plat, accompagnement, entrée —
n'existe nulle part dans le modèle. Trois recettes de ce lot le réclament sous
trois formes. »* Ce ticket ne tranche pas le RÔLE. Il répond à la demande, qui
est plus étroite et plus urgente : dire ce qu'il MANQUE à côté.

- [x] **T92 — `avec:`, ce qui se sert à côté.** Un champ de premier rang, de la
      même forme qu'une ligne d'ingrédient — `{id, name, qty, unit}` — et qui
      traverse tout : `verifier.py` le contrôle, `compile.py` lui donne sa
      section « À TABLE, À CÔTÉ » après les étapes, `export_json.py` l'émet, le
      chargeur le lit, le panier l'achète, la fiche le montre.

      **QUATRE CHAMPS, ET LES AUTRES SONT ABSENTS EXPRÈS.** Pas de `ref` :
      aucun `uses:` ne vise un accompagnement, puisqu'il n'entre dans aucune
      étape. Pas de `base` ni d'`assaisonnement` : rien ne le produit en amont,
      et on ne le sale pas à l'intérieur du plat. Ces quatre-là sont remplis à
      un seul endroit, `commeIngredient()`, plutôt que publiés dans l'export où
      ils vaudraient faux sur chaque ligne de riz du corpus.

      **IL SUIT LES PARTS DU SOIR, PAS LE LOT QU'ON CUISINE.** C'est la seule
      subtilité du ticket et elle se voit sur le plat qui l'a déclenché : les
      escalopes se gardent (`emits: reste-plat`), donc `facteur` les fait pour
      SIX même dans un foyer de 2,5 — couper un lot qui part au congélateur ne
      gagne que du travail. Le riz, lui, se fait pour ceux qui sont à table ce
      soir : **130 g et pas 300**. Le reste d'escalopes sera un autre repas, sur
      un autre créneau, qui portera son propre accompagnement. Deux facteurs
      parce que ce sont deux questions — combien on en cuisine, et combien on en
      mange ce soir.

      **UN ACCOMPAGNEMENT QUI EST DÉJÀ UN INGRÉDIENT EST UNE ERREUR**, pas un
      avertissement : il serait acheté deux fois et rien dans le panier ne
      dirait lequel des deux nombres est le bon. Le contrôle a servi dès
      l'écriture — le chili p. 57 porte son riz dans la recette, et sa ligne
      « servir avec ~100 à 150 g de riz » n'avait donc rien à faire ici.

      **18 PLATS DISENT DÉSORMAIS AVEC QUOI LES SERVIR, ET 16 LE TIENNENT DE
      LA LIGNE « ÉQUILIBRE » DE LEUR PAGE.** « Je mange sain et bio, même au boulot ! » porte une ligne
      **« Équilibre »** par recette, où l'autrice nomme elle-même ce qui manque
      — *« manque de féculents — servir avec 100 à 120 g de pain grillé »*
      (p. 75), *« servir avec une salade et environ 200 g de féculents pesés
      cuits »* (p. 73). Trente et une de ces lignes existent ; seize nomment un
      accompagnement qu'un plat de repas peut porter, et ce sont exactement
      celles qui sont encodées. Restent dehors les GARNITURES d'une souche — une
      pâte à pizza se garnit, elle ne s'accompagne pas — et les fruits d'un
      goûter, qui ne complètent pas une assiette. **Ce qui
      entre est la donnée, jamais la prose** : un id, une quantité, une unité —
      le cadre de licence de la carte #26, inchangé. Le tian tient la sienne de
      sa propre page (*« que se servir avec du riz ou des pâtes »*), les
      escalopes de la p. 96 de l'autre ouvrage.

      **LES POIDS SONT DES POIDS SECS, PARCE QUE C'EST CE QUI S'ACHÈTE.** La
      p. 73 dit « 200 g de féculents pesés CUITS » : ce sont 80 g de lentilles
      sèches qui entrent dans `avec:`, et la ligne de courses est juste.

      **DEUX LISTES SUR LA FICHE, PAS UNE.** Ce qui est au-dessus se pèse et se
      mélange ; ce qui est en dessous se pose sur la table. Elles partagent leur
      forme et **pas leur classe CSS** — la première version réutilisait
      `.co-ing`, et un parcours e2e qui cherchait « la liste des ingrédients » en
      a trouvé deux. Un test déjà écrit a dit non.

      **MUET SUR LES 120 PLATS QUI NE LE DISENT PAS.** Se taire dit « on ne sait
      pas » ; une section vide dirait « rien à ajouter », ce qui est faux 34
      fois sur 120.

      Portes : typecheck, **710 tests** (8 nouveaux : 2 sur le chargeur, 3 sur le
      panier, 3 sur la fiche), build, **49 e2e** (2 nouveaux dans
      `fiche-provenance.spec.ts`), `catalogue:verifie` 0 erreur avec le JSON
      régénéré et commité.

      **REBASÉ SUR T91, ET LES DEUX SE CROISENT SUR LA FICHE.** « Lire une
      recette n'est pas la cuisiner » a coupé l'écran en deux et donné des
      `children` à `Ingredients` : « À table, à côté » se pose APRÈS le déroulé
      du résumé, comme la section de `compile.py` se pose après les étapes.
      C'est le dernier geste du repas, il se lit en dernier.

### Ce que ce bloc laisse ouvert

- **Le RÔLE d'un plat n'existe toujours pas.** `avec:` dit ce qui manque à une
  assiette ; il ne dit pas qu'un tian EST un accompagnement. La p. 88 compte
  donc encore pour six dîners dans l'équilibre de la semaine, et le planificateur
  peut toujours proposer une ratatouille en plat unique. C'est la demande que le
  corpus formule depuis sa saisie, et elle reste entière.
- **Un accompagnement ne peut pas être un plat du catalogue.** La « grande
  casserole de céréale cuite d'avance » (p. 90) EST un accompagnement, et rien
  ne permet de l'écrire dans `avec:` — donc pas de chaînage, pas de
  `reste-plat` réutilisé, pas de « la semoule de mardi va avec le tajine de
  jeudi ». Le champ achète des ingrédients ; il ne cuisine rien.
- **Les minutes de l'accompagnement ne sont comptées nulle part.** Faire cuire
  du riz prend vingt minutes de plus, et le plan compilé annonce toujours 43.
  C'est le même trou que le `deltaMin` laissé ouvert par T84, et il se rouvre au
  même endroit : `avancement()` et la somme du plat.
- **Le modèle ne sait pas porter un CHOIX.** La p. 97 propose « une salade de
  pâtes, de pommes de terre, du riz ou du pain » : une seule des quatre voies
  est écrite, et c'est arbitraire. Une liste d'options demanderait à l'écran de
  poser une question, ce qu'aucune ligne de `avec:` ne sait faire.
- **34 plats de repas restent muets**, et le vérificateur les compte sans les
  nommer un par un. Ce qu'il faudrait écrire — « servir avec du riz » — est une
  décision du foyer ou une phrase d'ouvrage ; un contrôle qui réclame trente-
  quatre fois ce qu'il ne sait pas deviner s'apprend à être ignoré.
- **`apports` ne pèse toujours rien.** Les cinq plats qui déclarent un féculent
  sous les 50 g secs par personne le déclarent encore, et rien dans le corpus ne
  le dit. La mesure a été faite à la main pour ce ticket ; l'automatiser demande
  une classe « féculent » dans `rayons.yaml`, qui n'existe pas.

## Ce qu'un plat EST dans un repas — T93

**Demandé le 23/09/2026, en une ligne :** *« attaque le problème du rôle d'un
plat »*. **Le corpus, lui, le demandait depuis le 13/08**, en tête de
`tian-ratatouille-parmesan` et dans ces termes :

> *« Le rôle d'un plat — plat, accompagnement, entrée — n'existe nulle part dans
> le modèle. Trois recettes de ce lot le réclament sous trois formes. »*

**CE QUE L'ABSENCE COÛTAIT, MESURÉ : 117 plats tiennent dans un créneau de
repas, et 15 n'en sont pas.** Sept pâtes et pains — dont une **pâte brisée
crue** —, une casserole de pois chiches nature, un rôti que son autrice fait
cuire pour en tirer des tranches de sandwich, quatre accompagnements, une entrée,
et **une carafe d'eau aromatisée**. Tous distribuables comme dîner, tous notés
par le score comme des dîners.

**POURQUOI `creneaux:` NE POUVAIT PAS LE DIRE, ET C'EST LA MOITIÉ DU TICKET.**
Un créneau est une HEURE — déjeuner, dîner, goûter. Une pâte brisée n'en a
aucune : elle n'est pas « prévue pour le goûter », elle n'est le repas de
personne. Et `creneaux: []` ne l'aurait pas dit non plus, puisque le chargeur lit
le silence comme « déjeuner et dîner » (`convient()`, depuis le port). Il fallait
un second champ, qui dit la PLACE et non le MOMENT.

**LA NOTE DE 2026-08 AVAIT RAISON ET NE COUVRAIT QU'UN CAS.** En tête de
`tarte-aux-fraises`, premier dessert du catalogue : *« J'avais écrit ici qu'il
fallait un champ `role:` — c'était faux : le levier existe déjà. `convient()` lit
un `creneaux:` par recette, et `equilibre_sur` limite la mesure au déjeuner et au
dîner. »* C'est vrai d'un dessert, qui se mange à une heure. Ça ne l'est pas
d'une pâte à pizza. **`dessert` n'est donc PAS une valeur de rôle** : deux champs
qui portent la même information finissent par se contredire, et le dépôt l'a déjà
payé une fois avec `espace` et `congelo`.

**ET LE CORPUS PORTAIT DÉJÀ SIX FOURCHETTES DE CONVIVES QUI DISENT LE RÔLE SANS
LE NOMMER.** *« 4 parts en plat principal, 6 à 8 en entrée »* (quiche p. 29),
*« 6 samoussas par personne en plat, 3 en entrée »*, *« en entrée d'après le
livre ; doubler pour un plat »* (cookies salés p. 45), et la plus explicite, en
tête de la pizza p. 60 : **« ce n'est pas l'appétit qui varie, c'est le RÔLE du
plat »**. `portions_eq` est un nombre dont le sens dépend d'un champ qui
n'existait pas.

- [x] **T93 — `role:`, cinq valeurs et un défaut.** `plat` (121 recettes),
      `accompagnement` (4), `base` (9), `boisson` (3), `entree` (1). Le défaut
      est résolu **à l'export**, pas dans l'app : le chargeur lit une valeur, il
      ne devine pas une absence — et un rôle hors de l'union fait échouer le
      chargement plutôt que de rendre une pâte brisée au dîner.

      **`base` EST DANS DEUX UNIONS ET NE DIT PAS LA MÊME CHOSE.** Un `EmitKind`
      « base » veut dire *ce plat LAISSE quelque chose pour un autre* ; un `Role`
      « base » veut dire *ce plat ne se mange pas tel quel*. Le grand wok de
      légumes verts est le premier sans être le second — il se mange, à côté.
      Les huit souches « À partir de… » de la p. 56 à la p. 96 se répartissent
      d'ailleurs sur trois rôles, et c'est ce qui prouve que les deux axes sont
      distincts : le pot-au-feu reste un `plat` (*« il reste de quoi faire un ou
      deux bons repas en famille »*), la mitonnée de lentilles aussi (*« à
      savourer tel quel au repas du soir »*), le rôti au bouillon est une `base`
      (*« le jambon est LA protéine la plus répandue dans les sandwichs »*).

      **LE RÔLE NE SE DEVINE PAS, IL SE CITE.** Chaque valeur non-`plat` porte en
      commentaire la phrase qui la justifie : le chapitre « bases saines » de
      l'autrice (*« pains, pâtes et fonds qui servent aux autres chapitres »*)
      pour les sept pâtes et pains, la parenthèse « (en accompagnement) » pour le
      tian et le risotto, *« il sert de base à de nombreux plats »* pour le wok.
      **Les 121 autres restent `plat`**, y compris les 35 dont T92 dit que
      l'assiette n'est pas pleine : un plat dont il manque le féculent n'est pas
      pour autant un accompagnement, et le deviner remplacerait une lacune par
      une erreur.

- [x] **T93b — ce que le rôle change, et rien d'autre.** Trois endroits, choisis
      parce que ce sont les trois où l'absence se voyait.

      **UN ÉCART, PAS UN FILTRE MUET.** Sur un créneau `choisi` — déjeuner, dîner
      — seul un `plat` se propose ; les 15 autres sortent de `offre` et donc de
      la main. Mais ils restent CHERCHABLES, et la carte dit *« c'est un
      accompagnement, pas un dîner »*. C'est la distinction de T80 entre
      proposer et chercher, appliquée à une règle neuve : on peut toujours
      décider de dîner d'un tian ; ce qu'on ne subit plus, c'est qu'il soit
      proposé comme un dîner.

      **AILLEURS, ON NE TOUCHE À RIEN.** Le dessert est `optionnel`, le goûter
      `routine` : le cocktail p. 107 est une boisson ET le goûter de quelqu'un,
      et lui refuser sa case au nom de son rôle remplacerait un filtre trop large
      par un autre.

      **« POSÉS » COMPTE DEUX SORTES D'À-CÔTÉ.** La première est le créneau
      (#33) : un dessert posé sur la case dessert n'est pas un dîner de plus. La
      seconde est le rôle, et elle était indicible : un tian est posé SUR un
      dîner, donc la nature du créneau ne peut rien en dire. La liste écrit
      maintenant « 1 repas · 1 accompagnement », mot pour mot la plainte du 21/09
      transposée.

      **LA FICHE DIT DANS QUEL RÔLE SES PARTS SE COMPTENT.** « on en cuisine 6 »
      ne veut pas dire six dîners quand la recette compte en accompagnement.
      Muette sur les 121 `plat` — répéter « c'est un plat » sous chaque fiche
      apprendrait à ne plus lire la ligne.

      **LE GARDE A MORDU LE JOUR OÙ IL A ÉTÉ ÉCRIT, ET SUR LE TICKET DE LA
      VEILLE.** La règle « un accompagnement n'a pas d'accompagnement » a refusé
      le `avec: riz` que T92 avait posé sur le tian. Elle a raison : la phrase de
      l'autrice — *« que se servir avec du riz ou des pâtes pour un repas
      végétarien (dans ce cas, doublez les proportions de fromage) »* — ne décrit
      pas l'assiette de ce plat, elle décrit sa CONVERSION en plat. Le riz est
      retiré, et ce que le modèle ne sait toujours pas dire est écrit dans la
      recette.

      Portes : typecheck, **722 tests** (12 nouveaux : 2 sur le chargeur, 4 sur
      le score, 2 sur les posés, 3 sur la fiche, 1 sur le corpus), build,
      **50 e2e** (1 nouveau dans `chercher.spec.ts` — le seul endroit où une
      carte écartée s'affiche encore), `catalogue:verifie` 0 erreur.

### Ce que ce bloc laisse ouvert

- **Un créneau ne porte toujours qu'un plat.** Poser un accompagnement occupe un
  dîner entier : le compte des repas qui restent le retire de la liste des soirs
  à décider alors qu'il n'y a pas de dîner. Un test l'épingle plutôt que de le
  taire. C'est la même question que « un plat + son accompagnement », et elle
  demande une clé de créneau qui accepte plusieurs plats — soit la table
  `creneaux` de la base, donc une migration Dexie.
- **`avec:` ne peut toujours pas viser un plat du catalogue**, et le rôle rend
  le manque plus visible : `cereale-cuite-en-avance` EST le féculent qui manque à
  trente-cinq assiettes, et aucun `avec:` ne peut le nommer. Les deux champs se
  regardent sans pouvoir se parler.
- **L'équilibre de la semaine compte encore un accompagnement comme un repas.**
  `couverture()` filtre sur `equilibreSur`, c'est-à-dire sur le CRÉNEAU ; un tian
  posé sur un dîner y verse ses apports comme un dîner. La correction est d'une
  ligne, mais elle change les cibles de la semaine, donc elle se mesure avant.
- **`portions_eq` ne se convertit pas d'un rôle à l'autre.** Les six fourchettes
  du corpus donnent les deux nombres (« 4 en plat, 6 à 8 en entrée ») ; le champ
  n'en porte qu'un, celui du rôle déclaré, et la fiche dit lequel. Convertir
  demanderait un ratio que personne n'a mesuré.
- **Rien ne relit les 121 `plat` par défaut.** Le rôle n'a été posé que là où une
  source le dit. Les 35 plats de la dette de T92 sont le premier endroit où
  regarder, mais ce sont des lectures de recettes, pas un contrôle qu'on écrit.

## Ce qui est posé ne vieillit pas — T94

**Dit le 23/09/2026, quatrième journée d'usage réel :**

> *« Can you disable link between days and recipe please. I lost recipes I
> selected yesterday because under the hood they were linked to yesterday
> diner. Only clean recipes when I say I'm done. »*

**LE DIAGNOSTIC EST DANS LA PHRASE, ET IL EST JUSTE.** La fenêtre du modèle est
un rail glissant de sept jours qui commence AUJOURD'HUI (`creerJeu`), et
`useSemaine` ne lit que cette plage. Un plat posé la veille sur le jour 0 passe
donc sous la borne basse à minuit. Il n'est pas effacé — `decisionsAvant` promet
depuis T51 qu'on le retrouve en base — mais plus aucun écran ne peut l'atteindre,
et vu du téléphone ça ne se distingue en rien d'une perte. **Une journée
d'avance se payait d'une journée de choix.**

**DEUX FICHIERS SE CONTREDISAIENT DEPUIS TROIS JOURS, ET LES DEUX AVAIENT
RAISON QUAND ILS ONT ÉTÉ ÉCRITS.** `db/schema.ts` défend la clé `(jour, repas)`
par un argument imparable : *« une décision appartient à mercredi 19 août,
dîner »*, donc persister l'index ferait déménager le gratin quand la semaine
roule. Cet argument repose entièrement sur un fait — **quelqu'un a CHOISI
mercredi**. T88 a éteint l'agenda le 20/09, et depuis, personne ne choisit plus :
poser un plat le pose sur le pas où le fil en est, en silence, `nav/jours.ts` le
dit noir sur blanc. **La prémisse est tombée ce jour-là, et le commentaire est
resté.** La clé reste juste, pour la même raison qu'avant ; ce qui a changé,
c'est que la date est devenue une COORDONNÉE INTERNE — et une coordonnée interne
n'a pas le droit de détruire une décision pendant la nuit.

**MOTIF, ET C'EST LE TROISIÈME DE LA MÊME FAMILLE EN TROIS JOURS.** T88 a éteint
des CHEMINS (#33, « Posés »), puis une PORTE (T90, la recherche), et ici une
GARANTIE : le jour n'était plus montré, mais il continuait de trancher. Les trois
fois, l'interrupteur a fait plus que ce qu'il annonçait, et les trois fois ça
s'est vu à l'usage, entre un et six jours plus tard. **Rien dans le dépôt ne
relit les prémisses d'un commentaire quand un interrupteur les périme.**

**ON REPORTE, ON NE RALLONGE PAS LA FENÊTRE.** L'autre chemin — faire commencer
la semaine au plus vieux jour encore posé — rallume ce que T88 a éteint : le fil
proposerait des créneaux d'hier, « aujourd'hui » désignerait avant-hier, et la
fraîcheur du chaînage se compterait depuis une date qu'on aurait rendue présente.
On déplace donc la DÉCISION vers la fenêtre, et c'est le seul des deux gestes qui
laisse les dates dire la vérité.

- [x] **T94 — Le report des posés.** `db/report.ts` : à l'ouverture, tout ce qui
      est posé en amont de la fenêtre est ramené dedans, sur le PREMIER créneau
      libre du même repas — un dîner redevient un dîner — avec ses parts réglées.
      `useReport` a la forme de `useAmorce` et tient les bornes de lecture à vide
      tant qu'il n'a pas fini : lire d'abord afficherait la liste amputée, puis
      la ferait sauter d'un cran quand `useLiveQuery` reverrait la table.

      **TROIS CHOSES S'EFFACENT, ET C'EST TOUT.** Un créneau DÉJÀ CUISINÉ (le
      journal en porte l'événement ; le reporter le remettrait en « à cuisiner »
      et la liste de courses le recompterait — **cuisiner EST le « j'ai fini »
      d'un plat, dit par le geste**), un repas SAUTÉ, une ligne qui ne porte que
      des parts. Ni l'un ni l'autre n'est une recette.

      **CE QUI NE TROUVE PAS DE PLACE N'EST PAS SUPPRIMÉ** — une fenêtre
      entièrement posée n'a nulle part où reporter, la ligne attend le report
      suivant. Perdre en silence est ce qu'on répare : on ne le refait pas à
      l'autre bout.

      **UNE SEULE FOIS PAR JOUR ET PAR ONGLET.** La transaction protège la base,
      pas l'arithmétique des places : deux `useSemaine` concurrents se
      partageraient les créneaux libres avant que l'un ait écrit.

- [x] **T94b — « J'ai fini », le seul geste qui efface en gros.** L'autre moitié
      de la phrase. Une liste qui ne peut plus rien perdre doit pouvoir se
      fermer, sinon on a échangé une perte silencieuse contre un encombrement
      définitif. Deux gestes sur « Posés », et il n'y en a pas d'autres :
      **« Retirer »** sur une ligne (`oublier`, qui existait et n'avait pas de
      bouton — la seule façon de dire « je ne veux plus ce plat » était
      d'attendre minuit, ce qui n'en est plus une), et **« J'ai fini — tout
      effacer »** en pied d'écran, `toutOublier`, en deux temps.

      **PAS UN `confirm()`** : l'app est installée à l'écran d'accueil d'un
      iPhone, où la boîte du navigateur s'affiche au nom du site et se lit comme
      une alerte système. Le second bouton est dans l'écran, là où le doigt vient
      de frapper. **TOUTE LA TABLE, PAS LA SEULE FENÊTRE** : ce qui est resté en
      amont faute de place est justement ce qu'on ne voit pas, et l'épargner le
      ferait revenir demain, après qu'on a dit avoir fini.

      Portes : typecheck, **737 tests** (15 nouveaux, `db/report.test.ts` — tous
      font passer au moins une nuit), build, **52 e2e** (2 nouveaux dans
      `poses.spec.ts`), `catalogue:verifie` 0 erreur. **Le parcours de l'horloge
      a été vérifié ROUGE avant d'être vérifié vert** : report neutralisé, il
      tombe sur la ligne qui cherche le plat de la veille.

### Ce que ce bloc laisse ouvert

- **La liste n'a pas de plafond.** Rien ne se vide plus tout seul, et rien ne
  dit non plus « tu as quatorze plats posés et sept créneaux ». Le compte de
  `Report.bloquees` existe et personne ne l'affiche : c'est le premier endroit
  où regarder si l'encombrement se signale un jour.
- **Les parts voyagent avec le plat, et le foyer peut avoir changé.** « On est
  six ce soir » réglé pour mardi suit le plat jusqu'à vendredi. C'est le bon
  défaut — le dîner n'a pas changé — mais rien ne le redemande, et un reste de
  week-end s'appliquerait à un mardi tout seul.
- **Le report ne sait rien des gamelles, et peut les INVERSER.** `prevoirGamelle`
  lie le dîner de la veille au midi du lendemain dans une seule transaction ;
  reportés, chacun va au premier créneau libre de son repas, donc le midi passe
  DEVANT le dîner qui devait le nourrir. Le lien n'est persisté nulle part — il
  n'y a rien à préserver, il faudrait le reconstruire. **Sans conséquence
  aujourd'hui** : « À prévoir » est un des écrans que T88 a éteints, et c'est le
  seul qui propose une gamelle. À reprendre le jour où il se rallume.
- **Rien ne relit les prémisses d'un commentaire.** Le motif de ce ticket est le
  troisième du genre en trois jours, et la seule chose qui l'a attrapé les trois
  fois est l'usage réel. Un interrupteur qui périme un raisonnement écrit
  ailleurs ne laisse aucune trace mécanique.

## Le jardin ouvre — T95 et T96

**Demandé le 24/09/2026, au moment d'aller acheter de quoi planter :**

> *« Je souhaiterais aller à botanic ce matin pour acheter de quoi planter cet
> automne. La grande question est donc qu'est-ce qu'on plante ? » … « Je pense
> que tout est un peu en test au vu de mon expérience. »*

La facette jardin existait depuis T13 pour que la barre du bas ne soit pas un
mensonge — une coquille à trois facettes dont deux n'ouvrent rien ne se juge
pas. Elle porte maintenant un modèle. **Deux tickets, parce que la carte et le
verdict répondent à deux questions différentes** : *où ça se passe* et *qu'est-ce
qui peut y entrer*.

- [x] **T95 — La carte de la terrasse.** Neuf cellules en plan, pas en liste.
      Un jardin est un objet SPATIAL — « le carré du milieu », « le pot du
      bout » sont les noms qu'on lui donne vraiment — et Workspace#16 avait
      laissé l'intérieur du jardin ouvert en notant que la carte de la variante
      B était le candidat sérieux, compatible avec la coquille de la variante
      A. C'est ce collage qu'on essaie ici. **La facette reprend
      `--color-accent-2`**, celui que la barre du bas lui donne déjà : la
      coquille tient la typo, le chrome et la nav, la facette choisit son
      accent — c'est le verdict de Workspace#16 rendu visible.

      **LE BAC 2 EST TROIS CELLULES, ET C'EST LA DÉCISION LA PLUS CHARGÉE DU
      TICKET.** 100 × 40 cm font « à peu près trois carrés de 33 × 40 »
      (Workspace#2), et la granularité est le seul actif du site : en un seul
      tenant, une solanacée y coûterait TOUTE la surface potagère pendant
      quatre ans (Workspace#12). En trois carrés, elle en coûte un. C'est aussi
      ce qui rend l'échappatoire du pot lisible d'un coup d'œil — trois carrés
      pris, deux pots libres, ça se voit sur un plan et pas dans une liste.

      Trois états, trois fonds, et **« permanent » n'est pas « occupée »** : un
      bac de lilas ne se libérera pas en octobre, il ne se libérera jamais. Les
      confondre ferait espérer le bac 1 à chaque changement de saison.

- [x] **T96 — Le verdict de cellule.** Pour UNE cellule, à UNE date, un verdict
      par culture : statut, bande de résultat attendu, et **toutes** les
      raisons actives. C'est le mécanisme dont l'app est née (Workspace#9), et
      le mot « arbre » en a été retiré exprès — il n'y a aucune arête autorée,
      aucun nœud qu'on débloque, c'est une fonction `(cellule, date) →
      verdict[]`. **9 cellules × 10 cultures = 90 verdicts**, recalculés à
      chaque rendu.

      **RIEN N'EST JAMAIS BLOQUÉ.** La règle CLASSE, elle n'interdit pas : une
      carotte dans un pot de 20 cm s'affiche avec sa condition au lieu de
      disparaître. C'est la doctrine déjà écrite pour les plats sans recette
      (T78) et pour les paris de T33 — **on ne retire pas une proposition pour
      une lacune, on l'annonce** — et elle vaut ici mot pour mot.

      **DEUX AXES ORTHOGONAUX, et les confondre était l'erreur à éviter.** Ce
      qui MANQUE (*prête · agir · attendre · jamais ici*, chacun nommé par ce
      qui le lèverait) et ce qu'on ATTEND (*belle récolte → échec probable*).
      Une culture peut être **prête et attendue maigre** : c'est exactement les
      trois tomates du bac 2, 3 h de soleil pour 6 demandées, et c'est le cas
      qui a fait écrire le modèle. La barre de couleur d'une fiche porte donc
      le STATUT, jamais la bande.

- [x] **T97 — Deux façons de passer l'hiver.** Correction de T96, provoquée le
      24/09 par un ouvrage du foyer (*Mon carré potager au fil des mois*,
      C. Delvaux) que l'utilisateur a photographié après coup. **Le livre n'a
      rien appris au modèle ; il a montré où le modèle mentait**, ce qui est le
      seul usage qu'on en fera — voir la note de licence plus bas.

      `saisonDeLaDemande` dit quand la LUMIÈRE se paie. T96 s'en servait aussi
      pour décider quand la RÉCOLTE tombe : **un champ pour deux questions**,
      le même défaut de forme que `espace`/`location` en T87 et que les deux
      `base` de T93. `seuil.cible` répond maintenant à la seconde, et prend
      deux valeurs — `faite` (on la mange PENDANT la fenêtre noire, donc à
      ~75 % avant le 4 novembre) et `installee` (on la mange au printemps, il
      lui suffit d'être enracinée). Quatre cultures sur dix changent de camp.

- [x] **T98 — Une cellule occupée n'est pas forcément prise.** Choisi par
      l'utilisateur le 24/09 parmi quatre manques, et c'est le bon sur ce
      site : **sur 0,4 m² et trois carrés, l'espace est la contrainte qui mord
      le plus fort, et c'est la seule mécanique du modèle qui en FABRIQUE.**

      Deux champs neufs. `emprisePleineJours` — le jour où la culture occupe
      TOUTE la cellule — et `cycleJours`, sa durée entière. Une cellule cesse
      d'être prise ou libre : elle est prise **à partir d'une date**. Un pied
      de tomate mis en terre le 15 mai est minuscule pendant cinq semaines, et
      pendant ces cinq semaines la cellule peut porter autre chose qui aura
      fini avant qu'il en ait besoin.

      **Une ligne neuve dans la table, et une seule : le radis.** Cycle 28 j,
      emprise 15 j — c'est la seule culture dont le cycle court EST la raison
      d'être. Ses chiffres sont écrits d'après la connaissance générale d'un
      légume de quatre semaines, pas relevés dans un ouvrage : la note de
      licence plus bas n'a pas bougé.

### Le prédicat, pris par ses deux bouts

**Sens 1 — la cellule occupée.** La règle 5 regarde l'intervalle AVANT de
déclarer un blocage. Sans ça, le modèle refuse une plantation que la place
autorise, ce qui est le pire défaut qu'il puisse avoir ici.

**Sens 2 — la plantation.** Sur toute culture lente, une raison dit la place
qu'elle laissera. **C'est celui des deux qu'on lira le plus souvent**, parce
que le conseil arrive au moment utile — devant le rayon, pas six semaines plus
tard devant un carré à moitié vide.

**Deux conditions, et aucune n'est une préférence.** Le CYCLE ENTIER doit tenir
(une culture qu'on arrache à moitié faite pour laisser la place n'est pas une
récolte, c'est une perte) et l'invitée doit être PLUS BASSE que son hôte, sinon
elle lui fait de l'ombre au moment précis où il démarre. **Ce n'est pas du
compagnonnage** : on n'affirme rien sur ce que les deux se font l'une à
l'autre — ce que Workspace#9 a écarté faute de source — seulement qu'elles ne
se disputent ni la place ni la lumière.

### Trois résultats que personne n'a écrits

**Les carrés A et B répondent différemment le même jour, et c'est juste.** Le
carré A porte une tomate ET un basilic plantés ensemble ; le basilic prend sa
place en 25 jours là où la tomate en met 35. **C'est donc le basilic qui ferme
l'intervalle**, et le radis n'y tient pas — alors qu'il tient dans le carré B,
qui n'a que la tomate. Le minimum sur les occupants n'a pas été écrit pour ce
cas ; il le produit.

**Une culture d'intervalle DÉPENSE de la rotation.** Un radis sous une tomate
est une brassicacée de plus dans ce carré, et la règle 4 le verra l'an
prochain. Aucune règle spéciale n'a été écrite — c'est exactement ce qu'on veut
d'un modèle : que ses règles se parlent sans qu'on les présente. Un test le
tient.

**Et l'intervalle se referme vite** : douze jours après la mise en terre de la
tomate, le conseil est déjà faux. Un modèle qui dirait « semez un radis au
pied » toute la saison serait pire qu'un modèle muet.

### La correction, et ce qu'elle dit de la première version

**T96 fabriquait un arbitrage qui n'existait pas, et c'était son exemple
phare.** La mâche avait une fenêtre fermée au 30 septembre ; les tomates
tenant le carré jusqu'au 15 octobre, le modèle en tirait un tonitruant
*« c'est l'un ou l'autre »*. Le dilemme était un artefact : **la mâche se sème
encore en octobre**. Ce qui se ferme fin septembre, ce n'est pas la culture,
c'est la récolte de DÉCEMBRE — semée plus tard, elle se mange en février.
La fenêtre portait un coût qui appartenait au seuil.

Conséquence sur la règle : **l'échéance ne fait plus échouer, elle fait
GLISSER.** Une graine qui lèvera n'est pas un `échec`, quelle que soit la date ;
la bande baisse d'un cran et la raison dit de quel côté de l'hiver on mangera.
Annoncer « échec » de quelque chose qui pousse est un mensonge que le premier
hiver démentirait — et c'est la même famille que la règle du dépôt sur les
propositions : **on n'annonce pas un refus quand on peut annoncer un coût.**

Deux gardes ajoutés pendant qu'on y était : la règle ne se pose que si la
culture **passe l'hiver en place** (`libere.anneeSuivante` — une tomate de mai
n'a rien à voir avec le 4 novembre) et **que si la fenêtre est ouverte** — sur
ce qu'on ne peut pas mettre en terre aujourd'hui, l'échéance n'a rien à
trancher. Un test de régression nommé porte le dilemme disparu.

**Motif à retenir, et c'est le troisième de la même famille dans ce dépôt :
un modèle qui INVENTE une contrainte est pire qu'un modèle qui n'en trouve
aucune.** Une contrainte fausse est confiante, elle ferme une option, et rien
dans l'app ne la contredit — il a fallu un livre posé sur la table.

### La règle qui justifie tout le fichier

**Une cellule tenue trop tard n'est pas « à attendre », elle est « à
arracher ».** Les tomates tiennent le carré jusqu'au 15 octobre ; la fenêtre de
mise en place du kale ferme le 5. Attendre libère la cellule APRÈS coup —
conseiller d'attendre reviendrait à conseiller poliment de rater la saison. Le
manque cesse d'être du TEMPS et devient un GESTE, et le statut bascule de
`attendre` à `agir` en le disant : *« Tomate et Basilic tiennent la cellule
jusqu'au 15 octobre, la fenêtre ferme le 5 octobre : c'est l'un ou l'autre. »*

C'est le seul arbitrage que la conversation du 24/09 a produit et que personne
n'avait posé comme une question. Il n'existe que parce que la fenêtre et
l'occupation sont deux règles SÉPARÉES qui se rencontrent.

### Le 4 novembre décide de la forme d'achat, et c'est la réponse du rayon

`PERSEPHONE.debut` — le jour où la durée du jour passe sous 10 h à Francheville
(Workspace#3, d'après Eliot Coleman). En dessous, la croissance s'arrête
quasiment quelle que soit la lumière : **l'hiver ici se TIENT, il ne se pousse
pas**, le modèle est la récolte sur pied constitué.

Conséquence que le ticket n'avait pas prévue et qui est devenue sa sortie la
plus utile : une culture d'hiver ne se juge pas sur « la fenêtre est-elle
ouverte » mais sur « reste-t-il assez de jours pour qu'elle soit FAITE avant ».
Ce calcul répond à **« graines ou godets ? »**, qui est la question qu'on se
pose devant le rayon et qui n'est écrite sur aucun sachet. Mesuré au 24/09 —
41 jours restants : le kale demande 75 jours en semis et 40 en godet, donc
*« en godet, pas en graine »* ; la mâche tient encore en semis, à 40 jours pour
41 ; et au 20 octobre plus aucune forme ne tient, la bande tombe à `échec`.

### Ce que le modèle refuse d'inventer

**`lumiere.hiver` vaut `null`, et ce n'est pas un trou de saisie.** L'arc sud
(SE 135° → SO 225°) n'a jamais été relevé — c'est Workspace#18, sept mesures au
téléphone, dix minutes, toujours ouvert. Écrire ici un 2 plausible ferait
disparaître **la seule question du jardin qu'un doigt peut fermer aujourd'hui**,
et elle décide six cultures sur dix.

Le modèle rend donc une **demande d'observation** plutôt qu'une affirmation —
la réponse prévue par Workspace#9 quand la confiance sur le critère décisif est
faible. Elle est la seule raison de la liste à porter un fond : le reste
explique, celle-ci demande. **Une culture viable à 1 h n'en reçoit pas** (la
mâche passe quel que soit l'arc sud) — la coller partout diluerait la seule qui
compte.

Même famille de refus : **l'ail se juge sur le PRINTEMPS.** Il est en terre
d'octobre à juin, mais l'hiver il s'enracine et vernalise sans rien demander ;
sa lumière se paie en mars-juin, quand le soleil culmine à 44°→68° et a dépassé
l'ouest. Le juger sur décembre le condamnerait à tort — d'où `saisonDeLaDemande`,
qui n'est pas la saison d'occupation.

### Le compagnonnage est hors sujet, l'ombre portée ne l'est pas

~625 paires à inventer, aucune source réutilisable (Workspace#9) : le
compagnonnage ne sera pas modélisé. Ne restent que les interactions
**physiques** — profondeur de racine, occupation, et hauteur. Un pied de 55 cm
dans un bac de trois carrés porte donc une **consigne de placement** et non une
dégradation : *« à mettre au carré le plus éloigné du sud, sinon son ombre
traverse les 2 autres »*. La bande n'en bouge pas.

### Ce que ce bloc ne fait PAS

- **Il ne consigne rien.** Aucune plantation ne s'enregistre, aucune
  observation ne se note, **la base n'est pas touchée, aucune version de schéma
  n'est ajoutée**. La ligne de base année-0 (Workspace#13) n'est pas tranchée —
  on ne sait pas encore si une cellule démarre à zéro, si le jardinier l'estime
  ou si l'app l'infère — et écrire en base une réponse qu'on n'a pas est le
  genre de dette qu'on retrouve dans six mois sans savoir qui l'a créée.
  `model/terrasse.ts` est une **amorce qui se lit**. Le jour où #13 tranche,
  elle devient la valeur par défaut d'une table et rien d'autre ne bouge.
- **Le jardin ne produit toujours aucune tâche de cockpit**, et ce n'est pas un
  reste à faire. Un verdict est une réponse à une question POSÉE, pas une
  échéance : « le kale est en arbitrage avec les tomates » est vrai tous les
  jours de septembre, et une ligne vraie tous les jours apprend à ne plus lire
  le cockpit (T16). La carte de la facette, elle, cesse de dire « sans
  modèle » : elle compte des **emplacements**, parce que c'est ce qu'un
  jardinier compte devant sa terrasse.

Portes : typecheck, **776 tests** (39 neufs), build, **58 e2e** (6 neufs),
`catalogue:verifie` 0 erreur — le corpus cuisine n'est pas touché.

### Ce que le livre a montré et qu'on ne construit PAS

**Note de licence, d'abord.** *Mon carré potager au fil des mois* est un
ouvrage commercial. Le **droit sui generis** (CPI L.342-1) protège le contenu
d'un catalogue indépendamment du droit d'auteur : « les dates de semis sont
des faits » n'autorise rien. **Aucun chiffre de ce livre n'entre dans
`cultures.ts`** — c'est la même frontière que le corpus cuisine tient pour ses
123 recettes d'ouvrage. Il sert à trouver où le modèle est faux, ce qui est
libre, pas à le remplir.

Trois manques que sa lecture a rendus visibles :

- **Le matériel n'existe pas dans le modèle.** Un voile de forçage change le
  verdict de plusieurs cultures, et Workspace#9 avait tranché que **le matériel
  gate une culture, jamais la compétence**. `Cellule` n'a aucun inventaire, et
  aucune raison ne peut donc dire « sous voile ». C'est le premier vrai manque,
  devant les quatre-vingt-dix lignes de table.
- **Une fenêtre à deux bornes ne suffit pas toujours.** Il existe des cultures
  qu'on veut attraper EN COURS de croissance : semée trop tôt elle monte en
  graine avant l'hiver, trop tard elle ne donne rien, et entre les deux on
  obtient une case figée par le froid qu'on consomme jusqu'en janvier. Notre
  `fenetre` dit « du…au » et ne sait pas exprimer un optimum au milieu.
- **L'intervalle ne se PROPOSE pas encore.** Il se lit sur la fiche d'une
  culture qu'on a ouverte ; rien ne dit « pendant que tu plantes cette tomate,
  sème un radis ». Les deux gestes sont pourtant le même geste, et c'est comme
  ça que l'ouvrage les présente. Le jour où l'écran sait consigner une
  plantation (Workspace#13), c'est là que l'offre doit tomber.
- **Un godet n'est pas toujours mieux qu'une graine, et le modèle le croit.**
  Passé le début mai, un plant repiqué reprend mal à la chaleur là où un semis
  en place réussit — l'avantage s'INVERSE. `seuil.parForme` ne sait exprimer
  qu'un classement fixe.
- **Une fenêtre à deux bornes ne dit pas un seuil de température.** Février se
  joue au thermomètre et pas au calendrier. Open-Meteo est la source choisie
  depuis Workspace#5 et n'est branchée nulle part.
- **L'eau n'existe pas dans le modèle, et c'est ce qui tue en conteneur.** Ce
  qui fait disparaître un pied l'hiver, ce n'est pas le gel mais
  l'engorgement — 280 L de substrat sous la pluie de décembre. Rien ne porte le
  drainage, et c'est ce qui donnerait son sens au sable sous l'ail.
- **Un amendement peut être une condition de mise en place**, pas seulement un
  état de sol : du sable au fond d'une case avant l'ail, c'est du drainage sans
  lequel un bulbe pourrit en conteneur. Le modèle de sol de Workspace#8 parle
  de fertilité, jamais de structure à la plantation.

### Ce que ce bloc laisse ouvert

- **La borne d'octobre de la mâche est molle, et le dire ici est le ticket.**
  La source qui avait servi à ouvrir la fenêtre en T97 **se contredit** — sa
  page d'octobre sème de la mâche, son tableau récapitulatif arrête les semis
  en septembre. Le mécanisme de T97 survit entier (fenêtre ≠ seuil, la récolte
  glisse au lieu d'échouer) et rend même la borne peu porteuse ; la DATE, elle,
  n'est plus fondée. Elle se tranchera par Workspace#19 ou par la première
  observation de ce jardin. **Motif : une source qui se dément sur le point
  exact qu'on lui empruntait ne fonde rien**, et c'est le genre de chose qu'on
  découvre en lisant la deuxième moitié d'un ouvrage.
- **La table des cultures fait onze lignes, et il en faudrait cent.** C'est une
  amorce assumée : Workspace#4 chiffre une table complète à 80-100 h de travail
  ORIGINAL, parce qu'aucune source n'est réutilisable — USDA PLANTS n'a pas les
  légumes, OpenFarm est mort, et la presse jardin française est fermée par le
  **droit sui generis** (CPI L.342-1), qui protège le contenu d'un catalogue
  indépendamment du droit d'auteur. Dix lignes suffisent à juger la MÉCANIQUE,
  qui est ce qu'on cherchait ; elles ne suffisent à rien d'autre.
- **Aucun chiffre de la table n'a de provenance par champ.** La politique de
  licence de Workspace#2 l'exige *dès la première ligne* parce que la
  rétrofitter est impossible — et elle n'est pas appliquée ici. C'est la dette
  la plus urgente du fichier, et elle grandit à chaque ligne ajoutée.
- **L'état du sol n'existe pas.** Les six dimensions de Workspace#8 (N, P, K,
  vie du sol, pH, profondeur d'enracinement) ne sont ni stockées ni simulées ;
  le verdict ne lit donc jamais la fertilité, alors que c'est la moitié de la
  question d'origine — *« en fonction de mon niveau de sol et de ce qu'il y
  avait avant »*. La rotation, elle, est là. **Rappel de Workspace#24 : la
  cible pH en conteneur est 5,5-6,0, pas 6,5-7,0** — les bandes de pleine terre
  ne transfèrent pas, la densité apparente diffère d'un facteur ~5.
- **`passages` est vide partout, et c'est un fait et non un oubli.** Rien n'a
  été consigné avant l'app. La rotation ne voit donc que ce qui est DEBOUT — une
  tomate en place dit qu'on est en solanacées, un carré vidé l'an dernier ne
  dit rien. C'est le problème de l'année 0 en entier, et il attend #13.
- **L'orientation du bac 2 n'est pas connue.** La consigne d'ombre dit « le
  carré le plus éloigné du sud » sans savoir lequel c'est, parce que le sens du
  grand côté n'est écrit nulle part. Une donnée à relever en même temps que les
  sept mesures de #18 — c'est le même déplacement.
- **La carte ne se modifie pas.** On ne peut ni ajouter un pot, ni déplacer une
  cellule, ni corriger une dimension. Un pot est pourtant MOBILE par définition
  — c'est ce qui en fait l'échappatoire — et rien ne permet de le faire courir
  après la lumière.
- **`fil.spec.ts:125` a rougi une fois sur deux passages complets**, et passe
  seul à tous les coups. Rien dans ce bloc ne touche au fil — c'est un
  intermittent préexistant, noté ici parce qu'un rouge vu une fois et tu par
  commodité est exactement ce que ce dépôt refuse. À reprendre avec
  `--repeat-each`, et en vérifiant d'abord le port 4173, qui est partagé entre
  worktrees.
- **La sélection de cellule n'est pas dans l'URL.** Choisir une cellule est un
  `useState` : un lien gardé sur le téléphone rouvre toujours le carré A. À
  trancher quand on saura si la carte est la bonne forme — poser une route par
  cellule maintenant, ce serait tenir un état avant de savoir ça.

## La sortie d'une recette — T99 et T100

**Dit le 24/09/2026, cinquième journée d'usage réel, au sortir d'une
ratatouille :**

> *« J'ai cuisiné ce soir une ratatouille et même arrivé au bout de la recette
> je n'ai pas eu de message pour la clore. J'aurais aimé une petite information
> du style mettre une part (style 200 g) dans tel Tupperware. Deux parts dans
> celui-ci et le reste dans les assiettes. Genre un Tupperware au frigo l'autre
> au congélateur. Le tout avec une validation de ma part pour dire si j'ai suivi
> la recommandation ou non. Cela permet aussi de valider la réalisation de la
> recette, de déduire les ingrédients des stocks et d'enlever la recette de la
> liste des choses à faire. »*

**LE DÉCOMPTE MARCHAIT, IL N'AVAIT AUCUN TÉMOIN.** C'est le diagnostic, et il
change ce qu'il y a à construire. « Terminer » engageait ses trois effets puis
rendait la main par un `history.back()`, sans un mot — et `terminer()` porte
trois sorties silencieuses (fiche ouverte en lecture, pas de créneau, plat déjà
cuisiné). **Quatre issues, un seul écran : celui d'avant.** La phrase de
l'utilisateur ne dit donc pas que le placard n'est pas descendu ; elle dit qu'on
ne pouvait pas le savoir.

**ET LES DEUX AUTRES TIERS DE LA DEMANDE ÉTAIENT DÉJÀ CÂBLÉS, DERRIÈRE LE MÊME
ÉVÉNEMENT.** Déduire les ingrédients : `model/journal.ts::rejouer()` rejoue
chaque `sorte: "cuisine"` sur le placard depuis T25 — le garde-manger n'est
descriptif que dans le commentaire d'un fichier YAML qui n'a pas été relu depuis.
Retirer le plat de la liste : `db/report.ts` n'a jamais reporté un créneau
cuisiné, *« cuisiner EST le “j'ai fini” du plat, dit par le geste »*. Il restait
à les DIRE, et à réparer la moitié de la seconde (T100).

### Ce qui était là, et que personne n'affichait

| Ce que le corpus porte | Qui le lisait |
|---|---|
| `Emit.qty`, `band`, `espace`, `gardeFrigo`, `congelo` — 126 emits | le budget de rangement, le chaînage |
| `Foyer.contenants` — 8 boîtes (1 repas), 12 bocaux (2), 20 sacs (1) | **`EspaceConfig.contenants`, un NOMBRE** |
| `Emit.note` — « meilleure réchauffée le lendemain » | personne |
| `useCuisines(debut, fin)` | `calculer()`, et aucun écran |

**`Contenant.portions` ET `band` SONT DANS LA MÊME UNITÉ**, et c'est ce qui rend
la répartition calculable plutôt que devinée : le foyer déclare 32 places de
contenant au frigo, qui sont exactement 8 × 1 + 12 × 2 (`npm run sortie` le
vérifie sur les trois espaces). Une boîte était une capacité ; elle devient une
destination.

- [x] **T99 — La sortie, et sa validation.** `ecrans/sortie.vue.ts` +
      l'écran `Sortie` dans `Cuisiner.tsx`. La dernière étape du guide n'engage
      plus rien : elle ouvre un écran qui nomme les **trois destinations** de la
      demande — les parts qui passent à table, ce qui va au frigo, ce qui va au
      congélateur — avec le contenant à sortir et le nombre de jours que ça
      tient.

      **LA RÈGLE QUI COUPE : le premier repas reste au frigo, le surplus se
      congèle.** Ce qu'on mange demain n'a pas à passer par le froid — c'est un
      geste à défaire — et `gardeFrigo` dit jusqu'à quand (3 jours en médiane).
      Mesuré : **43 des 126 emits partent en deux endroits à l'échelle 1**, les
      83 autres en un seul. Une `lunchbox` est le déjeuner de demain : elle ne
      se coupe jamais. `gardeFrigo: 0` — les trois desserts glacés — ne passe
      pas par le frigo du tout.

      **DEUX LOTS AU MAXIMUM, PAS UN PAR BOÎTE.** Le lot dit où une chose se
      trouve et sur quelle horloge elle court ; deux bocaux côte à côte au
      congélateur n'ont rien à dire de différent. La `band` se redécoupe quand
      l'emit se sépare (`3-repas` → `1-repas` + `2-repas`), sans quoi le budget
      de rangement compterait six places pour trois repas.

      **LES DEUX RÉPONSES JOURNALISENT**, et c'est la décision qui compte :
      le plat a été cuisiné dans les deux cas. Ce qui change est ce que la base
      apprend du RANGEMENT — « c'est rangé comme ça » écrit les `location`
      proposées et **c'est le seul chemin de l'app vers un
      `location: "congelo"`** (T87 refroidit tout au frigo depuis, sous un
      commentaire qui annonçait ce ticket : *« congeler reste un geste qu'on n'a
      pas encore fait ; c'est l'inventaire qui l'enregistrera quand un doigt le
      dira »*) ; « j'ai fait autrement » retombe sur cette prudence. La réponse
      se garde sur l'événement (`EvtCuisine.sortie`), **et son absence est un
      troisième état** : les cuissons d'avant ce ticket n'ont pas été
      interrogées, les compter comme « autre » serait mentir.

      **PAS DE BOUTON POUR PASSER.** Un « plus tard » en un doigt rendrait
      l'écran qu'on répare. La porte sans réponse existe quand même — « ‹ Le
      guide » —, elle ne journalise rien, et **l'avancement ne s'efface qu'une
      fois la réponse partie** : reposer le téléphone laisse la fiche à sa
      dernière étape, d'où « Terminer » ramène à la sortie. On ne perd pas une
      cuisson pour être allé coucher un enfant.

      **LE POIDS EST LE REPLI, PAS L'INVERSE.** La demande parlait de grammes ;
      mesuré, **91 des 126 emits n'en portent aucun** — un reste de plat se
      compte en repas dans ce corpus. Mener par le poids aurait tu l'écran sur
      deux recettes sur trois. Le `200 g` demandé tombe d'ailleurs juste :
      la ratatouille sort 500 g pour une lunchbox, et sur la bolognaise
      (1 400 g, 2 repas) l'écran annonce 700 g par boîte.

      Portes : typecheck, **769 tests** (32 neufs, dont les 19 de
      `sortie.vue.test.ts`), build, **52 e2e** — `stock-descend` traverse
      maintenant la sortie —, `catalogue:verifie` 0 erreur.
      `npm run sortie` imprime le corpus à côté — c'est lui qui a retourné la
      demande sur les grammes.

- [x] **T100 — « Posés » sait ce qui est cuit.** `vueDesPoses` prend les
      créneaux cuisinés de la fenêtre et les retire de la liste ; `useSemaine`
      rend `cuisines`, qu'il calculait **déjà** pour `calculer()` sans qu'aucun
      écran puisse le lire.

      **LE GESTE EXISTAIT, IL REGARDAIT AU MAUVAIS ENDROIT.** `db/report.ts`
      efface bien un créneau cuisiné, mais sur
      `evenements.where("jour").below(debut)` — les événements **en amont de la
      fenêtre**. Un plat fait ce soir est dans la fenêtre : sa ligne restait
      donc affichée, indistinguable de celles qu'on n'a pas touchées, jusqu'à ce
      que son jour sorte par le bas. La liste se ferme maintenant le soir même.

      **ET `--space-5` N'EXISTE PAS.** Trouvé en regardant l'écran plutôt que
      le code : les deux seules occurrences du dépôt — le pied de « Posés » et
      le neuf de la sortie — résolvaient vers rien, et les boutons se collaient
      à la dernière ligne. L'échelle est 1·2·3·4·6·8. Les deux sont passées à
      `--space-6`.

      **CE QUI SORT SE DIT.** Une ligne qui disparaît sans un mot est la perte
      silencieuse que T94 venait de réparer à l'autre bout : l'écran compte ce
      qui est parti (« un plat cuisiné est sorti de la liste »), et une liste
      entièrement cuisinée ne se lit pas comme une liste vide. **Pas de section
      « fait » pour autant** — ce qui est cuisiné n'a plus de geste à offrir, et
      lui rendre des boutons rouvrirait la liste qu'on vient de fermer.

      **L'ÉCRAN ATTEND LE JOURNAL.** Un ensemble vide se lit « rien n'est
      cuisiné » : afficher avant que la base ait répondu montrerait la
      ratatouille d'hier soir, puis la ferait sauter sous le pouce. C'est le
      défaut que `useCuisines` décrit dans son propre commentaire, et
      [[intendance-livequery-fenetre-perimee]] au Workspace.

### Ce que ce bloc laisse ouvert

- **Le plafond de rangement n'est pas consulté.** L'écran propose une boîte sans
  savoir s'il en reste une de propre — `calcul.ts` sait pourtant dire « laver des
  boîtes ». C'est le premier endroit où regarder quand quelqu'un se plaindra
  qu'on lui demande un bocal qu'il n'a pas.
- **« Le reste dans les assiettes » n'est pas compté.** L'écran nomme les parts
  du soir et s'arrête là : ce qui est mangé ne produit aucun événement, et la
  différence entre `portions × f` et les emits n'est réconciliée nulle part.
- **Les trois sorties silencieuses de `terminer()` sont toujours silencieuses.**
  Répondre à la sortie sans créneau posé (`i < 0`) ferme l'écran sans rien
  journaliser. Le cas est rare — un créneau hors fenêtre — mais c'est le même
  défaut d'un cran plus loin, et il attend la décision de Workspace#60 sur ce
  qui marque un plat cuisiné hors plan.
- **Rien ne relit `sortie` sur les événements.** Le champ mesure si l'app est
  suivie ; personne ne l'affiche encore. Sans lecteur, il vieillira comme
  `cuisinable` et `foyer.outils` avant lui — c'est le motif le plus constant du
  dépôt.
- **Le découpage en deux lots rend le chaînage un peu moins précis.** Une
  recette qui accepte 400 g trouvera deux lots de 350 au lieu d'un de 700, et
  `journaliserCuisson` n'en sert qu'un par `accept`. C'est plus vrai du monde
  (il y a bien deux boîtes) et moins vrai du calcul ; le jour où ça se voit,
  c'est `effet 2` qu'il faut apprendre à ouvrir deux boîtes.

## Une année simulée — T103 à T122

Le 2026-10-15, un foyer simulé (deux adultes, un petit) a mené la cuisine
**un an** par l'app — du 16/10/2026 au 15/10/2027, placard vide au jour 0 —
au doigt, sur le build de production, l'horloge avancée jour par jour. Un
registre du monde réel tenu à côté a permis de comparer l'app à la maison
chaque dimanche. Harnais : branche `sim/annee-simulee` (`sim/annee.mjs`,
`sim/bilan.py`) ; revue : https://claude.ai/artifact/3hXmN87YwAWVSd1zAYjPZy.

**Ce qui tient** : 406 cuissons, 16 gestes par jour, aucune erreur JS en 365
jours, les courses cocher/rentrer sans une ligne perdue, le congélateur juste à
quelques lots près toute l'année. **Ce qui casse, c'est le stock dans la
durée** : en septembre l'app voyait 37 lots au frigo pour 4 réels, et criait
« ça déborde » depuis décembre.

Les tickets sont groupés par CHANTIER, et un chantier = une branche. Les
« décisions » (T114 à T122) ne se construisent pas avant d'être tranchées.

### Le frigo qui oublie — T103 à T105

- [x] **T103 — Un reste de frigo périmé sort aussi de la liste et du budget.**
      `Depot.vie` le sort du jeu (« frigo dur ») et le commentaire de
      `stock.vue.ts` dit qu'il « n'est plus là » ; mais `lots()` ne le filtre
      pas, `marque` est vidée pour lui, et `bilanStockage` compte toute la table
      `stock` dans `debut` sans regarder l'âge. Mesuré : 37 lots affichés pour 4
      réels, « ça déborde » de décembre à septembre, 33 lots au frigo pendant
      trois semaines de maison vide. Attendu : ne plus le compter dans le
      budget, l'afficher « périmé · à jeter » (ni silencieux ni « urgent »), et
      une tâche de cockpit « N restes ont passé leur date » qui se règle d'un
      seul geste (« c'est jeté »). **Un commentaire juste au-dessus d'un code
      faux, encore une fois.**

      **FAIT — `Depot.perime()` EST LA SEULE DÉFINITION DU PÉRIMÉ.** La règle
      « frigo dur » ne vivait que dans `age()`, privée : seul le chaînage la
      connaissait. Elle est publique, et le budget (`bilanStockage` compte
      `depot.initiales` moins les périmés **à aujourd'hui**, pas à dimanche :
      un reste qui passera jeudi occupe sa place jusqu'à ce qu'on l'ait jeté),
      l'inventaire (`LotVue.perime`, `Categorie.perimes`, « N à jeter » dans la
      note du rangement), le cadran « lots » de `semaine.vue.ts` et le cockpit
      la lisent. La tâche « N restes ont passé leur date » porte les clés à
      jeter et se règle sur place par « C'est jeté » (`retirerLots`, le
      `bulkDelete` de « Je n'en ai plus », atomique) — **sans confirmation** :
      ce qu'elle retire est déjà sorti du jeu.

      **MESURÉ EN PASSANT : LE FIXTURE DE TOUS LES TESTS PORTAIT UN LOT MORT.**
      L'amorce du catalogue a des lentilles cuites nées le 06/08 qui tiennent
      4 jours ; au `LUNDI` des tests (17/08) elles sont passées depuis une
      semaine, et `semaine.vue.test.ts` les comptait dans « 2 lots ». C'est
      « 1 lot ». Le même fait rend le parcours `restes-passes` possible sans
      semer la base ni fixer l'horloge : sur une base neuve, ces lentilles sont
      passées à toute date future. Le test du budget a été vu rouge avant le
      correctif.
- [x] **T104 — Un lot dit son âge et sa quantité en mots.** Tout lot cuisiné lit
      « déjà là avant la semaine » (le libellé suit `l.from`, qu'un lot
      journalisé n'a jamais) ; les bandes sortent brutes (`lunchbox`,
      `1-repas`, `2-repas`). Dire « cuisiné il y a 3 j » depuis `born`, et une
      quantité lisible (« 1 repas », « une boîte repas »).

      **FAIT, ET L'ÂGE N'EST PAS CELUI DE `Depot.vie`.** Mesuré avant d'écrire :
      `vie` arrondit une différence d'horodatages entre `born` (minuit UTC) et
      l'heure qu'il est ; passé 14 h à Paris un lot né le jour même compte
      0,5 j, arrondi à 1 — le plat du soir se serait dit « cuisiné hier ».
      `joursDepuis` compte en jours de calendrier : « aujourd'hui », « hier »,
      « il y a 3 j ». Le libellé « cuisiné » est vrai par construction (seules
      une cuisson et l'amorce du relevé écrivent la table `stock`) et cessera
      de l'être avec T114. Les bandes sortent en mots dans l'unité de la
      sortie de T99 : « 2 repas », et `lunchbox` → « une gamelle », le mot que
      l'app emploie déjà pour le midi qui voyage.
- [x] **T105 — « Tout ce qui était au congélo est perdu. »** La coupure de
      courant a coûté 19 « Je n'en ai plus », la panne de frigo 36, un par lot.
      Un geste par rangement, derrière une confirmation qui dit combien de lots
      partent. (Le frais acheté qui n'est pas un lot — beurre, crème — reste
      hors de portée : c'est T114.)

      **FAIT, SOUS LA LISTE DU RANGEMENT OUVERT.** `stock.vue.ts::perte()` :
      frigo et congélo seulement — une panne est une panne de froid, un bouton
      qui viderait le placard n'aurait d'autre usage que l'erreur. Il prend
      les lots constatés du rangement, **ceux que la semaine prévoit de manger
      compris** (ce soir ils sont dans la panne), jamais ce qu'elle projette.
      La question est posée dans la page et porte le nombre (« Les 12 lots au
      congélo vont sortir de l'inventaire. ») ; c'est la différence avec
      « c'est jeté », qui retire des lots déjà morts sans rien demander.
      « Annuler » rend le rangement entier — la mémoire du retrait est devenue
      une liste.

#### Ce que ce chantier laisse ouvert

- **L'horloge de vie arrondit un fuseau.** `Depot.vie` compte l'âge entre
  `born` (minuit UTC) et l'heure qu'il est : passé 14 h à Paris, un lot gagne un
  jour. T104 l'a contourné pour la phrase (`joursDepuis`), pas pour l'axe ni
  pour le périmé — une carcasse de deux jours devient « à jeter » l'après-midi
  du deuxième jour au lieu du lendemain. Le corriger déplace tous les seuils
  d'un demi-jour ; c'est une décision sur le modèle.
- **Le budget sort le périmé à aujourd'hui, pas au jour où il passe.** Un reste
  qui passe jeudi compte jusqu'à dimanche dans `fin`. C'est voulu (il occupe
  l'étagère tant qu'on ne l'a pas jeté), mais la projection de la semaine
  surestime donc le frigo du nombre de restes qui vont mourir d'ici là.
- **« C'est jeté » n'a pas d'annulation.** Le geste est au cockpit, qui n'a pas
  de mémoire d'écran ; ce qu'il retire est déjà sorti du jeu, d'où le choix.
  Si quelqu'un jette par erreur, le lot ne revient que par une cuisson.
- **Le lot ne nomme pas son plat.** `LotStock.origine` porte l'id du plat
  cuisiné, mais `auModele` ne le transmet pas : « cuisiné il y a 3 j » ne dit
  pas « (Ratatouille) » comme le fait un lot projeté. Quatre lignes de
  plomberie (`LotInitial`, `LigneDepot`, `Depot`, `auModele`), laissées pour ne
  pas élargir le ticket.

### Ce que le placard EST n'est pas ce qu'il en RESTE — T106 et T107

- [x] **T106 — L'écoulement lit le rejeu, pas le relevé du 26/08.**
      `aEcouler(jeu.catalogue)` construit la pression depuis
      `catalogue.gardeManger.denrees` : un placard relevé à zéro au jour 0 et
      jamais réapprovisionné a fait dire « finit des paquets entamés : farine
      epeautre » à 64 cartes dans l'année, et « sauve ce qui se perd : ail,
      oignon » vient du sous-évier d'août. Même confusion que la PR #32, dans le
      score cette fois — l'intersection avec `rejeu.parIngredient` comme
      `hydraterGardeManger`. La phrase de synthèse (« 53 denrées … 16 kg ») est
      aussi celle du catalogue.
- [x] **T107 — Une zone relevée vide le dit, et le parcours qui le prouve peut
      échouer.** Dans `Zone`, un ingrédient absent du rejeu retombe sur
      `d.quantite` : après « Valider le relevé — ce qui est à 0 n'y est plus »,
      la zone lit « mais · 4 × 285 g · CONSERVE ». Le parcours *relever une zone
      remet le placard à ce que l'œil voit* attend « Rien de relevé ici. » sur
      `.first()` — et la zone 5, qui n'a aucune denrée, le dit toujours : il ne
      peut pas rougir. Le vérifier ROUGE avant de le vérifier vert.

#### T106, fait — ce que la mesure a corrigé

- **La source est `jeu.gardeManger`, pas un second rejeu.** `useSemaine` y pose
  déjà l'intersection de `hydraterGardeManger` avant que le jeu n'arrive au
  score ; `aEcouler(catalogue, reste)` la lit, et `reste` est OBLIGATOIRE — une
  valeur par défaut aurait laissé tout appel oublié retomber sur le relevé, le
  bug lui-même rendu invisible. Un jeu sans base porte `idsDuReleve` : il
  calcule ce qu'il calculait.
- **Mesuré avant le correctif** : les sept zones relevées à vide, le rejeu ne
  porte plus un seul id, et **14 des 101 cartes** d'un dîner disaient encore
  « finit des paquets entamés » (pâtes, farine d'épeautre, biscottes, poudre
  d'amande). Après : 0. Le bocal du dépôt, lui, compte toujours.
- **L'intersection ne peut qu'ÔTER une pression, jamais en ajouter** — le
  pendant de « ne peut qu'ajouter des lignes de courses » de #32. Lire `etat`
  sur les lots rejoués est écarté : `retirer()` passe un lot non chiffré de
  `sec` à `entame` à la première cuisson, donc tout paquet rentré des courses
  puis servi une fois se serait mis à pousser son plat.
- **« sauve ce qui se perd : ail, oignon » ne venait PAS du score.** Depuis T60
  le placard plafonne à 0,4, sous le seuil urgent de 0,8 : le score ne peut pas
  le dire. C'est « À manger en premier » (`aSauver`) qui nommait l'ail et
  l'oignon d'un sous-évier relevé vide ; il prend le même `reste`.
- **La phrase de synthèse dit ce qui reste, et nomme le relevé** : « 45 des 45
  denrées du relevé du 26/08 sont encore là, dont 18 pesées pour 10,8 kg ».
  Deux chiffres changent sur une base neuve, et c'est voulu : **45 et non 53**,
  parce que le rejeu tient un état par ingrédient (quatre lignes de pâtes, un
  ingrédient) ; **10,8 kg et non 16 kg**, parce que la farine (4 kg), le sucre
  (1 kg) et le concentré (210 g) ont chacun un second lot non pesé — leur poids
  partiel se lisait comme un total.

#### T107, fait — ce que la mesure a corrigé

- **ROUGE D'ABORD.** Le parcours retient le NOM de la zone qu'il relève
  (l'étagère ouverte) et conclut sur elle, plus sur `.first()` — le tiroir à
  épices n'a aucune denrée au 26/08 et disait « Rien de relevé ici. » quoi
  qu'il arrive. Joué contre l'écran non corrigé, il rougit sur la bonne ligne :
  le relevé passe, la zone relit son contenu après rechargement. Puis vert.
  Les `.click()` du parcours sont devenus des `dispatchEvent`, chacun suivi du
  compteur qui a bougé.
- **Retirer le repli sur `d.quantite` ne suffisait pas**, et c'est la mesure
  qui l'a dit : le concentré de tomate est relevé dans DEUX zones (étagère
  ouverte, demi-lune haute ; la farine et le sucre aussi, demi-lune basse et
  placard haut). Vider l'étagère le laisse dans le rejeu par l'autre zone, et
  l'étagère aurait montré le total de la demi-lune. Une zone ne montre donc que
  les lots rangés EN ELLE (`parZoneDu`, mesuré par `mesurer()` extrait de
  `rejouer` — une seule formule pour « 1 » et « 285 g »). Le poids d'en-tête de
  zone suit, puisqu'il disait lui aussi le relevé.
- **Un lot sans place connue va à la première zone qui nomme son ingrédient.**
  Une course rentrée n'a pas de rangement (`zone: null` → `placard-haut`) ; en
  zone stricte, des pâtes rachetées seraient invisibles partout.

### Ce que T106 et T107 laissent ouvert

- **L'éditeur d'une zone propose le compte de l'INGRÉDIENT entier**, pas celui
  de la zone : un constat porte sur un ingrédient (`ajusterUnites`), et
  proposer le compte de la zone puis valider sans toucher retirerait les unités
  des autres zones. Les trois ingrédients à deux zones lisent donc un chiffre
  dans la liste et un autre dans l'éditeur, jusqu'à ce qu'un constat sache
  porter une zone.
- **Les pâtes : un paquet entamé fini, le scellé restant, paie encore.**
  L'intersection est par ingrédient, comme celle de #32 ; la finesse par lot
  demanderait de lire `etat` sur le rejeu, écarté plus haut.

### La sortie compte ce qui part dans les assiettes — T108 et T109

- [x] **T108 — Les invités mangent leur part.** `vueDeLaSortie` multiplie
      chaque emit par le facteur (`qty × f`) sans retrancher les bouches de
      plus : la Toussaint à 8 a rangé 150 g au frigo et 450 g au congélo, quand
      le même plat pour le foyer en range 150 et 300. Le reste est celui du
      foyer, pas celui du lot. (C'est l'item « le reste dans les assiettes
      n'est pas compté » laissé ouvert par T99.)
- [x] **T109 — Une boîte a un volume, et elle peut être prise.** Mesuré sur le
      pot-au-feu pour le foyer : « 1 250 ml → 1 × boîtes hermétiques 0,5 / 1 L »,
      « 800 g → 1 × bocaux 0,75 L » — les contenants se comptent en portions,
      jamais en litres. Et `boitesPour` puise dans les contenants DÉCLARÉS, pas
      dans ceux qui restent : l'inventaire disait « contenants 0 libres » depuis
      juin et la sortie proposait encore des boîtes. Retour d'usage réel : le
      pot-au-feu « n'avait pas assez de boîtes ». Attendu : une contenance par
      famille de contenant dans `household.yaml`, le volume dans le choix, et
      les contenants occupés retirés — avec une phrase quand il n'en reste pas
      assez (« il manque 2 boîtes : sacs congélation ? »). C'est l'item « le
      plafond de rangement n'est pas consulté » laissé ouvert par T99.

#### T108, fait — le reste suit les portions qui restent

**LA FORMULE, TIRÉE DE CE QUE LE CATALOGUE DÉCLARE.** Un emit est ce que laisse
UN lot de `portions` quand `Foyer.parts` (2,5) est à table — « sur 4 parts,
c'est ce qui reste une fois le dîner servi ». L'emit se multiplie donc par
`r = (portions × f − parts) / (portions − Foyer.parts)` au lieu de `f`
(`model/restes.ts`). Pour le foyer seul, r = 1 : **0 emit sur 126 ne change au
foyer**, le cas que le catalogue décrit reste exact.

**LE TICKET SE TROMPAIT SUR LE CHIFFRE ATTENDU.** Il voulait « 150 + 300 » à la
Toussaint, le reste du foyer. Mais `facteur` cuisine 8/6 du lot pour 8 parts :
8 portions dans la cocotte, 8 dans les assiettes, **il ne reste rien**, et c'est
ce que la sortie dit maintenant (« tout part dans les assiettes »). Garder le
reste du foyer EN PLUS des invités serait une décision de planification —
cuisiner `(parts + reste) / portions` —, pas de sortie.

**IL A FALLU UN CHAMP AU CATALOGUE, ET UN SEUL : `hors_table`.** Retrancher les
invités d'une carcasse donnait « pas de carcasse » à huit, et rien ne
distinguait le bouillon du pot-au-feu de la mitonnée. 25 emits sont marqués
(carcasses, aquafaba, bouillons, pâtes, pains, yaourts, mousse, céréale et
légumineuses cuites d'avance, rillettes et tartinades), plus les 2 `parure` et
la `portion-bebe` par leur `kind` : **28 emits sur 126 suivent `f` sans
retrancher personne**. Les rillettes ont été trouvées par la mesure : sans
marque, c'était le seul emit qui disparaissait au foyer (lot non gardé,
f = 0,625, 2,5 portions servies à 2,5 parts).

**29 PLATS SONT VIDÉS PAR LE FOYER À LUI SEUL** (`portions ≤ 2,5` : les
salades-lunchbox d'une portion, les recettes pour deux). Le dénominateur est
nul ou négatif — leur emit ne PEUT PAS être un reste de table — et ils gardent
l'ancien calcul. Le seuil : un reste sous la plus petite part déclarée (le bébé,
0,25) se finit au lieu de se ranger.

Mesuré sur le corpus (`npm run sortie`) : à 2 parts, 18 emits laissent plus ; à
4 parts, 60 changent et 26 disparaissent ; à 8 parts, 74 changent, 67
disparaissent (13 sur des `lotEntier`, dont le facteur arrondi au poulet
laisse quand même de quoi ranger).

**`journaliserCuisson` N'ÉCRIVAIT PAS CE QUE L'ÉCRAN MONTRAIT, MÊME POUR LE
FOYER.** Son défaut (« j'ai fait autrement ») prenait `qty × parts / portions`
sur la bande brute, l'écran `qty × facteur(plat, parts)` : **34 emits pesés
différents au foyer, 28 bandes différentes** — la mitonnée affichait 450 g et la
base en écrivait 188 sur « 3-repas ». Les deux passent par `restesApresTable`
au même facteur ; `Cuisiner` donne le foyer à la cuisson.

Ce que T108 laisse ouvert :
- **La projection ne retranche toujours personne.** `calculer()` met encore
  `qty × f` au dépôt projeté et `bilanStockage` compte `band × f` en entrée :
  la semaine planifiée avec invités annonce plus de restes que la sortie n'en
  rangera.
- **L'effet 2 garde `parts / portions`** pour ce qu'un `accepts` prend, quand
  la fiche affiche `facteur`. Même désaccord, sur ce qui sort du dépôt.
- **Les 29 plats vidés par le foyer** : leur emit dit « ça part en lunchbox »,
  pas « il en reste » ; la sortie annonce donc encore 2,5 parts à table ET
  3 lunchbox au frigo pour une salade d'une portion.

#### T109, fait — une boîte a un volume, et elle peut être prise

**`volume_ml` PAR FAMILLE, LU SUR LE LABEL.** Bocaux 750 ; boîtes 500 — la
famille « 0,5 / 1 L » mêle les deux tailles sans dire combien de chaque, et
0,5 L est la boîte que `portions: 1` décrit (un repas) : un lot calculé pour
elle tient dans l'une comme dans l'autre, au prix de proposer parfois une boîte
de trop. Les sacs n'ont aucun chiffre : pas de volume, portions seules.

**CE QU'UNE BOÎTE PREND EST LA PLUS PETITE DE DEUX PARTS** — ses portions sur
les repas du lot, son volume sur celui du lot. Les grammes comptent 1 g/ml :
c'est une HYPOTHÈSE, exacte pour les sauces et optimiste pour les morceaux.
Mesuré : 19 emits sur 126 sont en grammes, 4 en volume ; à 0,7 g/ml, **3 lots
pesés sur 36** demanderaient une boîte de plus. Le choix en dépend peu.

**ON NE PUISE QUE DANS CE QUI EST LIBRE.** `contenantsLibres` redonne leurs
boîtes aux lots du dépôt, dans l'ordre de la base, par la même règle — dérivé,
pas persisté : un lot ne dit pas où il dort, et « il faut deux bocaux » reste un
calcul. Les lots d'une même sortie puisent l'un après l'autre. Quand le pool ne
suffit pas, le lot le DIT : « il manque 2 × bocaux Le Parfait 0,75 L : sacs
congélation ? » (le sac, consommable, est proposé là où il n'est pas déclaré),
sinon « laver des boîtes », le geste de l'inventaire. `boitesPour` garde son
nom et ses trois premiers paramètres pour la mise en place (T112).

**LE POT-AU-FEU, AVANT ET APRÈS, pour le foyer :**

| lot | avant | après |
|---|---|---|
| bouillon frigo 1 250 ml | 1 boîte | 1 bocal + 1 boîte |
| bouillon congélo 1 250 ml | 1 boîte | 3 boîtes |
| viande frigo / congélo 300 g | 1 boîte chacun | 1 boîte chacun |
| légumes frigo 800 g | 1 bocal | 1 bocal + 1 boîte |
| **total** | 4 boîtes, 1 bocal | **7 boîtes sur 8**, 2 bocaux |

Le retour d'usage tient dans ce tableau : à lui seul, le pot-au-feu prend sept
des huit boîtes. Sur l'amorce du catalogue (2 boîtes et 1 bocal déjà pris), les
légumes passent en 2 bocaux ; avec un dépôt plein, chaque lot du frigo dit ce
qui manque et le congélateur part en sacs.

Ce que T109 laisse ouvert :
- **L'inventaire compte autrement.** Son plafond « contenants » est en places
  par espace, semaine planifiée comprise, et une boîte frigo/congélo y compte
  deux fois ; la sortie compte des boîtes, rangées maintenant. Les deux
  nombres peuvent différer — un seul modèle du pool serait plus juste.
- **La densité n'est pas mesurée**, et le partage 0,5 L / 1 L des boîtes non
  plus : deux nombres à relever dans la cuisine, pas dans le dépôt.

### Ce que l'app demande, et où elle envoie — T110 et T111

- [x] **T110 — Le cockpit n'envoie plus vers un écran éteint.** « Une offre
      attend une réponse » a été la tâche de tête 65 jours sur 365, et elle mène
      à `prevoir`, que T88 a retiré de la sous-navigation : `cockpit.vue.ts`
      compte `enAttente` sans lire `JOURS_VISIBLES`. La carte de facette dit
      encore « 14 créneaux restent à poser d'ici jeudi ». Quatrième fuite de T88
      après #33, T90 et T94 — balayer les autres routes vers un écran éteint.

      **QUATRE FUITES, PAS UNE, ET LE BALAYAGE LES A TROUVÉES SEUL.** Outre
      l'offre, le cockpit portait le **geste du jour** (route `aujourdhui`, le
      seul écran où il se coche), la **carte de la facette** elle-même
      (`href` sur « Aujourd'hui » en dur), et la fiche « En cuisine » ouverte
      par son URL retombait sur « Aujourd'hui » en sortant. Les quatre suivent
      maintenant l'interrupteur : l'offre et le geste s'éteignent avec les
      jours (ils ne se répondent que sur un écran éteint, et le geste porte sur
      « demain » — une coordonnée qu'on ne montre plus ne réclame plus rien),
      la carte et la sortie de la fiche visent `ENTREE_CUISINE`. La carte dit
      « 1 posé » et « Un plat posé, à cuisiner quand vous voulez » au lieu de
      « 2/14 répondus » et « 14 créneaux restent à poser d'ici jeudi ».

      **CE QUI RESTE, ET POURQUOI.** « Poser le dîner de ce soir » garde sa
      route vers `poser` : « ce soir » est le dîner qui va avoir lieu, pas une
      case d'agenda, et « Poser » n'est pas éteint (« Posés › Changer »
      l'ouvre, il rend la main à « Posés »). Les liens internes d'«
      Aujourd'hui », « La semaine » et « À prévoir » ne partent que d'écrans
      éteints ; `SOUS_NAV_JOURS`, le retour de l'inventaire, les liens « Voir
      la semaine » du fil, de « Poser » et de « Parts » lisaient déjà
      `JOURS_VISIBLES`.

      **LES CHEMINS SE COMPTENT ENFIN.** `ECRANS_DES_JOURS` et `eteint()` dans
      `nav/routes.ts` ; `nav/chemins.test.ts` lit les sources et exige que
      toute route littérale vers un écran des jours soit sur une ligne qui lit
      `JOURS_VISIBLES` ou dans un fichier qu'on n'atteint que les jours
      allumés. **Vérifié rouge avant d'être vert** : à sa première exécution il
      a nommé les trois lignes du cockpit et le retour de l'inventaire. Les
      tests propres aux jours ne tournent plus que l'interrupteur allumé
      (`test.runIf`), les nouveaux que l'interrupteur éteint : chacun tourne
      sur l'interrupteur tel qu'il est.

      **LE GESTE RALLUMÉ, VERS LE PLAT (18/10, validé par l'utilisateur).**
      L'éteindre perdait le rappel de décongélation, qui ne porte pas sur une
      case d'agenda mais sur un bocal à sortir pour un plat POSÉ. Sans les
      jours, la tâche ouvre la fiche de ce plat (`cuisiner` sur son créneau,
      celle que « Posés » ouvre), dit « Pour <plat>, un de vos plats posés »
      au lieu de « dîner de demain », et porte un « Fait » sur place — le même
      drapeau (`cleGeste`) que celui d'« Aujourd'hui », sans quoi ce serait
      une tâche qu'on ne peut pas finir. Avec les jours, rien ne change.
- [x] **T111 — Rentrer des courses répond aux questions.** T33 promettait que
      le volume décroît : il descend bien à 5, 7, 9 après la première passe,
      puis remonte et se tient à ~20 par passe hebdomadaire (1 303 réponses dans
      l'année). Les réponses vivent dans la passe (`passe.repondu`), et un
      article rentré n'en est pas une. Un article rentré doit valoir « oui » sur
      son ingrédient tant que sa vie le permet.

      **MESURÉ D'ABORD, ET L'HYPOTHÈSE N'ÉTAIT QUE LA MOINDRE DES DEUX
      CAUSES.** Une année rejouée AU MODÈLE (52 passes de sept repas, placard
      relevé à zéro au jour 0, réponses tirées d'un registre d'achats, courses
      rentrées à chaque passe, cuissons journalisées) redonne la courbe de
      l'année simulée : 26, 12, 10, 8… puis 20 à 28, **967 questions, médiane
      19**. Classées par cause au moment où elles se posent :
      **566 portaient sur un ingrédient répondu « non », sans lot et sans
      cuisson depuis.** C'est la DÉRIVE : un ingrédient qui en a appris une
      (deux comptes qui ne s'expliquent pas, typiquement un lot non pesé que
      la cuisson ne vide jamais puis un « non ») voyait son doute grandir de
      `dérive × jours` — sur un placard vide — et `sur` exige un doute nul :
      il retombait à « probable » dès le lendemain et se redemandait à chaque
      passe, pour toujours. Le nombre d'ingrédients ainsi marqués ne fait que
      croître, d'où la remontée. **L'hypothèse du ticket est vraie mais
      seconde** : un article rentré n'était jamais une réponse (un test le
      reproduit, rouge avant : la crème rentrée hier redemandée), ~280
      questions de l'année portaient sur un lot rentré encore là.

      **DEUX CORRECTIFS, MESURÉS UN À UN.** La dérive ne s'applique plus qu'à
      un ingrédient qui a des lots (967 → 511, médiane 10) ; un lot rentré
      encore présent au rejeu et dans sa vie vaut « oui » pour la question
      (511 → 384, **médiane 7, plus de remontée** : 26, 10, 8, 6… et 3 à 11
      jusqu'au bout). `EtatIngredient.rentreEnVie` : la vie est
      `foyer.fenetreFrigo` (4 j) pour le frais court et le primeur, sans borne
      pour l'épicerie et le congélateur. **CE N'EST PAS UNE OBSERVATION** : la
      confiance ne bouge pas, et la règle « rentrer n'est pas observer le
      placard » tient pour le chiffre — on sait qu'il y en a, pas combien.

      Les cinq tests (`questions.test.ts`) ont été vus **rouges avant le
      correctif** pour les trois qui portent une promesse neuve.

      **Ce qui reste ouvert.** Le frais acheté le samedi est redemandé le
      samedi suivant : sa vie de 4 j est celle d'un reste cuisiné, empruntée
      faute d'une durée par ingrédient brut — les œufs vivent un mois. Et les
      questions restantes sont surtout « vu, puis servi » : une cuisson dépense
      la confiance qu'une réponse a restaurée, ce qui est la règle de T33, et
      la mesure ne dit pas encore si c'est trop.

### Cuisiner : le résumé d'abord, la quantité à chaque étape — T112 et T113

- [x] **T112 — Une séance de cuisine s'ouvre sur sa mise en place.** Demandé
      le 2026-10-16. Avant l'étape 1 du guide — quand on CUISINE, pas quand on
      vient lire (ça, c'est T91) — un écran qui dit tout ce qu'il faut sortir :
      les ingrédients aux parts du créneau, l'ustensile **et s'il tient**
      (`facteurMax` ne s'affiche aujourd'hui que sur l'écran des parts, que plus
      rien ne rejoint sans « Changer » ; la Toussaint a passé la mitonnée dans
      une sauteuse ×1 sans un mot), les boîtes à prévoir pour la sortie, le temps
      total et le temps actif. Un bouton « C'est parti » ouvre l'étape 1.

      **AUCUN CHIFFRE NOUVEAU : TOUT ÉTAIT CALCULÉ, AILLEURS.** `miseEnPlace()`
      dans `cuisiner.vue` assemble ce qui existait — les quantités
      d'`Ingredients` au `f` de la fiche, le temps de `tempsDuPlat`, les boîtes
      de `vueDeLaSortie` appelée telle quelle. La mise en place annonce donc
      les boîtes que la sortie demandera, par la même fonction : si T109 lui
      apprend les volumes et les contenants pris, l'écran du début l'apprend
      avec elle. Un test le tient sur les 138 plats.

      **LE TEMPS ACTIF EST `total − libre`, PAS `actifMin`.** Mesuré : le
      `active_min` de l'ouvrage existe sur 122 plats et ne coïncide avec la
      somme des étapes surveillées que sur **18**. L'afficher à côté d'un total
      tiré des étapes mettrait deux chiffres qui ne s'additionnent pas sur le
      même écran — ce que `tempsDuPlat` refuse depuis T91. L'écran dit « En
      tout » et « Devant le feu », puis « dont 1 h sans surveiller ».

      **LE DÉBORDEMENT SE DIT ICI, ET SEULEMENT ICI.** `aSortir()` refusait un
      troisième libellé du fait que `parts` et les offres disaient déjà ; son
      commentaire est complété plutôt que contredit : il tenait pour la fiche,
      mais ces deux écrans ne se traversent plus en cuisinant. `recipient()`
      parle au facteur que la fiche affiche (`calc.facteurs[i]`), et compte ses
      tournées au lieu de les promettre à deux. Mesuré : aux 2,5 parts du
      foyer, **aucun des 77 plats à vaisselle ne déborde** ; à 8, **61 sur
      77**. La ligne « À sortir » de la fiche et du résumé reste neutre ; seule
      la mise en place passe au ton accent (`.co-sortir.deborde`).

      **PERSISTÉE COMME L'AVANCEMENT, DONT ELLE EST LE PREMIER CRAN.**
      `cleMiseEnPlace` vit sous le préfixe `etape|`, est posée par « C'est
      parti » et effacée avec l'avancement quand la sortie a répondu. Elle ne
      s'affiche qu'à l'étape 0 : une cuisson commencée avant ce ticket, à
      l'étape 5, ne la revoit pas. « ‹ », grisé jusqu'ici sur l'étape 1, y
      ramène — le seul chemin pour revoir ce qu'il fallait sortir sans quitter
      la cuisson.

      **UN PLAT SANS ÉTAPES N'A QUE SA MISE EN PLACE**, qui porte son
      « Terminer » et la phrase de T78 ; elle remplace la liste nue qui tenait
      ce rôle.

      Portes : typecheck, **819 tests** (11 nouveaux), build, **61 e2e** (3
      nouveaux dans `mise-en-place.spec.ts` ; `ouvrirLeGuide` et
      `stock-descend` passent par `passerLaMiseEnPlace`), `catalogue:verifie`
      0 erreur, `etapes` 0 casse.
- [x] **T113 — Chaque étape dit les quantités qu'elle prend.** Demandé le
      2026-10-16. `uses:` existe dans l'export (198 étapes sur 744, 50 plats
      sur 138) et **aucun écran ne le lit** — encore une donnée sans lecteur.
      L'afficher sous l'action, aux parts du créneau. Les étapes sans `uses`
      le disent plutôt que de se taire (« proposer en le disant »). Compléter
      `uses:` sur les 15 plats du foyer seulement : sur les recettes d'ouvrage,
      la frontière de licence de la carte #26 tient, on n'y ajoute rien sans le
      redemander.

      **LE CHARGEUR NE JETAIT RIEN, CETTE FOIS.** Vérifié avant d'écrire :
      `catalogue.ts` garde `uses` depuis T72, avec `Ingredient.ref` pour le
      résoudre. La donnée était chargée et sans lecteur, pas perdue.

      **LES 15 DU RÉPERTOIRE ÉTAIENT DÉJÀ COMPLETS — MESURÉ, ET LE TICKET SE
      TROMPAIT DE CIBLE.** T76 a écrit `uses:` sur leurs 64 étapes. Les plats
      du foyer sont 21 (T73) : ce sont les six autres —
      `gratin-de-pates-tomates`, `lentilles-mijotees`, `omelette-courgettes`,
      `ratatouille-minute`, `reste-de-la-veille`, `veloute-de-courgettes`, 20
      étapes — qui n'en avaient aucun. Ils sont sans `source`, donc du même
      côté de la frontière de licence ; c'est eux qui sont complétés, et
      aucune recette d'ouvrage n'est touchée. L'export passe de 198 à **213
      étapes non vides sur 744, 56 plats sur 138** (404 `null`, 127 `[]`).
      Un test tient les 21 plats du foyer complets.

      **SOUS LE GESTE, AVANT L'ASTUCE, LA QUANTITÉ DEVANT LE NOM.** On verse
      avant de se demander pourquoi, et c'est le nombre qu'on cherche la main
      sur la balance. `quantitesDeLEtape()` passe par `echelleTexte` et le `f`
      de la fiche : un test vérifie sur tout le corpus que chaque quantité
      d'étape est celle de la liste.

      **UNE LIGNE NOMMÉE PAR PLUSIEURS ÉTAPES GARDE SA QUANTITÉ ENTIÈRE, ET
      DIT « AUSSI À L'ÉTAPE N ».** 26 lignes du corpus sont dans ce cas, et
      `uses` ne porte aucune fraction. La plupart sont préparées puis versées
      (les carottes râpées, puis mélangées) — la quantité entière est juste
      deux fois ; quelques-unes sont partagées (l'huile du riz et des
      légumes), et couper en parts égales inventerait un chiffre. « Aussi »
      est vrai dans le premier cas et, dans le second, dit de ne pas tout
      verser.

      **TROIS RÉPONSES, COMME LE CHAMP.** `null` dit en une ligne de note
      « les quantités de cette étape ne sont pas notées — elles sont dans
      « Ingrédients » » (proposer en le disant) ; `[]` se tait — on remue, on
      enfourne, et « rien à peser » sous 127 étapes serait le minuteur
      partout de T83.

      Portes : typecheck, **824 tests** (5 nouveaux), build, **63 e2e** (2
      nouveaux dans `etape-quantites.spec.ts`), `catalogue:verifie` 0 erreur
      avec le JSON régénéré et commité, `etapes` 5 recettes bougées · 0 casse.

### Le répertoire — T81, repris

T81 reste le ticket. La demande du 2026-10-16 (« une vue résumée des
recettes ») tranche la question qui le bloquait — **il vit dans la
sous-navigation cuisine**, à côté de « Proposer · Posés · Stock · Courses » —
et T91 lui a déjà donné sa fiche de lecture.

**IL N'A AUCUN SCORE, ET C'EST LA DÉCISION QUI COMMANDE LES AUTRES.** Même
famille que la règle de T80 : une note dépend du créneau, du stock, du journal,
et dirait autre chose demain pour la même liste. Un répertoire qui se réordonne
d'un jour à l'autre est un répertoire où l'on ne retrouve pas le plat vu hier —
et il répondrait en douce à « qu'est-ce qu'on mange », que le fil tranche déjà.
Six groupes par **place dans le repas** (T93) — les repas (102), les goûters,
desserts et petits-déjeuners (19), accompagnements (4), entrée (1), bases (9),
boissons (3) —, alphabétiques dedans, comme un index de livre. La protéine et le
temps sont écrits sur chaque ligne ; on les lit, on n'y range rien.

**PAS DE FILTRE, ET C'EST MESURÉ.** Le rôle, les groupes le disent déjà. « ≤ 30
min » garderait 50 plats sur 138 — un vrai tri, mais c'est la question du mardi
soir, donc celle du fil : la poser ici ferait deux réponses à la même question,
le risque que T81 nommait dès le 15/09. La recherche est `trouver()` de T80, mot
pour mot ; elle **amincit** sans réordonner et sans plafond (une ligne coûte un
huitième d'écran, pas un écran).

**LE TEMPS DE LA LIGNE EST CELUI DE LA FICHE QU'ELLE OUVRE.** Mesuré le 16/10 :
`plat.minutes` (la carte) diffère de la somme des étapes sur **110 plats sur
138**, et `actifMin`, que rien ne lisait, ne tombe sur « total moins sans
surveiller » que **18 fois sur 122**. Le répertoire prend `tempsDuPlat()`, pour
ne jamais lire 15 min sur la ligne et 23 une seconde plus tard.

**LA FICHE N'A TOUJOURS PAS D'URL SANS CRÉNEAU.** `creneauDeLecture()` vise un
créneau qui ne porte pas le plat, et `pourLire()` fait le reste : résumé,
jamais guide. De préférence un créneau VIDE — un créneau qui porte un autre plat
prêterait son `calc.facteurs[i]` à la fiche, et « on en cuisine 9 » se lirait
sous une recette qui en fait 4. La ligne est une ancre : « ‹ Revenir » remonte
l'histoire jusqu'au répertoire, qui a gardé la frappe et le défilement (un
regard en mémoire de module, pas un réglage).

**CINQ ONGLETS EN 390 PX.** « Recettes », dernier — la boucle des quatre autres
n'est pas coupée — et dans les deux rangées, jours visibles ou non. La première
capture mesurait 458 px de rangée et coupait l'onglet allumé à « Rec » ; les
pastilles resserrées (13 px, 10 px de marge) la ramènent à 394 dont 16 de marge
finale. Trié sur le titre brut, la liste s'ouvrait aussi sur trois titres entre
guillemets : la clé de tri est `normaliser()`.

- [x] **T81, livré** — `repertoire.vue.ts` (groupes, ligne, temps,
      `creneauDeLecture`), l'écran `Repertoire.tsx`, la route
      `#/cuisine/repertoire`. Portes : typecheck, **830 tests** (22 nouveaux),
      build, **59 e2e** (1 nouveau, `repertoire.spec.ts` ; `fil.spec` remesure
      la rangée), `catalogue:verifie` 0 erreur.

**Ce qu'il laisse ouvert.** Les sorties et les prises se disent par leur type
d'export (« pate a pizza », « roti froid ») : sans accent, faute d'un nom dans le
corpus. Les trois temps d'un plat restent à réconcilier — un ticket de corpus.
Et « Rien ne compte les chemins » tient toujours : ce parcours dit qu'un doigt
atteint le répertoire, rien ne le dit des autres écrans.

### Les décisions — T114 à T122

Ce que l'année a vu et pour quoi l'app n'a aucun geste. Rien ne se construit
avant d'être tranché.

- [ ] **T114 — Une porte d'entrée hors liste.** Les courgettes du voisin
      (quatre mercredis de juillet), un article « pas trouvé » en rayon (deux
      fois), un achat d'impulsion : rien ne fait entrer de la nourriture sauf
      une ligne de courses rentrée.
- [ ] **T115 — « On s'absente. »** Quatre absences ; les posés se reportent de
      jour en jour (T94) et leur frais tourne pendant ce temps.
- [ ] **T116 — Un repas hors catalogue se journalise.** Trois soirs de pâtes
      au beurre (le petit malade) ont disparu. Rejoint Workspace#60.
- [ ] **T117 — « On en a mangé deux parts. »** Un lot se mange tout ou rien ;
      la gamelle du midi est presque toujours une moitié.
- [ ] **T118 — La boucle des lentilles.** 52 plats cuisinés sur 138, 31 % des
      cuissons aux lentilles (réveillon compris) : chaque plat de lentilles émet
      `lentilles-vertes-cuites`, que la passe suivante paie pour écouler. Le
      chaînage fait ce qu'on lui demande ; la variété n'a pas de terme.
- [ ] **T119 — Un congélo plein pousse les restes.** Plancher voulu 4, tenu
      39 à 57 portions d'avril à septembre, 41 lots passés à 90 jours, 20
      « Reste réchauffé » posés dans l'année. Au-dessus du plancher rien ne
      coûte — donc rien ne pousse à manger.
- [ ] **T120 — Un équilibre à la semaine.** Poisson 20 cuissons et 20 semaines
      sur 50 ; feuilles 45, crucifères 26 sur l'année. `apports` dit une
      catégorie, jamais une semaine.
- [ ] **T121 — Les soirs chargés.** Sans les jours, l'app ne sait pas qu'un
      mardi est court : 230 dîners de semaine, 33 au-delà de 45 min, 14
      au-delà de 75. Rejoint « l'agenda est inter-facettes » (le shell).
- [ ] **T122 — Le pot-au-feu ne tient pas dans la cocotte.** Retour d'usage :
      trop gros pour la cocotte 7,5 L ; le corpus déclare `facteurMax: 2.0`.
      **Gaté sur une mesure du foyer** (à quel facteur ça déborde), puis
      relire les autres `facteurMax` de la cocotte. La saisonnalité
      (Workspace#41 : 75 % des cuissons datées hors saison, soit le hasard) est
      à rouvrir au même moment.

## Le fond de roulement — T123 à T126

Workspace#67, et la demande du 18/10 : *« ma mère parle de fond de roulement :
j'ai en stock ce que j'utilise le plus, et j'achète pour le reconstituer. »*
Branche `catalogue/fond-saisons-familiers` (commits `a368218`, `00f1ff7`),
fusionnée dans `cuisine/a-la-pause`. Le catalogue apprend ce que le foyer a
TOUJOURS, combien ça tient, quand un légume est de saison et quelle forme
prend un dîner — sans rien décider : c'est le bloc suivant qui classe.

- [x] **T123 — Le fond de roulement entre au catalogue.** `fond.yaml` : les 30
      denrées du brouillon du 18/10, minimum en unités d'achat, et les dix
      dîners « sans courses », que le vérificateur exige cuisinables avec le
      fond et le placard seuls. `posables()` rend les denrées du fond jamais
      vues, à zéro, avec un `minimumDuFond` — une PROPOSITION, aucun plancher
      ne se pose tout seul. Rayon `surgelés` (classe `congelateur` même sans
      lot), `pois-casses`, cumin, paprika et curcuma au placard.
- [x] **T124 — Le frais qui se garde porte un plancher.** T46 refusait
      l'oignon, l'ail et la pomme de terre, « position de départ, à revoir à
      l'usage » ; l'usage a parlé. Classe `de-garde` (tolérance 2), DÉRIVÉE de
      la famille de garde (`fond: true`, deux semaines au moins), pas d'une
      liste d'ids : oignon, ail, pomme de terre, carottes, œufs, fromage râpé,
      yaourt. Le frais fragile reste derrière la barrière de T30.
- [x] **T125 — Une seule horloge, des jours aux années (Workspace#50).**
      `conservation.yaml:familles` : onze familles de garde, chacune avec son
      rangement, un conseil de geste et la SOURCE de sa fenêtre. Une seule est
      réglementaire (les œufs) ; les autres sont des ordres de grandeur, et
      l'app ne s'en sert que pour ORDONNER, jamais pour dire « à jeter ».
      `saisons.yaml` (autour de Lyon) et `saisons.ts` (`deSaison`,
      `saisonDuPlat`, `familleDe`) : des lectures pures, sans poids ; douze
      mois de calendrier n'est pas un signal de saison.
- [x] **T126 — Le format des dîners, et 26 dîners du foyer.** `format:` sur
      les 127 dîners (quiche, soupe, gratin, mijoté…), exigé par le
      vérificateur. 26 recettes rédigées pour ce dépôt (aucune prose
      d'ouvrage) : 18 aux légumineuses, 13 faisables avec le fond seul.
      **Mesuré : 127 dîners, 17 se font avec le fond seul (4 avant), 23 à un
      ingrédient près (10 avant).**

**À la fusion**, deux reprises qui sont de la fusion et non du catalogue :
`cuisine-data.json` régénéré (les dîners neufs n'avaient pas `horsTable`, T108)
et T113 compte 47 plats du foyer au lieu de 21 — les 26 neufs ont leurs
`uses:`, la promesse tient. `household.yaml` garde la version de la pile (quatre
boîtes IKEA de 0,8 L).

## Ce soir, à la pause de 15 h — T127 à T129

Workspace#66 et #67, et la mesure qui les a rendus urgents : l'année du foyer
simulé, deuxième passage (Workspace#71). **210 dîners sur 323 retombés sur les
pâtes**, 1 026 des 1 035 cartes refusées pour « 4 à 8 articles à acheter un jour
sans courses », et un cockpit qui a dit « Rien n'est posé — Poser un plat » 364
jours sur 364 sans jamais nommer les trois portions qui attendaient au
congélateur. Le foyer ne planifie pas : il décide ET lance le dîner à la pause
de 15 h, pour 18 h. Branche `cuisine/a-la-pause`, sur `cuisine/le-repertoire`.

**LE CLASSEMENT EST UN ORDRE, PAS UNE SOMME, et c'est la décision qui commande
les autres.** Le score de `comptoir()` additionne des termes : un plat à six
articles s'y rachète par trois bons arguments, et c'est ce qui a nourri les
pâtes. Ici un rang ne se rachète pas :

1. ce qui doit être mangé — un reste au frigo, un lot passé à mi-vie (`axe.ts`),
   un paquet du placard qui se perd ;
2. rien à acheter ;
3. un seul article, NOMMÉ (« il manque : lait de coco ») ;
4. prêt à 18 h si on le lance maintenant ;
5. puis, à égalité seulement : pas mangé ces trois derniers jours, légumineuses
   et légumes, saison, quiche-soupe-gratin, peu de temps devant le feu.

Ce qui demande deux achats ou plus ne sort que le mercredi et le samedi, ou
derrière « Voir plus » : on ne retire pas une proposition, on la range là où
elle ne coûte pas un refus.

- [x] **T127 — Ce qui est ici, et ce qu'il manque.** `model/ici.ts` :
      `ceQuiEstIci()` réunit le placard « toujours là », `Jeu.gardeManger` et
      le rejeu ENTIER (courses rentrées, fond compris) — le frais court
      seulement dans sa vie de T111, le `de-garde` sans borne.
      `ceQuiManque()` compte ce qu'il faut acheter pour lancer CE plat ; une
      base n'y manque jamais (le plat s'écarte avant), un assaisonnement non
      plus, l'accompagnement se DIT (« à côté : salade verte — ou ce que vous
      avez ») sans compter. **CE N'EST PAS LA LISTE DE COURSES** :
      `Jeu.gardeManger` reste l'intersection de #32, et `calculer` n'est pas
      touché. `Carte.marginal` répondait à une autre question — ce que le
      plat ajoute au panier de la semaine.
- [x] **T128 — La proposition de 15 h.** `model/pause.ts` (`proposerCeSoir`,
      `ordre`, `horaire`, `scoreSaison`, `scoreFormat`), l'écran « Ce soir »
      (`#/cuisine/ce-soir`, `CeSoir.tsx`, `ceSoir.vue.ts`), et le même bloc en
      tête de l'ouverture du fil — « Combien de repas ? » reste dessous, pour
      prévoir plusieurs repas. Trois cartes, une quatrième réservée aux
      légumineuses quand aucune des trois n'en est (#70). « Je lance ça » pose
      le plat sur le dîner de ce soir et ouvre sa mise en place (T112). Le
      temps vient des ÉTAPES (règle de T81), parallèles retranchées, attentes
      comptées, trempage rattrapé dit. `Reste réchauffé`, déclaré pour le midi,
      est levé au dîner ici seulement. Le dîner du foyer passe à **18 h**
      (`heures.ts`, dit le 18/10). `npm run pause` imprime les tailles.
- [x] **T129 — Le cockpit dit la vérité sur le stock.** La ligne « Ce soir »
      nomme le meilleur plat, ce qu'il manque, l'heure où le lancer et ce qui
      attend (« 2 repas de sauce bolognaise au congélo ») ; elle ouvre « Ce
      soir » (deux taps) et porte un « Je lance ça » (un tap). Un dîner posé
      se rappelle avec son heure, un dîner cuisiné ne réclame plus rien. La
      carte de la facette dit « Ce soir, N dîners se font sans rien acheter »
      au lieu de « Rien n'est posé ».

**Mesuré sur le corpus fusionné, un lundi à 15 h** (`npm run pause`) : avec le
relevé du 26/08 seul, 0 dîner à zéro article et 5 à un ; avec le fond rentré,
**17 à zéro et 23 à un**, sur 126 dîners proposables — et la proposition ouvre
sur trois plats à zéro article (hachis parmentier de lentilles, soupe de
légumes aux pois chiches, soupe de pois cassés). Sur le même placard, les
quatre cartes de tête d'`offre()` en demandent 5, 3, 3 et 2 : c'est le test
« la mesure qui a ouvert le ticket ».

Portes : typecheck, **962 tests** (39 nouveaux, 22 venus du catalogue), build, **69 e2e** (3 nouveaux,
`a-la-pause.spec.ts` ; `fil.spec.ts:126` a floconné une fois, vert en trois
passages isolés), `catalogue:verifie` 0 erreur.

**Ce qu'il laisse ouvert, et ce qui attend une confirmation.**
- Les assaisonnements ne comptent jamais comme un achat ; les
  accompagnements se disent sans compter. Deux décisions de classement à faire
  confirmer.
- Les jours de courses (mercredi, samedi) et l'heure du dîner (18 h) sont des
  constantes de code, pas des champs du foyer — même statut que `heures.ts`.
- Un lot du congélateur est proposé le soir même (« à sortir maintenant ») :
  à vérifier à l'usage qu'une portion décongèle en trois heures. **→ T133.**
- La liste de courses ne lit toujours pas ce qui est rentré hors du relevé :
  poser un plat dont on vient d'acheter la crème la remet dans « Courses ».
  C'est la question de #32, à trancher et pas à contourner. **→ T132.**
- `avanceMin` et `minutesSurPlace` sont exportés et jetés par le chargeur ;
  la proposition relit les étapes à la place.
- Aucune notification à 15 h : c'est Workspace#61, une mesure sur l'iPhone.
- La persona de l'année simulée n'a pas été rejouée sur cette branche.

### Retouches après les captures du 19/10 — T130 à T133

Branche `cuisine/a-la-pause-retouches`, sur `cuisine/a-la-pause`.

- [x] **T130 — Un id d'émission n'est pas une phrase.** Le cockpit écrivait
      « lentilles-vertes-cuites — plus proposé, à jeter ». La tâche de T103
      passe par `nomDuType` (une seule définition, `model/plancher.ts` ;
      `ceSoir.vue` la réexporte), comme le titre du geste du jour (« Sortir
      sauce bolognaise du congélo »), les sorties de la carte de « Poser »,
      celles d'« Aujourd'hui » et `Offre.deQuoi`. L'accent ne vient toujours
      pas : le catalogue n'a pas de libellé pour ce qu'un plat produit (T15).
- [x] **T131 — Un article hors saison ne s'achète pas.** En octobre, « Velouté
      d'ortie » sortait deuxième, « il manque : pointes d'orties » compté comme
      un seul achat. `CarteDuSoir.horsSaison` (les manquants que
      `saisons.deSaison` dit hors saison ce mois-ci) : la carte sort de la main
      tous les jours, jour de courses compris, et `ordre` la range sous TOUT ce
      qui se fait, avant même le rang « presse ». La ligne le dit (« il manque :
      orties (ou fanes, épinards…), hors saison »). `nomCourt` raccourcit au-delà
      de 40 caractères les noms à alternatives « (ou … ou …) » et coupe les
      gloses après un tiret. Les alternatives ne sont pas structurées au
      corpus : des épinards de saison ne rachètent pas le velouté.
- [x] **T132 — La liste ne contredit plus la carte.** Choix : un INSTANTANÉ au
      geste, pas un élargissement de `Jeu.gardeManger`. « Je lance ça » (écran
      et cockpit) écrit sur le créneau `DecisionCreneau.ici` — ce que la carte
      tenait pour là (`ici.ceQueLaCarteDitIci`, complément exact de
      `ceQuiManque`, assaisonnements compris, bases exclues). `calculer` et la
      fiche (`provenanceIngredient`, « déjà là ») le réunissent à
      l'intersection pour CE plat sur CE créneau (`dejaLaPour`). Pourquoi c'est
      sûr pour #32 : l'intersection n'est pas touchée et garde sa propriété ;
      l'instantané est figé au tap, donc rentrer un achat ensuite ne retire
      aucune ligne sous le doigt. Champ optionnel non indexé, sans migration ;
      reposer un plat d'ailleurs l'efface, régler les parts et le report le
      gardent. Reste vrai : un plat posé depuis le fil ou « Poser » lit toujours
      la seule intersection. Et un instantané peut vieillir (la crème utilisée
      ailleurs entre-temps) : il dit ce que la carte a promis, pas le stock.
- [x] **T133 — Trois heures ne décongèlent pas un bloc.** Aucune donnée par
      plat ne dit le réchauffage (`rules.yaml` porte une chaîne de repli du
      FOYER — micro-ondes ½ h, sinon une nuit —, non exportée). Règle par
      défaut, dite le 19/10 : `pause.directAuFeu` — un type produit par une
      soupe ou un mijoté (`format`), ou nommé sauce, bouillon, velouté,
      bolognaise, légumineuses ou céréale cuites, va du congélo au feu ; le
      reste demande la veille. Ces lots-là sont retirés du dépôt du comptoir
      pour ce soir et sortent en `PropositionDuSoir.aSortir` (le plat qui les
      prend avec le moins d'achats) : une ligne « À sortir ce soir pour
      demain » sur « Ce soir », et le geste du jour du cockpit quand aucun plat
      posé demain n'en appelle un (`typeDuGeste`, même drapeau `cleGeste`). Le
      « Fait » de la veille ferme la boucle : `useSortisLaVeille` rend le lot
      cuisinable le lendemain. À confirmer à l'usage : le poulet cuit et les
      galettes congelées comptés « la veille ».
- [x] **T134 — Le fond se recharge.** Année simulée n° 3 : 75 hachis de
      lentilles, « Rien à acheter » toute l'année, liste à 0–1 ligne. Deux
      causes au rejeu : le mode non chiffré de `retirer` n'ôtait jamais une
      unité (le fond rentré par la liste est en `unité`, sans poids) — un
      paquet `sec` s'ouvre, le paquet `entame` se finit, une conserve ou du
      frais part d'un coup ; et un ingrédient épuisé gardait sa clé vide dans
      `parIngredient`, donc restait « ici » par l'intersection de #32 (qui
      teste `has`) — il en sort désormais, ce qui ne peut qu'ajouter des lignes.
      Le plancher (strictement sous le niveau) fait alors la ligne, dite
      « pour le fond » (`LignePlancher.fond`). Troisième cause, vue au premier
      passage de 40 jours : l'état d'une ligne `id|unité` ne changeait jamais
      de clé, donc les carottes rentrées samedi restaient « déjà rentré » à
      chaque liste — il ne survit plus à son jour (`vueDesCourses(…, depuis)`,
      `majEtat`). Et « Je lance ça » (cockpit, « Ce
      soir ») pose par `poserCeSoir`, qui relit ce soir à l'horloge du doigt
      au lieu de l'index de la fenêtre en cache. Harnais : les lignes du fond
      entrent au grand livre en unités de recette, la persona ne lance pas un
      plat dont un ingrédient est à zéro un jour sans courses (« manque
      réel »). À mesurer sur l'année entière.

- [x] **T135 — Le fond se consomme à la quantité, et la rotation se
      souvient.** Année simulée n° 4. (a) Le paquet non chiffré de T134 se
      finissait en deux plats : 12 kg de lentilles corail, 11 kg de riz en fin
      d'année — et une boîte d'œufs, un sachet de fromage râpé ne finissaient
      jamais (42 « rien à acheter » sur un frigo vide). Une ligne rentrée sans
      poids prend la taille de `fond.yaml:unite` (`contenuDUnite`), et
      `retirer` soustrait la recette à l'échelle des parts ; œufs et pots à la
      pièce, arrondis au-dessus. Taille inconnue : l'heuristique de T134.
      `fromage-rape` : « sachet de 200 g » (à reporter au brouillon). (b) 20
      dîners distincts sur 126, velouté et soupe de pois chiches 41 fois
      chacun : le départage ne connaissait que trois jours. `scoreRotation`
      (entrée `mange`) ajoute `POIDS.repetition` −2 par fois en 14 jours,
      `memeFormat` −1,5 par soir du même format sur les 2 derniers, `oublie`
      +1,5 au-delà de 30 jours si faisable — dans le départage seul.
- [x] **T136 — Œufs, yaourts, fromage râpé : le faux manque venait du
      harnais.** Année simulée n° 5 : 275 « manques réels » sur ces trois
      laitages, fiche « rien à acheter ». Le modèle les décompte bien (T135) :
      `fondReappro.test.ts` le prouve de la liste à la carte (une boîte de 6,
      deux quiches à 3 œufs → ligne « pour le fond » et « il manque » ; idem
      sachet de 200 g et pack de 4). C'est `pourrirLeFrais` du grand livre
      (`sim/annee.mjs`) qui les jetait au bout de 7 jours, sans geste à
      rejouer ; il lit désormais `garde` (28 j œufs, 21 j laitier). Et
      `retirer` : un frais constaté à l'unité (`unites: 1`, sans poids)
      s'entame au lieu de partir sous le premier plat — le sac de pommes de
      terre du relevé disparaissait sous une omelette, ce qui cassait
      `stock-descend.spec.ts:46` depuis T134.
- [x] **T137 — Le fond à garde courte se finit par son âge.** Année simulée :
      une boîte d'œufs rentrée le 17/10, servie une fois, jetée à 28 jours par
      le foyer, restait « ici » au rejeu — œufs deux fois sur la liste en un
      an, 256 « rien à acheter » faux (œufs, râpé, yaourt). `rejouer` sort de
      `parIngredient` tout article dont la famille de garde `fond: true` tient
      8 semaines au plus (`SEMAINES_FENETRE_COURTE`) et qui a été rentré il y a
      plus que sa fenêtre ; il passe dans `rejeu.finis` (id → jours). Le sec,
      les conserves, le surgelé ne bougent pas. L'horloge repart à une
      observation postérieure à l'achat (« Des œufs ? oui ») : pas de nouvelle
      UI. Le stock dit « acheté il y a N j — sans doute fini », jamais « à
      jeter » (fenêtres approximatives, sauf les œufs). #32 tenu : la liste ne
      fait que gagner. Et « jamais vu » sur une ligne de plancher achetée puis
      mangée devient « à vérifier, rentré le … » (`rejeu.rentres`).

- [x] **T138 — Le ticket photographié, lu sur le téléphone.** Remplace
      l'hypothèse serveur de T71 : OCR `tesseract.js` (français `best_int`,
      0,7 Mo) dans un worker, importé au seul scan, ses fichiers servis depuis
      `/ocr/` (`src/pwa/ocr.ts`) — aucun CDN, aucune clé. Hors précache
      (~12 Mo, trois cœurs selon SIMD) ; `sw.js` les garde au premier scan
      dans `intendance-ocr-<empreinte>`, qui survit aux versions. Courses →
      « Scanner un ticket » → barre de progression → revue : une rangée par
      ligne, trois propositions (`suggerer`), « autre… », « pas pour la
      cuisine », quantité et ignorer ; « Tout rentrer » passe par
      `journaliserEntree` daté du jour d'ACHAT (saisi aujourd'hui), coche la
      liste, garde `prixTTC` sur la ligne d'entrée. Table apprise Dexie v3
      `libelles` : (enseigne, vendeur, libellé) → id ou `null` ; la fois
      suivante, « reconnu ». `lireTicket` (pur) : code TVA Carrefour retiré,
      tares et remises attachées, fidélité ignorée, vendeurs Grand Frais lus,
      talon Despi avec PLU, repli générique ; somme des nets contre le total
      imprimé, dite en clair. Sans date lue : « photo incomplète », date à la
      main, la queue du code-barres seulement SUGGÉRÉE. Ligne de comptoir
      (`RAYON …`) ignorée d'office : il faut le talon. La photo n'est jamais
      gardée. Corpus : 4 tickets sur 4, lignes et totaux exacts, idem en
      variante OCR abîmée.
- [x] **T139 — Corriger une ligne du stock, sur place.** Signalé au
      téléphone : « je mets à jour le stock mais je ne peux ni retirer ni
      corriger ». Chaque ligne du garde-manger — cartes « À manger en premier »
      et lignes de zone — porte « Corriger » (− / + en paquets entiers,
      prérempli du rejeu, « C'est ça ») et « Je n'en ai plus » en un tap.
      `corrigerLigne` écrit une observation `portee: "ingredient"` à UN
      constat : les autres denrées de la zone ne bougent pas. Sa `zone`, quand
      elle est donnée, restreint le constat aux lots rangés là (`rejouer`) —
      seulement pour un ingrédient relevé dans plusieurs zones (concentré) ;
      sinon l'ingrédient entier, pour atteindre aussi les courses rentrées
      sans rangement. Le relevé de zone gagne « Ajouter une denrée… » (recherche
      dans les ids du catalogue, jamais en texte libre). L'intersection de #32
      reste : `rejeu.ajoutes` (id → zone) ne porte que ce qu'une observation a
      constaté DANS une zone sans que le relevé le connaisse, et
      `hydraterGardeManger` l'ajoute à `jeu.gardeManger` — une course rentrée
      n'y entre toujours pas. « Pressé » ne se dit plus des denrées qui se
      gardent : `aSauver` ne garde que la barrière rompue (entamé) et le frais
      dont la famille de `conservation.yaml` tient moins de deux semaines ;
      pomme de terre, oignon, échalote, ail (6 semaines) et les pignons (seule
      leur zone les abîmait) sortent — le mauvais rangement est « À déplacer ».
      Les quantités de zone se disent en paquets (`enPaquets` : « 4 boîtes »,
      « 1 paquet · 3 entamés », mot pris dans `fond.yaml:unite` puis le relevé),
      des grammes seulement pour le vrac. Reste ouvert : une course sans
      rangement d'un ingrédient relevé dans deux zones se lit sous la première,
      mais une correction de cette ligne-là ne l'atteint pas.

- [x] **T140 — La boîte entière.** Dit le 20/10 : « je préfère utiliser la
      boîte entière plutôt que les trois quarts et gérer un petit reste ».
      Une famille de garde `entame_se_finit: true` (conserve, emballé) dont
      `fond.yaml:unite` dit le poids (maïs 285 g, thon 140 g, maquereaux
      169 g, tomates 400 g — à reporter au brouillon ; la brique de coco
      attend son volume) : dès que la recette prend au moins le tiers de la
      dernière boîte (`PART_POUR_BOITE_ENTIERE`, `paquet.ts`), le plat la vide.
      200 g sur 285 → une boîte, aucun reste ouvert ; 400 g → deux ; 50 g →
      usage partiel, la boîte reste entamée. Au rejeu (`rejouer` arrondit la
      demande ; `retirer` sert enfin plusieurs unités d'un même lot), à la
      liste (plat par plat : deux plats à 200 g achètent « 2 boîtes
      (570 g) », rentrées comme deux boîtes de 285 g), donc au fond ; sur la
      fiche et à l'étape : « 1 boîte entière (285 g, la recette en demande
      200 g) » — la prose et les `uses:` du livre ne bougent pas. Le sec se
      garde ouvert et reste à la quantité ; le râpé entamé se congèle, les
      yaourts se comptent au pot : hors règle.

- [x] **T141 — L'écran Stock est un plan de la cuisine.** D'après la
      maquette validée le 20/10 (« c'est bien ma cuisine ») : deux murs vus
      depuis la porte, les étagères en bois à gauche en perspective, le mur de
      l'évier au fond. Le dessin est une DONNÉE : chaque zone de
      `garde-manger.yaml` porte son `plan:` (mur, x/y/w/h en px à l'échelle 1,
      nom court, teinte), et un bloc `plan:` ajoute les murs, le frigo et le
      congélateur (touchables, contenu tiré du dépôt par leur `espace`) et le
      décor (placards du haut, plaques, four, lave-vaisselle, vins, laits).
      `verifier.py` refuse une zone sans place, un débord, un chevauchement et
      une cible sous 44 px — gauche + fond = 324 px, la largeur utile à 360.
      Chaque meuble est un `<button>` (nom, produits et signaux en
      `aria-label`) avec ses pastilles : ! à manger vite (« pressé », lot
      urgent), ◐ entamés, ↔ à déplacer — comptés par produit sur ce qui RESTE
      (`vueDuPlan`, `aDeplacer`) ; trois puces filtrent en éteignant, sans
      cacher. Le meuble touché ouvre SON panneau, et lui seul : la zone avec ses
      lignes T139 (« Corriger », « Je n'en ai plus », paquets), « Relever » et
      « Ajouter une denrée… », l'encart vert du conseil (alertes « À déplacer »
      de la zone, puis le geste de sa famille de garde — `conseilDe`) ; le
      frigo et le congélateur montrent leurs lots, la jauge de fiabilité et
      « tout est perdu ». L'écran s'ouvre sur le frigo. Restent dessous « À
      manger en premier », « À déplacer », la phrase du garde-manger, les deux
      planchers et « La cuisine est un lieu fini » ; les notes longues passent
      derrière « Pourquoi ? ». Un export sans plan retombe sur la liste des
      zones.

## Les trois autres repas — T142

Décision du foyer, 2026-10-21 : l'app ne planifiait que le dîner. Les trois
autres repas, dans l'esprit de Marie Chioca et le moins d'industriel possible —
sans semaine planifiée. Branche `cuisine/trois-repas`, sur `cuisine/stock-plan`.

- [x] **T142 — Le midi pris au dîner, les routines comptées, la fournée
      proposée.** `model/repas.ts`.
      **Le midi.** `midiDeDemain` : un déjeuner du foyer fait 3 parts
      (`partsDuMidi` : adultes à leur part, enfants à une demi au moins), rangées
      dans les boîtes IKEA LIBRES qui vont au frigo (`contenantsLibres`, les sacs
      ne comptent pas). Tout ou rien : la carte du soir dit « + le déjeuner de
      demain, 3 boîtes », ou « Boîtes pleines : ce soir seulement », ou se tait
      (plat qui finit un reste, ne passe pas la nuit, ou casserole trop petite —
      `vaisselle.facteurMax`, les pâtes bolognaise). « Je lance ça » (écran et
      cockpit) écrit en une transaction le dîner à `parts + midi`
      (`DecisionCreneau.midi`) et demain midi en « Reste réchauffé »
      (`DecisionCreneau.de`) — jamais par-dessus un midi posé à la main ;
      relancer n'empile pas. La table mange `parts − midi` : la sortie et le
      journal rangent le reste (`platDuSoir` ajoute un reste `midi: true` aux
      plats qui n'en déclarent pas ; ceux qui en déclarent un le voient grossir
      par `restesApresTable`). Le cockpit dit « Demain midi : le reste de … ».
      Le geste du jour lit où est le lot (`location`), plus où il ira : il
      réclamait de « sortir du congélo » le reste de ce soir.
      **Les routines.** Goûter tous les jours (`creneaux.yaml`). Bloc
      `routines:` : depuis le 21/10, une ration par jour (recettes du foyer
      `petit-dejeuner-des-enfants`, `gouter-des-enfants` : flocons, lait de
      croissance, banane, beurre, yaourts, pomme) se REJOUE comme une cuisson
      (`journal.evenementsDesRoutines`, en fin de journée, sans compter de
      doute) ; le dépôt (pain maison, fournée, compote) est décompté une fois
      par jour au démarrage (`db/routines.ts`, `prisesDesRoutines`, le plus
      ancien d'abord). Cockpit : une ligne calme par repas, hors tâches
      (« Goûter : banana bread (congélo, 3 restants), yaourt, fruit » ; midi :
      le reste d'hier, sinon le déjeuner de Chioca du moins d'achats, hors
      saison exclu).
      **La fournée.** `fourneeAProposer` : sous 3 goûters au congélo ou des
      fruits mûrs (moitié de la vie de leur famille), une recette — les fruits
      mûrs d'abord, puis zéro/un/plusieurs achats, Chioca à achats égaux. Dite
      à « Ce soir » et au cockpit ; ses portions partent en SACHETS
      (`rangerDans(…, sachets)`). Quatre recettes du foyer : banana bread à
      l'avoine, cookies à l'avoine, crêpes semi-complètes, compote
      pommes-poires (aucun ajout aux recettes des livres).
      **Le fond.** `jusqua` (le minimum déclenche, `jusqua` chiffre la ligne) et
      `hebdo` (frais de la semaine : lait de croissance, yaourts, pommes — dit
      sur la liste). Bases Chioca, dîner ×2, gnocchis sortis (et leur dîner :
      neuf dîners promis), fromage en bloc de 400 g. Familles `brique-uht`,
      `fruit-frais`. « brique de 1 L » se lit en ml.
      **L'industriel.** Biscottes, cracottes, krisprolls, purée mousline :
      `industriel: true` au relevé — « industriel — à ne pas racheter » au
      Stock, aucun plancher proposé, sortis des `centraux`.
      **Retouche** : l'encart du sous-évier ne dit plus « À déplacer » qu'une
      fois.

Portes : typecheck, **1 128 tests** (26 nouveaux, `repas.test.ts`,
`db/ceSoir.test.ts`), build, **78 e2e** (2 nouveaux, `trois-repas.spec.ts`),
`catalogue:verifie` 0 erreur.

**Ce qui reste ouvert.** Les bandes du corpus plafonnent à `3-repas` : une
fournée de 12 tranches se dit « 3 goûters ». Le reste d'un dîner déclaré
`1-repas` (le dahl) reste sous-estimé par la donnée du corpus. Changer le plat
du soir après coup laisse demain midi sur l'ancien reste. Le rejeu d'une
brique entamée (lot `court`) mesure mal le jour même. Les rations sont
posées à vue (40 g de flocons, 400 ml de lait le matin) : à corriger à l'usage.

## Le relevé dicté du 21/10 — T143

- [x] **T143 — Le relevé du 21/10 remplace celui du 26/08, et il se voit sur
      le téléphone.** `garde-manger.yaml` daté du 2026-10-21 pour les zones
      relevées (dessus et deux niveaux de l'étagère en bois, les deux
      demi-lunes, le placard haut) ; le sous-évier et le tiroir à épices
      gardent le 26/08 (`releve:` par zone, exporté sur chaque zone). L'étagère
      a TROIS niveaux : `etagere-ouverte` devient le 1er (confitures, miel,
      fruits au sirop) et `etagere-basse` naît (conserves), plan redessiné à
      44 px. Les oignons passent en demi-lune basse, l'ail en demi-lune haute,
      l'échalote est jetée — le sous-évier ne garde que les pommes de terre, et
      l'alerte « voisiner » s'éteint. Dix ids au vocabulaire (ratatouille en
      boîte, trois confitures, pâte à tartiner, sirop d'érable, polenta,
      couscous, udon, graines de tournesol). Industriels tagués : cracottes,
      biscottes, Nesquik, pâte à tartiner, bolognaise Barilla, cocktail de
      fruits — « à ne pas racheter » au Stock, aucun plancher, et `calculer` ne
      les met jamais au panier (une recette les finit s'ils sont là).
      **LE REJEU NE LISAIT L'AMORCE QU'EN TÊTE**, puis le journal du téléphone
      par-dessus : un relevé de zone fait en septembre, ou les cuissons d'avant
      le 21/10, auraient effacé ou décompté le relevé dicté. Chaque zone est
      désormais RE-RELEVÉE à sa date au milieu du journal (en tête de journée,
      une correction du même jour passe après) : ce qui précède ne la touche
      plus, ce qui suit la corrige. Une course rentrée sans rangement
      (`LotPlacard.sansPlace`) n'est effacée que si le relevé compte cet
      ingrédient — les surgelés de samedi restent. Un rejeu daté d'avant le
      21/10 ne voit pas le relevé à venir. `releve.test.ts`.

Portes : typecheck, **1 136 tests** (8 nouveaux, une vingtaine recalés sur le
nouveau relevé), build, **78 e2e** (`stock-plan`, `stock-corriger` recalés),
`catalogue:verifie` 0 erreur.

**Ouvert.** Une cuisson faite le 21/10 AVANT la dictée serait décomptée une
seconde fois (le relevé passe en tête de journée). Les graines de courge et de
tournesol sont mêlées dans un seul sachet de 200 g, porté par la courge.

## Le mois simulé des trois repas — T144

- [x] **T144 — Ce que trente jours simulés ont trouvé à T142.** Harnais
      `sim/annee.mjs` (branche `sim/trois-repas`).
      **Les boîtes.** 19 cartes « Boîtes pleines », 14 avec les quatre boîtes
      libres : `contenantsLibres` re-rangeait les sachets de la fournée et du
      pain dans les boîtes IKEA (lavables d'abord), gardait les restes périmés,
      et le midi mangé à table n'était jamais retiré. `repas.lotsEnBoites`
      (CeSoir, Cuisiner) écarte les types des routines, les périmés et le midi
      passé ; le lot du midi porte `midiLe`/`midi` (`journaliserCuisson`), et
      l'ouverture le décompte (`midisPasses`, `db/routines.ts`). Le « reste
      réchauffé » prend ce lot, puis un lot du frigo — plus un sachet de
      banana bread.
      **Le midi.** `dejeunerDuStock` remplace `dejeunerDeChioca` : zéro article,
      puis un ; la saison ; Chioca départage. Au-delà d'un achat : « Midi : rien
      ne se fait avec le stock — un reste, ou des tartines ».
      **Le fruit.** `fond.yaml` : banane (7 pièces) et poires (4, en saison),
      `hebdo`. Un fruit ne porte pas de plancher : `fruitsDeLaSemaine` fait la
      ligne (« frais de la semaine · il en reste N »), hors saison elle se tait.
      **Le pain.** Recette du foyer `pain-maison-semi-complet` (T80–T110,
      levure de boulanger), deux sachets de trois matins au congélateur.
      `matinsDePain` sous `SEUIL_PAIN` (3) : la fournée est le pain — compté à
      part des goûters, le plus court d'abord.
      **La fournée tourne.** Zéro/un/plusieurs achats, puis ce que le congélo
      n'a pas, puis un fruit mûr, puis Chioca : la compote ne gagne plus quatre
      fois sur quatre. La compote se fait de pommes OU de poires ; aucune des
      deux, la ligne dit « il manque : pommes ou poires ».

Portes : typecheck, **1 153 tests** (17 nouveaux, `repas.test.ts`,
`db/boites.test.ts`), build, **78 e2e** (`courses`, `plancher-garde-manger`
recalés sur le fruit de la semaine), `catalogue:verifie` 0 erreur.

**Ouvert.** Le reste déclaré du dahl (`1-repas`) sous-estime toujours le midi
qu'il porte, donc ses boîtes. Les sachets du pain et de la fournée ne
décomptent plus les sacs de congélation du pool. « il en reste N » d'un fruit
lit le rejeu, que la routine décompte à vue.

## L'année simulée des quatre repas — T145

- [x] **T145 — Ce que l'année simulée (run8) a trouvé à T144.**
      **Les boîtes.** 196 cartes « Boîtes pleines » pour un seul jour de boîtes
      vraiment pleines. Une boîte IKEA de 0,8 L porte deux parts adultes, pas
      une : `portionsParBoite` (volume ÷ `PORTION_ADULTE_ML` = 400 ml) sert au
      midi (`boitesDuMidi`) comme au rangement (`rangerDans`, donc
      `contenantsLibres`). Le midi des quatre tient en deux boîtes, la
      bolognaise de l'amorce (700 g) en une. Le dahl agrandi : son lot du midi
      porte au moins les parts du midi (`journaliserCuisson`), plus « 1 repas ».
      **Le pain et la fournée.** Le pain sous `SEUIL_PAIN` gagne la fournée,
      sans condition. Seules les fournées cuisinables concourent : rien à
      acheter, ou un seul article pris au frais de la semaine (`hebdo`). Celle
      des derniers jours passe après (`recentes`, depuis `proposerCeSoir`).
      **Le goûter.** La pomme, comptable parce qu'achetée en sachet, attendait
      un plancher validé : un fruit `hebdo` qui a une saison est maintenant du
      frais de la semaine (`fruitsDeLaSemaine`), un sachet de 1,5 kg ; un
      plancher déjà validé ne fait pas de doublon (`Courses.avecLesFruits`).
      **Le fond.** Flocons 2 à 3 paquets de 500 g, beurre 2 à 3 plaquettes,
      yaourts 6 à 7 packs de 4 (≈ 25 pots la semaine).
      **Les unités.** `model/unites.ts` : le kilo en grammes, la pomme de terre
      à la pièce à 150 g, là où l'on additionne (`calcul.auPanier`,
      `journal.demandes`). La fiche garde l'unité de la recette.

Portes : typecheck, **1 161 tests**, build, **78 e2e** (`trois-repas` recalé :
deux boîtes, et trois restes posés pour les boîtes pleines),
`catalogue:verifie` 0 erreur.

**Ouvert.** Un reste du frigo entamé au midi sans être fini garde toutes ses
boîtes dans l'app. Le poids d'une pièce n'est connu que de la pomme de terre.

## L'année simulée n° 9 — T146

- [x] **T146 — Ce que l'année simulée (run 9) a trouvé à T145.**
      **L'onglet resté ouvert.** La PWA rallumée le matin reprenait l'écran de
      la veille : le cockpit montrait hier, et sa ligne « Fournée » ouvrait le
      goûter d'hier (« Ce créneau n'est plus là » — cinq fournées et deux midis
      perdus). `nav/reveil.ts` redessine l'app à chaque retour sur l'onglet
      (`visibilitychange`, `focus`, `pageshow`). Les routines (le pain du matin,
      le goûter) ne passaient qu'au démarrage : le pain du 17/10 restait
      « 6 matins » le 2/11, et le pain n'était plus jamais proposé (316 matins
      sans pain). `routinesDuJour` roule avec le report, une fois par jour, et
      une seconde fois après le déjeuner.
      **Le midi sans geste.** Le plus ancien reste de plat du frigo perd les
      parts du midi chaque jour dont le déjeuner est passé, sans cuisson ni midi
      prévu (`midisDuFrigo`) — au prorata, donc ses boîtes aussi. La ligne
      « Midi » nomme ce lot-là (`resteDuFrigoAuMidi`). Un midi « reste de la
      veille » passé se ferme au lieu de se reporter : reporté, il perdait son
      plat (« Midi : Reste réchauffé ») et bloquait le midi du « Je lance ça »
      suivant.
      **La fournée.** Un fruit passe dans ses deux derniers jours de garde, sans
      rachat (plus à mi-vie : les poires de la semaine étaient « mûres » la
      moitié du temps). Sans besoin de goûters, un fruit mûr ne relance ni la
      fournée déjà au congélo ni celle de ces jours-ci. Celle de ces jours-ci
      passe après, avant même le compte d'achats ; un jour de courses, une
      fournée à un article (quel qu'il soit) se propose. La raison dit le
      congélo vide avant les fruits.
      **Le demi-paquet du relevé.** Sans poids, il servait un plat entier ;
      quand le fond pèse le paquet, il en garde la moitié, chiffrée.

Portes : typecheck, **1 171 tests**, build, **78 e2e**, `catalogue:verifie`
0 erreur. Le harnais (`sim/annee.mjs`) prend le relevé du catalogue comme un
fait du monde, lit « N repas » comme N parts, compte la pomme de terre en
grammes, et libère les boîtes au prorata.

**Ouvert.** Les lentilles cuites du congélo qu'une recette prend en entier
restent dans l'app ; la farine dérive d'un paquet en un mois.

## Sortie

**Moitié faite en T22** : `scripts/parite.mjs` et `reference/proto-semaine.js`
sont supprimés, l'étape est retirée du CI. Reste la moitié `flagship`, qui est de
l'infrastructure vivante et se démonte à part — d'autant que le README dit encore
que les deux tournent « tant que le prototype sert encore de référence », et que
l'intérieur du jardin n'est pas tranché.

Quand l'app porte les mêmes verdicts que le proto : supprimer, chez `flagship`,
`apps/proto-shell`, `k8s/proto-shell`, son listener, son rrset et son workflow —
et ici, `scripts/parite.mjs` avec `reference/proto-semaine.js`, qui n'existent
que pour prouver le port et n'ont plus rien à prouver une fois l'original
parti.

## Posé n'est pas cuisiné — T147

- [x] **T147 — Le cockpit annonçait les restes de plats seulement posés.**
      Capture du 22/10, 16 h 23 : trois plats posés par « Proposer »
      (croque-monsieur ce soir, une soupe d'orge, une tarte au potimarron), et
      la ligne « Ce soir » disait « le reste de soupe orge est à finir d'ici
      3 jours · le reste de tarte potimarron est à finir d'ici 4 jours ».
      Rien n'avait été cuit. `proposerCeSoir` lisait `calculer(jeu, choix).depot`,
      où la semaine PROJETTE ses sorties : un plat posé y naît comme s'il était
      fait. « Ce qui attend », la marque « presse » et le « mange le reste de »
      des cartes lisent désormais un dépôt bâti sur `jeu.stock` seul — ce qui a
      été cuisiné au journal ou relevé à la main. L'inventaire (`vueDeLInventaire`,
      `lots`) ne montre plus que `depot.initiales` : « cuisiné cette semaine
      (…) » se disait d'un plat posé. La projection reste au plan (la semaine,
      les courses, le chaînage), jamais au présent. Les boîtes libres et le midi
      (`lotsEnBoites`, `midiDeDemain`) lisaient déjà la base. Tenu par
      `pause.test.ts` (trois posés, aucun cuit → aucun lot qui attend) et
      `e2e/pose-pas-cuit.spec.ts` (le fil, puis le cockpit).

## L'année simulée n° 10 — T148 à T154

- [x] **T148 — « Boîtes pleines » devant des boîtes vides.** L'année simulée
      n° 10 : 159 cartes « Boîtes pleines », dont 119 avec deux boîtes libres
      ou plus dans la vraie cuisine. Le 21/10, l'app voyait cinq boîtes
      occupées sur quatre : la sauce bolognaise du relevé (née le 20/07, au
      congélo) en tenait une, le houmous de la veille trois, le gratin une.
      `contenantsLibres` re-range chaque lot par la règle de la sortie, et
      cette règle (T99) mettait les boîtes qui se lavent devant les sacs
      PARTOUT, congélateur compris : tout ce qui dormait au congélo — la sauce
      du relevé, les lentilles cuites de la souche, une soupe de trop — prenait
      une des quatre boîtes du midi pour des semaines, même quand la sortie
      l'avait mis en sac faute de boîte libre ce soir-là (le lot ne dit pas où
      il dort ; dès que le frigo se vidait, le re-rangement le remettait en
      boîte). Au congélateur, les sacs passent maintenant devant (`rangerDans`,
      comme la fournée de T142) ; les boîtes ne reprennent la main que quand
      les sacs manquent. Le pot-au-feu se range enfin : le bouillon du congélo
      en sacs, les quatre boîtes au frigo. Tenu par `repas.test.ts` (la
      bolognaise du 20/07 et les lentilles cuites au congélo, un gratin au
      frigo → trois boîtes libres, le midi se prend) et `sortie.vue.test.ts`.
- [x] **T149 — Les goûters sans pomme.** 143 goûters sur l'année n° 10. Trois
      causes, dans l'app. **La pomme à la pièce** : le goûter en retire une
      (`gouter-des-enfants`) d'un sachet chiffré en grammes ; faute de poids
      de la pièce, `retirer` passait au mode non chiffré — le sachet de 1,5 kg
      s'entamait au premier goûter et disparaissait au second, et l'app
      croyait la semaine finie le lundi soir. `POIDS_PIECE` pèse la pomme et
      la poire (150 g). **La compote d'abord** : `ici` ne dit que la présence,
      et la compote (1 kg) se proposait dès qu'il restait une pomme.
      `fruitsAuDelaDuGouter` réserve les goûters d'ici les prochaines courses
      (`goutersAvantCourses` : le samedi, quatre) ; seul ce qui dépasse
      nourrit une fournée (`fourneeAProposer`, `auDelaDuGouter`). **Le
      sachet entamé valait un sachet** : `fruitsDeLaSemaine` compte l'entame à
      sa fraction (`unitesReelles`) et rachète par `aRacheter`. Le fond : la
      pomme au kilo, 2 à 3 kg (les enfants en mangent 1,7 kg la semaine,
      compote comprise) ; la poire, 500 g pesés. Tenu par `repas.test.ts`.
- [x] **T150 — Le beurre manquait 36 matins, minimum 2 plaquettes.** Ni les
      gâteaux ni l'unité : les fournées retirent bien leur beurre en grammes,
      et la plaquette est pesée (`fond.yaml`). Deux causes. **Le rachat trop
      tard** : `sousLeurPlancher` lisait `unites`, où un lot ouvert compte
      pour une unité entière ; « sous 2 plaquettes » voulait dire « moins
      d'une au frigo » — 230 g pour une semaine qui en mange 240 (tartines et
      fournées), et la liste ne se lit qu'aux jours de courses. L'entame compte
      maintenant à sa fraction (`unitesReelles`) ; le rachat repasse le
      plancher sans dépasser `jusqua` d'une unité entière (`aRacheter`), et la
      liste dit « 1,9 sur 2 ». Vaut pour tout le fond : un sachet de lentilles
      entamé n'est plus un sachet. **La garde** : T142 avait mis le beurre dans
      la famille « laitier » (trois semaines) ; la plaquette entamée était
      jetée au 22e jour avec les deux autres, et l'app la croyait « sans doute
      finie » le même jour. Une famille `beurre` à huit semaines
      (`conservation.yaml`). Tenu par `fondReappro.test.ts`.
- [x] **T151 — Le gaspillage, tracé.** 25 kg sur l'année n° 10 (16,7 avant
      T144–T146). Le harnais ne comptait que le total ; il le compte
      maintenant par denrée (`etat.gaspi`). Sur 60 jours, avant ce lot : 1,4 kg
      — le beurre (840 g, la plaquette jetée au 22e jour : T150), un bœuf
      haché (500 g), le fromage. Après T148–T154 : 0,9 kg — le même bœuf, et
      le bloc de fromage (387 g). **Le fromage** est de ce lot : depuis T150,
      « 1 morceau » au minimum veut dire un bloc d'avance, et la famille
      « laitier » (trois semaines) jetait celui qu'on finissait en cinq (75 g
      la semaine). Une famille `fromage-bloc` à six semaines
      (`conservation.yaml`). **Le bœuf haché n'est pas de l'app** : les
      lasagnes du 21/10 finissent la bolognaise du congélo (relevée le 20/07)
      et demandent du bœuf pour compléter la sauce ; le monde du harnais n'a
      pas cette bolognaise et ne cuisine pas la sauce en chaîne — le bœuf
      acheté pourrit. **L'été** (40 jours à partir du 17/07) : 8,3 kg, dont
      6 kg de tomates et courgettes données par le voisin (un événement du
      harnais), 1,85 kg de pommes et le fromage laissés au frigo pendant les
      trois semaines d'août — l'app n'a aucun geste pour dire « on part ».
      **Ouvert.** Les restes d'une part pourrissent au frigo : quand le dîner
      s'agrandit pour demain midi, le midi prend ce lot-là, et la part que le
      dîner laisse aussi (« Frigo · 1 repas ») n'a plus de preneur — huit en
      60 jours (une avant, quand les boîtes pleines empêchaient le midi
      prévu). Le harnais ne les pèse pas. Piste : agrandir le dîner des parts
      du midi MOINS ce que le frigo tient déjà pour demain. Et dire une
      absence.
- [x] **T152 — La farine dérivait d'un sac par mois.** Ni le sac de 2 kg
      (`contenuDUnite` le pèse bien, 2 000 g) ni les quantités des fournées :
      le rejeu retirait `parts / portions` du placard, quand la fiche, la
      sortie et les restes cuisinent au facteur de `calculer()` — un plat qui
      se garde se fait en lot entier, même pour 2,5 parts. Le pain maison
      (pour six) ne retirait que 208 g de farine sur 500, les cookies la
      moitié de leur beurre, un dîner pour quatre 62 % de ses lentilles : le
      placard de l'app restait plein quand la cuisine se vidait. `rejouer`
      retire maintenant au `facteur` de la fiche (T108 l'avait fait pour les
      restes, pas pour le placard). Le harnais faisait la même erreur
      (`consommer`, `max(0,5, parts/portions)`) et elle y est corrigée à part.
      Tenu par `fondReappro.test.ts` (un pain pour 2,5 parts prend ses 500 g ;
      le hachis, 250 g).
- [x] **T153 — Les lentilles cuites restaient au congélateur.** T146 l'avait
      laissé ouvert. La projection (`Depot.prelever`) puise dans plusieurs
      lots ; la base (`journaliserCuisson`, effet 2) n'en retirait qu'un, le
      premier de la table, au facteur `parts / portions`. Des burgers (400 g)
      devant 150 g au frigo et 300 g au congélo ôtaient le lot du frigo, ou
      250 g d'un lot de 450 ; le reste — « 3 repas » sur la bande, quelle que
      soit sa quantité — dormait au congélateur de l'app des mois après avoir
      été mangé, et tenait ses boîtes (T148). L'effet 2 prend maintenant au
      facteur de la fiche (T152), le frigo avant le congélo et le plus ancien
      d'abord, sur autant de lots qu'il faut ; ce qui resterait d'un lot, s'il
      est plus petit que ce que la recette en prend, part avec le plat ; un
      lot vraiment entamé garde sa part de bande. Les lentilles mises de côté
      ont preneurs (`accepts` : les burgers, 400 g ; la salade améliorée,
      300 g ; le pâté, 150 g). Tenu par `db/journal.test.ts`.
- [x] **T154 — Le fond aligné sur ce que l'année mange.** `fond.yaml`, daté
      du 2026-10-23, sur la mesure de l'année n° 10 (deux semaines de quatre
      repas), et pas au-delà : tomates pelées 3 à 5 boîtes ; pois chiches 1 à
      1,5 kg ; lentilles vertes 500 g à 1 kg ; lentilles corail et pois cassés,
      un sachet ; farine semi-complète 2 à 3 kg, au sac de 1 kg ; pâtes 1 à 2
      paquets ; riz 1 kg ; épinards et poêlée surgelés, 1 à 2 sachets ; thon 2
      à 3 boîtes ; pommes de terre et carottes 1 à 2,5 kg, au demi-kilo ; lait
      4 à 6 L ; yaourts 24 à 36 pots. Inchangés : flocons, beurre, fromage,
      sucre (un paquet fait l'année), bananes. DEPUIS T150, UN MINIMUM EST UNE
      VRAIE QUANTITÉ (l'entame compte à sa fraction) : les minimums de T142,
      posés quand un paquet ouvert valait un paquet plein, baissent d'autant.
      Les neuf dîners sans courses se font toujours du fond seul, en quantité
      aussi (vérifié à la main : la bolognaise de lentilles prend 800 g de
      tomates, la salade tiède deux boîtes de thon — d'où le minimum à deux).
      `catalogue:verifie` 0 erreur.

Portes : typecheck, **1 180 tests**, build, **79 e2e**, `catalogue:verifie`
0 erreur. Le harnais, sur 60 jours (même harnais, corrigé à part : le
facteur de la fiche, le gaspillage par denrée, le stock de l'app dans la
note « boîtes ») — avant / après : « Boîtes pleines » 28 / 5, dont avec deux
boîtes libres ou plus au réel 25 / 0 ; goûters sans pomme 23 / 3 ; matins
sans beurre 6 / 1 ; gaspillage 1,4 / 0,9 kg ; midis sur le reste prévu
13 / 37, sandwichs 7 / 2.

## L'année simulée n° 11 — T155 à T157

- [x] **T155 — Les restes d'une part pourrissaient (46 jetés, 8 l'année
      n° 10).** T151 l'avait laissé ouvert : depuis T148 le midi se prévoit
      presque chaque soir, le dîner s'agrandissait des trois parts du midi, le
      midi prenait ce lot-là, et la part laissée par le dîner de la veille
      n'avait plus de preneur. `midiDeDemain` reçoit ce que le frigo tiendra
      encore demain midi (`partsAuFrigoDemain` : restes de plat, hors
      routines, hors midi prévu, pas périmés demain) et n'agrandit le dîner
      que du reste — rien si le frigo suffit ; la carte dit « avec le reste du
      frigo ». Le midi passé complète un midi prévu plus petit au frigo, sur
      plusieurs lots s'il le faut (`midisDuFrigo`, les midis prévus avec leurs
      parts). Le harnais lit la même phrase et complète le midi de la même
      façon (commit à part). Tenu par `repas.test.ts` ; `e2e/trois-repas`
      remplit ses trois boîtes de lentilles cuites (des bases) : trois parts
      de dahl feraient désormais le midi à elles seules.
- [x] **T156 — Des carottes à l'écran, aucune au bac (60 dîners).** T154 a
      mis la carotte au demi-kilo pesé (« 500 g en vrac ») ; les recettes la
      comptent à la pièce. Sans poids de la pièce, `retirer` passait au mode
      non chiffré : un demi-kilo servait deux plats, qu'ils prennent deux
      carottes ou quatre — les lentilles vertes mijotées en tête. Même piège
      que la pomme de T149 : `POIDS_PIECE` pèse la carotte, et l'oignon (filet
      de 1 kg compté à la pièce), à 150 g comme le harnais. Tenu par
      `fondReappro.test.ts`.
- [x] **T157 — Du lait de coco à l'écran, aucun au placard (14 dîners).**
      Le fond disait « brique » sans volume ; non chiffrée, une brique servait
      deux plats au rejeu quand le dahl (400 ml) la vide, et le curry dit
      « 40 cl », une unité que `enUniteDeCompte` ne convertissait pas. La
      brique a son volume (« brique de 40 cl », `contenuDUnite` lit cl et ml),
      le centilitre devient des millilitres. Le harnais avait l'erreur
      symétrique — son grand livre tenait le coco en cl et lisait les 400 ml
      du dahl comme 400 cl (84 L l'année) ; corrigé à part. Tenu par
      `fondReappro.test.ts`.

## Le placard du téléphone — T158

- [x] **T158 — Le fond de roulement restait une proposition (24/10).** Sur
      le téléphone du foyer, « Aucun plancher au garde-manger » : les minimums
      de `fond.yaml` n'existaient que comme `minimumDuFond` d'un posable, à
      valider denrée par denrée (« En garder 1 », puis « + » jusqu'au
      minimum). L'année simulée faisait ces soixante gestes ; personne
      d'autre. La section du placard propose maintenant le fond entier d'un
      doigt (« Prendre le fond de roulement »), chaque denrée à son minimum,
      dans une seule transaction (`poserPlanchersDenrees`) ; une fois des
      planchers posés, elle propose seulement ceux du fond qui manquent. Les
      niveaux se règlent ensuite ligne à ligne, comme avant. Tenu par
      `db.test.ts` et `plancher-garde-manger.spec.ts`.

- [x] **T159 — Le livre et la page en tête de fiche (24/10).** Le foyer veut
      vérifier des recettes dans le livre. Le crédit (« Marie Chioca — Je
      mange sain et bio, même au boulot !, Terre vivante, p. 63 ») fermait la
      fiche depuis T73, sous treize lignes d'ingrédients : il l'ouvre
      maintenant, juste sous les parts. Et les 39 fiches sans source ne disent
      plus « Recette du foyer », qui laissait croire à une recette de famille :
      elles ont été écrites pour l'app, et le disent (« Écrite pour l'app —
      dans aucun livre »).

- [x] **T161 — Le fond disait des pâtes que le placard ne tenait pas (29/10).**
      La commande drive du 27/10 et le placard photographié le lendemain
      disent 4 kg de pâtes Barilla au paquet de 1 kg, plus des crozets, et un
      riz basmati. `fond.yaml` disait « 1 à 2 paquets de 500 g demi-complètes »
      et un riz demi-complet : l'app aurait réclamé des pâtes au premier
      paquet ouvert et jamais vu le stock réel comme normal. Le foyer garde
      4 à 5 kg : `pates` passe à 3 paquets de 1 kg au moins, 5 au rachat ;
      `riz` reste un paquet de 1 kg, basmati. Le lait (Viva en commande, lait
      de croissance au fond) n'est pas touché : c'est une question posée au
      foyer, pas une lecture de ticket.

## La facture du drive — T160

- [x] **T160 — La facture Carrefour Drive rentre comme un ticket (28/10).**
      La livraison du 28/10 (43 articles, 171,88 €) arrive en PDF ; lue par
      `lireTicket`, elle donnait 30 lignes dont des pieds de page (« RCS :
      CAEN … »), perdait 13 libellés repliés sur deux rangées (l'EAN sur celle
      du milieu), comptait tout à 1 et datait de la commande. Un second bouton
      de l'écran Courses, « Rentrer une facture drive (PDF) », lit le texte
      sur le téléphone avec pdf.js (chargé au premier PDF, rangé sous
      `/ocr/pdf/` hors précache comme tesseract ; le bundle principal prend
      2 ko compressés), refait les colonnes (`ecrans/pdf.ts`), et
      `lireFactureDrive` en tire un `TicketLu` : un article par bloc de
      rangées, quantité LIVRÉE, remises du récapitulatif comprises (celle de
      l'eau Arancia n'est que là), date de LIVRAISON, total contre « Montant
      Net payé ». La revue et « Tout rentrer » sont ceux de T138 ; la table
      apprise retient l'EAN (`ean|…`) plutôt que le libellé, et les rayons
      DROGUERIE / PARFUMERIE HYGIENE proposent « pas pour la cuisine ». Le PDF
      n'est ni gardé ni versionné : le corpus porte sa sortie
      `pdftotext -layout`, identifiants remplacés, et sa transcription. Sur
      la facture : 35 lignes sur 35 (30 pour la cuisine), 43 articles, brut
      176,31 €, remises 4,43 €, net 171,88 € au centime — et le même résultat
      par pdf.js sur le vrai PDF. Tenu par `factureDrive.test.ts`,
      `pdf.test.ts` et `e2e/facture-drive.spec.ts`.

## Le marbré de la p. 163 — T162

- [x] **T162 — Le marbré « Savane » était au sommaire, pas dans l'app (01/11).**
      La p. 163 de *La cuisine bio du quotidien* (Marbré du goûter façon
      « Savane ») figurait dans la source sans `catalogue_id` : la photo
      d'origine était illisible, la recette n'avait jamais été encodée, et le
      foyer ne la trouvait pas. Rephotographiée, elle entre sous
      `marbre-gouter-savane` (goûter ou dessert, 8 parts, lot entier). Deux
      choses du livre sont dites plutôt que perdues : la cuisson annoncée
      30 min en tête mais « environ 35 » dans les étapes (on encode 35, la
      pique décide), et l'interdit du frigo (l'huile de coco durcit) —
      `frigo_days: 0`, congélation en parts. Le chocolat en poudre est
      `chocolat-poudre`, déjà au placard, pas `cacao`. Source : 61 sur 100.

## L'app dit ce qu'il faut faire, pas comment elle pense — T163

- [x] **T163 — Une passe sur tout ce que l'écran explique de l'interne (06/11).**
      Le retour : « je n'ai pas trouvé comment mettre à jour mes stocks — tu
      me dis d'acheter 2 plaquettes de beurre, je les ai achetées, je ne peux
      pas les rentrer », et « beaucoup d'endroits où on explique de l'interne,
      ou des informations contradictoires ».
      **Le geste qui manquait** : « + Ajouter » (Stock) et « + J'ai acheté »
      (Courses) ouvrent un panneau — chercher, compter, ajouter, annuler. Une
      `entree` au journal, au poids dernier vu ; les lignes de la liste pour cet
      ingrédient passent « rangé » (`ajouterAuStock`). « À acheter » sur la
      fiche se touche et ouvre le même panneau.
      **Courses sans mode** : l'interrupteur Au magasin / À la maison obligeait
      à savoir qu'au magasin un toucher ne change pas le stock. Toucher = dans
      le sac ; « Ranger au stock » en bas. Ticket et PDF sous « Importer ».
      **Ce qui était acheté et invisible** : le relevé ne décrit que les
      placards, donc un beurre rentré vivait dans le rejeu (en `placard-haut`)
      sans aucune ligne à l'écran. `horsDuReleve` le range derrière la porte
      que son rayon désigne — frigo, congélo, fruits et légumes, placard.
      **Contradictions corrigées** : « 0 lot · 1 à jeter » au-dessus d'une ligne
      visible ; « 2 plaquettes entamés » pour une neuve et une ouverte (double
      compte dans `enPaquets`) ; « Outil : four chaleur tournante » sous une
      étape en chaleur statique ; « il en reste 0 · jamais vu » ; deux cartes
      « Congélo · 350 g » identiques.
      **Retiré de l'écran** : les « Pourquoi ? », statistiques de relevé,
      compté / estimé, jauges, « plancher » (→ minimum, « à toujours avoir »),
      « le fil pose… », « la barre du bas appartient à la coquille ». Les
      réglages du stock sont repliés en bas. Boutons en Figtree gras ; le geste
      d'une étape aussi.
      **Laissé tel quel, à trancher** : le rejeu retire la ration du
      petit-déjeuner le jour même de l'achat — deux plaquettes rentrées le
      matin se lisent « 1 plaquette · 1 entamée ». Les ids sans accents
      (`farine-epeautre`) ne reprennent le mot des recettes que s'il
      correspond exactement.

## Le reste fantôme — T164

- [x] **T164 — « Reste réchauffé » devant un frigo vide (06/11).** « Pourquoi
      tu parles de reste à réchauffer alors qu'il n'y a absolument rien dans le
      frigo ? » `proposerCeSoir` garde les autres plats posés (`choix`), et le
      calcul range au dépôt ce qu'ils PROJETTENT : un chili posé ce midi et
      jamais cuit suffisait à rendre « Reste réchauffé » faisable ce soir, sans
      aucun lot réel que la carte puisse nommer. Désormais un plat qui ne fait
      que finir un reste (`finitUnReste`) ne se propose que s'il finit un lot
      vivant de la table `stock` — et la carte dit lequel. Tenu par deux tests
      de `pause.test.ts`, dont l'un échoue sans le correctif.

## Le poulet qu'on n'a pas — T165

- [x] **T165 — « Ce soir » proposait un poulet rôti sans poulet (06/11).** « La
      carte dit il manque : poulet fermier entier — elle devait proposer en
      fonction des stocks. » Un jour sans courses, la main admettait UN article
      manquant, quel qu'il soit : un poulet entier comptait comme un brin de
      persil. `sansLuiPasDePlat` dit maintenant ce dont un plat ne se fait pas
      — viande, poisson, féculents de `centraux.ids`, surcharge de ligne, et
      la crèmerie seulement quand elle est la protéine (les œufs d'une
      omelette, le fromage d'un croque). Une carte à qui il manque cela sort de
      la main et passe derrière « Voir plus » ; le parmesan d'une bolognaise
      reste un article à prendre en passant.

## La fin du pain de mie — T166

- [x] **T166 — « J'en ai » sans témoin, « J'ai fait autrement » sans question
      (07/11).** Un pain de mie au son d'avoine : la fiche disait « à acheter »
      pour la farine, « j'en ai » n'a rien montré, et « j'ai fait autrement »
      a fermé la recette sur un rangement au frigo que personne n'avait dit,
      alors que le pain était dans son torchon. Quatre réparations :
      — le toast « ajouté au stock » disparaissait avec le panneau, démonté à
        sa fermeture ; la fiche lit maintenant le rejeu (achats rangés
        compris) et la ligne passe à « en stock » ;
      — « J'ai fait autrement » demande, reste par reste : au frigo, au congélo,
        à l'air libre, pas gardé — rien de précoché — puis récapitule ce qui
        est noté et jusqu'à quand (« à l'air libre · à manger d'ici mer.
        11/11 ») ; `rienGarde` dit expressément « nulle part » ;
      — `horlogesDu` ne laisse plus un producteur « 0 jour, congelable »
        (`pain-maison-semi-complet`) fixer la fenêtre du frigo : le pain de mie
        du jour s'affichait « périmé · à jeter » ;
      — « N parts passent à table » se tait sur une base.
- [x] **Les farines qui se remplacent.** → T167.

## Le budget ouvre — T167

Une facette pour répondre à une seule question : **combien reste-t-il pour
épargner chaque mois, une fois payé tout ce qu'on sait déjà devoir payer ?** Le
« déjà » est la partie que les applis bancaires ratent : beaucoup de dépenses
ne tombent pas chaque mois (trimestrielles, annuelles), mais leur montant et
leur date sont connus d'avance. Les lisser, c'est ce qui évite qu'un mois
ordinaire finisse dans le rouge.

- [x] **T167 — Une quatrième facette : le mois type, les provisions, les
      enveloppes.** Rien ne quitte le navigateur : le dépôt est public et le
      site n'a pas de connexion, c'est la base locale qui rend acceptable la
      saisie de chiffres de foyer. **Ce dépôt ne porte que le mécanisme ;
      aucun montant, aucune banque, aucun objectif du foyer n'y est écrit**, et
      les données de test sont des nombres ronds sans rapport avec lui.

      **TROIS OBJETS SAISIS, TOUT LE RESTE RECALCULÉ** (`model/budget.ts`).
      Une *échéance* revient tous les N mois à partir d'UNE date connue — on
      ne stocke jamais « la prochaine », qui serait fausse le lendemain du
      prélèvement. À N = 1 c'est une charge fixe ; au-delà, une provision.
      Une *enveloppe* est un plafond mensuel pour ce qui varie. Un *revenu*.
      Plus un seul relevé : le solde du compte des provisions, avec son jour —
      personne ne sait « combien j'ai de côté pour telle facture », tout le
      monde sait ce que dit le livret.

      **LE SOLDE SE RÉPARTIT EN DEUX PASSES** : ce qui devrait être là (au
      prorata des jours depuis l'échéance précédente), dans l'ordre des dates
      — s'il manque, c'est la plus lointaine qui le constate, elle a le temps
      de rattraper — puis le surplus, dans le même ordre. Un compte à jour
      conseille donc le régime ; un compte en retard conseille plus, et « Le
      mois » retire ce rattrapage de l'épargne du mois.

      **DEUX AXES ORTHOGONAUX** : la catégorie (à quoi ça sert) et la nature
      (est-ce qu'on y peut quelque chose ce mois-ci). Trois natures et pas
      deux : *obligatoire* (un contrat), *essentiel* (nécessaire, montant
      réglable), *plaisir*. C'est entre les deux premiers que se cache la
      marge.

      Base v4 : tables `echeances` et `enveloppes` ; revenus et relevé dans
      `reglages`. Montants en centimes entiers.

### Ce que T167 laisse ouvert

- **Le mois RÉEL.** Tout ce que la facette montre est le budget tel qu'on l'a
  écrit. L'import de relevés viendra le comparer — exports CSV/OFX, et relevés
  PDF (`pdfjs-dist` est déjà là, T160). Les lecteurs s'écriront sur des
  fichiers réels, gardés HORS du dépôt ; seuls des extraits fabriqués à la
  main, au même format, pourront servir de fixtures.
- **Les objectifs d'épargne**, rangés par horizon. La capacité du mois type
  est la ligne qui les alimentera.
- **La sauvegarde.** Une base de navigateur peut se perdre avec le téléphone ;
  un export de fichier est le minimum avant d'y mettre des mois d'historique.
- **Le cockpit** ne dit encore rien du budget : une échéance proche non
  couverte y aurait sa ligne.

## Les ingrédients de remplacement — T167

- [x] **T167 — « T110 de blé ou de grand épeautre » ne lisait que la T110
      (07/11).** 41 lignes du corpus nomment ce qui fait aussi bien ; `subs`
      existait mais sans `id`, donc rien ne le lisait. Un `subs` qui porte un
      `id` (et un `ratio`) est maintenant un remplaçant, par recette et jamais
      par famille. Une seule règle (`model/remplacants.ts` · `retenir`) : le
      choix de la fiche, puis l'original s'il est là, puis le premier
      remplaçant qui l'est, puis l'original — qui s'achète. Lue par la fiche
      (puces « avec »), la liste de courses, « Ce soir » et le rejeu, qui
      retire du stock la farine prise (`EvtCuisine.remplacements`). La fiche
      dit aussi quand le stock ne suffit pas : « reste ~200 g », ou « entamé
      · à vérifier » d'un sac ouvert sans poids.
- [x] Les `subs` des livres passent en remplaçants quand leur ingrédient a un
      rayon (11 : saumon, haricots, sauge, gruau, petit épeautre, bouillon,
      flocons d'avoine, truite fumée, courgettes, chou chinois). Restent des
      notes : emmental (c'est déjà `fromage-rape`), lardons, crème d'avoine,
      piperade maison, le panachage de la ratatouille — sans rayon.
- [x] Un fond qui ne suffit pas se COMPLÈTE (`repartir`) : « 150 g de farine
      d'épeautre, puis 225 g de T110 », sur la fiche comme au rejeu. Il faut un
      poids : « entamé · à vérifier » se touche et demande « il en reste
      combien, en tout ? » (`Constat.grammes`, `observerPoids`).

## Le mois réel — T168

- [x] **T168 — Importer un relevé PDF, le vérifier, classer par motif.** Le
      budget écrit (T167) dit ce qu'on PRÉVOIT ; un quatrième onglet,
      « Relevés », dit ce qui s'est passé. Le PDF est lu sur le téléphone par
      le même `lirePdf` que la facture drive (T160) ; il n'est pas gardé, son
      IBAN non plus — la base n'en retient qu'une empreinte SHA-256 et quatre
      chiffres pour l'œil.

      **UN GABARIT EST UNE MISE EN PAGE, PAS UNE BANQUE** (`model/releveBancaire.ts`).
      Deux sont reconnus, à leur ligne d'en-tête : date de valeur avant le
      libellé, ou dans sa propre colonne après lui. Le sens d'un montant se
      lit à sa COLONNE — un remboursement par carte a le libellé d'un
      paiement — et l'en-tête se relit à chaque page, où il se décale.

      **UN RELEVÉ QUI NE SE RELIT PAS JUSTE EST REFUSÉ.** Somme des débits =
      total imprimé, somme des crédits = total imprimé, ancien solde +
      mouvements = nouveau solde, au centime. C'est ce contrôle qui a trouvé
      la seule surprise des relevés réels : un gabarit dont la ligne des
      totaux CUMULE l'ancien solde dans sa colonne (`totauxAvecAncien`).

      **ON CLASSE UN MOTIF, PAS UNE LIGNE** (`model/reel.ts`). Le libellé
      sans sa mécanique (type d'opération, dates, nombres) donne un motif ;
      une règle posée dessus range toutes ses opérations, passées et à
      venir. Trois sortes : dépense (catégorie × nature), revenu, et
      mouvement ENTRE SES COMPTES — ni l'un ni l'autre, sans quoi l'épargne
      se compterait comme une dépense.

      Réimporter ne double rien : la clé d'une opération est ce qu'elle est
      (compte, jour, montant, libellé) plus son rang parmi ses jumelles. Les
      lignes de détail ne gardent que ce qui parle (un motif de virement),
      jamais les références de mandat. « Tout oublier » efface opérations,
      comptes et règles sans toucher au budget écrit.

      Base v5 : `comptes`, `operations`, `classements`. Tests sur des relevés
      FABRIQUÉS (`releveBancaire.exemples.ts`) ; l'e2e en fait un vrai PDF
      avec Chromium. Aucun relevé réel n'entre dans le dépôt.

### Ce que T168 laisse ouvert

- **Les virements entre comptes se classent à la main.** Un débit sur un
  compte et un crédit du même montant, le même jour, sur un autre compte
  importé : l'app pourrait le proposer seule.
- **Les CSV/OFX** : un gabarit de plus, sur la même vérification.
- **« Le mois »** ne montre encore que le mois type ; le réel du dernier mois
  importé y aurait sa ligne.

## Les accents, l'épargne, le téléphone — T169

- [x] **T169 — Trois retours du premier mois importé.**

      **LES ACCENTS DU VIEUX JEU FRANÇAIS.** Un des gabarits imprime ses
      libellés en ISO 646-FR, où `{` tient la place de é, `}` de è, `|` de ù,
      `\` de ç et `@` de à. `accentsIso646` les rend, pour ce gabarit seulement
      (`iso646`), libellés et lignes de détail. L'arobase collée à deux lettres
      reste : c'est une adresse.

      **RÉIMPORTER APRÈS UNE MEILLEURE LECTURE NE DOUBLE RIEN.** La clé d'une
      opération porte son libellé ; une lecture qui rend un accent change la
      clé. L'import reconnaît donc une opération à son IDENTITÉ — compte, jour,
      montant, libellé réduit à ses lettres et chiffres, vieux jeu compris —
      remplace l'ancienne lecture par la nouvelle, et reporte la règle de
      l'ancien motif sur le nouveau.

      **L'ÉPARGNE EST UNE QUATRIÈME SORTE.** Un versement vers un livret, une
      assurance-vie, un PEA n'est ni une dépense ni un virement entre comptes
      courants : c'est le chiffre que le budget sert à faire grossir. Le mois
      réel le compte à part (retraits déduits) et le met en face de ce que le
      mois type permet. Les virements entre comptes courants restent
      « entre mes comptes ».

      **« TÉLÉPHONE ET INTERNET » SORT DES ABONNEMENTS.** La box et les forfaits
      se renégocient une fois l'an ; la vidéo ou la presse se résilient d'un
      geste. Nature proposée : essentiel, contre plaisir pour les abonnements.

## Six catégories de plus — T170

- [x] **T170 — Ce que le premier classement n'avait pas où ranger.** Frais
      bancaires, Habillement, Maison et équipement, Cadeaux et fêtes, Garde
      d'enfants, Animaux. Dix-huit catégories en tout, et chacune sépare ce
      qui se PILOTE différemment : « Maison » (ce qu'on achète pour le
      logement) n'est pas « Logement » (ce que coûte d'y vivre) ; « Garde »
      (un contrat, en partie déductible) n'est pas « Enfants » ; « Banque »
      s'isole parce que c'est le poste qui baisse le plus facilement ;
      « Cadeaux » revient aux mêmes dates chaque année, donc se provisionne.
      Divers reste le dernier du sélecteur.

      `NATURE_PROPOSEE` passe dans le modèle : les fiches d'échéance et
      d'enveloppe proposent la nature de la catégorie, comme le classement
      des relevés, et cessent de la suivre dès qu'on la choisit soi-même.
      Pas de migration : les catégories existantes ne changent pas d'id.

## Ce qui compose un total — T171

- [x] **T171 — Ouvrir un total pour voir de quoi il est fait.** Les quatre
      cases du mois réel et chaque ligne de catégorie s'ouvrent : Dépenses →
      ses catégories (part, prévu) → une catégorie → ses MOTIFS (total, part,
      nombre d'opérations) → les opérations d'un motif, qu'on reclasse là où
      on les voit. Les revenus, l'épargne et les virements entre comptes
      s'ouvrent de même.

      **LE MOTIF TIENT LIEU DE SOUS-CATÉGORIE.** D'autres applis rangent à deux
      niveaux (Logement › Prêt, Énergie, Travaux). Ici, « Logement » ouvert
      montre déjà le prêt, l'électricité, l'eau — chacun avec son total —
      sans qu'on ait rangé quoi que ce soit dans un second niveau.
      `nomLisible` en donne un nom : le libellé sans sa mécanique bancaire,
      avec sa casse et ses accents.

      **MOIS PAR MOIS.** Les six derniers mois importés, entrées, dépenses,
      épargne, et la capacité moyenne — celle que le mois type promet,
      vérifiée.

      **LE MOTIF SE RECALCULE À LA LECTURE.** C'est une déduction, et sa
      recette s'améliore : un montant cité en devise (« … 12,50 EUR ») ne fait
      plus un autre motif que le remboursement du même achat. La règle posée
      sous l'ancien motif vaut pour le nouveau : changer `motif()` ne perd
      aucun classement. Au passage, `euros` n'affiche plus « -0 € ».

      **ET UNE RÈGLE NE SAIT PAS SUR QUEL COMPTE ELLE TOMBE** (retour du
      8/11). Le libellé d'un virement reçu dit le nom de qui l'envoie ; quand
      c'est soi-même, depuis son autre compte, c'est le même nom qu'un
      virement reçu de l'extérieur. La règle « revenu » posée sur l'un
      rangeait l'autre en revenu, et un salaire passé d'un compte à l'autre
      comptait deux fois. D'où le CLASSEMENT EFFECTIF (`classerTout`), par
      opération et non plus par motif, du plus fort au plus faible :
      1. une EXCEPTION posée sur cette seule opération (table `exceptions`,
         base v6) — « Seulement cette opération » dans la fiche ;
      2. un VIREMENT ENTRE COMPTES repéré par ses deux jambes (`apparier`) :
         un virement qui sort d'un compte importé et un virement qui entre
         dans un autre, même montant, un jour avant à cinq après. L'arrivée
         n'est jamais ni revenu ni dépense ; le départ garde sa règle si elle
         dit « épargne » (un livret importé se compte une fois). Carte et
         prélèvement ne s'apparient jamais ;
      3. la RÈGLE du motif — sauf « revenu » sur un débit, qui reste à classer.

      **LA RÉPARTITION OBLIGATOIRE / ESSENTIEL / PLAISIR** (demandée le
      8/11). La lecture « 50/30/20 » : quelle part de ce qu'on dépense est
      contrainte, réglable, choisie. « Le mois » donne pour chaque nature sa
      part des DÉPENSES (les trois font 100) puis sa part des revenus ; le
      mois réel la dessine en barre, en face de la répartition prévue, sur
      les dépenses déjà classées. `pourcentages` arrondit par les plus forts
      restes : jamais « 33 + 33 + 33 = 99 ».

## Le parcours qui partait trop tôt — T172

- [x] **T172 — `pose-pas-cuit.spec.ts` tombait une fois sur deux en CI (08/11).**
      Toujours la même erreur : « Posés » attendu à trois lignes, zéro reçue,
      au bout de trente secondes. Ni l'horloge figée, ni le fuseau, ni le
      report des posés : la trace du premier échec (12 h 06 UTC) montre
      l'onglet arriver sur `#/cuisine/poses`, puis en repartir pour
      `#/cuisine/fil` — « La passe est finie, les 3 repas sont posés ». Les
      trois plats étaient en base ; c'est l'écran qui n'était plus là.

      « Je fais ça » écrit, PUIS renvoie le fil au pas suivant (`suivant`,
      `Fil.tsx`) ; après le dernier plat, ce renvoi est la fin de la passe. Le
      parcours attendait « 1 sur 3 » et « 2 sur 3 », pas la fin : son
      `page.goto` atterrissait 25 à 70 ms après le troisième clic, l'écriture
      et le renvoi 45 à 60 ms, et le dernier arrivé gagnait. Il attend
      désormais « La passe est finie » et « les 3 repas sont posés » avant de
      partir — la règle que `poses.spec.ts` et `poserUnPlat` suivaient déjà.
      Rien d'affaibli : trois lignes sur « Posés », zéro reste au cockpit.

      PAS UNE RÉGRESSION. Inchangé, le parcours tombe 10 fois sur 10 sur la
      machine de dev au commit d'avant T169 comme à celui du 02/11, avec le
      même délai mesuré, et 14 fois sur 14 du lundi au dimanche, en UTC comme
      à Paris. Corrigé : 30 passages d'affilée, et 6 sous un processeur
      ralenti six fois. La CI gagnait la course plus souvent, voilà tout ; ce
      qui l'a fait basculer le 08/11 à midi n'est pas dans le code.

      CE QUE ÇA NE CHANGE PAS : l'app renvoie toujours après l'écriture, même
      si l'on a changé d'écran entre-temps. Un pouce ne touche pas un onglet
      en 50 ms ; le jour où un téléphone lent ouvre une fenêtre assez large
      pour qu'un doigt y tombe, c'est `suivant` qu'il faudra garder.

### Ce que T172 laisse ouvert

- [x] **`a-la-pause.spec.ts`, « un seul tap », tombe aussi — autre course.**
      Fermé par T173, ci-dessous.
      Vu en refaisant tourner la suite : 6 échecs sur 15 sur la machine de
      dev, jamais en CI jusqu'ici. L'URL reste `#/cockpit` : le
      `dispatchEvent` part sur « Je lance ça » alors que le bouton est encore
      désactivé — `Lancer` attend son propre `useSemaine`, qui répond après
      la ligne qui le porte —, et un clic sur un bouton désactivé ne fait
      rien. Le parcours devrait attendre `toBeEnabled()` avant de frapper.
      Pas corrigé ici : un ticket, une course.

## Le bouton qu'on touchait grisé — T173

- [x] **T173 — « Un seul tap » attend que « Je lance ça » soit actif.** La
      course que T172 avait notée sans la fermer. `Lancer`, au cockpit, lit
      sa propre semaine et reste désactivé tant qu'elle n'est pas là ; la
      ligne « Ce soir » qui le porte s'affiche avant. Le parcours envoyait son
      `dispatchEvent` dès la ligne visible — et `dispatchEvent` n'attend pas
      qu'un bouton soit actionnable : sur un bouton désactivé, le clic n'arrive
      à personne, l'URL reste `#/cockpit`.

      **Mesuré sur la machine de dev** : 16 échecs sur 45 sans correctif ; 30
      sur 30 avec. La suite complète passe 87 sur 87 dans la foulée.

      **Le test avait tort, pas l'app** : un doigt voit le bouton grisé et
      attend une fraction de seconde. Le parcours fait de même
      (`toBeEnabled` avant de frapper) ; ses assertions ne changent pas.

## Les provisions, concrètement — T174

- [x] **T174 — Un départ, deux façons de tenir ses provisions, des mots
      justes.** Retour du 9/11 : « J'ai ajouté les échéances, et maintenant ?
      À part me dire en retard, ce qui est faux car j'ai déjà payé. » Puis :
      « Et si l'argent reste sur le compte courant ? Quel intérêt d'introduire
      encore un nouveau compte ? »

      **« EN RETARD » SE LISAIT « PAS PAYÉ ».** L'état parlait de l'argent mis
      de côté pour la PROCHAINE échéance, sans le dire. Il dit maintenant
      « Prête », « Dans les temps », « À rattraper » — et la ligne dit ce
      qu'il faudrait avoir de côté.

      **LE CALCUL SUPPOSAIT QU'ON PROVISIONNAIT DEPUIS TOUJOURS** : il exigeait
      la part accumulée depuis le paiement précédent, donc tout était en
      retard le jour où l'on commençait. Il y a maintenant un DÉPART, posé au
      premier relevé du solde (même à 0 €), corrigeable. Rien n'est exigé pour
      avant lui ; une échéance qui tombe moins d'un mois après se paie comme
      d'habitude, et l'on prépare la suivante (`trajectoire`, `horsProvision`).

      **DEUX LIEUX, AU CHOIX** (`budget|lieu-provisions`) :
      - « courant » — rien à ouvrir : l'app RÉSERVE sur le compte courant la
        part des factures à venir et dit ce qui est vraiment disponible. Le
        solde relevé n'y compte que jusqu'au réservé : un lendemain de paie ne
        rend pas les factures de l'année « prêtes » ;
      - « livret » — un compte à part, un virement mensuel ; le surplus y est
        de l'avance.
      Tant qu'on n'a pas commencé, l'écran Provisions remplace ses chiffres par
      un mode d'emploi en quatre gestes, pour l'un ou l'autre lieu.

## Où va ce qui reste — T175

- [x] **T175 — L'épargne : ce qui dort, la capacité de chaque mois, des
      projets qui la reçoivent.** Question du 9/11 : la capacité d'épargne
      réelle, et comment financer des projets — une partie de l'argent dort
      sur le compte courant. Le mois type disait COMBIEN il reste ; rien ne
      disait OÙ ça va, et ce qui n'a pas de destination reste sur le compte.

      **LE STOCK** (`dormant`) : le solde du compte courant, moins ce qu'il
      doit garder — le réservé des provisions quand elles y dorment, et un
      mois de charges et d'enveloppes. Le reste est « à placer », une fois.
      Le compte courant se relève sur l'écran Épargne ; quand les provisions
      y dorment, c'est le même relevé que celui de l'écran Provisions
      (`releverCourant`).

      **LE FLUX** (`capaciteDe`) : la capacité ÉCRITE (le mois type) et la
      capacité MESURÉE (la moyenne des mois complets de relevés, le mois en
      cours exclu, deux mois au moins) ; on planifie sur la plus prudente. La
      mesure dit aussi ce qui a été laissé sans être mis de côté : l'argent
      qui s'est accumulé sur le compte, mois après mois.

      **LES PROJETS** (`budget|projets`, l'ordre est la priorité) : un montant
      pour une date, un montant dès que possible (une réserve), ou une somme
      chaque mois. `repartir` donne le stock puis le flux, dans l'ordre, et
      simule mois par mois : une réserve qui prend tout trois mois puis se
      tait laisse le projet suivant rattraper sur ce qui lui reste. Chaque
      projet dit son état (Avec ce qui dort, Atteint, Dans les temps, En
      route, Tenu, Trop court) et ce qu'il reçoit.

      **« À FAIRE »** : les virements nommés — une fois, puis chaque mois — et
      ce qui reste sans destination. Une réserve de précaution est proposée
      (trois mois d'obligatoire et d'essentiel), corrigeable. L'app ne dit pas
      sur quoi placer : le support se choisit selon l'horizon.

      Au passage, « Le mois » ne dit plus « à virer sur le compte dédié » quand
      les provisions dorment sur le compte courant, et renvoie à l'Épargne.

## Un gros projet n'est pas une ligne — T176

- [x] **T176 — Un projet d'épargne se détaille en postes.** Retour du 9/11 :
      un projet de plusieurs centaines de milliers d'euros ne peut pas tenir
      en une seule ligne, il faut le découper par postes.

      **UN POSTE** (`model/postes.ts`) : un nom, un groupe en texte libre, un
      montant — saisi, une quantité par un prix unitaire, ou la part d'un
      autre poste (une part de part se suit ; une boucle vaut zéro) —, le mois
      où il se paie, et sa CERTITUDE : estimé, sur devis, payé. L'écran dit
      quelle part du total est payée, sur devis, estimée.

      **CE QU'IL FAUT ÉPARGNER N'EST PAS LE TOTAL** : les FINANCEMENTS (prêt,
      vente, don, autre) s'en déduisent. Le reste devient la cible du projet
      dans l'onglet Épargne (`projetEffectif`) — elle se recalcule à chaque
      poste précisé. Sans poste, la cible saisie revient.

      **UNE LISTE SE COLLE** (`lireListe`) : « Groupe / Nom : valeur », une
      ligne par poste, depuis des notes — vingt postes ne se saisissent pas au
      doigt. Une ligne incomprise est rendue avec sa raison.

      L'écran (`#/budget/epargne/<id>`) : le total, ce qui est financé, ce qui
      reste à épargner ; la certitude ; les postes par groupe ; les
      financements ; les mois. Suite possible : le prêt (mensualité, part des
      revenus), un bien vendu (ce qu'il reste dû), le calendrier mois par
      mois, des scénarios côte à côte.

## La mention de la marge — T177

- [x] **T177 — Un texte imprimé à la verticale ne cache plus une opération.**
      Retour du 9/11 : un relevé refusé, « la somme des crédits lus ne tombe
      pas sur le total imprimé ».

      **LA CAUSE** : le relevé imprime dans sa marge, de bas en haut, une
      mention (date d'émission, référence). pdf.js n'en donne que l'origine,
      au pied de la marge ; elle tombait à un demi-point de la dernière
      opération de la page, et `texteDeLaPage` l'a rangée sur la même rangée,
      EN TÊTE. La ligne ne commençait plus par une date : l'opération n'était
      plus lue, et la vérification des totaux a refusé le relevé — ce qu'elle
      doit faire.

      **LE REMÈDE** (`ecrans/pdf.ts`, `morceauDe`) : le texte qui n'est pas à
      l'horizontale est écarté avant la mise en page. Aucun tableau ne s'écrit
      à la verticale ; un italique (cisaillement) reste. Le refus dit
      désormais l'ÉCART (« écart de 30,00 € ») : c'est le plus souvent le
      montant de la ligne manquée, qu'on retrouve alors sur le papier.

      Test : le relevé d'exemple posé en morceaux, une mention tournée à la
      hauteur d'une opération — refusé sans le remède, relu juste avec.

## Les équivalences du commerce — T178

- [x] **T178 — Une recette de potager se fait avec ce que vend l'étal
      (10/11).** Les livres sortent d'un jardin : cébettes, vert de blettes,
      navets roses, orties, ail des ours. Recroisé avec ce qu'un magasin vend
      vraiment, 48 plats butaient sur un ingrédient qu'on ne trouve pas, dont
      une bonne moitié pour un cousin évident (Roma → tomates, cébette →
      oignon, orge → petit épeautre).

      **UNE TABLE, PAS UNE FAMILLE** (`catalogue/equivalences.yaml`). T167
      disait « par recette et jamais par famille » ; écrire « ou un demi
      oignon » sur chaque ligne de cébette, c'est la même phrase cinq fois, et
      la sixième recette l'oublie. La table nomme des PAIRES, pas des familles,
      et l'export les ajoute à chaque ligne APRÈS ses propres `subs`. `unites`
      restreint une paire aux lignes de cette unité (une demi-pièce d'oignon ne
      se dit pas « à la botte ») ; `equivalences: false` sur une ligne la
      refuse. 46 lignes de 39 plats gagnent un remplaçant.

      **`potager: true` — ÇA NE S'ACHÈTE PAS.** Quand rien n'est là, `retenir`
      rend le premier remplaçant au lieu de l'original : la liste de courses
      demande un oignon, plus une cébette qu'aucun étal n'a. Cinq ingrédients
      (cébette, vert de blette, navets roses, orties, ail des ours). Pour tous
      les autres la règle de T167 tient : l'original s'achète.

      **UN REMPLAÇANT AU PANIER EST COMPTÉ À SON RATIO** (`calcul.ts`). La
      liste reprenait la quantité de l'original telle quelle — invisible tant
      que tous les ratios valaient 1.

      Le vérificateur tient la table : ids à rayon, rien qui se remplace par
      lui-même, ratio positif, `potager` avec au moins un remplaçant. Nouveau
      rayon : `chou-blanc`. La scène du 19/10 (« le velouté d'ortie hors
      saison ») passe sur le tian de navets primeur : en octobre, le velouté
      d'ortie se fait aux pousses d'épinards, comme le livre le propose.

      Restent hors de la table, exprès : les herbes fraîches contre sèches (un
      brin ne se convertit pas en cuillère), la cébette à la botte, le tahin,
      le kasha, les groseilles et les mûres.
## Les références du magasin — T179

- [x] **T179 — La liste de courses dit quel produit prendre, et à combien
      (10/11).** Pour chaque ingrédient : le produit du magasin du stock, son
      EAN, son conditionnement, son prix relevé — ou qu'il n'y est pas, et
      pourquoi. Affiché sous la ligne, discret ; la liste ne change pas.

      **PRIVÉ, ET POURTANT DANS GIT.** Le magasin d'un foyer et ce qu'il y
      prend n'ont rien à faire dans un dépôt public. Le fichier est un Secret
      chiffré SOPS (`k8s/references.enc.yaml`), déchiffré par Flux, monté
      dans nginx sous `/prive/`, et cette route seule exige une clé
      (`apiKeyAuth` de la passerelle, en-tête `x-intendance-cle`). Une clé et
      pas la connexion Google de `terrain` : l'app vit sur l'écran d'accueil
      d'un iPhone, qui a ses propres cookies et ne suit pas une redirection.

      **LE TÉLÉPHONE GARDE UNE COPIE** (`db/references.ts`, dans `reglages`),
      rafraîchie à l'ouverture des courses. Elle n'est remplacée que par un
      fichier lu EN ENTIER (`model/references.ts` refuse le fichier au
      premier champ faux) : ni une clé refusée, ni un réseau absent, ni un
      fichier abîmé ne vident les prix d'un rayon. Le service worker laisse
      `/prive/` au réseau ; nginx le sert `no-store`, sans repli sur
      `index.html`.

- [x] Les deux Secrets chiffrés (`references.enc.yaml`, `cle.enc.yaml`) et le
      bloc `decryption` de Flux côté `flagship` (10/11).

## Ranger, déplacer — T180

- [x] **T180 — Dire où l'on range, et changer d'étagère (11/11).** Le
      signalement, dans Cuisine → Stock : deux boîtes de tomates pelées et une
      de pois chiches ajoutées par « + Ajouter », sans pouvoir dire où — puis
      « je voulais aussi ranger et déplacer d'un espace à l'autre ».

      **RANGÉ OÙ ?** La feuille d'ajout propose les zones du garde-manger, la
      place que le relevé donne à l'ingrédient choisie d'office. Sans place
      connue, « Pas encore rangé » : la course attend sous « Rentrés, à
      ranger », comme avant.

      **UN NOUVEL ÉVÉNEMENT, `deplacement`, PAS UNE OBSERVATION.** Changer des
      boîtes d'étagère ne dit rien de combien il y en a : ni confiance, ni
      dérive. « Déplacer » sur une ligne de zone, « Ranger » sur ce qui attend ;
      le scellé part d'abord, l'entamé reste où l'on se sert.

      **UN LOT RANGÉ EST LÀ OÙ IL A ÉTÉ RANGÉ.** `placeDuLot` est la règle
      unique de l'écran et du rejeu : un lot hors des zones que le relevé nomme
      retombait sur la première d'entre elles, et des tomates déplacées sous
      l'évier se seraient relues sur l'étagère. Une hausse sans zone d'un lot
      sans place reste sans place.

      **RESTE OUVERT :** « Modifier » sous « à ranger » corrige l'ingrédient
      entier — après en avoir rangé une partie, il toucherait aussi ce qui est
      rangé.

## Trouver ce qu'on range — T181

- [x] **T181 — « + Ajouter » trouve ce qu'on tient en main, et crée le reste
      (11/11).** Au téléphone : « Levure chimique », « Lentilles vertes »,
      « Son d’avoine » — « Rien de connu sous ce nom » les trois fois.

      **LA RECHERCHE NE LISAIT QUE LES RAYONS.** Le son d'avoine d'un pain de
      mie n'en a pas : il était introuvable alors qu'une recette le lit. Elle
      lit désormais aussi les ingrédients des recettes (hors préparations
      `-ing`), le fond, et ce que le journal a déjà vu rentrer.

      **MOT À MOT** (`chercherIngredient`) : l'apostrophe, les petits mots et
      le pluriel ne départagent plus rien, et ce qui n'a qu'une partie des mots
      se propose à part — « lentilles vertes » montre les lentilles sèches.

      **UN PRODUIT INCONNU S'AJOUTE QUAND MÊME** : « + Nouveau produit », son
      id tiré du nom. Un stock qui refuse de compter la levure chimique du
      placard est un stock faux ; qu'aucune recette ne la lise n'y change rien.

## Dire ce qui reste, pas « entamé » — T182

- [x] **T182 — « Il me reste 2 œufs » (11/11).** Le frigo disait « 1 boîte ·
      1 entamée » : le compte d'un paquet ouvert ne sert à rien quand on
      connaît ce qu'il y reste.

      **CE QUI SE COMPTE À LA PIÈCE SE DIT EN PIÈCES** (`piecesDe`) : « 9
      œufs », et « Modifier » compte des œufs, pas des boîtes — une
      observation `grammes` dans l'unité de la boîte (`corrigerPieces`), le
      chemin du fond pesé de T167.

      **UN ENTAMÉ DONT ON CONNAÎT LE RESTE DIT CE RESTE** : « 2 paquets ·
      ≈ 200 g ». Ceux dont on ne sait rien gardent « entamé » : un reste
      inventé se lirait comme une mesure.

## Le pack fini, les suivants fermés — T183

- [x] **T183 — « Même remarque pour les yaourts » (11/11).** Trois packs de 4
      yaourts, le petit-déjeuner et le goûter en prennent deux pots chacun :
      l'écran disait « 2 packs entamés », sans un pot de compté.

      **LE PAQUET OUVERT SE FINISSAIT SANS REFERMER LES AUTRES.** `retirer`
      vidait l'entamé d'un lot à plusieurs unités et lui laissait
      `etat: "entame"` : les packs encore scellés se lisaient ouverts, sans
      reste connu, et `piecesDe` (T182) refusait de compter. La seconde boîte
      d'œufs avait le même sort. Le lot redevient fermé, comme à l'ouverture.

      Et les pièces s'accordent (`accorder`) : « 3 yaourts nature », « 1 œuf ».
      « pot » se compte comme « pièce ».

      **LES YAOURTS DE BREBIS ET DE SOJA, AU PACK DE 4** (le foyer, 11/11).
      Le fond seul disait la taille d'un paquet, et il exige un minimum : y
      mettre ces yaourts les aurait fait racheter chaque semaine.
      `fond.yaml:conditionnements` dit la taille et rien d'autre ; le
      vérificateur refuse un id déjà au fond.

## T184 — La liste de courses dit « 3 unités » sans dire ce qu'est une unité

Signalé en faisant les courses : « pommes, 3 unités, c'est 3 pommes pour la semaine ? » Non, 3 kg : le fond les achète au kilo en vrac. Une ligne née d'un plancher compte en unités d'achat du fond (`fond.yaml`, champ `unite`), mais l'écran ne le disait pas.

Fait : la ligne lit l'unité au fond et se dit comme on l'achète. Le vrac devient un poids (« 3 kg », « 2,5 kg ») ; le reste devient un nombre de paquets nommés (« 3 boîtes de 6 », « 8 packs de 4 »), sans la précision entre parenthèses. Une denrée hors du fond garde « unité ».

Reste ouvert : la phrase « il en reste 1, vous en voulez 3 » compte toujours en unités d'achat sans les nommer.

## T185 — « Ce soir » propose trois plats dont aucun ne se fait, dont trois soupes

Signalé le 12/11, un jeudi : « il était censé me proposer des recettes que je pouvais faire avec ce que j'avais en stock — je ne vais pas courir en courses tous les jours — et sur les trois, je ne peux en faire aucune. » Puis : « en termes de diversité, il me propose trois soupes. »

Trois causes, trois réparations :
- un jour sans courses, la main admettait encore UN article manquant « non central ». Or la centralité ne connaît pas le légume qui fait le velouté (les pousses d'épinards d'un velouté) et ignorait les lignes du « sans reste » (le jarret d'un bouillon). La main ne garde plus que ce qui se fait SANS RIEN ACHETER ; la carte à un article passe sous « Voir plus », où elle dit ce qui manque. Les jours de courses ne changent pas ;
- « il y en a » ne voulait pas dire « il y en a assez » : deux œufs passaient pour une frittata de six. `suffitAuStock` compare ce que le rejeu compte à ce que la recette demande pour le foyer, en grammes ou en pièces. Dans le doute (lot non compté, unité qui ne se compare pas), on garde la réponse d'avant. L'article se dit « œufs (pas assez) » ;
- la main prend un format par carte d'abord (pas trois soupes), et ne complète avec un format déjà pris que faute d'autre plat faisable.

Conséquence assumée : sur la base de démo, un jour sans courses, la main peut être vide (« Aucun dîner ne se fait ce soir avec ce qui est là ») — les pâtes bolognaise demandent du fromage râpé. Les parcours de la pause se placent donc un jour de courses.

Reste ouvert : aucune recette ne marque un ingrédient comme facultatif (le fromage râpé des pâtes). → T186.

## T186 — Ce dont un plat se passe : `optional: true`

« J'étais plus ou moins persuadé qu'on l'avait déjà traité. » À moitié : l'assaisonnement (`seasoning`) n'est jamais compté, l'accompagnement (`avec:`, T92) est dit sans être compté — mais une GARNITURE ne l'était pas. Le fromage râpé servi à table sur des pâtes bolognaise suffisait à sortir le plat de la main un jour sans courses. Et quinze lignes du catalogue écrivaient déjà « (facultatif) » dans leur nom, sans que rien ne le lise.

Fait :
- `optional: true` sur une ligne d'ingrédient (`verifier.py` le connaît, et refuse qu'un facultatif soit aussi `from_accepts`, `seasoning` ou `central`) ; l'export le porte en `facultatif` ;
- absent, un facultatif ne compte pas : `ceQuiManque` le range dans `sans`, la carte dit « Rien à acheter · sans fromage râpé ». Il n'est pas tenu pour là (`ceQueLaCarteDitIci`) : la liste de courses d'un plat posé le rachète ;
- marquées : toutes les lignes que leur nom disait facultatives (hors assaisonnements, déjà ignorés), le fromage servi à table ou parsemé à la fin quand il n'est pas la protéine du plat (pâtes bolognaise, minestrone, fajitas, hachis de lentilles, tian, salade César…), et les herbes fraîches de finition des salades, soupes et omelettes. Pas les plats dont l'herbe est dans le titre, ni le fromage d'un appareil ou d'une pâte.

À relire par le foyer : la liste exacte est dans le diff de `catalogue/recipes/` — une ligne qu'il ne veut pas voir facultative se corrige en retirant `optional: true`.

## T187 — La viande et le poisson au stock : le frigo, le congélateur, la date

« J'ai le sentiment que dans le stock on ne gère aucun poisson ni aucune viande » (12/11). Ils entraient, mais mal : « Rangé où ? » ne proposait que les placards ; la porte se devinait au rayon, et le colin SURGELÉ, rangé en poissonnerie, finissait au frigo ; un poulet s'affichait « 1 » sans dire qu'il avait deux jours devant lui ; rien ne permettait de le congeler.

Fait (`model/froid.ts`) :
- `frigo` et `congelo` deviennent des zones de lot, proposées en tête de « Rangé où ? » ; la porte par défaut suit le rayon (boucherie, poissonnerie, crèmerie, frais → frigo ; surgelés → congélateur). `colin-surgele` passe au rayon surgelés et reste central par `centraux.ids`. `espaceDe` connaît les deux zones ;
- la ligne dit la limite : au frigo, la fenêtre de la famille depuis l'achat (viande et poisson frais : 2 jours ; la famille couvre désormais toute la viande et le poisson crus du catalogue, pas la charcuterie ni le fumé) — « à manger d'ici demain », « pressé » à J-1 ; au congélateur, trois mois depuis le jour où on l'y a mis (`Rejeu.congeleLe`), ou la fenêtre du surgelé du commerce ;
- « Congeler » sur une ligne du frigo dont la famille se congèle : un `deplacement` vers `congelo` ;
- un frais congelé à la maison n'est pas « là » pour ce soir (`ceQuiEstIci`) : il demande une nuit au frigo. Le surgelé du commerce, si.

Reste ouvert : le geste « sortir du congélateur pour demain » sur une viande crue (celui des plats cuisinés existe, `aSortir`).

## T188 — Dire la pièce ET le poids d'une viande ou d'un poisson

Demandé le 12/11 : « il faudrait préciser la pièce en plus du poids ». Aujourd'hui « + Ajouter » ne compte que des unités : un poulet entier et 500 g de filets s'écrivent « 1 », et « Ce soir » ne peut pas dire s'il y en a assez (T185 ne compare que grammes et pièces). À faire : à l'ajout d'une viande ou d'un poisson, demander le nombre de pièces et le poids d'une pièce (« 2 filets de 150 g »), stockés en `unites` × `parUnite`.

## T189 — Le printemps de *La cuisine bio du quotidien* est complet

- [x] **T189 — Les p. 42 à 50 étaient au sommaire, pas dans l'app (18/11).**
      Cinq pages photographiées, cinq plats encodés : le dahl de riz et
      lentilles corail aux carottes (p. 42), les croquettes au parmesan et
      restes de dahl (p. 45), les tartines-repas au chèvre frais (p. 46), les
      bruschettas « express » aux champignons (p. 49) et la brouillade du
      pêcheur (p. 50). Source : 66 sur 100, printemps 24 sur 24.

      **LA PREMIÈRE ARÊTE ÉCRITE PAR LE LIVRE.** La p. 45 demande « 400 g de
      dahl froid (voir recette précédente) » : le dahl émet 600 g de reste,
      les croquettes l'`accepts` et le reprennent en repli. La règle de
      l'autrice (1 œuf, 2 c. à s. de farine, 50 g de parmesan pour 200 g de
      légumineuses crémeuses) vaudrait pour les lentilles p. 173 et les pois
      cassés p. 197 ; le modèle ne sait pas dire « n'importe quelle
      légumineuse crémeuse, à proportion », elle reste en commentaire.

      **LES TARTINES SE HACHENT, ELLES NE SE MIXENT PAS.** Le foyer n'a pas
      de mixeur ; l'étape le dit, et l'astuce garde le geste de l'autrice
      (brèves impulsions) pour qui en a un. Deux ingrédients nouveaux au
      primeur : `gingembre` et `betterave` (crue), au bac.

      Reste ouvert : rien ne relie les deux dahls de lentilles corail du
      catalogue (celui-ci et celui du fond) — même limite que les deux ragoûts
      de lentilles vertes.

## T190 — L'automne de *La cuisine bio du quotidien*, p. 128 à 133

- [x] **T190 — Cinq pages d'automne encodées sur photo (18/11).** Moules de
      bouchot aux spaghettis (p. 128), potage crémeux à l'avoine et saveurs
      iodées (p. 129), galette de céréales « maxi-format » (p. 130), poule au
      « potit » épeautre (p. 132), gratin de courge au riz (p. 133). Source :
      71 sur 100.

      **LA DEUXIÈME PAIRE ÉCRITE PAR LE LIVRE.** Le potage se fait avec « le
      fumet restant de la recette précédente » : les moules émettent 350 ml de
      jus filtré (`fumet-moules`), le potage l'`accepts`, les moules en repli.

      **LA POULE NOURRIT DEUX REPAS** : midi la poule et ses légumes, le soir
      le bouillon avec l'épeautre restant (`bouillon-poule-epeautre`). Le
      trempage de la veille est une `attente_min` de 12 h. Le bouillon n'est
      pas relié à `bouillon-pot-au-feu` : volaille n'est pas bœuf.

      Nouvel ingrédient : `moules`, en poissonnerie et dans la famille
      « viande et poisson frais » (2 jours au frigo).

      Reste ouvert : la variante légère du soir de la galette (sans jambon ni
      fromage, 12 à 15 min de four) n'est qu'un commentaire.

## T191 — L'automne de *La cuisine bio du quotidien*, p. 134 à 153

- [x] **T191 — Dix pages d'automne encodées sur photo (18/11).** Terrine à
      l'échalote, noisettes et champignons (p. 134), gnocchis de polenta à la
      bolognaise (p. 137), « frites au four » de légumes d'automne (p. 138,
      accompagnement), cock-a-leekie (p. 141), marbré aux légumes-racines
      (p. 142), chou farci facile (p. 145), tranches de butternut aux lardons
      (p. 146), « casspoulet » (p. 149), jarret braisé au vin blanc (p. 150),
      moelleux « mystère » à l'orange (p. 153). Source : 81 sur 100 ; l'automne
      n'attend plus que la p. 154.

      **LE COCK-A-LEEKIE FINIT LE POULET RÔTI** : il `accepts` la carcasse
      (requise, poulet rôti en repli) et un peu de viande (`poulet-cuit`,
      facultative), deux sorties déjà émises par le poulet rôti.

      **LA VEILLE, QUATRE FOIS** : trempage des haricots (p. 149), nuit au
      frais du chou farci (p. 145), nuit de repos du jarret (p. 150), deux
      heures de refroidissement de la polenta (p. 137) — toutes en
      `attente_min`, que l'app place d'elle-même.

      **LE JARRET NE PASSE PAS LA NUIT HORS DU FRIGO.** Le livre le laisse
      refroidir à température ambiante ; l'étape dit de le mettre au frais une
      fois tiède, et l'astuce le dit en clair.

      **LA TERRINE POUR QUINZE NE TIENT PAS DANS LA COCOTTE** au sens du
      contrôle de vaisselle — mais la cocotte n'y fait revenir que les
      légumes : `charge_partielle`. La terrine de 3 L, le moule à cake de
      30 cm et le moule à savarin ne sont pas dans l'inventaire du foyer, et
      rien ne le vérifie. Deux recettes cuisent à la vapeur (p. 142, 153) :
      la cocotte de 7,5 L porte `steam`.

      Nouveaux ids : `porc-hache`, `foies-volaille`, `lardons` (boucherie),
      `cognac`, `cepes-seches`, `sucre-glace` (épicerie), `orange` (primeur).

## T192 — L'automne fini, l'hiver jusqu'à la p. 207

- [x] **T192 — Quinze pages encodées sur photo (18/11).** Gros cookie à
      partager (p. 154, qui ferme l'automne), coquilles de poisson (p. 184),
      cordons bleus de restes de rôti (p. 186), colcannon (p. 189), gâteau de
      légumes (p. 190), soupe de crêpes de Haute-Autriche (p. 192), donburi au
      porc (p. 193), poulet de 4 h farci (p. 194), mitonnée de pois cassés
      (p. 197), gratin de crozets (p. 198), hachis Parmentier 50/50 (p. 199),
      blinis de légumes (p. 200), galette des rois aux poires (p. 203),
      stollen (p. 204), crème dessert au chocolat (p. 207). Source : 96 sur 100.

      **TROIS ARÊTES DE PLUS, TOUTES SUR DES SORTIES QUI EXISTAIENT.** Les
      cordons bleus prennent le `roti-froid` du rôti au bouillon ; la soupe de
      crêpes prend 2 L de `bouillon-pot-au-feu` (le pot-au-feu en laisse 2,5,
      et sa note annonçait déjà la p. 192) ; le poulet de 4 h émet carcasse et
      viande, que le cock-a-leekie p. 141 réclame.

      **LA PÂTE D'AMANDE S'ACHÈTE EN ATTENDANT LA p. 214.** La galette et le
      stollen la demandent ; une arête vers une recette absente serait refusée.
      Elle est un ingrédient (`pate-amande`) jusqu'à l'encodage de la p. 214.

      **CE QUE LE LIVRE NE DIT PAS, DIT COMME TEL.** Les coquilles n'ont pas de
      température de four : l'astuce donne 200 °C et le signale comme une
      estimation. Le stollen liste des amandes qu'aucune étape n'emploie : on
      les ajoute avec les cranberries, et la fiche le dit.

      Reste ouvert : le bouillon de la poule p. 132 vaut pour la soupe de
      crêpes (« ou de poule au pot »), mais son type ne la nourrit pas ; les
      pois cassés et les lentilles ne nourrissent pas les croquettes p. 45.
      Les deux demandent qu'une arête accepte plusieurs types.

      Nouveaux ids : `porc-saute`, `saucisses` (boucherie), `blettes`
      (primeur), `noix-coco-rapee`, `crozets`, `pate-amande`, `cranberries`,
      `gingembre-confit`, `amandes`, `gomme-guar` (épicerie).

## T193 — En cuisine, chaque étape rappelle ses quantités

- [x] **T193 — 82 plats sur 207 ne disaient aucune quantité au moment du
      geste (18/11).** Retour du foyer, plusieurs fois : « on te dit mélanger
      l'eau et la farine, mais on ne te donne pas les quantités, donc tu es
      obligé de rouvrir la liste des ingrédients — ou je reste sur la liste et
      je ne suis pas le mode en cuisine ». Le mécanisme existait depuis T113
      (`uses` × le facteur de la fiche), mais 82 plats — 404 étapes sur 1 156 —
      n'avaient jamais reçu leur `uses:`, et depuis becb785 l'écran se taisait
      sous ces étapes au lieu de renvoyer à la liste.

      **Les 404 étapes ont leur lien.** Proposition automatique (l'ingrédient
      nommé dans la consigne), puis relecture recette par recette : « tous les
      ingrédients », « le reste », les assaisonnements à part, les doublons
      retirés quand l'étape ne fait que réunir des choses déjà pesées. Deux
      plats portaient deux lignes du même id (le sirop des petits pots glacés,
      l'huile de la quiche) : elles ont reçu un `ref:`.

      **`verifier.py` l'exige désormais** : une recette dont aucune étape ne
      porte `uses:` est refusée. La couverture totale (chaque ligne employée
      par au moins une étape) était déjà tenue.

      **Les quantités s'écrivent comme on les lit** (`ecrireQuantite`) : la
      fiche et l'étape disaient « 2 pièce », « 3 gousse », « 1000 ml » quand
      le stock dit « 9 œufs » depuis T182. La pièce ne se dit plus (le nom
      suit), 1 000 ml et 100 cl deviennent des litres, 1 000 g des kilos, et
      le reste s'accorde à partir de 2.

      **Et la liste de courses nomme l'unité de son placard** — le reste
      ouvert de T184 : « il en reste 1, vous en voulez 3 » devient « il en
      reste 1 kg, vous en voulez 3 kg » pour une denrée du fond.

      Reste ouvert : une vingtaine de consignes écrivent une quantité en dur
      (« prélever 40 cl de lait », « 150 g de parmesan ») qui ne suit pas les
      parts quand le plat est mis à l'échelle — la plupart sont des tailles de
      pièce ou de récipient et doivent rester fixes ; les autres demanderaient
      une quantité calculée DANS la phrase, que le modèle ne sait pas écrire.

## T194 — Ce qu'un plat produit a un nom, sur tous les écrans

- [x] **T194 — « pate vegetal », « carcasse volaille », « reste roti » (18/11).**
      Vu sur une capture de l'année simulée n° 12 : le frigo affichait le type
      émis dé-tiretisé, sans accents — le stock, le cockpit, les repas, le
      plancher, la sortie et le répertoire passaient tous par le même
      `nomDuType`. Ouvert depuis T15. `typesLisibles` est publié par
      l'export : le titre du plat (sans sa majuscule, il se lit en milieu de
      phrase) quand un seul plat émet le type et n'émet que lui, sinon un
      libellé de `types.yaml` (35 bases et types partagés : « pâté de
      lentilles », « carcasse de poulet », « bouillon de pot-au-feu »).
      `verifier.py` refuse un type émis sans nom ; `lireCatalogue` les
      retient, `nomDuType` les lit.

      **Et les denrées de l'étagère** : 117 ids s'affichaient dé-tiretisés
      faute d'une recette qui les écrive tels quels (« huile olive », « boeuf
      hache », « porc saute »). `rayons.yaml` porte un nom pour chacun
      (`noms:`), qui prime sur le mot des recettes.

      **Et les quantités des lots** s'arrondissent et s'écrivent comme en
      cuisine : « 350 g » de piperade, plus « 354,2 g ».

## L'année simulée n° 12 — T193 et T194

Le harnais avait dérivé de l'écran depuis l'année n° 11 (fin octobre) et ne
jouait plus juste : « À la maison » n'existait plus (7e1b7b2), les zones
s'ouvrent par le plan (T141), un reste se retire par « Fini », et un jour
sans rien à acheter n'a pas de titre de rayon. Premier passage de l'année
n° 12, avec ces trous : 382 plats cuits, 274 restes mangés, 90 jetés (17 kg).
Mais 197 restes mangés au réel n'ont pas pu être retirés de l'app (le
bouton avait changé de nom), et 16 jours de courses ont planté : ces
chiffres mesurent le harnais autant que l'app. Le harnais est réparé (commit
à part) et l'année rejouée.

**L'année rejouée (365 jours, 0 plantage), sur le code de T193–T194 :** 406
plats cuits, 295 restes mangés, 89 jetés (16,8 kg), 13 perdus dans les
pannes. Signalements : « reste sans lot » 197 → 85, « chaîne crue
disponible » 76 → 60.

**Ce que l'année a trouvé et qui est réparé ici :** les noms bruts à l'écran
(T194 : types émis, denrées, quantités de lot), et l'export non déterministe
(`chainage.facteur_max_vaisselle` parcourait un ensemble : à égalité de
contenance, le récipient retenu changeait d'un lancement à l'autre, et
`catalogue:verifie` pouvait échouer en CI sans qu'aucune donnée ait bougé).

- [ ] **T195 — Ce que l'année n° 12 laisse ouvert.** Trois écarts entre le
      monde du harnais et l'app, qu'il faut démêler avant de les imputer à
      l'une ou à l'autre :
      **60 « chaînes »** : l'app croit une base présente que le monde n'a
      plus — lentilles vertes cuites (15), pâte à pizza (14), pâte brisée
      (9), bouillon de pot-au-feu (5). Le harnais tient une base en parts,
      l'app en grammes : à vérifier avant tout le reste.
      **85 « restes sans lot »** : une partie au moins vient du harnais, qui
      range tout le reste au frigo quand l'app en congèle une part (velouté,
      chausson, octobre).
      **89 restes jetés** (70 au frigo) : croquettes de kasha (9), poulet
      cocotte (7), chausson (6), salade de lentilles et pasta con le sarde (5
      chacun). Des plats à garde courte cuisinés en lot entier pour 2,75
      parts : la question de T155, pour les plats qui n'ont pas de preneur
      le lendemain midi.

## T196 — Le blog Saines Gourmandises entre au catalogue, rubrique par rubrique

Demandé le 22/11 : « traiter toutes les recettes du blog de Marie Chioca », en
laissant de côté les recettes invitées. L'index de `sources/` (255 entrées,
relevé du 14/08) n'en avait fait entrer que cinq. Le blog compte aujourd'hui
404 articles, dont 262 portent une liste d'ingrédients (334 recettes) ; le
travail se fait par rubrique, une PR chacune, chaque plat repris à la main et
reformulé comme ceux du livre.

- [x] **T196a — Viandes et poissons, légumes et céréales (22/11).** 55 plats :
      les 17 articles de « Viandes et poissons » (dont les trois classiques du
      dimanche — goulasch, poulet chasseur, marmite dieppoise —, la
      bouillabaisse, les deux dindes de Noël, le waterzoï à l'avoine) et les
      27 de « Légumes et céréales » restants, dont les onze plats salés de la
      rétrospective potimarron de septembre 2026. Catalogue : 207 → 262 plats,
      0 erreur.

      **UNE ARÊTE DE PLUS, ÉCRITE PAR L'ARTICLE.** Les cupcakes au potimarron
      demandent 160 g de purée déjà cuite : la purée à l'huile d'olive de la
      même page l'émet (`puree-potimarron`), les cupcakes l'`accepts`, avec un
      `sans_reste` (250 g de potimarron à cuire). La crème de potiron au
      beaufort prend 30 cl de `bouillon-pot-au-feu`, facultatif.

      **CE QUE LE FOYER N'A PAS, DIT DANS LA FICHE.** Le robot de l'autrice
      devient le couteau (farces de dinde, « une farce, pas un velouté ») ou
      le petit blender ; le moulin à légumes de la bouillabaisse, le mixeur et
      le tamis. Le roaster, le moule à bûche, la feuille guitare, le moule haut
      de 18 cm sont hors inventaire et rien ne le vérifie. Le welsh cawl est
      encodé pour 4 (l'autrice propose de diviser par deux) : pour 8, il faut
      un chaudron de 33 cm.

      **TROIS ÉCARTS, TOUS ÉCRITS DANS L'INDEX.** Les tomates séchées
      demandent un déshydrateur (`ecartee:`). Dans la rétrospective, la tourte
      « feuilles d'automne », le meilleur des veloutés de potiron et le
      moelleux mystère étaient déjà au catalogue depuis le livre, comme les
      tranches de butternut (`note_encodage:`). Les farçous du blog, eux, ne
      sont pas ceux du livre (orge, son d'avoine, eau, parmesan) : ils entrent
      à côté.

      **AUCUNE RECETTE INVITÉE DANS CES DEUX RUBRIQUES.** Tout le blog paraît
      sous le compte de l'autrice ; les articles qui publient la recette d'un
      autre (gagnants de concours, une amie, une lectrice) se repèrent à la
      lecture et seront marqués `ecartee:` dans leur rubrique — ceux repérés
      jusqu'ici sont dans les desserts.

      La famille de garde « viande et poisson frais » reçoit les douze
      viandes et poissons crus nouveaux (2 jours au frigo, à congeler sinon).

      `sources/saines-gourmandises-blog.yaml` porte `catalogue_id:` (ou
      `catalogue_ids:`) sur chaque article saisi ; trois articles absents du
      relevé d'août y sont ajoutés. 43 ingrédients nouveaux, au rayon et
      nommés (`noms:`) ; deux types émis ont un libellé (`fondue-courgettes`,
      `peperonata`). Le test du garde-manger qui compte les plats à l'épeautre
      passe de 7 à 10 — un fait de corpus, comme il le dit.

      **UN NOM QUI DÉPENDAIT DE LA ZONE.** Le goulasch écrit « tomates
      pelées » : le stock l'affiche désormais avec son accent… sauf dans la
      zone où l'on vient de déplacer la boîte, qui disait encore « tomates
      pelees ». Le panneau d'une zone et son éditeur fabriquaient le nom des
      lignes ajoutées depuis l'id ; ils passent par `nomDeLaDenree` (T194).
      `ranger-deplacer.spec.ts` épinglait l'ancienne graphie, il dit la bonne.

- [x] **T196b — Tartes et cakes salés, entrées, pains (22/11).** 55 plats
      de plus : 30 tartes, pizzas et cakes salés (dont neuf du dossier
      céleri-rave de mars 2026 et quatre des « fromages » végétaux), 11
      entrées, 14 pains et brioches, et la confiture express d'abricots au
      miel qui accompagne l'une d'elles. Catalogue : 262 → 317 plats, 0 erreur.

      **TROIS ARÊTES DE PLUS, TOUTES SUR DES RESTES QUI EXISTAIENT.** Le
      mug-cake salé (80 g) et les petits pains au potimarron (250 g) prennent la
      `puree-potimarron` de T196a ; le céleri façon « pommes tapées » prend les
      `legumes-pot-au-feu` (c'est pour eux que l'autrice l'a inventé) ; le
      hachis de légumes-racines prend du `poulet-cuit`, facultatif. Le
      sandwich-cake laisse deux de ses six blinis, du même type que les blinis
      de 2014.

      **ÉCARTÉS, ET L'INDEX LE DIT.** La glace à la tomate crue et le granité
      au concombre demandent un blender qui pile la glace ; la tarte
      printanière à la faisselle, la pâte brisée des fainéants et la tourte la
      plus simple du monde sont déjà au catalogue depuis le livre, comme le
      marbré aux légumes-racines. Le pain aux algues de 2011 n'a pas d'étapes.

      **UN APÉRO QUI CUISINE.** Les crackers de petit épeautre mettent des
      graines de courge : ce sont celles du sachet de la demi-lune, qui perdent
      donc leur `usage: apero`, comme les pignons en septembre. Leurs tomates
      séchées sont « nature, pas à l'huile » : un autre produit
      (`tomates-sechees-nature`), le bocal garde l'usage. Les tests T40 parlent
      désormais des tomates séchées ; le compte des plats à l'épeautre passe à
      34.

      Le robot pétrisseur des brioches devient le pétrissage à la main (10 min,
      dit l'autrice) ; la machine à pain de la brioche à l'huile d'olive n'est
      pas encodée. Moules à savarin, à kouglof, à madeleines, moules hauts :
      hors inventaire, rien ne le vérifie. 18 ingrédients nouveaux.
- [x] **T196c — Desserts, gourmandises et glaces de 2011 à 2014 (22/11).** 74
      plats : gâteaux, tartes, bûches, charlottes, choux et éclairs sans beurre,
      flans, mousses, confiseries de Noël (citronnettes, truffes, chocolats
      fourrés, pâte d'amande minute, boules de neige), biscuits et cookies,
      crêpes. Catalogue : 317 → 391 plats, 0 erreur.

      **LES DEUX PREMIÈRES RECETTES INVITÉES, ÉCARTÉES ET NOMMÉES.** Le fondant
      de Noël de décembre 2012 est « d'après une recette d'Amandine Geers et
      Olivier Degorce » ; les crêpes à l'orge de la Chandeleur 2014 sont
      « les crêpes de Cathy », reprises telles quelles. Les deux portent
      `ecartee:` (ou `note_encodage:` quand l'article a d'autres plats).
      Les livres d'autres auteurs que l'autrice recommande en fin d'article ne
      sont pas des recettes invitées : seules comptent les recettes publiées.

      **CE QUI DEMANDE UNE MACHINE ABSENTE.** Une sorbetière (la crème glacée
      à la poire), un robot qui mixe des fruits ou des tomates surgelés (la
      glace « magique », la glace à la tomate, la bûche choco-framboise) :
      écartés. Les génoises aux œufs entiers fouettés jusqu'à tripler, que
      l'autrice monte au robot pâtissier, sont encodées : au fouet, c'est plus
      long, et les fiches le disent.

      **UNE ARÊTE DE PLUS.** La crème de marron maison (900 g) nourrit la coupe
      « timarronsuisse » (150 g), avec une crème de marron du commerce en
      repli. Les biscuits à la cuillère maison émettent une base
      (`biscuits-cuillere-maison`) que les charlottes et le tiramisu de la
      même page ne réclament pas encore : ils achètent les leurs.

      **DEUX FAITS DE CORPUS ONT BOUGÉ.** Les framboises sont maintenant
      cuisinées (le test du vocabulaire des courses les retire de sa liste
      « hors recette ») et 48 plats mangent l'épeautre. L'huile essentielle de
      mandarine a un id court (`essence-mandarine`) : au-delà de 24 lettres, le
      nom d'une puce de ticket tombait sur l'id. 29 ingrédients nouveaux.

- [x] **T196c2 — Desserts, gourmandises et glaces de 2015 à 2026.** 74
      plats de plus (465 au catalogue), indexés dans
      `catalogue/sources/saines-gourmandises-blog.yaml` comme les lots
      précédents : étapes reformulées, jamais recopiées.

      **TROIS INVITÉES DE PLUS, ÉCARTÉES.** La crème de groseille qui teste
      « la recette de Karen », le moelleux adapté d'Amandine Geers et Olivier
      Degorce, et le gâteau de Pâques 2026 au citron, dont la génoise est
      « empruntée » à une consœur blogueuse. Chaque écart est dit dans
      l'index (`ecartee`).

      **LES MACHINES ABSENTES, ENCORE.** Sorbetière (crème glacée poire-amande,
      SOS canicule), robot à fruits surgelés ou à glace pilée (granité
      concombre-menthe, glace à la tomate crue), déshydrateur : écartés. Les
      doublons du livre (cookies les plus simples, tourte-crumble) aussi.

      **UNE ARÊTE DE PLUS.** Le gâteau de Noël 2025 en vache prend 500 g de
      purée de potimarron pour sa ganache « rousse » : il accepte le reste du
      catalogue, avec un potimarron à cuire en repli.

      **UN FAIT DE CORPUS A BOUGÉ.** 92 plats mangent maintenant l'épeautre
      (44 de plus). 31 ingrédients nouveaux, dont gélatine, matcha, chia et
      miel de lavande.
- [x] **T196d — Le reste du blog.** 43 plats de plus (508 au catalogue) :
      les articles qui n'étaient ni plats ni desserts classés (bocaux,
      boissons, sauces, « blabla », « non classé », ingrédients, jardin), et
      une poignée de desserts que les lots précédents avaient manqués. Chaque
      article du blog a maintenant soit une fiche, soit une raison dans
      l'index ; les 112 restants sont des nouvelles, des annonces de livres
      ou des billets sans recette.

      **DES INVITÉES ÉCARTÉES DANS LA MÊME PAGE.** La crème-mousse au tofu
      soyeux (et sa variante « nuage ») est la recette de Valérie Cupillard ;
      le lait chaud à la badiane est « très librement inspiré » d'une autre
      blogueuse. Les recettes de l'autrice publiées à côté, elles, sont
      encodées.

      **TROIS ARÊTES DE PLUS.** Le lait amande-avoine laisse un okara (430 g)
      que les bannocks au comté réclament. Le bouillon d'os de volaille prend
      la carcasse d'un poulet rôti, et les flocons d'orge pilaf peuvent le
      prendre à la place de l'eau. Le kéfir à boire ensemence les « yaourts »
      de kéfir. La mousse au chocolat traditionnelle nourrit aussi le gâteau
      sans cuisson qui en réclame deux.

      **CE QUI N'EST PAS UNE RECETTE.** Les trames de repas chiffrées en
      calories, les idées sans quantités autour des galettes de sarrasin, les
      méthodes de façonnage des cookies, un article sur le matériel : écartés
      avec leur raison.

      **UN FAIT DE CORPUS A BOUGÉ.** 105 plats mangent l'épeautre (13 de
      plus). 24 ingrédients nouveaux, dont seitan, ail noir, reblochon,
      psyllium et kéfir de lait.

- [x] **T196e — Les recettes invitées du blog, créditées.** Le mot « invitées »
      de la demande visait les recettes RÉDIGÉES POUR CE DÉPÔT, pas celles
      d'autres auteurs publiées sur le blog : ces dernières reviennent, chacune
      avec son auteur dans l'en-tête de la fiche. Le fondant de Noël (d'après
      Amandine Geers et Olivier Degorce), le gâteau de Pâques 2026 (génoise de
      la blogueuse Cléa), la crème-mousse au tofu soyeux de Valérie Cupillard
      et sa variante « nuage », le lait chaud à la badiane (inspiré de
      Frédérique). Les carrés à la crème de groseille restent dehors, mais
      pour la bonne raison : ils sont déjà au catalogue depuis le livre.

- [ ] **T197 — Retirer peu à peu les recettes rédigées pour ce dépôt.** 52
      plats n'ont aucune source extérieure (37 fiches « Recette du foyer » et
      15 entrées de `_repertoire.yaml`) ; trois autres sont des mécanismes,
      pas des recettes, et restent (`gouter-des-enfants`,
      `petit-dejeuner-des-enfants`, `reste-de-la-veille`). Règle : une fiche
      ne part que quand une recette sourcée tient sa place — même rôle, même
      apport, et la même contrainte s'il y en a une. Une vague par PR, avec
      ses tests.

      **PREMIÈRE VAGUE FAITE (2026-11-23) : VINGT RECETTES RETIRÉES.** Onze
      qu'une recette sourcée couvrait déjà (poulet rôti, lentilles mijotées,
      frittata, gratin courgettes-riz, salade lentilles-feta, tarte tomates-
      moutarde, croque-monsieur-salade, hachis de lentilles, crêpes, cookies
      d'avoine, pain maison) et les neuf anciens dîners du fond. Ce qui les
      tenait est rebranché sur l'autrice :
      — le fond de roulement : dix de ses dîners, élargi de la courge, du
        poireau, du parmesan, de la sauce tomate, du lait et du soja-vanille.
        Le lait de croissance n'est plus suivi (le foyer le gère), le lait de
        coco n'y est plus (sa brique garde sa taille dans `conditionnements`).
        Trois fiches portent une adaptation du foyer en `subs` (huile et
        gingembre du dahl, fromage de la frittata, potimarron du velouté), et
        `fond.manques` compte une ligne couverte si un remplaçant est au fond.
        La règle « chacun se fait toute l'année » devient « chaque mois, au
        moins trois sont de saison » : elle cuisine avec les saisons ;
      — le pain du matin : son pain de mie au son d'avoine, celui que le foyer
        fait (`creneaux: [petit-dejeuner]`, congelé tranché en deux sachets) ;
      — le goûter puise dans ses crêpes au son d'avoine et ses cookies
        pralinés ; les replis de `cock-a-leekie` et des burgers visent son
        poulet rôti et sa mitonnée ;
      — les tests qui prenaient ces plats pour exemples prennent les siens et
        vérifient la même propriété ; celui du volume de questions vérifie ce
        que son titre promet au lieu de comparer deux totaux.
      Le retrait a révélé un vrai trou : sa souche de légumineuses propose des
      haricots rouges secs en remplaçant sans dire les dix minutes de grosse
      ébullition. L'astuce de l'étape le dit, et le garde-fou regarde
      désormais les remplaçants.

      **RESTENT 32 RECETTES SANS SOURCE** (plus les trois mécanismes), aucune
      couverte pour l'instant : chili sin carne, fajitas, gnocchis (deux),
      lasagnes, sauce et pâtes bolognaise, saumon-riz-brocoli, soupe de poule,
      couscous d'hiver, taboulé, minestrone, moussaka de lentilles, ratatouille
      minute, quiches (courgettes-yaourt, épinards-thon, poireaux), tartes
      oignons-thon et potimarron-oignons, burgers de lentilles, veloutés
      (courgettes, butternut-coco, carottes-corail, épinards-corail,
      poireaux-pommes de terre-corail), soupe chou frisé-haricots, tian de
      printemps, banana bread, compote pommes-poires, gratins de pâtes
      (tomates, brocoli-thon), omelette aux courgettes. D'autres livres de
      l'autrice les couvriraient peut-être.

## T198 — Toutes les fiches suivent toutes les règles

Demandé le 23/11 : chaque retour sur une fiche a été appliqué à la fiche qui l'avait fait naître et aux suivantes, jamais aux précédentes. Le catalogue disait donc chaque règle à moitié. Relevé des règles dans ce backlog, les commits et le README, mesure de l'écart sur les 493 plats, arbitrage du foyer, puis : un contrôle dans `verifier.py` pour chaque règle qui se vérifie, et la reprise des fiches par lots.

Les recettes rédigées pour ce dépôt n'y sont pas soumises : elles partent une à une (T197).

**Les règles tenues par le vérificateur (`verifier_harmonie`, `verifier_entetes`)**

| Règle | Origine | Écart au départ |
|---|---|---|
| Une recette a des étapes | 14/09, T76 | 0 |
| Bloc source complet ; `encoding` standard ; la page dans `work` | T73, T159 | 6 |
| L'en-tête cite la carte #26, en français | #26, T86 | 1 |
| « Pendant… » porte `parallel_with` | les lentilles du 14/09 | 4 |
| Aucune étape sans solution avec l'équipement du foyer ; pas d'appareil nommé sans `needs` | T84, T189, T196 | 6 |
| La première étape qui nomme une ligne la porte dans `uses:` | T113, T193, et le 23/11 | 59 (110 avant que le contrôle sache départager deux lignes sœurs) |
| Un nom qui se dit facultatif est `optional: true` | T186 | 4 |
| Une alternative qui a un rayon est un `subs:` | T167 | 49 (78 avant d'écarter assaisonnements, table du commerce et faux amis) |
| Pas de céleri-rave | le foyer, 23/11 | 23 |
| Une viande ou un poisson en pièces se compte (avertissement) | T188 | 11 (au pluriel, sans nombre) |

**Et par la table du commerce** : `evite: true` dans `equivalences.yaml` (huile de coco, sucre de bouleau, margarine, ghee → ce que le placard a), lu comme `potager`. Le gaufrier entre dans l'inventaire ; la machine à pain non.

**Écartées après arbitrage** : la somme des étapes égale au temps annoncé (l'app affiche déjà la somme, T91) ; le crédit de l'auteur d'origine des recettes invitées dans un champ (pas pour l'instant) ; les quantités écrites en dur dans une consigne restent, elles montrent ce qu'on prélève.

**Restent au jugement, recette par recette** : reformuler sans recopier, un geste par étape, `avec:` tiré de la page, un `role:` cité, la sécurité avant le livre.

- [x] Céleri-rave : sept plats écartés (le céleri au centre), douze où il se remplace — panais, chou-rave (que l'autrice propose), céleri branche
- [x] Machine à pain : le pain de mie p. 20 écarté ; le test des horloges pose lui-même son second producteur
- [x] Provenance et en-têtes : un `source_id`, cinq `encoding` ramenés à la phrase commune, un en-tête traduit
- [x] `parallel_with` (3 étapes, et une quatrième dont « pendant ce temps » était faux), trois « bol du robot » sans robot, quatre lignes « pour servir / pour décorer » facultatives
- [x] `uses:` à la première mention : 58 étapes de 51 plats reçoivent la ligne qu'elles nomment ; deux consignes reformulées, qui nommaient une ligne sans la verser (les parures de la bouillabaisse, le cacao des truffes). Le contrôle départage les lignes sœurs (« oignons rouges » n'est pas `oignon`, « beurre de cacao » n'est pas `cacao`)
- [x] Alternatives en `subs:` : 49 lignes de 48 plats. 34 reçoivent un remplaçant qui s'achète (miel ↔ agave, cognac → whisky, abricots → cerises, pêches…) ; 15 dont l'alternative n'a pas d'id propre ou pas la même unité gardent une note (`subs:` sans `id`). Le contrôle ignore les assaisonnements, les lignes que la table du commerce couvre, et « à défaut de rôti » (ce qu'une base chaînée remplace)
- [ ] Pièces des viandes et poissons : nombres à donner par le foyer. Le contrôle reste un avertissement : les livres donnent la pièce (« 1 poulet », « 12 sardines ») ou le poids (« 300 g de filets »), presque jamais les deux, et ce qui manque ne s'invente pas. Onze lignes au pluriel sans nombre : brandade (filets de cabillaud, 500 g), dinde de Noël (blancs, 400 g), marmite dieppoise (filets de poisson blanc, 600 g ; pavés de saumon, 300 g), paella verte (filets de poulet, 300 g), pizza ratatouille (blancs de poulet, 200 g), rillettes de maquereau (filets fumés, 350 g), terrine poulet-poireaux (blancs, 400 g), terrine de saumon (filets, 500 g), waterzoï (filets de saumon, 300 g ; de cabillaud, 400 g)

## T199 — Copier la liste pour remplir le panier du drive

Demandé le 29/11 : remplir vite le panier du drive à partir de la liste de courses. L'app ne parle pas au magasin (pas d'API publique) ; elle copie la liste sous une forme qu'un assistant branché au drive lit sans deviner, et qu'il met au panier.

- [x] « Copier pour Carrefour » sous la liste : ce qui reste à acheter (ni rangé, ni dans le sac), en trois parties — AU PANIER (produit, EAN, conditionnement du relevé), À CHERCHER (pas de référence), AILLEURS (le relevé le dit absent : marché, boucherie)
- [x] Le nombre de paquets du magasin, quand le besoin et le paquet se mesurent pareil (grammes, millilitres, pièces — « 16 × 125 g » porte les deux), ou le même contenant (« sachet » ↔ « sachet 1 kg ») ; sinon « × à juger », jamais « ×1 » au hasard. Le besoin brut suit toujours
- [x] Presse-papiers refusé : le texte s'affiche à sélectionner à la main

## T201 — Le ticket Grand Frais tel qu'il s'imprime vraiment

Un papier photographié le 02/12, passé au lecteur (`lireTicket`) recopié ligne à ligne : la somme des lignes ne tombait pas sur le total, quatre fautes, toutes dues au papier réel — le corpus de test le refaisait sans « € » :
- **le « € » collé à chaque montant cachait la tare** (« Tare 0.005 kg x 2.50 €/kg -0.02€ ») : toutes les tares perdues. Le signe est retiré avant lecture ;
- **un libellé tronqué qui finit par un tiret** (« KAKI BQTE 1KG - 3.00€ ») se lisait en remise sur la ligne d'avant, et l'article disparaissait. Un signe ne compte plus que collé au montant ;
- **le nombre SOUS la ligne** (« PATE FRAICHE X4 4 4.00 » puis « 2 x 2.00 ») restait 1 : il donne sa quantité à la ligne d'avant quand le compte tombe ;
- **le récapitulatif par vendeur sous le total** n'était pas lu : il l'est, pour les vendeurs vus plus haut.

Le test lit un papier fabriqué au même format (`tickets-corpus/grand-frais-papier-fabrique.txt`) ; ni la photo ni le texte réel ne sont versionnés.

Reste ouvert :
- **la date n'était pas sur le cliché** ; la queue du code-barres la porte, en JJMMAA et non en AAMMJJ — confirmé par le foyer (02/12). `dateDuCodeBarres` la lit ainsi pour Grand Frais, en SUGGESTION à confirmer à l'écran, comme avant ;
- **« RAYON BOUCHERIE TRADIT »** reste opaque : le talon du comptoir existe, pas encore photographié.

## T202 — Chercher par ingrédient : dans les courses, au ticket, dans le répertoire

Demandé le 12/12 : ranger les courses ou relire un ticket voulait dire défiler toute une liste pour chaque article ; et « j'ai des butternuts à manger, quelles recettes ? » n'avait pas de réponse.

- [x] Courses : un champ « Chercher dans la liste… » amincit la liste (rayons gardés, rien de réordonné), « Déjà rangés » compris ; toucher le champ sélectionne la frappe, le nom suivant remplace le précédent
- [x] Revue du ticket / de la facture : la liste déroulante des ~300 ingrédients devient un champ « autre ingrédient… » qui propose six puces (la recherche de « + Ajouter », T181) ; « pas pour la cuisine » devient une puce
- [x] Répertoire : bascule « Par nom / Par ingrédient ». Une recette répond par une de ses lignes, ou par un remplaçant de la table du commerce (le potimarron → « courge (butternut ou autre) ») ; la ligne qui a répondu est dite sous le titre. Le nom d'une ligne ne passe pas à son id : « huile d'olive (courgettes) » ne fait pas sortir toutes les recettes à l'huile d'olive. « Proposer » reste sur les titres (T80)

## T203 — La sauvegarde : toute la base dans un fichier, et retour

Relevé en prenant du recul sur l'app (19/12) : tout ce qu'elle sait — le journal de la cuisine, le stock, les relevés importés, le budget — ne vit que dans la base du téléphone. Aucun export, et la persistance du stockage n'était pas demandée : un téléphone perdu, remplacé ou réinitialisé emportait tout.

- [x] Au pied du cockpit, « Sauvegarde » : la date de la dernière, « Sauvegarder » (la feuille de partage quand le téléphone sait partager un fichier — Fichiers, AirDrop, courriel —, sinon un téléchargement), « Restaurer… » (un fichier, ce qu'il contient en mots, puis « Remplacer »). Un partage annulé ne compte pas comme une sauvegarde
- [x] Le fichier : toutes les tables, la version du schéma, la date. Un fichier d'une autre app, d'un autre format, d'un schéma plus récent ou portant une table inconnue est refusé sans rien toucher ; un schéma plus ancien se lit. La restauration est une transaction : tout ou rien
- [x] La clé de l'appareil (`magasin|cle`) ne sort jamais : c'est un secret par téléphone, elle se recolle. Une restauration garde celle qui est là, et ignore une clé glissée dans le fichier
- [x] `navigator.storage.persist()` au démarrage : la base ne doit pas être évincée quand l'espace manque
- [x] Le même fichier sert à mesurer l'usage réel : le journal date chaque geste

Le fichier se range hors du téléphone et JAMAIS dans le dépôt : il porte les données du foyer.

Reste ouvert : aucun rappel quand la dernière sauvegarde est ancienne — à voir à l'usage, une tâche du cockpit qui revient chaque mois apprend vite à ne plus être lue.

## T200 — Ni anchois ni câpres ; le comté plutôt que le cantal

Demandé le 30/11 : « on n'en mange pas » (anchois, câpres) ; « pour le cantal on préfère le comté ».

- [x] Le fond perd les anchois et les câpres ; le cantal y devient du comté (morceau de 250 g, famille « fromage en bloc »)
- [x] Quatorze recettes perdent leur ligne d'anchois ou de câpres, et les étapes qui les nommaient (barbajuans, osso buco d'été, pans bagnats, les deux pissaladières, salade César, pesto de cavolo nero — la variante sans lactose aux anchois —, gnocchis de polenta, peperonata, pasta-box, pizza ratatouille, one pot capriciosa, salade de haricots blancs, salade de pot-au-feu) ; deux mentions en passant aussi (aspic, bruschettas)
- [x] Cinq recettes passent du cantal au comté, titres compris ; la source garde son intitulé. La tomme de Savoie se remplace par du comté
- [x] `verifier.py` refuse une ligne ou un remplaçant `anchois` ou `capres`, comme le céleri-rave
- [ ] Sur le téléphone : les planchers déjà posés sur anchois, câpres et cantal restent jusqu'à ce qu'on les retire dans le Stock

## T205 — Le cercle du non chiffré : la courge, le sachet surgelé

Trouvé par l'année simulée du 19/12, **dans le monde parfait** (sans chaos) : les premiers manques réels de l'année. Un plat à la courge, un velouté d'épinards, que « Ce soir » disait « rien à acheter » jour après jour, quand la cuisine n'en avait plus.

Une denrée achetée sans poids et pesée par les recettes passe au mode non chiffré : la première recette l'**entame** sans un gramme, l'app la croit entière jusqu'au plat suivant, qui doit la finir. Or ce plat suivant ne se fait pas — faute de la denrée — et la croyance ne bouge plus : un cercle. Même piège que T149 (la pomme), T156 (la carotte), T198 (la courgette), plus le cercle.

- [x] La courge s'achète à la pièce, quinze recettes sur seize la pèsent : `POIDS_PIECE` courge 1 kg, potimarron 1,2 kg (son remplaçant dans les deux sens) — les poids du harnais
- [x] Le fond disait « sachet » tout court pour les épinards, les petits pois et les champignons surgelés, que les recettes pèsent (directement ou en remplaçant du frais) : « sachet de 1 kg », le format courant
- [x] Tests (`cercleNonChiffre.test.ts`) : une recette de 500 g laisse une demi-courge, d'un kilo la finit ; le fond dit le kilo des trois sachets ; 400 g d'épinards pris au sachet en laissent 600 g. L'exemple du paquet de taille inconnue (T134) passe aux haricots verts surgelés, toujours « sachet »
- [ ] Les haricots verts surgelés restent « sachet » : aucune recette ne les pèse aujourd'hui

## T204 — L'année simulée bousculée : le chaos (`CHAOS=1|2|3`)

Demandé le 19/12 : la simulation se confirmait elle-même — foyer parfait, recette mangée au gramme, liste achetée telle quelle, réponses justes. Une couche de chaos, tirée graine par graine, sépare ce qui se passe dans la cuisine de ce qu'on dit à l'app (rien, trop tard, ou faux). Dessinée avec un avis extérieur (Codex), relue par lui deux fois.

**Le monde simulé flattait l'app** — six fautes, trouvées en lisant les résultats, corrigées avant de conclure :
- [x] le reste sortait de nulle part : les parts rangées n'étaient pas retirées des ingrédients
- [x] le congélateur du fond ne se vidait jamais (remplaçants sans unité de recette), un bocal valait une olive
- [x] « manque réel » ignorait les remplaçants
- [x] **pas un fruit ni un légume n'avait jamais pourri** : le rayon s'appelle « primeur », l'expression du frais ne le reconnaissait pas
- [x] une seule date par denrée, remise à zéro à chaque achat : chaque achat est maintenant un lot daté, le plus ancien mangé d'abord
- [x] le hasard de la garde touchait les dates imprimées : la brique UHT tombait à soixante-dix jours

**Le chaos** :
- [x] quinze natures (table dans `sim/README.md`) : l'autre adulte qui cuisine, le changement d'avis après « Je lance ça », l'enfant malade, les jours sans app, le drive qui change un format ou manque un article, la livraison à moitié, le rangement en retard, l'achat hors liste, l'appétit, le grignotage, le midi dehors, le reste qui tourne, la réponse fausse ; trois niveaux, tirages indépendants par (graine, jour, nature), chaque accident noté
- [x] `croyance.ts` : écart moyen gradué, part des denrées fausses d'une unité, restes fantômes et invisibles en présence (type, endroit), le retour d'un trou puis une semaine après
- [x] `sim/chaos.py` : les niveaux côte à côte, le gaspillage du frais court à part

**Ce que disent douze passages de 91 jours** (trois graines par niveau), en relatif :
- **aucun plantage** ; au niveau rude, un soir sans dîner, une fois
- l'app guide de moins en moins de dîners : ~95 % (parfait) → ~72 % → ~49 % → ~29 % (rude) ; les taps baissent d'un tiers
- les manques des repas montent d'environ 40 % aux niveaux 2–3 : le frais de la semaine (banane du petit-déjeuner, œufs du midi, pommes et yaourts du goûter) — ce que le drive change, que le grignotage mange, qui pourrit. La banane manque déjà au petit-déjeuner dans le monde parfait, une quinzaine de fois par trimestre
- **la croyance se dégrade peu sous le chaos** (écart moyen +5 à 10 %) **parce qu'elle est déjà fausse dans le monde parfait** : deux denrées du fond sur trois à une unité ou plus. Le chaos n'est pas la cause principale ; l'app n'entend pas ce qui se passe
- « croit à tort » (la liste ne rachète pas ce qui manque) +40 à 60 % ; « oublie » (elle rachète ce qui est là) +35 % au niveau rude — achats hors liste, formats du drive
- **l'app ne se remet pas seule d'un trou** : l'écart au retour et une semaine après est le même, « croit à tort » monte même
- le gaspillage monte de 70 % du parfait au rude ; **dans le monde parfait déjà**, l'essentiel vient du fond qui tient longtemps (carottes, pommes de terre, échalotes, oignons rouges) : le plancher remonte plus que ce que le foyer mange avant la fin de la fenêtre — l'échalote, un filet à peine entamé, jeté à six semaines, racheté, rejeté
- restes fantômes et invisibles à peu près constants d'un niveau à l'autre, surtout « Sortir du congélo »

**Trouvé dans le monde parfait** (les manques réels lus un par un) :
- [x] le cercle du non chiffré — la courge, le sachet d'épinards : « rien à acheter » des semaines durant (T205)
- [ ] **les œufs de l'omelette du midi** (T116, hors app) : une quinzaine de midis par trimestre ; l'app croit quatre boîtes quand il reste deux œufs, et ne les remet pas sur la liste. Soit l'app débite les œufs les midis où son propre modèle ne voit pas de reste au frigo, soit un geste « Midi : omelette »
- [ ] **pas de « je n'en ai pas » là où l'on découvre le manque** — la carte du soir. La correction existe (T139), au garde-manger ; la même carte revient chaque jour
- [ ] **« Sortir du congélo » ne déplace pas le lot** (le geste est noté, le lot reste au congélo) : un changement d'avis après décongélation laisse au frigo une boîte qui tourne en deux jours, et l'app un repas congelé pour des mois
- [ ] **le plancher qui jette** : le journal sait ce qui a pourri ; un plancher qui jette deux fois de suite pourrait se proposer plus bas, ou l'app proposer le plat qui finit le filet

**Reste ouvert, côté simulation** :
- [ ] le foyer simulé ne corrige jamais l'app (ni « je n'en ai plus », ni relevé) : un taux de correction au moment du manque mesurerait ce que vaut le geste
- [ ] il ne mange jamais une carotte hors recette (crudités, goûter) : le gaspillage du bac est un plafond
- [ ] poids de pièce : le harnais et l'app divergent encore (carotte, oignon, poireau)
- [ ] revue Codex : la consommation hors app reste propre (au gramme) ; les accidents se chevauchent moins qu'en vrai ; les taux sont des ordres de grandeur, à recaler sur l'usage réel (la sauvegarde T203 en donne le journal, après les fêtes)

## T207 — « Je n'en ai plus », là où on découvre le manque

Trouvé par l'année simulée bousculée (T204), dans le monde parfait déjà : la carte du soir disait « rien à acheter » devant un bac vide, et revenait le lendemain à l'identique. La correction existait (T139), au garde-manger, trois écrans plus loin ; c'est devant le placard ouvert, la carte de 15 h ou la fiche sous les yeux, qu'on voit qu'il n'y en a plus.

- [x] Carte du soir : « il en manque ? » dans la pastille des achats nomme ce sur quoi la carte compte (`ceSurQuoiCompte` : l'id que la ligne prend vraiment — le remplaçant quand c'est lui —, ni l'assaisonnement que le catalogue tient pour toujours là, ni l'eau, ni les bases) ; un doigt sur une denrée écrit l'observation, la carte se recalcule sous lui et dit « il manque : … », ou sort de la main
- [x] Fiche : « en stock », « au garde-manger », « déjà là » se touchent ; « plus du tout » (et les poids de T167 pour ce qui se pèse) ; la ligne repasse « à acheter », ou prend son remplaçant s'il est là
- [x] `jeNenAiPlus` : la même observation que `corrigerLigne(…, 0, null)`, et l'instantané « déjà là » du créneau (`DecisionCreneau.ici`) perd l'id dans la même transaction — sans quoi la fiche disait encore « déjà là » et la liste ne le rachetait pas

Reste ouvert :
- [ ] la fiche des pâtes bolognaise montre deux puces « parmesan » : la ligne s'appelle « parmesan ou comté râpé » (id `fromage-rape`) et son remplaçant « parmesan » ; le nom court de l'original tombe sur celui du remplaçant
- [ ] le foyer simulé ne se sert pas encore du geste (T204, côté simulation) : un taux de « je n'en ai plus » au moment du manque mesurera ce qu'il vaut

## T206 — Le midi sans reste : l'omelette que personne ne tape

Trouvé par l'année simulée bousculée (T204), dans le monde parfait déjà : une quinzaine de midis par trimestre, le frigo vide et rien de cuisiné, le foyer fait une omelette et des tartines, et ne le dit pas. L'app croyait quatre boîtes d'œufs quand il en restait deux, et ne les remettait pas sur la liste. Demandé le 20/12 : « une omelette vite faite… je ne sais pas trop comment le gérer » — décidé ici, avec la critique de Codex.

- [x] Une ration du foyer, `midi-omelette-tartines` (quatre œufs pour le midi des quatre), nommée par `creneaux.yaml:midi_sans_reste` avec un `depuis` (une base neuve ne rejoue pas des mois d'omelettes) ; vérifiée par `verifier.py`
- [x] Comptée APRÈS le déjeuner, au démarrage, dans la transaction qui avance `CLE_MIDIS` et prend les restes du frigo (T146) : deux onglets ne comptent pas deux omelettes. Seulement les parts que rien n'a couvertes (`couvertureDesMidis` : cuisson, midi prévu au dîner, restes) — un reste de deux parts ne laisse qu'une part d'omelette
- [x] Une cuisson du midi gagne toujours, hors créneau comprise ; notée tard, elle efface la ration (`journaliserCuisson`). Un plat posé sur le midi et pas noté, ou un midi sauté : rien ne se compte (on ne sait pas)
- [x] La ration ne marque pas le créneau cuisiné (`dejaCuisine`, `useCuisines`, le report des posés) et ne se propose jamais (`estUneRation` : ni dans la main, ni au midi du stock)
- [x] « Pas ce midi », dit AVANT le déjeuner, vaut pour tout le midi : ni la part mise de côté au dîner (elle reste dans sa boîte, sans sa marque), ni le reste du frigo (T146), ni l'omelette. C'est le « midi dehors » de l'année simulée : les restes restaient au frigo, l'app les comptait mangés. Le cockpit offre le geste sur la ligne d'un reste tant que le midi n'est pas compté ; « remettre » un midi exclu, après coup, le compte en entier sur le frigo tel qu'il est
- [x] Cockpit : la ligne « Midi » l'annonce le matin (« omelette et tartines — 4 œufs, comptés après le déjeuner », ou « sinon, omelette et tartines » sous un midi du stock), la dit comptée l'après-midi ; « pas ce midi » l'efface (avant : rien ne se comptera ; après : l'événement part, ses parts sont gardées) et « remettre » la rallume

Reste ouvert :
- [x] les tartines prennent leur pain : la ration retire une part du lot de pain maison le plus ancien (`midi_sans_reste.du_depot`), retenue comme les lots du midi — « pas ce midi » après la rend, « remettre » la reprend, une cuisson tardive la rend avec la ration
- [ ] « pas ce midi » dit APRÈS le déjeuner ne rend pas le reste du frigo que T146 a pris ce jour-là (le cockpit n'offre le geste sur un reste qu'avant)
- [ ] le foyer simulé : mesurer l'écart sur les œufs avant/après (T204, banc chaos)

## T208 — Proposition : la boucle du drive, de la liste au placard

Demandé le 20/12 : intégrer plus simplement les courses Carrefour, faciliter la commande et le réassort, « fermer la boucle ». Proposition, pas encore du code ; revue par Codex le 20/12, et resserrée sur ce qu'elle a montré.

**Aujourd'hui** : la liste → « Copier pour Carrefour » (T199) → coller dans l'app Claude, dont le connecteur Carrefour cherche et met au panier → payer et choisir le créneau sur le site → la livraison → « Rentrer une facture drive (PDF) » (T160) → le stock.

**Où la boucle fuit** :
1. deux sauts de main (copier, changer d'app, formuler la demande) ;
2. l'app ne sait pas qu'un panier est prêt : la liste redemande ce qui y est déjà ;
3. ce qui n'est pas livré (rupture) disparaît : la facture rentre ce qui est venu, rien ne remet le reste sur la liste ;
4. un produit remplacé à la préparation arrive sous un EAN que le relevé ne connaît pas : la revue le redemande à chaque fois ;
5. le relevé (EAN, format, prix) vieillit en silence ;
6. rien ne dit quand commander.

**Ce que la revue a corrigé** :
- la feuille de partage ne supprime pas le saut d'app : une PWA ne peut ni imposer Claude comme destination, ni savoir laquelle a été choisie, et la réponse ne revient pas seule ; Safari iOS ne reçoit pas de partage entrant (`share_target`). Le raccourci iOS de Claude dans la feuille de partage existe, mais il se configure et se vérifie sur le téléphone du foyer ;
- partager une liste ne prouve rien — ni que les articles ont été trouvés, ni ajoutés, ni que le panier a été validé. Un état « en commande » posé au partage fabrique une fausse livraison attendue au premier partage raté ;
- un bloc « RETOUR » en fin de réponse est une convention de consigne, pas un format garanti ;
- un article introuvable au drive n'est pas un article « à acheter ailleurs » ;
- le rapprochement facture / panier est plus gros qu'il n'y paraît (partiels, doublons, frais et remises, remplacements, facture rentrée deux fois, créneau repoussé).

**Proposition, en marches, chacune mesurée avant la suivante** :
- [ ] **1 — le partage, à l'essai, sans toucher à la liste** : « Partager vers Claude » à côté de « Copier pour Carrefour » (qui reste le repli), avec une consigne complète — chercher toute la liste en une recherche groupée, mettre au panier, **ne jamais valider la commande**, et lister à la fin ce qui a été ajouté, remplacé, introuvable. L'état de la liste ne change pas. Une semaine d'usage, et l'on compte : partages menés au bout, gestes et temps jusqu'au panier, lignes introuvables ou remplacées, abandons.
- [ ] **2 — « c'est au panier »**, si la marche 1 sert : un état que le doigt pose (pas le partage), daté, annulable, visible sur la liste (« au panier ») — les lignes y restent, elles ne sont plus redemandées. Le retour de Claude, collé, est lu au mieux : ce qu'il ne dit pas ne change rien ; un introuvable reste « à acheter », noté « introuvable au drive ».
- [ ] **3 — la facture referme**, à la main d'abord : à l'import (T160), la revue propose de clore le panier — le livré entre au stock comme aujourd'hui ; le commandé non livré, le doigt choisit (repasse sur la liste, ou on n'en veut plus) ; un livré inconnu (remplacement) se demande une fois, et le relevé local apprend l'EAN. Frais et remises ignorés ; une facture déjà rentrée se reconnaît. Pas d'échéance automatique : un créneau se repousse, une commande s'annule.
- [ ] **4 — le rappel** : la veille du réassort, une tâche du cockpit « Commande drive : N articles », quand la liste en porte assez (le seuil et les jours de livraison dans `household.yaml`).
- [ ] **plus tard, sur preuve** : « Rafraîchir le relevé » par Claude (format, prix, disponibilité, importé dans `magasin|references`). La disponibilité et le prix sont volatils, chaque correspondance EAN / conditionnement se vérifie avant d'écraser la copie locale : on compte d'abord les références périmées et les corrections qu'elles causent.

**Ce qui ne se fait pas, et pourquoi** : l'app ne parle pas au magasin elle-même. Il n'y a pas d'API publique, et le connecteur Carrefour est lié au compte Claude : un serveur ne peut pas s'en servir. La commande se valide à la main sur le site (paiement, créneau), et c'est voulu.

**Ce que le banc dira** : la simulation (T204) compte « croit à tort » et « oublie » ; la marche 3 doit faire baisser « croit à tort » après une rupture du drive (l'accident « le drive manque un article »).

**Mise à jour du 21/12 — le foyer a choisi Claude comme interface.** Plutôt que de partager la liste vers Claude, l'app Claude la LIT : la boîte aux lettres (T214, PR #118) lui donne `lire_la_liste`, dans la même conversation que le connecteur Carrefour — « remplis mon panier avec la liste » en une phrase, sans copier ni changer d'app. La marche 1 devient donc : l'envoi de la liste à la boîte (l'interrupteur « Claude » dans l'app), « Copier pour Carrefour » restant le repli. Les marches 2 à 4 tiennent telles quelles ; la 2 peut s'écrire par Claude lui-même (une proposition « c'est au panier » que l'app confirme).

## T209 — Proposition : Claude dans l'app, au fil de la journée

Demandé le 20/12 : comment intégrer Claude dans l'application pour aider au fil des jours — « il me manque ça, je peux le remplacer par quoi ? » —, ce que l'IA change et améliore. Proposition, pas encore du code ; revue par Codex le 20/12.

**Ce que le banc a appris d'abord** : le premier défaut n'est pas la finesse des propositions, c'est que l'app n'entend pas ce qui se passe (T204 : deux denrées du fond sur trois fausses d'une unité, monde parfait compris). Un geste qui coûte moins à dire vaut plus qu'une suggestion plus fine.

**Ce que la revue a corrigé** : beaucoup de ces questions ont déjà une réponse sans modèle. « Il me manque X » : la table du commerce et les remplaçants (`retenir`, T167) et le stock rejoué la donnent souvent. « Qu'est-ce que je fais de ça ? » : la recherche par ingrédient (T202) la donne. On construit donc d'abord ces réponses-là, on note (sur le téléphone) les questions qui restent sans réponse, et c'est cette liste qui dit où un modèle sert.

**Ce que Claude peut changer, par moment de la journée** :
1. **Dire ce qui s'est passé, en une phrase** (voix ou texte) — « on a mangé dehors ce midi », « acheté deux kilos de pommes et des œufs au marché », « il reste un fond de riz » → les événements du journal (pas ce midi, entrée, observation), en une carte à confirmer. Le seul usage où le modèle n'a pas d'équivalent déterministe, et le geste qui manque le plus.
2. **« Il me manque X »**, sur la fiche — d'abord les remplaçants connus et ce qui est là ; Claude seulement quand il n'y en a pas, avec la quantité et ce que ça change à l'étape. « Prendre » écrit le remplacement sur la cuisson (`remplacements`, T167).
3. **« Qu'est-ce que je fais de ça ? »** — d'abord les recettes du catalogue (T202) ; ensuite une adaptation dite comme telle, jamais enregistrée comme recette (T197).
4. **Une photo** — le ticket que l'OCR rate, le frigo ouvert → les écrans de revue qui existent (le ticket, le relevé du dépôt). Rien n'entre sans confirmation.
5. **Le point du dimanche** — ce qui a été jeté (le journal le sait), le plancher qui jette (T204), la variété de la semaine : un paragraphe, pas un tableau.

**L'architecture, en marches** :
- [ ] **0 — les réponses sans modèle**, et « Demander à Claude » en repli quand elles sont vides : la fiche prépare un paquet de contexte (la recette, ce qui est là, les règles du foyer) et l'ouvre dans l'app Claude. La réponse ne revient pas ; un abandon ne se voit pas — c'est un essai, pas une mesure de la demande.
- [ ] **1 — un relais dans le cluster**, si les questions sans réponse reviennent. Ce n'est pas un simple proxy :
  - la clé par appareil de `/prive/` est un secret de longue durée rangé dans IndexedDB : une XSS ou un téléphone compromis la donne. Il faut donc, par clé, un plafond de fréquence (à la minute et au jour), un plafond de taille de requête, un plafond de dépense en rafale autant que mensuel, la révocation d'un appareil, et un relais qui refuse tout si sa configuration est incomplète ;
  - la clé de l'API reste dans le cluster (un Secret SOPS, comme `cle.enc.yaml`) ; liste blanche de modèles, plafond de `max_tokens`, aucun contenu journalisé ;
  - la boucle d'outils tourne dans le navigateur, sur des outils **en lecture seule** aux arguments validés (le stock rejoué, le catalogue, le journal). Le modèle n'écrit jamais : il propose des événements en sortie structurée, l'app valide leur forme et les montre en clair avant qu'un doigt les confirme ;
  - **l'injection** : noms de produits, tickets, textes de recettes, notes sont des données non fiables. Les baliser aide, ne protège pas : la barrière, ce sont les outils en lecture seule et la confirmation. Ce qui part du téléphone se décide par usage, et s'écrit.
- [ ] **2 — plus tard, si les deux premières servent** : un serveur MCP de l'intendance, pour que l'app Claude lise la liste et le stock, et écrive au journal, dans la même conversation que le connecteur Carrefour — la boucle du drive (T208) en une seule demande. Il faut ce que l'app n'a pas : une copie serveur du journal (une synchronisation) et une connexion OAuth pour claude.ai. Le gros morceau ; à décider sur l'usage réel.

**Ce que ça coûte** : la marche 0 ne coûte rien de plus que l'abonnement Claude. Pour la marche 1, le coût dépend du modèle, du cache, de la taille du contexte et du nombre de tours d'outils : on le mesure sur un petit lot de vraies questions avec les modèles candidats (coût par question, part de réponses utiles, abandons, latence, fréquence), puis on fixe le modèle et les plafonds — dans cet ordre.

**Les garde-fous** : rien n'écrit au journal sans un doigt ; pas de conseil de santé ni de nutrition infantile au-delà de la variété ; le stock et le journal restent sur le téléphone ; la clé de l'API ne quitte pas le cluster ; l'IA raccourcit les gestes existants, elle ne les remplace pas.

**Premier pas proposé** : une PR chacun — la marche 1 de T208 (le partage à l'essai, la liste intacte) et la marche 0 de T209 sur la fiche (« il me manque… » : les remplaçants connus d'abord). Une semaine d'usage, puis on relit les chiffres avant tout relais.

**Mise à jour du 21/12 — la marche 2 d'abord, sans synchronisation.** Le foyer préfère dicter à l'app Claude (« ajoute du lait », « j'ai fait les lasagnes comme ça ») que d'avoir Claude dans l'app : c'est l'usage 1 ci-dessus, et le connecteur Carrefour est dans la même conversation. La boîte aux lettres (T214, PR #118) le fait sans copie serveur du journal : Claude y dépose des propositions typées, l'app les relève et les confirme d'un doigt. Pas de relais ni de clé d'API (la marche 1 tombe) : le modèle tourne chez Claude, sur l'abonnement. Le banc des petits modèles (`serveur/eval/`) mesure la phrase → la proposition : Haiku suffit aux phrases d'une intention. Les marches 0 (« il me manque X » sur la fiche) et les usages 2 à 5 restent ouverts.

## T210 — « Sortir du congélo » déplace la boîte

Trouvé par l'année simulée avec chaos (T204) : le « Fait » du geste posait un drapeau `geste|jour|type`, et la boîte restait au congélateur de l'app. Tant qu'on mangeait le lendemain ce qu'on avait sorti, rien ne se voyait ; mais un changement d'avis laissait au frigo une boîte qui tourne en deux jours, et l'app un repas congelé pour des mois. Deux boîtes du même plat : le drapeau, qui portait un type, les dégelait toutes les deux pour la carte du soir.

- [x] le geste porte le lot proposé (`ASortir.lot.ref`, `GesteDuJour.ref`) ; « Fait » pose le drapeau et passe CE lot au frigo avec `sortiLe`, en une transaction (`db/congelo.ts`) ; un second tap ne sort pas une seconde boîte ; sans lot nommé, le plus ancien de ce type au congélateur
- [x] « Fait ✓ » décoché le soir même (Aujourd'hui) la remet au congélateur ; une boîte sortie la veille a dégelé et ne se recongèle pas
- [x] l'horloge d'un décongelé : `DECONGELE_JOURS` (2) depuis le soir de la sortie, dure comme le frigo, DLUO comprise — plus l'âge depuis la cuisson
- [x] la carte du soir : sortie ce soir, la boîte est encore gelée ; sortie hier, elle fait le dîner sans drapeau ; le drapeau de la veille ne vaut plus que pour un geste coché avant ce correctif ; « Sorti ce soir pour demain » remplace « À sortir » et n'en demande pas une seconde
- [x] le midi sans geste (T146) ne mange plus la boîte sortie pour le dîner — née il y a des semaines, elle était toujours « le plus ancien reste » ; le surlendemain, si le dîner s'est fait autrement, le midi la finit
- [x] à la cuisson, le décongelé passe devant les autres restes du frigo ; sortie ce soir, encore gelée, elle passe après
- [x] l'inventaire dit « sorti du congélo hier »
- [x] revue Codex : une vieille valeur fausse du drapeau cochait sans déplacer — corrigé
- [x] au banc (intégré avec T206 étendu, T211 et les gestes du foyer, deux graines, mondes parfait et réaliste ; avant le correctif du pain ci-dessous) : restes fantômes 2,4 → 1,0 et 2,6 → 0,8 par semaine, invisibles 1,5 → 0,6 et 1,8 → 0,7
- [x] le banc a aussi lu une régression : le pain du matin et les goûters de la fournée entraient dans « à sortir ce soir » comme des restes du dîner. Le geste mettait le pain de mie ENTIER au frigo, sur l'horloge d'un décongelé, et le cockpit le faisait jeter le surlendemain (21 pains jetés en un trimestre, contre 7). Ce que les routines prennent (`du_depot`) ne se sort plus la veille : la routine le prend au congélateur, une part à la fois. Relancé : restes jetés 31 → 19 (parfait) et 34 → 13 (réaliste), fantômes toujours bas

## T211 — Deux puces au même nom sur la fiche

Vu en relisant la fiche des pâtes bolognaise (T207) : « avec [parmesan] [parmesan] ». La ligne s'appelle « parmesan ou comté râpé » (le fromage en bloc, `fromage-rape`) et son remplaçant « parmesan » ; le nom court de l'original — ce qui précède « ou » — tombait sur celui du remplaçant. On ne savait plus laquelle on touchait, donc ce que la cuisson retirerait du stock. Le corpus en portait quatorze : la bolognaise, douze gâteaux du blog dont la « farine T110 » est du grand épeautre et que la T110 de blé remplace, et les croquettes de kasha.

- [x] quand le nom court rencontre un remplaçant, l'original prend son nom du commerce — celui sous lequel le corpus le propose le plus souvent en remplaçant (« fromage râpé », « farine de grand épeautre ») —, à défaut le nom entier de la ligne (`nomDeLOriginal`) ; la phrase qui répartit (« 200 g de …, puis 175 g de … ») dit le même mot
- [x] un test parcourt tout le corpus : aucune ligne à remplaçants n'a deux puces au même mot
- [x] les croquettes de kasha : « petits pois surgelés » pointait sur les petits pois frais (`petits-pois`) ; la ligne prend les surgelés, que le fond tient, et les frais la remplacent

## T213 — Ce que le fond permet, compté avec les équivalences

Trouvé en chiffrant une variante du fond au banc (T204) : `verifier.py` disait que retirer les poireaux frais faisait tomber les dîners « faisables avec le fond seul » de 19 à 14, alors que l'app, elle, prend le sachet surgelé pour chacune des 39 lignes « poireau ». `fond.manques` ne lisait que les remplaçants écrits sur la ligne (`subs`) ; l'export ajoute ceux de `equivalences.yaml` (T178), et c'est ce que l'app voit.

- [x] `fond.manques` lit aussi la table, comme `export_json._remplacants` : `equivalences: false` sur la ligne la refuse, `unites` la restreint, une base chaînée (`from_accepts`) n'y entre pas
- [x] La mesure du vérificateur, comptée comme l'app : 19 → 56 dîners faisables avec le fond seul, 59 → 80 à un ingrédient près (les surgelés de la table : courgettes, poivrons, aubergines, poireaux, épinards…). La promesse des dîners du fond (`fond.yaml:diners`) se vérifie de la même façon

## T212 — Le frais de la semaine qui pourrit : les poireaux, et « jetés, ou mangés ? »

Trouvé par l'année simulée (T204), dans le monde parfait déjà. Le frais `hebdo` du fond revient sur la liste chaque semaine, que la semaine d'avant ait servi ou non. Les poireaux frais (2 à 4 par semaine, T197) faisaient trois à cinq dîners par trimestre, et 3 à 5 kg partaient à la poubelle en treize semaines, sur toutes les graines. L'app ne l'apprend jamais : passé sa fenêtre (`fenetreCourte`), un lot sort du grand livre en « sans doute fini » (T137), sans qu'on sache s'il a été mangé à côté ou jeté.

- [x] Les poireaux frais quittent le fond : les 39 lignes « poireau » du corpus prennent le sachet surgelé (`equivalences.yaml`), qui y est déjà. Au banc (deux graines, mondes parfait et réaliste, gestes du foyer) : poireaux jetés 3–5 kg → 0, gaspillage de frais court 5,4 → 1,8 kg et 10,8 → 5,7 kg, « croit à tort » 0,89 → 0,43 et 1,25 → 0,72 par semaine ; les dîners aux poireaux et les dîners distincts ne baissent pas, les infaisables non plus. Le compte du vérificateur ne bouge pas (56 dîners avec le fond seul, avec T213)

Reste ouvert, pour le frais de la semaine en général :
- [ ] Quand une ligne `hebdo` revient alors que le lot d'avant est sorti par l'âge (`rejeu.finis`) et pas par une cuisson, la ligne des courses demande : « les … d'avant : jetés, ou mangés ? »
- [ ] « Mangés » : rien ne change (le plancher est juste, la consommation était invisible). « Jetés » : une observation datée ; deux « jetés » de suite sur la même denrée proposent d'en prendre moins (`jusqua` → `minimum`, puis une semaine sur deux) — un réglage du foyer, le catalogue ne bouge pas
- [ ] Le banc : mesurer avant/après, le foyer simulé répondant juste (GESTES=1)

## T214 — La boîte aux lettres : Claude parle à l'app

Demandé le 21/12 : plutôt qu'une IA dans l'app, parler ou dicter à l'app Claude — « ajoute du lait », « ce soir j'ai fait les lasagnes avec des courgettes surgelées, pour quatre », « remplis le panier avec la liste » — dans la même conversation que le connecteur du magasin. Une couche serveur est permise, « tant qu'elle est correctement protégée et documentée ». Conception : `serveur/CONCEPTION.md` ; sécurité : `serveur/SECURITE.md`.

Le journal ne se synchronise pas : une boîte aux lettres suffit. L'app y dépose la liste ; Claude y dépose des PROPOSITIONS par un connecteur MCP ; l'app les relève et rien n'entre au journal sans un doigt.

- [x] La conception, revue par Codex : onze remarques, dont trois failles reprises — la passerelle qui retirait la clé que le serveur devait revérifier (`sanitize: false` sur `/api/boite`), les jetons qui survivaient au changement de clé (ils sont liés à l'empreinte de la clé qui les a ouverts), l'écriture atomique qui n'était pas sans perte (une file unique de mutations) ; la redirection OAuth réduite à l'URI exacte de claude.ai ; la relève à la reprise de l'app, seule fiable sur un iPhone
- [x] Le serveur (`serveur/`) : OAuth 2.1 avec les gestionnaires du SDK MCP (enregistrement dynamique, PKCE S256, rafraîchissement tournant avec rejeu détecté), la page de connexion qui demande la clé d'appareil, dix outils (lire la liste, chercher une recette ou un ingrédient, proposer à la liste / une cuisson / « pas ce midi » / « plus de » / des achats, annuler), l'API de l'app ; 36 tests (la connexion de bout en bout, les outils par le vrai client MCP, cent dépôts simultanés, des journaux sans un secret)
- [x] La revue Codex du code : deux défauts moyens corrigés — la redirection non exigée à l'échange du code, deux rafraîchissements croisés qui révoquaient la lignée (le test échoue sur l'ancien code)
- [x] L'image et les manifestes (une réplique `Recreate`, un volume sauvegardé par Velero, le Secret des clés en lecture seule)
- [x] Le CI (tests du serveur, seconde image épinglée) et l'entrée des manifestes dans Flux : `serveur/deploiement/activer.patch`, appliqué (#123)
- [x] Le banc des petits modèles (`serveur/eval/`, résultats dans `RESULTATS.md`) : `claude -p` contre une boîte locale, 26 phrases du foyer. Seize cas simples : Haiku, Sonnet et Opus 32/32 chacun, liste piégée comprise (rien déposé, la ligne signalée). Huit cas durs : Sonnet et Opus 16/16, Haiku 12/16 — il oublie la seconde intention d'une phrase et garde un mot mal dicté. Deux consignes ajoutées aux instructions du serveur : Haiku 48/48 ; sur deux cas tenus à l'écart, 5/6 → 6/6, un gain mince
- [x] L'app : « Ajouter à la liste » (T215), l'interrupteur « Claude », l'envoi de la liste, la relève, l'écran des propositions (T216) ; accepter d'un geste « pas ce midi » et « plus de » (T228)
- [ ] Le déploiement : fait, et la connexion depuis claude.ai passe (27/12, sur l'ordinateur) ; reste un essai de bout en bout sur le téléphone. Ce qui était prévu : le paquet `intendance-boite` visible du cluster comme celui de l'app, la connexion depuis claude.ai (rien ne garantit que son client prenne les réponses du SDK telles quelles : un connecteur vierge, la connexion, un appel, un rafraîchissement, et les requêtes relevées si ça casse), un essai de bout en bout

## T215 — « Ajouter à la liste » : ce qu'aucun calcul ne met sur la liste

La liste se calcule — la semaine, les planchers, le fond — et « il faut du papier toilette » n'avait nulle part où aller. C'est aussi le geste que la boîte aux lettres (T214) attend pour « ajoute des pâtes à la liste » : il existe d'abord sans Claude, sur l'écran des courses.

- [x] « + À acheter » à côté de « + J'ai acheté » : le même panneau (chercher, compter, créer un produit que le catalogue ne connaît pas), sans « Rangé où ? ». Il s'ouvre sur la quantité déjà demandée ; le nom tapé garde ses accents
- [x] Une ligne voulue à la main est une décision, donc persistée : dans `reglages`, une clé `a-acheter|<ingrédient>` par ingrédient, comme les planchers — un second ajout remplace le premier, et « Annuler » remet l'ancien. (CONCEPTION de T214 disait « un événement du journal » ; une clé par ingrédient suffit, sans nouvelle sorte d'événement ni migration)
- [x] Elle sort de la liste quand quelque chose RENTRE, et rien ne l'efface : une entrée au stock du même ingrédient (alias compris), saisie après l'ajout et achetée le jour de l'ajout ou après, la satisfait — rangée depuis la liste, « J'ai acheté », ticket, facture. Un vieux ticket importé ensuite ne compte pas. Annuler l'entrée la fait revenir
- [x] Une seule ligne par ingrédient : seule, elle fait sa ligne (« ajouté à la main », ou « ajouté par Claude ») ; avec un plancher, la plus grande des deux quantités ; si la semaine la réclame déjà, la main annote (« aussi demandé à la main (2) »)
- [x] Rangée aujourd'hui, elle reste sous « Déjà rangés » ; la toucher la redemande (l'entrée au stock reste, comme pour toute ligne)
- [x] « ✕ » à côté d'une ligne qui n'existe que par la main, avec « Annuler » ; un seul toast par écran
- [x] « Copier pour Carrefour » et la revue du ticket la voient comme les autres lignes

Reste ouvert :
- retirer la part « à la main » d'une ligne que la semaine ou un plancher portent aussi (pas de ✕ là : il mentirait) ;
- le côté boîte aux lettres : une proposition `a-la-liste` acceptée appelle `ajouterALaListe(…, par: "Claude")` (suite de T214).

## T216 — La boîte aux lettres, côté app

Le serveur est T214 (#118) ; ici, ce que le téléphone en fait. Conception : `serveur/CONCEPTION.md` (§ L'app).

- [x] Écran « Claude » (`#/cuisine/claude`, ouvert depuis les courses et le cockpit) : l'interrupteur, avec ce qu'il implique (« une seule boîte pour le foyer »), l'adresse du connecteur à donner à l'app Claude, « Relever », « Déconnecter les conversations », « Éteindre sur ce téléphone », « Vider la boîte et couper Claude » (deux touchers). La clé est celle des références du magasin (T179) : rien de plus à saisir
- [x] Le relais, monté sous tous les écrans quand Claude est allumé et qu'une clé est là : relève à l'ouverture, au retour au premier plan et chaque minute visible ; envoie la liste quand elle change (une fois par minute au plus), une version déjà reçue ne repart pas. Éteint, il ne calcule rien
- [x] La liste envoyée est celle que copie « Copier pour Carrefour » — ni rangée, ni dans le sac — avec son texte. Le calcul de la liste sort de l'écran des courses (`useListeDeCourses`) : une seule définition pour l'écran et pour Claude
- [x] Une carte par proposition, la phrase entendue en dessous. « À la liste » → lignes à la main signées « ajouté par Claude » (T215) ; « Acheté » → entrée au stock, comme un ticket ; « Plus de » → sur la liste ; « Cuisiné » → « Ouvrir la recette » (la cuisson se note là, avec ce qui reste) ; « Pas ce midi » → à faire dans l'app. « C'est noté » et « Non » partout. Un id de Claude n'est cru que s'il existe ici ; sinon le nom se cherche, sinon c'est un produit nouveau — la carte le dit, et dit « compté N » quand ce qui sera écrit diffère de ce qui a été dit
- [x] Une proposition ne se joue qu'une fois : le geste et la marque « traitée » dans la même transaction ; l'accusé part ensuite, seulement si c'est ce geste-ci qui a été écrit (deux onglets), et se renvoie à la relève tant qu'il n'est pas passé
- [x] Défensif : une proposition illisible, un id hors format, un doublon d'id, une date impossible sont écartés, jamais devinés ; le texte reste du texte
- [x] Le service worker laisse `/api/` au réseau, comme `/prive/`
- [x] « Claude propose : N » en tête du cockpit, rien quand c'est zéro

Revue Codex : deux bloquants (un accusé qui pouvait contredire la décision écrite, les doublons d'id) et cinq points corrigés et testés.

Reste ouvert :
- le banc de T214 sur un vrai téléphone, après déploiement.

## T217 — Un catalogue de composants, et les gestes du soir plus courts

Demandé le 22/12 : l'interface est lourde à manier ; aller vers une bibliothèque de composants à la manière d'A2UI, et la tenir dans la durée. Défi mené avec Codex, écrans mesurés sur un foyer rempli.

**Le choix.** A2UI ne recommande pas de bibliothèque : il demande un catalogue fermé, nommé, que l'app possède. C'est `src/ui/kit`. Le comportement vient de Base UI (sans style, `onClick` et vrai DOM : les parcours et les gestes existants tiennent) ; l'allure reste « Organic ». Écartés : `@a2ui/react` (un moteur de rendu pour des écrans envoyés par un agent, ce que l'app n'a pas) ; shadcn (Tailwind à côté d'une feuille qui marche) ; MUI et Mantine (une autre allure). Coût mesuré : 29 ko compressés.

- [x] Le catalogue (12 composants), son mode d'emploi, et la garde dans `npm test` : un compte par fichier qui ne peut que descendre
- [x] Cockpit : le dîner en tête, en pleine largeur, son bouton dessous ; la pastille « Cuisine » répétée et la carte « Maison — bientôt » partent
- [x] « Proposer » rouvre toujours sur ce soir : une passe finie n'y reste plus affichée
- [x] Un plat posé : les autres passent derrière « Changer de plat »
- [x] Recettes : quarante à la fois, deux rangs par plat ; le chaînage se lit en cherchant
- [x] La tête « Cuisine / Cockpit » part : la barre du bas dit déjà les deux
- [x] 44 px pour tout bouton, et 4,6 de contraste au lieu de 3,0 pour le texte des boutons pleins
- [x] Les deux feuilles écrites à la main tiennent le focus et se ferment à Échap
- [x] Recettes : revenir d'une fiche rend la place dans la liste (elle se perdait quand la semaine arrivait après le catalogue)
- [x] `.co-crans` nommait deux choses : les points des parts s'appellent `.co-crans-parts`

Reste, dans l'ordre :
- [ ] Le budget (Courses : T220, Stock : T222, Cuisiner : T221 et T223), écran par écran, à mesure que les branches ouvertes rentrent
- [x] Cuisiner : la fiche et la mise en place montrent presque la même chose, l'une après l'autre (T221)
- [ ] Le même plat proposé à midi et le soir
- [ ] Une échelle de textes : 27 tailles aujourd'hui

## T218 — Les mots de l'écran

Accordé le 22/12. L'écran parle comme on parle à table ; le code garde ses noms (`poser`, `Fil`, `creneau`, `cellule`).

- [x] « Proposer » → « Repas » ; « Posés » → « Prévus », et poser → prévoir partout
- [x] « facettes » → « rubriques » ; « cellule » → « emplacement » ; « créneau » et « passe » → « repas »
- [x] Gardés : « Cockpit », « fournée », « lot »

## T219 — « Connect » ouvrait l'app au lieu de demander la clé

Vu le 22/12, au premier branchement réel : claude.ai ouvre `/oauth/authorize`, sur le même hôte que l'app. Là où l'app est installée, son service worker répond à toute navigation par `/index.html` ; le serveur ne voyait jamais la demande.

- [x] Une seule liste de chemins laissés au réseau (`AU_RESEAU`, `src/pwa/sw.js`) : `/prive`, `/api`, et désormais `/oauth`, `/mcp`, `/.well-known`
- [x] Un parcours avec le worker actif (`e2e/connexion-claude.spec.ts`), rouge avant la correction

## T220 — Courses, sur le catalogue

Suite de T217 : l'écran se compose avec `src/ui/kit`, et le bas de la liste s'allège.

- [x] La liste d'abord : le ticket, la clé du magasin, Claude et la remise à zéro tiennent derrière une seule ligne. « Copier pour Carrefour » reste à vue
- [x] « Ranger au stock » et « Remettre la liste à zéro » s'annulent ; ils emportaient tout le sac sans retour
- [x] Le compte dit ce qui reste à prendre, sans ce qui est déjà dans le sac
- [x] « 4 pièces », et plus « 4 pièce »
- [x] L'annonce « Annuler » ne couvre plus le dernier bouton de la page
- [x] Au catalogue : `Annulable`, `BarreDAction`, `Champ`, `Partage` ; `Depliant` a une forme discrète

## T221 — Une seule page avant le guide

La fiche (T91) et la mise en place (T112) montraient la même liste l'une après l'autre. Codex craignait qu'on perde le moment de sortir le récipient et les boîtes : la page les garde, au-dessus du déroulé.

- [x] Une page : les parts, le récipient et s'il tient, les quantités, les boîtes à prévoir, le déroulé. « Cuisiner ce plat » mène à l'étape 1
- [x] Une cuisson commencée le dit : « Reprendre à l'étape 3 »
- [x] « Le reste se garde » ne s'écrit que si la recette dit quoi garder ; la même page annonçait un reste, puis « rien à mettre de côté »
- [x] Les pastilles d'ingrédient se touchent sur 44 px
- [x] La sortie et le guide (T223)

## T222 — Stock, une ligne par denrée

« Modifier · Déplacer · Fini » sous chaque nom : une étagère de sept lignes prenait deux écrans et demi.

- [x] Une denrée tient sur une ligne, avec un seul geste visible : « Fini », « Ranger » tant qu'elle n'a pas de place, « Congeler » quand elle presse. Toucher la ligne ouvre le compte et le reste
- [x] Tout s'annule : « Fini », un compte corrigé, un déplacement, une étagère recomptée. Avant, seuls les lots du frigo se rattrapaient
- [x] « Tout recompter » passe sous la liste ; les cotes de l'étagère ne s'affichent plus
- [x] Les réglages : les − et + font 44 px
- [x] Au catalogue : `Compteur` ; `Depliant` a un détail, `Section` un geste
- [ ] Le plan et les pastilles de signal restent hors du catalogue : aucun autre écran n'en a

## T223 — Les minuteurs suivent la cuisson

Lancer l'eau, passer à la sauce : le minuteur de l'eau disparaissait avec son étape. On ne voyait plus ce qu'il restait, et « Arrêter » n'était que sur l'étape quittée.

- [x] Un minuteur qui tourne se lit en tête de chaque étape ; le toucher ramène à la sienne
- [x] Fini, il se dit et s'arrête d'où l'on est. Passer à la suite l'éteint
- [x] L'app rouverte réarme tous les minuteurs, plus seulement celui de l'étape lue
- [x] Le plat terminé, ses minuteurs s'arrêtent
- [x] La fin de recette : les réponses restent sous le pouce, et l'écran est au catalogue, avec `Choix`
- [ ] Au réveil de l'app, le son ne se réarme pas sans un doigt (limite du navigateur) : seul le bandeau revient

## T224 — Le stock dit la sorte et l'unité, là où on range

Dit le 27/12, devant le placard : des spaghetti ajoutés se lisaient en double, ni l'unité ni la sorte ne se choisissaient, l'étagère ouverte n'était pas celle où l'on ajoutait, et rien ne permettait de partager le stock.

- [x] Le doublon : l'écran dessinait une ligne par ligne du relevé et y écrivait le total de l'ingrédient. Les lignes viennent maintenant des lots, une par sorte ; « Fini » sur l'une ne touche plus l'autre
- [x] La sorte (`variete`) : proposée d'un doigt (`rayons.yaml:sortes`) ou écrite, retenue ensuite. « spaghetti » trouve les pâtes. Les recettes n'y regardent pas
- [x] L'unité : paquet, bocal, pièce… avec son contenu, ou en vrac (kg, L). Le plancher compte alors le contenu, pas l'emballage
- [x] Les yaourts se comptent en pots et le jambon en tranches (`rayons.yaml:pieces`) : un pack de seize valait 1. Une recette qui pèse retire des tranches ; le nombre se tape
- [x] Un compte fait aujourd’hui gagne sur la ration du jour : seize pots comptés le soir en affichaient douze
- [x] « Sorte, unité » sur une ligne déjà là ; deux lignes de la même sorte n'en font plus qu'une (événement `precision`)
- [x] « + Ajouter ici » sous l'étagère ouverte ; le bouton du haut suit aussi, une fois un meuble touché
- [x] « Tout recompter » compte par sorte, et seulement cette étagère
- [x] « Partager mon stock avec Claude » : le texte passe par la feuille de partage du téléphone, ou se copie
- [x] La liste de courses dit la sorte (T225)
- [x] Les tickets disent la sorte (T226)
- [x] L'année simulée relancée (T230)

## T225 — La liste de courses dit la sorte et l'unité

La suite de T224 : ce qu'on veut acheter se dit comme ce qu'on a.

- [x] « + À acheter » demande la sorte et l'unité, avec le même panneau que le stock. « spaghetti » trouve les pâtes
- [x] Une ligne par sorte : ranger les penne laisse les spaghetti sur la liste. Une entrée qui ne dit pas sa sorte répond à toutes
- [x] Une sorte voulue répond au plancher : « il manque 2 pâtes » et « 2 spaghetti » font deux paquets, pas quatre ; ce qui manque encore garde sa ligne sans sorte
- [x] Les yaourts du fond se lisent en pots (« 24 pots »). Le jambon s'achète en barquette et rentre en tranches
- [x] Ranger garde la sorte et l'unité au stock ; redemander repart de la dernière unité choisie
- [x] « Copier pour Carrefour » : si le relevé connaît une autre sorte, la ligne passe dans « à chercher » au lieu d'emporter le mauvais produit
- [x] Au stock, deux kilos de pommes se lisaient « 2 1s » : ce qui s'achète en vrac n'a pas d'emballage
- [x] Des pots rentrés par la liste ne valent pas un compte : la ration du jour se mange quand même (trouvé par l'année simulée)
- [ ] Une ligne que la semaine porte garde sa quantité : la main l'annote, elle ne l'augmente pas

## T226 — Le ticket et la facture disent la sorte, et comptent les pots

- [x] « SPAGHETTI N5 500G » propose les pâtes, sorte spaghetti ; « FARINE T65 », « THON HUILE OLIVE » aussi. Un libellé muet reste sans sorte : on ne devine pas
- [x] La sorte se corrige sur la ligne, et se retient avec le libellé
- [x] « X16 », « 16X125G », « 4 TR » rentrent en pots et en tranches ; un poids se divise. Sans rien de lisible, le pack du fond, ou le nombre corrigé la dernière fois
- [x] « 3X80G » fait trois boîtes ; il en comptait une
- [x] Des penne au ticket ne cochent pas les spaghetti de la liste
- [x] `PORT_E2E` : deux copies du dépôt peuvent tester en même temps

## T227 — La clé se colle là où l'on allume Claude

Vu le 27/12 : branché sur l'ordinateur, pas sur le téléphone. Sans clé, l'écran « Claude » renvoyait aux courses, dans un bloc replié, et rien ne disait que Safari et l'icône de l'écran d'accueil ne partagent pas leurs données.

- [x] L'écran « Claude » demande la clé lui-même : la coller et allumer, un seul geste. La boîte l'essaie d'abord (`GET /api/boite/etat`) ; refusée ou injoignable, rien ne s'écrit et la clé d'avant reste
- [x] Une clé que la boîte ne prend plus se redemande au même endroit
- [x] Dans Safari sur iPhone, une phrase dit d'ouvrir l'app par son icône
- [x] Un seul appareil allumé : l'écran le dit (une boîte, mais une cuisine par appareil)
- [x] L'écran « Claude » n'a plus rien dessiné à la main ; les propositions passent avant les réglages

## T228 — Claude pour toute la cuisine

Demandé le 27/12 : « pourquoi limiter Claude aux courses ? ». La première version ne laissait sortir que la liste, par prudence ; Claude ne savait ni ce qu'il reste ni ce qui est prévu, et trois gestes sur cinq renvoyaient à un autre écran. Conception et sécurité : `serveur/`.

- [x] L'app envoie sa cuisine avec la liste : le stock par porte et par sorte, les plats prêts, le menu des sept jours, les plats que le stock permet. L'app calcule, le serveur répète. Ni le journal, ni les prix, ni les parts de chacun ; l'écran « Claude » énumère ce qui part
- [x] Quatre lectures de plus pour Claude (le stock, le menu, que cuisiner, une recette entière) et trois propositions (corriger le stock, le menu, un reste fini) ; une cuisson dit où va le reste
- [x] Chaque carte s'écrit d'un doigt et dit l'avant et l'après : « 8 œufs → 3 œufs ». « Pas ce midi », « plus de » et la cuisson aussi, remplacements compris
- [x] Une quantité dite se lit dans l'unité de la denrée (« une douzaine d'œufs » ajoutait douze boîtes), par pots et par tranches là où l'app compte ainsi, et pour la sorte dite
- [x] Elle vaut à l'heure où elle a été dite : une cuisson notée depuis se retire ensuite
- [x] « Des spaghettis » trouve les pâtes, dans l'app et chez Claude
- [x] Le banc : seize phrases de cuisine de plus, dont un stock piégé. Sonnet 42/42, Haiku 41/42 ; il a fait renommer un champ que Haiku cassait (`serveur/eval/RESULTATS.md`)

Revue Codex : quatre points, corrigés et testés — des millilitres d'une denrée pesée devenaient des grammes, un envoi raté attendait le prochain changement, un envoi en vol remplissait la boîte qu'on venait de vider, le 31 février passait pour le 3 mars.

Reste ouvert :
- [ ] La liste : passer la sorte et l'unité à « Ajouter à la liste » quand T225 (#131) sera fusionnée
- [ ] Poser un reste ou un plat du congélo au menu depuis Claude : seul un plat à cuisiner se pose
- [ ] Une recette hors catalogue ne décompte rien ; la carte le dit

## T229 — Un placard plein nourrit toujours quelqu'un

Vu le 27/12, un jour sans courses : « Aucun dîner ne se fait ce soir » devant une cuisine fournie. Il manquait un oignon, et aucune recette n'emploie la sauce en bocal, la ratatouille en boîte ni les légumes surgelés.

- [x] Sans plat faisable, « Il ne manque qu'une chose » : trois plats au plus, à un article secondaire, prêts à l'heure. La règle de T185 tient : dès qu'un plat se fait sans achat, ils repassent derrière « Voir plus »
- [x] « Sans recette » : jusqu'à trois repas rapprochés de ce qui est là (un féculent, un légume, de quoi tenir), quand la main n'est pas pleine. Rien n'entre au catalogue (T197) : ni étapes, ni durée
- [x] Le cockpit nomme la même chose que l'écran qu'il ouvre
- [x] Un repas sans recette ne se décompte pas du stock : « il en manque ? » dit ce qu'on a fini. Fait : « On mange ça » écrit un événement `sansRecette` (ni plat ni cuisson), rejoué comme une cuisson, qui occupe le créneau et s'annule (annonce, ou bouton sur l'écran fait). Règle de débit (tête de `depannage.ts`) : une unité par denrée comptée à l'unité ; `FECULENT_G × parts` pour un féculent pesé ; le lot entier pour un féculent non pesé
- [x] Le fromage et les légumes surgelés ne partent plus en entier : un lot pesé perd `FROMAGE_G` (20 g) / `LEGUME_G` (75 g) × parts, jamais plus que ce qui reste, et reste entamé ; non pesé (rentré sans poids, même si le fond dit la taille du paquet), il s'ouvre au premier repas et se finit au suivant (`entame` dans la prise). Conserves, bocaux, poisson et féculents : règle inchangée ; un ancien `{ ingredient }` se rejoue à l'identique
- [ ] Le jambon et les œufs n'y entrent pas : deux tranches ne nourrissent pas la table, et le compte n'est pas toujours en pièces

## T230 — L'année simulée, relancée

Huit trimestres (deux graines, foyer parfait et réaliste) et une année entière.

- [x] Le téléphone simulé se rallume le matin : sans ce réveil, un midi sur huit ouvrait « Ce repas n'est plus là ». Un défaut du banc, pas de l'app
- [x] Le banc compte les pots comme l'app : vingt-quatre pots valent six packs
- [x] Un sachet que nulle recette ne nomme se comptait 750 fois au prix d'un : la dépense simulée d'avant était fausse
- [x] Elle a trouvé une régression de T225 avant sa fusion : des pots rentrés par la liste sautaient la ration du jour. Corrigée, les manques reviennent au niveau d'avant

Une année entière : aucun plantage, aucun soir sans rien, 98 % des dîners par l'app (foyer parfait). Ce qu'un trimestre ne montrait pas :

- [x] D'avril à fin mai, la banane est le seul fruit de la semaine : la pomme sort de saison fin mars, la pêche et l'abricot n'entrent qu'en juin
- [ ] Les trois quarts du gaspillage sont des denrées de garde, d'abord les carottes, les pommes de terre et les oignons : le fond remonte plus haut que ce qui se mange (carottes et pommes de terre baissées en T231 ; restent les oignons)

## T231 — Moins de réserves, plus de fruits

Décidé le 27/12, d'après l'année simulée (T230).

- [x] Carottes et pommes de terre remontent à 1,5 kg au lieu de 2,5 ; toujours 1 kg au moins
- [x] La pomme de garde s'achète jusqu'en mai ; les fraises de mai à juillet, le melon de juin à septembre, avec les pêches et les abricots
- [x] Le goûter prend d'abord le fruit le plus fragile, 150 g quel qu'il soit
- [x] Vérifié sur une année simulée, avec et sans : goûters sans fruit 113 → 65 (avril et mai : 54 → 10), carottes et pommes de terre jetées 25 → 15 kg
- [x] Les pêches au demi-kilo : au kilo, l'été en jetait trois fois plus sans mieux garnir les goûters
- [ ] Le melon se jette encore un peu : l'année simulée ne le mange ni en entrée ni au dîner, à revoir à l'usage
- [ ] De novembre à mars, encore 40 goûters sans fruit, souvent la veille des courses
- [ ] Les cerises n'y sont pas : le noyau

## T232 — Un déjeuner qui en est un, et des parts qui comptent juste

Vu au téléphone les 27 et 28/12.

- [x] « Pour 5,5 ce soir » à une table de 2,5 : lire un autre plat lui prêtait les parts et le facteur du plat prévu, demain midi compris. Le cuisiner notait 5,5 parts mangées
- [x] La fiche du plat prévu sépare la table et demain midi
- [x] Au midi, ce qui se fait en une demi-heure passe d'abord : l'écran proposait une tarte d'une heure et un mijoté
- [x] Un reste ou un plat sans rien qui tienne au corps dit avec quoi le compléter, parmi ce qui est là
- [x] Une quarantaine de plats faisables sans courses se cachaient sous « Voir plus », titre « Avec des courses ». Deux boutons, qui disent ce qu'ils cachent
- [x] Cinq gâteaux sucrés se proposaient au dîner, faute de créneau
- [x] Le cockpit et « Repas » ne nomment pas toujours le même déjeuner : deux classements (T234)
- [ ] Ce qui complète un reste ne se décompte pas du stock

## T233 — La liste de courses lit le stock

Vu au téléphone le 28/12 : la liste redemandait ce qu'il y avait déjà.

- [x] La semaine ne voyait que le relevé d'origine : un surgelé ajouté à la main, ou rentré des courses, restait à acheter. « Ce soir », lui, disait « rien à acheter »
- [x] « Il y en a » n'est pas « il y en a assez » : la liste demande ce qui manque, plat après plat
- [x] Ranger un article ne l'efface pas : il passe sous « Déjà rangés »
- [x] « Vous en voulez 24 » à côté de « 36 pots » : le seuil et la cible. La ligne dit « il en reste 4 pots sur 36 »
- [x] Deux boîtes de 115 g comptaient pour 1,7 boîte de 135 g
- [x] Un zéro venu de la ration estimée se disait sûr
- [x] Ce que l'app n'a jamais compté est une question, à part : « J'en ai » ou « Il en faut ». La copie pour le drive le met aussi à part

## T234 — Un seul déjeuner

- [x] Le cockpit nomme la première carte du midi de « Repas » ; son classement à part a disparu
- [x] Le midi de « Repas » ne reprend plus le plat du dîner (T217 ne valait que pour le cockpit)
- [x] Au midi, ce qui se fait avec le stock passe d'abord, même un jour de courses

## T235 — Combien de parts ?

Demandé le 28/12 : changer la quantité sur la fiche, comme sur Marmiton.

- [x] « − n + » en tête de la fiche, avant de cuisiner : les ingrédients, les étapes et le récipient suivent
- [x] Sur le plat prévu, le réglage reste, et la liste de courses achète pour cette quantité
- [x] Cuisiné, le stock descend de ce qu'on a fait et les restes grossissent d'autant
- [x] Un plat bâti sur un objet entier (un poulet) va de lot en lot
- [ ] Des invités devant un plat qui se garde : la fiche compte la table habituelle, le surplus en restes. « Rien gardé » le corrige à la fin

## T236 — Le midi à son heure

Vu le 28/12 : un parcours de bout en bout, vert le matin, rouge l'après-midi.

- [x] La ration du midi sans reste portait l'heure d'ouverture de l'app : les œufs rentrés après le déjeuner étaient comptés mangés à midi

## T237 — Retirer un article de la liste

Demandé le 28/12, avec le geste des messages du téléphone.

- [x] Toute ligne se glisse vers la gauche et découvre « Retirer » ; le geste s'annule
- [x] Retiré, l'article se tait une semaine. Il revient avant si un plat en demande plus, ou si on le redemande à la main
- [x] « Retirés de la liste », en bas, le remet, ou cesse d'en garder d'avance
- [x] Le cockpit compte la même liste ; la copie pour le drive et Claude aussi

## T238 — « En ajouter » ne faisait rien

- [x] La liste des denrées à suivre s'ouvrait sous tout ce qui est déjà suivi, hors de vue. C'est une feuille, avec une recherche
