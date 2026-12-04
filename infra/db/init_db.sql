-- DevOps Tasks Board : schéma + données de démo.
-- Idempotent : on peut le rejouer sur une base existante sans rien casser
-- ni dupliquer les données (utilisé par bootstrap_db.sh et par la CI à chaque déploiement).

CREATE TABLE IF NOT EXISTS projects (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(100) NOT NULL UNIQUE,
  description TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS tasks (
  id          SERIAL PRIMARY KEY,
  title       VARCHAR(200) NOT NULL,
  description TEXT,
  project_id  INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  type        VARCHAR(20) NOT NULL DEFAULT 'general'
              CHECK (type IN ('general', 'ci_cd', 'securite', 'infra', 'monitoring')),
  priority    VARCHAR(20) NOT NULL DEFAULT 'normale'
              CHECK (priority IN ('basse', 'normale', 'haute', 'critique')),
  status      VARCHAR(20) NOT NULL DEFAULT 'todo'
              CHECK (status IN ('todo', 'doing', 'done')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Comptes de connexion. Mot de passe haché avec scrypt (sel aléatoire), jamais stocké en clair.
CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      VARCHAR(50) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);

-- Compte de démonstration (public, documenté dans le README) : demo / DevOps2027!
-- Hash généré par : cd backend && node scripts/hash-password.js 'DevOps2027!'
INSERT INTO users (username, password_hash) VALUES
  ('demo', 'scrypt$dabdba53fa65c90c3dc6d5abaf019336$61e8543452af01ee7dab8e374437b9270bf130b7bdf81ff6c747f5d9a0ef497de0fa947297268000196f6a27cb8099e8b4669c0dca5c30662aba3e038f88c644')
ON CONFLICT (username) DO NOTHING;

INSERT INTO projects (name, description) VALUES
  ('DevOps Tasks Board', 'Le projet fil rouge : app 3 tiers du laptop au cloud'),
  ('Plateforme CI/CD',   'Pipelines GitHub Actions, build et déploiement continu'),
  ('Sécurité DevSecOps', 'Scans, secrets, durcissement des conteneurs')
ON CONFLICT (name) DO NOTHING;

-- Les tâches de démo ne sont insérées que si la table est vide :
-- on ne réinjecte pas de démo par-dessus les vraies tâches.
INSERT INTO tasks (title, description, project_id, type, priority, status)
SELECT d.title, d.description, p.id, d.type, d.priority, d.status
FROM (VALUES
  ('Dockeriser l''API backend', 'Dockerfile multi-étapes, utilisateur non root', 'DevOps Tasks Board', 'infra', 'haute', 'done'),
  ('Écrire le docker-compose', 'db + backend + frontend avec healthcheck Postgres', 'DevOps Tasks Board', 'infra', 'normale', 'done'),
  ('Mettre en place un livenessProbe', 'Sonde /health sur le backend dans Minikube', 'DevOps Tasks Board', 'monitoring', 'haute', 'doing'),
  ('Ajouter un readinessProbe', 'Sonde /ready qui vérifie la connexion à PostgreSQL', 'DevOps Tasks Board', 'monitoring', 'normale', 'todo'),
  ('Configurer CI/CD avec GitHub Actions', 'lint, tests, build, déploiement Render', 'Plateforme CI/CD', 'ci_cd', 'critique', 'doing'),
  ('Déployer le frontend sur Render', 'Static Site avec VITE_API_URL', 'Plateforme CI/CD', 'ci_cd', 'haute', 'todo'),
  ('Ajouter un scan SAST', 'Analyse statique du code à chaque push', 'Sécurité DevSecOps', 'securite', 'haute', 'todo'),
  ('Sortir les mots de passe du code', 'Secrets Kubernetes et variables Render', 'Sécurité DevSecOps', 'securite', 'critique', 'done')
) AS d(title, description, project_name, type, priority, status)
JOIN projects p ON p.name = d.project_name
WHERE NOT EXISTS (SELECT 1 FROM tasks);
