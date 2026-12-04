import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, API_URL, loadSession, saveSession, setUnauthorizedHandler } from './api.js';
import Login from './Login.jsx';

const COLUMNS = [
  { status: 'todo', label: 'À faire', hint: 'Pas encore commencé' },
  { status: 'doing', label: 'En cours', hint: 'Quelqu’un est dessus' },
  { status: 'done', label: 'Terminé', hint: 'Livré et vérifié' },
];
const PRIORITIES = [
  { value: 'critique', label: 'Critique' },
  { value: 'haute', label: 'Haute' },
  { value: 'normale', label: 'Normale' },
  { value: 'basse', label: 'Basse' },
];
const TYPES = [
  { value: 'general', label: 'Général' },
  { value: 'ci_cd', label: 'CI/CD' },
  { value: 'securite', label: 'Sécurité' },
  { value: 'infra', label: 'Infra' },
  { value: 'monitoring', label: 'Monitoring' },
];
const PRIORITY_RANK = Object.fromEntries(PRIORITIES.map((p, i) => [p.value, i]));
const labelOf = (list, value) => list.find((item) => item.value === value)?.label ?? value;
const EMPTY_FORM = { title: '', description: '', project_id: '', type: 'general', priority: 'normale', status: 'todo' };
const formatDate = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

