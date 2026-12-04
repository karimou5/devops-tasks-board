// URL de l'API, figée au build par Vite.
// - Docker / Kubernetes : "/api", relayé par nginx vers le backend (variable API_URL du conteneur).
// - Render (Static Site) : VITE_API_URL = URL publique du backend, ex. https://xxx.onrender.com
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

async function request(path, options = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: { 'content-type': 'application/json', ...options.headers },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.details?.join(', ') || body?.error || `HTTP ${res.status}`);
  return body;
}

export const api = {
  get: (path) => request(path),
  post: (path, data) => request(path, { method: 'POST', body: JSON.stringify(data) }),
  patch: (path, data) => request(path, { method: 'PATCH', body: JSON.stringify(data) }),
};
