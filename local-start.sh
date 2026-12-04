#!/usr/bin/env bash
# Lance l'application en local avec Docker Compose et attend qu'elle réponde.
#   ./local-start.sh          démarre (build compris)
#   ./local-start.sh down     arrête (les données restent dans le volume pgdata)
#   ./local-start.sh reset    arrête ET efface la base (repart des données de démo)
set -euo pipefail
cd "$(dirname "$0")/infra/docker"

case "${1:-up}" in
  down)  docker compose down; exit 0 ;;
  reset) docker compose down -v; exit 0 ;;
esac

docker compose up --build -d

# Rejoue le script SQL (idempotent) : une base déjà créée reçoit les nouvelles tables (ex. users).
docker compose exec -T db psql -q -U devops -d tasksdb -v ON_ERROR_STOP=1 < ../db/init_db.sql

echo -n "Attente du backend"
for _ in $(seq 1 60); do
  if curl -fs http://localhost:3000/ready >/dev/null; then
    echo " OK"
    echo "Frontend : http://localhost:5173  (compte de démo : demo / DevOps2027!)"
    echo "API      : http://localhost:3000/tasks"
    echo "Logs     : cd infra/docker && docker compose logs -f"
    exit 0
  fi
  echo -n "."; sleep 2
done
echo; echo "Le backend ne répond pas, voir : docker compose logs backend" >&2
exit 1
