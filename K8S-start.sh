#!/usr/bin/env bash
# Déploie l'application dans Minikube : build des images, ConfigMap SQL, manifests, attente.
#   ./K8S-start.sh           déploie (ou redéploie après un changement de code)
#   ./K8S-start.sh delete    supprime l'application (la base persiste dans le PVC tant qu'on ne le supprime pas)
set -euo pipefail
cd "$(dirname "$0")"

if [ "${1:-}" = "delete" ]; then
  kubectl delete -f infra/k8s --ignore-not-found
  kubectl delete configmap db-init --ignore-not-found
  exit 0
fi

for tool in minikube kubectl docker; do
  command -v "$tool" >/dev/null || { echo "$tool introuvable" >&2; exit 1; }
done

minikube status >/dev/null 2>&1 || minikube start --driver=docker --container-runtime=docker

echo "==> Build des images dans le Docker de Minikube"
eval "$(minikube docker-env)"
docker build -t tasks/backend:latest ./backend
docker build -t tasks/frontend:latest ./frontend

echo "==> ConfigMap db-init depuis infra/db/init_db.sql"
kubectl create configmap db-init --from-file=infra/db/init_db.sql --dry-run=client -o yaml | kubectl apply -f -

echo "==> Application des manifests"
kubectl apply -f infra/k8s

# Même tag "latest" : on force le redémarrage pour prendre les images qu'on vient de construire.
kubectl rollout restart deployment/backend deployment/frontend

echo "==> Attente des déploiements"
for d in postgres backend frontend; do
  kubectl rollout status "deployment/$d" --timeout=180s
done

# Rejoue le script SQL (idempotent) : une base déjà créée reçoit les nouvelles tables (ex. users).
kubectl exec -i deploy/postgres -- sh -c 'psql -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1' < infra/db/init_db.sql

kubectl get pods,svc
echo
echo "Frontend : $(minikube service frontend-service --url)"
echo "(ou : minikube service frontend-service pour l'ouvrir dans le navigateur)"
echo "Compte de démo : demo / DevOps2027!"