function Board({ user, onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState('');
  const [apiUp, setApiUp] = useState(null);
  const [filters, setFilters] = useState({ q: '', project: '', priority: '', sort: 'recent' });
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    // Sur Render gratuit, le backend s'endort : le premier appel peut prendre ~50 s.
    const timer = setTimeout(() => setSlow(true), 4000);
    try {
      const [taskRows, projectRows] = await Promise.all([api.get('/tasks'), api.get('/projects')]);
      setTasks(taskRows);
      setProjects(projectRows);
      setApiUp(true);
    } catch (err) {
      setError(`Impossible de charger les tâches : ${err.message}`);
      setApiUp(false);
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const list = tasks.filter(
      (t) =>
        (!q || t.title.toLowerCase().includes(q) || t.description?.toLowerCase().includes(q)) &&
        (!filters.project || String(t.project_id) === filters.project) &&
        (!filters.priority || t.priority === filters.priority),
    );
    if (filters.sort === 'priority') {
      return [...list].sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    }
    return list;
  }, [tasks, filters]);

  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;
  const filtering = filters.q || filters.project || filters.priority;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const created = await api.post('/tasks', { ...form, project_id: form.project_id || null });
      setTasks((list) => [created, ...list]);
      setForm((f) => ({ ...EMPTY_FORM, project_id: f.project_id }));
      setNotice(`Tâche « ${created.title} » ajoutée dans ${COLUMNS.find((c) => c.status === created.status).label}.`);
    } catch (err) {
      setError(`Ajout refusé : ${err.message}`);
    } finally {
      setSubmitting(false);
    }
  }

  async function moveTask(task, status) {
    const previous = task.status;
    setTasks((list) => list.map((t) => (t.id === task.id ? { ...t, status } : t)));
    try {
      await api.patch(`/tasks/${task.id}`, { status });
      setNotice(`« ${task.title} » déplacée vers ${COLUMNS.find((c) => c.status === status).label}.`);
    } catch (err) {
      setTasks((list) => list.map((t) => (t.id === task.id ? { ...t, status: previous } : t)));
      setError(`Déplacement impossible : ${err.message}`);
    }
  }

  const setFilter = (key) => (e) => setFilters((f) => ({ ...f, [key]: e.target.value }));
  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <i /> <i /> <i />
            </span>
            <div>
              <h1>DevOps Tasks Board</h1>
              <p className="tagline">Suivi des tâches DevOps / DevSecOps, du laptop au cloud.</p>
            </div>
          </div>
          <div className="session">
            <span>
              Connecté : <strong>{user.username}</strong>
            </span>
            <button type="button" className="btn-logout" onClick={onLogout}>
              Se déconnecter
            </button>
          </div>
          <div className="api-status" title={API_URL}>
            <span className={`dot ${apiUp === null ? 'pending' : apiUp ? 'up' : 'down'}`} aria-hidden="true" />
            <span>
              API {apiUp === null ? 'en attente' : apiUp ? 'en ligne' : 'injoignable'}
              <code>{API_URL}</code>
            </span>
          </div>
        </div>
        <div className="topbar-inner stats" aria-label="Avancement">
          {COLUMNS.map((c) => (
            <div key={c.status} className={`stat stat-${c.status}`}>
              <strong>{tasks.filter((t) => t.status === c.status).length}</strong>
              <span>{c.label}</span>
            </div>
          ))}
          <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Tâches terminées">
            <div className="progress-label">
              <span>Terminé</span>
              <strong>{progress} %</strong>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </header>

      <main className="layout">
        <aside className="panel">
          <h2>Nouvelle tâche</h2>
          <form onSubmit={handleSubmit} className="task-form">
            <label>
              Titre
              <input
                value={form.title}
                onChange={setField('title')}
                placeholder="Ex. Ajouter un scan SAST"
                maxLength={200}
                required
              />
            </label>
            <label>
              <span>
                Description <span className="optional">facultatif</span>
              </span>
              <textarea value={form.description} onChange={setField('description')} rows={2} maxLength={2000} />
            </label>
            <label>
              Projet
              <select value={form.project_id} onChange={setField('project_id')}>
                <option value="">Aucun projet</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-row">
              <label>
                Type
                <select value={form.type} onChange={setField('type')}>
                  {TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Priorité
                <select value={form.priority} onChange={setField('priority')}>
                  {PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset className="status-picker">
              <legend>Colonne</legend>
              {COLUMNS.map((c) => (
                <label key={c.status} className={form.status === c.status ? 'active' : ''}>
                  <input type="radio" name="status" value={c.status} checked={form.status === c.status} onChange={setField('status')} />
                  {c.label}
                </label>
              ))}
            </fieldset>
            <button type="submit" className="btn-primary" disabled={submitting || !form.title.trim()}>
              {submitting ? 'Ajout…' : 'Ajouter la tâche'}
            </button>
          </form>
        </aside>

        <section className="board-area" aria-labelledby="board-title">
          <div className="toolbar">
            <h2 id="board-title">Tableau</h2>
            <input
              type="search"
              value={filters.q}
              onChange={setFilter('q')}
              placeholder="Rechercher une tâche…"
              aria-label="Rechercher une tâche"
            />
            <select value={filters.project} onChange={setFilter('project')} aria-label="Filtrer par projet">
              <option value="">Tous les projets</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select value={filters.priority} onChange={setFilter('priority')} aria-label="Filtrer par priorité">
              <option value="">Toutes priorités</option>
              {PRIORITIES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <select value={filters.sort} onChange={setFilter('sort')} aria-label="Trier">
              <option value="recent">Plus récentes</option>
              <option value="priority">Par priorité</option>
            </select>
            {filtering && (
              <button type="button" className="btn-ghost" onClick={() => setFilters((f) => ({ ...f, q: '', project: '', priority: '' }))}>
                Effacer
              </button>
            )}
          </div>

          <div aria-live="polite" className="messages">
            {error && (
              <p className="alert">
                {error}{' '}
                <button type="button" className="btn-ghost" onClick={load}>
                  Réessayer
                </button>
              </p>
            )}
            {!error && notice && <p className="notice">{notice}</p>}
          </div>

          {loading ? (
            <p className="loading">
              Chargement des tâches…
              {slow && <span> Le backend Render gratuit se réveille, ça peut prendre jusqu’à une minute.</span>}
            </p>
          ) : (
            <div className="board">
              {COLUMNS.map((col, colIndex) => {
                const cards = visible.filter((t) => t.status === col.status);
                return (
                  <section key={col.status} className={`column column-${col.status}`} aria-label={col.label}>
                    <header className="column-head">
                      <h3>{col.label}</h3>
                      <span className="count">{cards.length}</span>
                    </header>
                    {cards.length === 0 && (
                      <p className="empty">{filtering ? 'Aucune tâche ne correspond aux filtres.' : col.hint}</p>
                    )}
                    <ul>
                      {cards.map((task) => (
                        <li key={task.id} className={`card prio-${task.priority}`}>
                          <div className="card-top">
                            <span className={`badge badge-${task.priority}`}>{labelOf(PRIORITIES, task.priority)}</span>
                            <span className="tag">{labelOf(TYPES, task.type)}</span>
                          </div>
                          <h4>{task.title}</h4>
                          {task.description && <p className="desc">{task.description}</p>}
                          <div className="card-foot">
                            <span className="meta">
                              {task.project_name ?? 'Sans projet'} · {formatDate(task.created_at)}
                            </span>
                            <span className="moves">
                              {colIndex > 0 && (
                                <button
                                  type="button"
                                  onClick={() => moveTask(task, COLUMNS[colIndex - 1].status)}
                                  aria-label={`Déplacer « ${task.title} » vers ${COLUMNS[colIndex - 1].label}`}
                                >
                                  ←
                                </button>
                              )}
                              {colIndex < COLUMNS.length - 1 && (
                                <button
                                  type="button"
                                  onClick={() => moveTask(task, COLUMNS[colIndex + 1].status)}
                                  aria-label={`Déplacer « ${task.title} » vers ${COLUMNS[colIndex + 1].label}`}
                                >
                                  →
                                </button>
                              )}
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </>
  );
}

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [expired, setExpired] = useState(false);

  const logout = useCallback((isExpired = false) => {
    saveSession(null);
    setSession(null);
    setExpired(isExpired);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => logout(true));
  }, [logout]);

  if (!session) {
    return (
      <Login
        expired={expired}
        onLogin={(s) => {
          saveSession(s);
          setSession(s);
          setExpired(false);
        }}
      />
    );
  }
  return <Board user={session.user} onLogout={() => logout(false)} />;
}
