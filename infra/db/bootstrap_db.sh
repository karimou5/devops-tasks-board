#!/usr/bin/env bash
# Crée (ou recrée) le schéma et les données de démo dans la base pointée par DATABASE_URL.
# Idempotent : sans danger sur une base déjà initialisée.
#
#   DATABASE_URL="postgres://user:mdp@hote:5432/tasksdb" ./infra/db/bootstrap_db.sh
set -euo pipefail

: "${DATABASE_URL:?Définir DATABASE_URL (URL externe de la base Render, ou locale)}"
SQL_FILE="$(cd "$(dirname "$0")" && pwd)/init_db.sql"

command -v psql >/dev/null || { echo "psql introuvable (paquet postgresql-client)" >&2; exit 1; }

echo "Initialisation de la base..."
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -q -f "$SQL_FILE"

echo "Contrôle :"
psql "$DATABASE_URL" -At -c "SELECT 'projets : ' || count(*) FROM projects" \
                        -c "SELECT 'tâches  : ' || count(*) FROM tasks"
