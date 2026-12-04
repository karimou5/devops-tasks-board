// URL de l'API, figée au build par Vite.
// - Docker / Kubernetes : "/api", relayé par nginx vers le backend (variable API_URL du conteneur).
// - Render (Static Site) : VITE_API_URL = URL publique du backend, ex. https://xxx.onrender.com
export const API_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

const TOKEN_KEY = 'tasks-board-session';

// Session : { token, user }. localStorage pour rester connecté au rechargement de la page.
export function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY)) || null;
  } catch {
    return null;
  }
}

export function saveSession(session) {
  if (session) localStorage.setItem(TOKEN_KEY, JSON.stringify(session));
  else localStorage.removeItem(TOKEN_KEY);
}

// Appelé quand l'API répond 401 (jeton expiré ou invalide) : App renvoie vers la page de login.
let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) {
  onUnauthorized = fn;
}

async function request(path, options = {}) {
  const token = loadSession()?.token;
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  });
  const body = await res.json().catch(() => null);
  if (res.status === 401 && path !== '/auth/login') onUnauthorized();
  if (!res.ok) {
    const err = new Error(body?.details?.join(', ') || body?.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return body;
}

export const api = {
  get: (path) => request(path),
  post: (path, data) => request(path, { method: 'POST', body: JSON.stringify(data) }),
  patch: (path, data) => request(path, { method: 'PATCH', body: JSON.stringify(data) }),
};
