# intendance

- **Interface** : tout se compose avec le catalogue `src/ui/kit` (mode d'emploi :
  `src/ui/kit/README.md`). Pas de `<button>`, `<input>`, `style=` ni classe `btn` à la
  main, pas d'autre bibliothèque de composants. S'il manque un composant ou une
  variante, l'ajouter au catalogue. `npm test` le vérifie ; ne pas relever un
  plafond pour passer.
- **Migrer en passant** : qui touche un écran encore à l'ancienne migre ce qu'il
  touche, puis lance `npm run garde`.
- **Dépôt public** : le mécanisme seulement, jamais de donnée du foyer.
- **Avant de pousser** : `npm run typecheck`, `npm test`, `npm run e2e`.
