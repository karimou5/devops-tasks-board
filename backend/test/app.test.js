import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, validateTask } from '../src/app.js';
import { hashPassword, signToken } from '../src/auth.js';

const SECRET = 'secret-de-test';
const AUTH = { authorization: `Bearer ${signToken({ id: 1, username: 'demo' }, SECRET)}` };

// Fausse base : enregistre les requêtes et renvoie ce qu'on lui demande.
function fakeDb(handler = () => ({ rows: [] })) {
  const calls = [];
  return {
    calls,
    async query(sql, params) {
      calls.push({ sql, params });
      return handler(sql, params);
    },
  };
}

async function withServer(db, fn) {
  const server = createApp(db, { jwtSecret: SECRET }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    server.close();
  }
}

const json = (body, headers = AUTH) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json', ...headers },
  body: JSON.stringify(body),
});

test('GET /health répond ok sans toucher la base', async () => {
  const db = fakeDb();
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    assert.equal((await res.json()).status, 'ok');
    assert.equal(db.calls.length, 0);
  });
});

test('GET /ready renvoie 503 si la base est injoignable', async () => {
  const db = fakeDb(() => {
    throw new Error('ECONNREFUSED');
  });
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/ready`);
    assert.equal(res.status, 503);
  });
});

test('GET /tasks renvoie les lignes de la base', async () => {
  const rows = [{ id: 1, title: 'Ajouter un scan SAST', status: 'todo' }];
  await withServer(fakeDb(() => ({ rows })), async (base) => {
    const res = await fetch(`${base}/tasks`, { headers: AUTH });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), rows);
  });
});

test('POST /tasks refuse un titre vide sans écrire en base', async () => {
  const db = fakeDb();
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/tasks`, json({ title: '   ' }));
    assert.equal(res.status, 400);
    assert.equal(db.calls.length, 0);
  });
});

test('POST /tasks insère une tâche valide avec des paramètres SQL', async () => {
  const db = fakeDb((_sql, params) => ({ rows: [{ id: 9, title: params[0], status: params[5] }] }));
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/tasks`, json({ title: ' Mettre en place un livenessProbe ', project_id: '2' }));
    assert.equal(res.status, 201);
    assert.deepEqual(db.calls[0].params, ['Mettre en place un livenessProbe', null, 2, 'general', 'normale', 'todo']);
  });
});

test('POST /tasks traduit une clé étrangère inconnue en 400', async () => {
  const db = fakeDb(() => {
    throw Object.assign(new Error('fk'), { code: '23503' });
  });
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/tasks`, json({ title: 'x', project_id: 999 }));
    assert.equal(res.status, 400);
  });
});

test('PATCH /tasks/:id refuse un statut inconnu et renvoie 404 si absente', async () => {
  await withServer(fakeDb(), async (base) => {
    const bad = await fetch(`${base}/tasks/1`, { ...json({ status: 'archived' }), method: 'PATCH' });
    assert.equal(bad.status, 400);
    const missing = await fetch(`${base}/tasks/1`, { ...json({ status: 'done' }), method: 'PATCH' });
    assert.equal(missing.status, 404);
  });
});

test('une erreur SQL inattendue donne 500 sans fuite de détail', async () => {
  const db = fakeDb(() => {
    throw new Error('relation "tasks" does not exist');
  });
  await withServer(db, async (base) => {
    const res = await fetch(`${base}/projects`, { headers: AUTH });
    assert.equal(res.status, 500);
    assert.deepEqual(await res.json(), { error: 'internal_error' });
  });
});

test('validateTask rejette les valeurs hors liste', () => {
  const { errors } = validateTask({ title: 'ok', type: 'x', priority: 'y', status: 'z', project_id: -1 });
  assert.equal(errors.length, 4);
});

test('les routes métier exigent un jeton valide', async () => {
  const db = fakeDb();
  await withServer(db, async (base) => {
    assert.equal((await fetch(`${base}/tasks`)).status, 401);
    const forged = signToken({ id: 1, username: 'demo' }, 'autre-secret');
    assert.equal((await fetch(`${base}/projects`, { headers: { authorization: `Bearer ${forged}` } })).status, 401);
    assert.equal(db.calls.length, 0);
  });
});

test('POST /auth/login : bon mot de passe -> jeton, mauvais ou compte inconnu -> 401', async () => {
  const password_hash = await hashPassword('DevOps2027!');
  const db = fakeDb((_sql, [username] = []) => ({ rows: username === 'demo' ? [{ id: 1, username, password_hash }] : [] }));
  await withServer(db, async (base) => {
    const ok = await fetch(`${base}/auth/login`, json({ username: 'demo', password: 'DevOps2027!' }, {}));
    assert.equal(ok.status, 200);
    const { token } = await ok.json();
    assert.equal((await fetch(`${base}/tasks`, { headers: { authorization: `Bearer ${token}` } })).status, 200);

    assert.equal((await fetch(`${base}/auth/login`, json({ username: 'demo', password: 'faux' }, {}))).status, 401);
    assert.equal((await fetch(`${base}/auth/login`, json({ username: 'inconnu', password: 'x' }, {}))).status, 401);
    assert.equal((await fetch(`${base}/auth/login`, json({ username: 'demo' }, {}))).status, 400);
  });
});
