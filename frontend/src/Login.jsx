import { useState } from 'react';
import { api } from './api.js';

export default function Login({ onLogin, expired }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [slow, setSlow] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    // Render gratuit : le premier appel réveille le backend (jusqu'à ~1 min).
    const timer = setTimeout(() => setSlow(true), 4000);
    try {
      const session = await api.post('/auth/login', { username: username.trim(), password });
      onLogin(session);
    } catch (err) {
      setError(
        err.status === 401
          ? 'Identifiant ou mot de passe incorrect.'
          : `Connexion impossible : ${err.message}. Réessaie dans un instant.`,
      );
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setLoading(false);
    }
  }

  function fillDemo() {
    setUsername('demo');
    setPassword('DevOps2027!');
    setError('');
  }

  return (
    <div className="login-page">
      <section className="login-intro" aria-hidden="true">
        <div className="login-board">
          <div className="mini-col">
            <span>À faire</span>
            <i className="mini-card prio-haute" />
            <i className="mini-card prio-normale" />
            <i className="mini-card" />
          </div>
          <div className="mini-col doing">
            <span>En cours</span>
            <i className="mini-card prio-critique" />
            <i className="mini-card prio-haute" />
          </div>
          <div className="mini-col done">
            <span>Terminé</span>
            <i className="mini-card prio-critique" />
            <i className="mini-card prio-normale" />
            <i className="mini-card prio-haute" />
          </div>
        </div>
        <p>Du laptop à Kubernetes, puis au cloud : chaque tâche DevOps au même endroit.</p>
      </section>

      <main className="login-panel">
        <div className="login-card">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <i /> <i /> <i />
            </span>
            <div>
              <h1>DevOps Tasks Board</h1>
              <p className="tagline">Connecte-toi pour accéder au tableau.</p>
            </div>
          </div>

          {expired && !error && <p className="notice">Ta session a expiré, reconnecte-toi.</p>}

          <form onSubmit={handleSubmit} className="task-form" noValidate>
            <label>
              Identifiant
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                autoFocus
                required
              />
            </label>
            <label>
              Mot de passe
              <span className="password-field">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-pressed={showPassword}
                >
                  {showPassword ? 'Masquer' : 'Afficher'}
                </button>
              </span>
            </label>

            <div aria-live="polite">
              {error && <p className="alert">{error}</p>}
              {slow && <p className="loading">Le serveur Render gratuit se réveille, ça peut prendre jusqu’à une minute…</p>}
            </div>

            <button type="submit" className="btn-primary" disabled={loading || !username.trim() || !password}>
              {loading ? 'Connexion…' : 'Se connecter'}
            </button>
          </form>

          <div className="demo-box">
            <p>
              Compte de démonstration : <code>demo</code> / <code>DevOps2027!</code>
            </p>
            <button type="button" className="btn-ghost" onClick={fillDemo}>
              Remplir
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
