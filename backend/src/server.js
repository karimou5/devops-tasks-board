import pg from 'pg';
import { createApp } from './app.js';

for (const name of ['DATABASE_URL', 'JWT_SECRET']) {
  if (!process.env[name]) {
    console.error(`${name} manquante`);
    process.exit(1);
  }
}

// Sur Render on utilise l'URL interne de la base. Pour une URL externe,
// ajouter ?sslmode=require à DATABASE_URL (TLS vérifié, pas désactivé).
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
// Une connexion inactive coupée par le serveur ne doit pas faire tomber l'API.
pool.on('error', (err) => console.error('PostgreSQL :', err.message));

const app = createApp(pool, { corsOrigin: process.env.CORS_ORIGIN || '*', jwtSecret: process.env.JWT_SECRET });
const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => console.log(`API DevOps Tasks Board sur le port ${port}`));

// Arrêt propre quand Docker/Kubernetes/Render envoie SIGTERM.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    console.log(`${signal} reçu, arrêt`);
    server.close(() => pool.end().finally(() => process.exit(0)));
  });
}
