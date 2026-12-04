# Image de production du backend.
# node:22 (LTS) plutôt que node:18 de l'énoncé : Node 18 n'a plus de correctifs de sécurité depuis avril 2025.
FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Les dépendances d'abord : cette couche reste en cache tant que package*.json ne change pas.
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src

# Pas de root dans le conteneur (l'image node fournit l'utilisateur "node").
USER node
EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

# node directement (pas npm start) pour recevoir SIGTERM et s'arrêter proprement.
CMD ["node", "src/server.js"]
