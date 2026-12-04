// Test d'intégration contre un vrai PostgreSQL initialisé par infra/db/bootstrap_db.sh.
// Ignoré si DATABASE_URL n'est pas définie (la CI la fournit via un service postgres).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { createApp } from '../src/app.js';

const url = process.env.DATABASE_URL;

test('API + PostgreSQL : données de démo puis persistance d\'une tâche', { skip: !url && 'DATABASE_URL absente' }, async () => {
  const pool = new pg.Pool({ connectionString: url });
  const server = createApp(pool, { jwtSecret: 'secret-integration' }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(`${base}/ready`)).status, 200);

    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ username: 'demo', password: 'DevOps2027!' }),
    });
    assert.equal(login.status, 200, 'le compte de démo se connecte');
    const auth = { authorization: `Bearer ${(await login.json()).token}` };

    const projects = await (await fetch(`${base}/projects`, { headers: auth })).json();
    assert.ok(projects.length >= 3, 'les projets de démo sont présents');

    const title = `Test intégration ${Date.now()}`;
    const created = await fetch(`${base}/tasks`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...auth },
      body: JSON.stringify({ title, project_id: projects[0].id, priority: 'haute' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).project_name, projects[0].name);

    const tasks = await (await fetch(`${base}/tasks`, { headers: auth })).json();
    assert.ok(tasks.some((t) => t.title === title), 'la tâche créée est relue depuis la base');
  } finally {
    server.close();
    await pool.end();
  }
});
