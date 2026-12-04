import express from 'express';
import cors from 'cors';
import { requireAuth, signToken, verifyPassword } from './auth.js';

const VERSION = process.env.RENDER_GIT_COMMIT || process.env.APP_VERSION || 'dev';

export const STATUSES = ['todo', 'doing', 'done'];
export const PRIORITIES = ['basse', 'normale', 'haute', 'critique'];
export const TYPES = ['general', 'ci_cd', 'securite', 'infra', 'monitoring'];

const TASK_COLUMNS = `t.id, t.title, t.description, t.type, t.priority, t.status,
  t.project_id, p.name AS project_name, t.created_at, t.updated_at`;

// Valide le corps de POST /tasks. Retourne { errors } ou { task }.
export function validateTask(body = {}) {
  const errors = [];
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title) errors.push('title est obligatoire');
  else if (title.length > 200) errors.push('title fait 200 caractères maximum');

  const type = body.type ?? 'general';
  const priority = body.priority ?? 'normale';
  const status = body.status ?? 'todo';
  if (!TYPES.includes(type)) errors.push(`type doit valoir ${TYPES.join(', ')}`);
  if (!PRIORITIES.includes(priority)) errors.push(`priority doit valoir ${PRIORITIES.join(', ')}`);
  if (!STATUSES.includes(status)) errors.push(`status doit valoir ${STATUSES.join(', ')}`);

  let projectId = null;
  if (body.project_id !== undefined && body.project_id !== null && body.project_id !== '') {
    projectId = Number(body.project_id);
    if (!Number.isInteger(projectId) || projectId < 1) errors.push('project_id doit être un entier positif');
  }

  const description = typeof body.description === 'string' ? body.description.trim() || null : null;
  if (description && description.length > 2000) errors.push('description fait 2000 caractères maximum');

  if (errors.length) return { errors };
  return { task: { title, description, project_id: projectId, type, priority, status } };
}

// db : tout objet qui expose query(sql, params) comme un pg.Pool (injecté pour les tests).
export function createApp(db, { corsOrigin = '*', jwtSecret } = {}) {
  if (!jwtSecret) throw new Error('jwtSecret obligatoire');
  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: corsOrigin === '*' ? '*' : corsOrigin.split(',').map((o) => o.trim()) }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/', (_req, res) => {
    res.json({ name: 'devops-tasks-board-api', endpoints: ['/health', '/ready', '/auth/login', '/projects', '/tasks'] });
  });

  // Liveness : le process répond. Ne touche pas la base, sinon une panne
  // PostgreSQL ferait redémarrer le backend en boucle pour rien.
  // version = commit déployé (RENDER_GIT_COMMIT est fourni par Render) : la CI s'en sert
  // pour vérifier que le nouveau code est bien en ligne.
  app.get('/health', (_req, res) => res.json({ status: 'ok', version: VERSION }));

  // Readiness : prêt à servir du trafic seulement si la base répond.
  app.get('/ready', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ready' });
    } catch {
      res.status(503).json({ status: 'db_unavailable' });
    }
  });

  app.post('/auth/login', async (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string' || !username || !password) {
      return res.status(400).json({ error: 'validation', details: ['username et password sont obligatoires'] });
    }
    const { rows } = await db.query('SELECT id, username, password_hash FROM users WHERE username = $1', [
      username.trim(),
    ]);
    const user = rows[0];
    // Même réponse pour un compte inconnu et un mauvais mot de passe.
    if (!(await verifyPassword(password, user?.password_hash))) {
      return res.status(401).json({ error: 'identifiants_invalides' });
    }
    res.json({ token: signToken(user, jwtSecret), user: { id: user.id, username: user.username } });
  });

  // Tout ce qui suit exige d'être connecté.
  app.use(['/projects', '/tasks'], requireAuth(jwtSecret));

  app.get('/projects', async (_req, res) => {
    const { rows } = await db.query('SELECT id, name, description FROM projects ORDER BY id');
    res.json(rows);
  });

  app.get('/tasks', async (_req, res) => {
    const { rows } = await db.query(
      `SELECT ${TASK_COLUMNS} FROM tasks t LEFT JOIN projects p ON p.id = t.project_id
       ORDER BY t.created_at DESC, t.id DESC`,
    );
    res.json(rows);
  });

  app.post('/tasks', async (req, res) => {
    const { errors, task } = validateTask(req.body);
    if (errors) return res.status(400).json({ error: 'validation', details: errors });
    try {
      const { rows } = await db.query(
        `WITH inserted AS (
           INSERT INTO tasks (title, description, project_id, type, priority, status)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *
         )
         SELECT ${TASK_COLUMNS} FROM inserted t LEFT JOIN projects p ON p.id = t.project_id`,
        [task.title, task.description, task.project_id, task.type, task.priority, task.status],
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      if (err.code === '23503') return res.status(400).json({ error: 'validation', details: ['project_id inconnu'] });
      throw err;
    }
  });

  // Bonus UI : déplacer une carte d'une colonne à l'autre du kanban.
  app.patch('/tasks/:id', async (req, res) => {
    const id = Number(req.params.id);
    const status = req.body?.status;
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'validation', details: ['id invalide'] });
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ error: 'validation', details: [`status doit valoir ${STATUSES.join(', ')}`] });
    }
    const { rows } = await db.query(
      `WITH updated AS (
         UPDATE tasks SET status = $1, updated_at = now() WHERE id = $2 RETURNING *
       )
       SELECT ${TASK_COLUMNS} FROM updated t LEFT JOIN projects p ON p.id = t.project_id`,
      [status, id],
    );
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    res.json(rows[0]);
  });

  app.use((_req, res) => res.status(404).json({ error: 'not_found' }));

  // Express 5 transmet ici les erreurs des handlers async. On ne renvoie jamais
  // le détail SQL au client.
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'json_invalide' });
    console.error(err);
    res.status(500).json({ error: 'internal_error' });
  });

  return app;
}
