# Étape 1 : build Vite (HTML/CSS/JS statiques).
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
# "/api" : le navigateur appelle le même hôte, nginx relaie vers le backend.
ARG VITE_API_URL=/api
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

# Étape 2 : nginx sans root pour servir le build. L'image finale ne contient ni Node ni les sources.
# (L'énoncé lance "npm run dev" : bien pour développer, pas pour livrer.)
FROM nginxinc/nginx-unprivileged:1.29-alpine
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
# Adresse du backend vue depuis le conteneur, injectée au démarrage (compose, ConfigMap Kubernetes).
ENV API_URL=http://backend:3000
# Expose le DNS de /etc/resolv.conf au gabarit (variable NGINX_LOCAL_RESOLVERS).
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
EXPOSE 8080
