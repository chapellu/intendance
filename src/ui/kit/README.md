# Le catalogue de composants

Tout écran se compose avec ce qui est ici. Le principe est celui d'[A2UI](https://a2ui.org) :
un catalogue fermé, nommé et décrit, où l'on choisit au lieu de redessiner. A2UI
ne recommande pas de bibliothèque ; il demande que l'app possède son catalogue.

Le comportement difficile (piège du focus, Échap, clavier, annonces) vient de
[Base UI](https://base-ui.com), sans aucun style. L'allure reste celle
d'« Organic » (`src/styles/organic.css`). Base UI ne s'importe nulle part ailleurs.

| Composant | Quand |
|---|---|
| `Bouton` | Un geste. `primaire` pour LE geste de l'écran, `secondaire` pour une autre voie, `discret` pour le reste. |
| `LienBouton` | Aller ailleurs, avec l'allure d'un bouton. |
| `Feuille` | Une saisie ou un choix qui monte du bas, puis se referme. |
| `Depliant` | Ce qu'on ne montre pas d'abord, et qui s'ouvre sur place. `discret` en bas d'écran. `geste` : ce qu'on fait de cette ligne, dans son cadre (une carte). Sans rien dedans, ni flèche ni toucher. |
| `Annulable` | « C'est fait — Annuler », après un geste qui coûterait à refaire. Un par écran. |
| `BarreDAction` | Le geste de l'écran, collé sous le pouce d'une liste qui défile. |
| `Pied` | Le geste d'un écran plein, sous ce qui défile (la fiche, le guide). |
| `Fichier` | Choisir un ou plusieurs fichiers (PDF, photo) : `accepte`, `plusieurs`, `capture`, `occupe` pendant la lecture. |
| `Choix` | Une réponse parmi quelques-unes, toutes à vue. |
| `Puce` | Une réponse qui s'allume, parmi des suggestions qui changent (le ticket). |
| `Compteur` | − n + : un petit nombre entier. |
| `Champ` | Une ligne à saisir ; `secret` pour une clé, `decimal` pour un montant (`invalide` le signale), `date` pour un jour, `mois` pour un mois AAAA-MM (`min`, `max` en bornes), `lignes` pour une saisie sur plusieurs lignes (une liste collée), `suggestions` pour proposer des textes à un texte libre, `court` pour quelques chiffres (une quantité), étroit mais toujours 44 px de haut. |
| `Liste` | Un choix parmi beaucoup, derrière un seul champ (le sélecteur du téléphone). |
| `Segments` | Deux à quatre façons de voir la même chose. |
| `TexteACopier` | Un texte à emporter, quand la copie a été refusée. |
| `Recherche` | Une liste qui s'amincit à la frappe. |
| `Ligne` | Une ligne de liste : nom, précision, montant à droite ; touchable avec `onClick`. |
| `Zone` | Un bloc entier qui se touche (une carte, un chiffre) : il se dessine dedans, la zone fait 44 px au moins. |
| `Barre` | Une proportion découpée en parts (obligatoire, essentiel, plaisir, épargne ; payé, devis), décorative. |
| `Jauge` | Un remplissage en pourcentage avec un repère, ou prolongé d'un second remplissage plus pâle (`puis` : ce qui est fait, puis ce qui est à faire), décoratif. |
| `Titre` | Le titre de l'écran. Un seul de niveau 1. |
| `Section` | Un bloc nommé, avec au plus un geste au bout du titre. |
| `Note` | Une phrase d'accompagnement. `annonce` quand elle répond à un geste : elle se dit, et se montre si elle tombait sous le bord. |
| `Vide` | Rien à montrer : ce qu'il y aurait ici, et comment l'y mettre. |
| `Pile` | L'espace entre des blocs superposés : `s`, `m`, `l`. |
| `Partage` | Deux gestes de même poids, à parts égales. |
| `Rangee` | Des gestes côte à côte. |

## Les règles

- Un geste `primaire` par décision. Le doigt a 44 px de haut, partout.
- Aucun composant ne prend `className` ni `style`. S'il manque une variante,
  elle s'ajoute ici, avec un nom qui dit à quoi elle sert.
- Un composant entre au catalogue quand un deuxième écran en a besoin.

## La garde

`garde.test.ts` tourne avec `npm test`, donc en CI. Il compte par fichier les
éléments bruts, les `style=`, les classes `btn` et les tailles de texte en dur,
et les compare à `plafonds.json`. Le compte ne peut que descendre. Quand il
descend : `npm run garde`, et on commite les nouveaux plafonds.

**Un plafond ne se relève pas pour faire passer un test.** La seule exception est
la fusion d'une branche ouverte avant le catalogue.
