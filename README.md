# DevOps Tasks Board

[![CI/CD](https://github.com/karimou5/devops-tasks-board/actions/workflows/ci-cd.yml/badge.svg)](https://github.com/karimou5/devops-tasks-board/actions/workflows/ci-cd.yml)

Mini kanban des tâches DevOps / DevSecOps, application 3 tiers (React, Node.js/Express, PostgreSQL)
menée du laptop au cloud : Docker Compose, Kubernetes (Minikube), CI/CD GitHub Actions, Render.

| Environnement | URL |
| --- | --- |
| Frontend Render | https://devops-tasks-board-rm2q.onrender.com |
| API Render | https://devops-tasks-board-api.onrender.com/tasks |
| Local (Compose) | http://localhost:5173 (API : http://localhost:3000) |
| Kubernetes | `minikube service frontend-service` (NodePort 30080) |

**Compte de démonstration : `demo` / `DevOps2027!`** (bouton « Remplir » sur la page de connexion).

> Render gratuit : le backend s'endort après 15 min sans trafic, le premier appel prend jusqu'à ~1 min
> (l'interface l'indique). La base gratuite expire 30 jours après sa création (voir [Restauration](#restauration-de-la-base)).

## Architecture

```mermaid
flowchart LR
  dev[Développeur] -- git push main --> gh[GitHub]
  gh --> ci[GitHub Actions<br/>lint, tests, build, images]
  ci -- bootstrap_db.sh --> rdb[(PostgreSQL managé<br/>Render)]
  ci -- deploy hooks --> rapi
  ci -- deploy hooks --> rweb

  subgraph Render
    rweb[Static Site React] -- HTTPS + CORS --> rapi[Web Service Express]
    rapi -- URL interne --> rdb
  end

  subgraph Local["Local : Docker Compose ou Minikube"]
    nginx[frontend<br/>nginx + build React] -- /api --> api[backend<br/>Express x2]
    api --> pg[(PostgreSQL<br/>volume / PVC)]
  end
```

Trois tiers, mêmes images partout :

- **Frontend** : React 19 + Vite. En conteneur, nginx (non root) sert le build et relaie `/api` vers le
  backend, donc le navigateur n'appelle qu'une seule origine. Sur Render, Static Site qui appelle l'API
  par `VITE_API_URL`.
- **Backend** : Express 5 + `pg`. API REST, validation des entrées, requêtes paramétrées, arrêt propre sur `SIGTERM`.
  Authentification par jeton JWT : `/projects` et `/tasks` refusent toute requête sans jeton valide.
- **Base** : PostgreSQL. Schéma et données de démo dans un seul script idempotent, `infra/db/init_db.sql`.

### API

| Méthode | Route | Rôle |
| --- | --- | --- |
| GET | `/health` | Liveness : le process répond (ne touche pas la base). Renvoie aussi le commit déployé. |
| GET | `/ready` | Readiness : 200 si PostgreSQL répond, 503 sinon. |
| POST | `/auth/login` | `{ username, password }` -> `{ token, user }`. 401 si identifiants faux. |
| GET | `/projects` | Liste des projets. |
| GET | `/tasks` | Liste des tâches avec le nom du projet. |
| POST | `/tasks` | Crée une tâche (`title` obligatoire, `project_id`, `type`, `priority`, `status`). |
| PATCH | `/tasks/:id` | Change le statut (déplacement dans le kanban). |

## Authentification

1. La page de connexion envoie identifiant et mot de passe à `POST /auth/login`.
2. Le backend relit l'utilisateur dans la table `users` et compare le mot de passe avec son hash **scrypt**
   (sel aléatoire, comparaison en temps constant). Le mot de passe n'est jamais stocké en clair.
3. S'il est bon, le backend renvoie un **JWT** signé avec `JWT_SECRET`, valable 8 h.
4. Le frontend garde la session dans `localStorage` et envoie `Authorization: Bearer <jeton>` à chaque appel.
5. Sans jeton, avec un jeton expiré ou signé avec une autre clé : réponse 401, retour à la page de connexion.

Un compte inconnu et un mauvais mot de passe donnent la même réponse et le même temps de calcul : on ne peut
pas deviner quels comptes existent. `JWT_SECRET` vient de l'environnement (Compose, Secret Kubernetes,
variable Render), jamais du code de production. Ajouter un compte :
`node backend/scripts/hash-password.js 'mot de passe'` puis insérer le hash dans `users`.

## Choix techniques

| Choix | Pourquoi |
| --- | --- |
| Node 22 au lieu de 18 | Node 18 n'a plus de correctifs de sécurité depuis avril 2025. |
| Build multi-étapes + nginx pour le frontend | L'image finale ne contient ni Node ni les sources, seulement des fichiers statiques. `npm run dev` reste disponible pour développer. |
| Conteneurs non root, `readOnlyRootFilesystem`, `capabilities: drop ALL` | Réduit l'impact d'une faille dans le conteneur. |
| `/health` séparé de `/ready` | Une panne de PostgreSQL retire le backend du trafic (readiness) sans le faire redémarrer en boucle (liveness). |
| `init_db.sql` idempotent | Le même script initialise Compose, Kubernetes, la CI et Render, et peut être rejoué sans doublons. |
| Déploiement Render déclenché par la CI | Render n'auto-déploie pas : un commit qui casse lint ou tests n'arrive jamais en production. |
| Base Render en URL interne pour le backend | Trafic privé dans le réseau Render ; seule la CI utilise l'URL externe (TLS). |
| CORS limité à l'URL du frontend | L'API Render n'accepte les appels navigateur que depuis notre frontend. |

## Structure

```
devops-tasks-board
├── backend/            API Express (src/, test/, Dockerfile)
├── frontend/           React + Vite (src/, Dockerfile, nginx.conf.template)
├── infra/
│   ├── docker/         docker-compose.yml
│   ├── k8s/            Deployments, Services, ConfigMap, Secret, PVC
│   └── db/             init_db.sql, bootstrap_db.sh
├── .github/workflows/  pipeline CI/CD (exécuté)
├── .gitlab-ci.yml      même pipeline au format GitLab (demandé par l'énoncé)
├── render.yaml         Blueprint Render (infrastructure cloud)
├── local-start.sh      lancement Docker Compose
└── K8S-start.sh        lancement Minikube
```

## Prérequis

Git, Node.js 22, Docker (avec `docker compose`), kubectl, Minikube, `psql` (pour la restauration).

```bash
git --version && node -v && docker --version && kubectl version --client && minikube version && psql --version
```

## Lancement local (Docker Compose)

```bash
./local-start.sh            # build + démarrage, attend que l'API réponde
./local-start.sh down       # arrêt (les données restent dans le volume)
./local-start.sh reset      # arrêt + suppression de la base (repart des données de démo)
```

Frontend http://localhost:5173, API http://localhost:3000/tasks. Au premier démarrage, PostgreSQL exécute
`infra/db/init_db.sql` (monté dans `/docker-entrypoint-initdb.d`). Si le port 5432 est déjà pris sur la
machine : `DB_HOST_PORT=55432 ./local-start.sh`.

Développement sans conteneur pour le code : `cd backend && DATABASE_URL=... npm run dev`, puis
`cd frontend && npm run dev` (Vite relaie `/api` vers `localhost:3000`).

## Lancement Kubernetes (Minikube)

```bash
./K8S-start.sh              # démarre Minikube si besoin, build, déploie, attend les pods
minikube service frontend-service
./K8S-start.sh delete       # supprime l'application
```

Le script :

1. démarre Minikube (`--driver=docker --container-runtime=docker`, nécessaire pour `minikube docker-env`) ;
2. `eval $(minikube docker-env)` puis construit `tasks/backend` et `tasks/frontend` directement dans le Docker
   de Minikube (`imagePullPolicy: Never`, pas de registre) ;
3. crée la ConfigMap `db-init` depuis `infra/db/init_db.sql` ;
4. `kubectl apply -f infra/k8s`, redémarre backend et frontend pour prendre les nouvelles images, attend les rollouts.

| Ressource | Contenu |
| --- | --- |
| `configmap.yaml` (`tasks-config`) | `API_URL` du frontend, `PORT` du backend, `DB_HOST` / `DB_PORT` / `DB_NAME` (sans identifiants) |
| `secret.yaml` (`tasks-secret`) | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `DATABASE_URL` complète, `JWT_SECRET` (valeurs de démo Minikube) |
| `postgres-deployment.yaml` | PostgreSQL + PVC 1 Gi, stratégie `Recreate`, sondes `pg_isready` |
| `backend-deployment.yaml` | 2 réplicas, liveness `/health`, readiness `/ready`, limites CPU/mémoire |
| `frontend-deployment.yaml` | 2 réplicas nginx, sondes HTTP |
| `*-service.yaml` | `frontend-service` NodePort 30080, backend et postgres en ClusterIP (internes) |

Vérifications utiles :

```bash
kubectl get pods,svc,pvc
kubectl logs deploy/backend
kubectl delete pod -l app=postgres   # la tâche ajoutée est toujours là après redémarrage (PVC)
```

> Le Secret est versionné parce que ce sont des valeurs de démo locales. En production on ne versionne
> pas de secret (Sealed Secrets, External Secrets, Vault, ou variables de la plateforme comme sur Render).

## Pipeline CI/CD (GitHub Actions)

`.github/workflows/ci-cd.yml`, lancé sur chaque push et pull request vers `main` :

| Job | Ce qu'il fait |
| --- | --- |
| `lint_backend` | ESLint + `npm audit` des dépendances de production (échoue sur une faille haute ou critique) |
| `test_backend` | PostgreSQL en service, `bootstrap_db.sh` joué deux fois (preuve d'idempotence), tests unitaires + intégration |
| `build_frontend` | Build Vite, artefact `frontend-dist` |
| `build_docker_images` | Build des deux images, démarrage réel (db + backend + frontend) et appel de `/api/tasks` à travers nginx |
| `deploy_render` | Sur `main` seulement, si tout est vert : met la base Render à jour (`bootstrap_db.sh`), déclenche les deploy hooks, attend que `/health` renvoie le commit poussé, puis tests de fumée sur l'API et le frontend |

Configuration du dépôt (Settings > Secrets and variables > Actions) :

| Nom | Type | Valeur |
| --- | --- | --- |
| `RENDER_DEPLOY_HOOK_BACKEND` | secret | Deploy hook du Web Service (Render > Settings > Deploy Hook) |
| `RENDER_DEPLOY_HOOK_FRONTEND` | secret | Deploy hook du Static Site |
| `RENDER_DATABASE_URL` | secret | URL **externe** de la base Render |
| `RENDER_BACKEND_URL` | variable | `https://devops-tasks-board-api.onrender.com` |
| `RENDER_FRONTEND_URL` | variable | `https://devops-tasks-board-rm2q.onrender.com` |

Tant que `RENDER_BACKEND_URL` n'existe pas, le job de déploiement est sauté (le reste du pipeline tourne).

## Déploiement Render

Infrastructure décrite dans `render.yaml`, région Frankfurt, offre gratuite :

- **Base** `devops-tasks-db` : PostgreSQL 16 managé.
- **Backend** `devops-tasks-board-api` : Web Service Node, `rootDir: backend`, `node src/server.js`,
  health check `/health`. Variables : `DATABASE_URL` (URL interne de la base), `CORS_ORIGIN` (URL du frontend),
  `JWT_SECRET` (64 caractères aléatoires, `openssl rand -hex 32`),
  `PORT` fourni par Render.
- **Frontend** `devops-tasks-board` : Static Site, `npm ci && npm run build`, publie `dist`,
  `VITE_API_URL` = URL du backend, réécriture `/* -> /index.html`.

Mise en place depuis zéro : Render > New > Blueprint > ce dépôt, puis renseigner les secrets GitHub
ci-dessus. Ensuite chaque `git push` sur `main` déploie après validation du pipeline.

## Restauration de la base

`infra/db/bootstrap_db.sh` crée les tables et insère les données de démo si la base est vide.
Il est idempotent : sans risque sur une base déjà remplie.

```bash
DATABASE_URL="<URL externe Render>" ./infra/db/bootstrap_db.sh
```

La base gratuite actuelle expire le **3 janvier 2027**. Procédure quand une base Render expire :

1. Render > New > PostgreSQL (Free, Frankfurt, base `tasksdb`, utilisateur `devops`).
2. Backend Render > Environment : `DATABASE_URL` = nouvelle **URL interne**.
3. GitHub > secret `RENDER_DATABASE_URL` = nouvelle **URL externe**.
4. Redéployer : relancer le workflow (Actions > CI/CD > Run workflow) ou pousser sur `main`.
   Le job `deploy_render` exécute `bootstrap_db.sh` avant de déployer, donc la base est recréée automatiquement.
   (À la main : `DATABASE_URL=<URL externe> ./infra/db/bootstrap_db.sh`.)
5. Vérifier : se connecter avec `demo` / `DevOps2027!` sur le frontend, les 8 tâches de démo s'affichent.

## Tests

```bash
cd backend
npm run lint
npm test                                              # unitaires (fausse base)
DATABASE_URL=postgres://devops:devops@localhost:55432/tasksdb npm test   # + intégration sur une vraie base
```

Les tests unitaires couvrent les routes, la validation, les erreurs SQL (500 sans fuite de détail) et
la clé étrangère inconnue, la connexion (bon et mauvais mot de passe, compte inconnu) et le refus des jetons absents
ou falsifiés. Le test d'intégration se connecte avec le compte de démo, crée une tâche et la relit depuis PostgreSQL.

## Sécurité (DevSecOps)

- Aucun secret de production dans le dépôt : variables Render et secrets GitHub.
- Mots de passe hachés avec scrypt, JWT à algorithme imposé (HS256) et durée limitée, routes métier protégées.
- Requêtes SQL paramétrées, validation des entrées, corps JSON limité à 10 ko, erreurs internes masquées.
- Conteneurs non root, système de fichiers en lecture seule pour le backend, capacités Linux retirées.
- `npm audit` bloquant dans la CI, en-têtes de sécurité nginx, CORS restreint en production.
- Base locale publiée sur `127.0.0.1` uniquement ; dans Kubernetes, PostgreSQL et l'API restent en ClusterIP.
