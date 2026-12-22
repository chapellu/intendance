# La boîte aux lettres (T214) — une image à part de celle de l'app.
#
# LE CONTEXTE EST LA RACINE DU DÉPÔT (`docker build -f serveur/Dockerfile .`) :
# l'image embarque la même `public/cuisine-data.json` que l'app. Les deux se
# construisent au même commit, donc disent le même catalogue.
#
# Deux étages : le premier compile ; le second ne garde que `dist/` et les
# dépendances de production. Il tourne en `node` (uid 1000), sur un système de
# fichiers en lecture seule — seul `/data` (le volume) s'écrit.
FROM node:22-alpine AS build
WORKDIR /app
COPY serveur/package.json serveur/package-lock.json ./
RUN npm ci
COPY serveur/tsconfig.json ./
COPY serveur/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY serveur/package.json ./
COPY public/cuisine-data.json ./cuisine-data.json
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
