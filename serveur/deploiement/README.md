# Activer la boîte

Deux changements attendent, ensemble, dans [`activer.patch`](activer.patch) :

1. **le CI** (`.github/workflows/image.yml`) : les tests du serveur dans le
   job `test`, puis la seconde image (`ghcr.io/chapellu/intendance-boite`)
   construite et épinglée dans `k8s/boite.yaml` avec celle de l'app ;
2. **`k8s/kustomization.yaml`** : les trois manifestes de la boîte
   (`boite.yaml`, `httproute-boite.yaml`, `securitypolicy-boite.yaml`).

POURQUOI À PART. Le jeton qui a poussé cette branche n'a pas le droit de
toucher aux workflows (la portée `workflow` de GitHub). Les manifestes restent
hors de Flux tant que le CI ne construit pas l'image : sans elle, le pod
attendrait une image qui n'existe pas.

```sh
git apply serveur/deploiement/activer.patch
git add .github/workflows/image.yml k8s/kustomization.yaml
git commit -m "Activer la boîte aux lettres (T214)"
git push
```

LES PREMIÈRES MINUTES (revue Codex). Le commit qui active la boîte porte
encore `intendance-boite:latest`, qui n'existe pas tant que le CI n'a pas
publié : le pod attend l'image (`ImagePullBackOff`), puis le CI épingle le SHA
et Flux le relance. Rien d'autre n'est touché — l'app est un autre pod. Pour
ne pas voir cette attente : appliquer d'abord la partie CI du patch, puis la
`kustomization` une fois le tag épinglé.

Puis, après le premier passage du CI sur `main` : le paquet
`intendance-boite` doit être lisible par le cluster comme celui de l'app
(visibilité du paquet sur GHCR), et le connecteur s'ajoute dans claude.ai
(`serveur/README.md`, « Déployer »).
