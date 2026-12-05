import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  addDays,
  addTarget,
  currentWeek,
  exportProgress,
  fresh,
  getDayTasks,
  getPlan,
  importProgress,
  saveSession,
  today,
  uid,
} from './model.js';
import { Daily, Weekly, Roadmap } from './views.jsx';
import { Editor } from './editors.jsx';
import { Friends } from './friends.jsx';
import {
  checkPermission,
  createBackup,
  openBackup,
  rememberLink,
  restoreLink,
  supportsFileLink,
  writeBackup,
} from './linked-backup.js';
import './styles.css';
import './layout.css';

const pages = {
  daily: 'Daily study',
  weekly: 'Weekly goals',
  roadmap: 'Overall roadmap',
  friends: 'Friends',
};

async function request(method = 'GET', body, actionQuery) {
  const endpoint = '/api/tracker' + (actionQuery ? '?action=' + actionQuery : '');
  const response = await fetch(endpoint, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = Error(payload.error || 'The tracker API is unavailable.');
    error.status = response.status;
    throw error;
  }
  return payload;
}

function App() {
  const [screen, setScreen] = useState('loading');
  const [state, setState] = useState(null);
  const [account, setAccount] = useState(null);
  const [status, setStatus] = useState({ text: '' });
  const [page, setPage] = useState('daily');
  const [date, setDate] = useState(today);
  const [week, setWeek] = useState(1);
  const [editor, setEditor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [linked, setLinked] = useState(null);
  const [fileBusy, setFileBusy] = useState(false);
  const file = useRef(null);
  const lastToday = useRef(today());
  const sync = useRef({ latest: null, pending: null, revision: 0, saving: false });

  async function load() {
    setStatus({ text: '' });
    setScreen('loading');
    try {
      const result = await request();
      const latest = result.state ? importProgress(result.state) : fresh();
      const profileId = result.profile.id;
      sync.current = { latest, pending: null, revision: result.revision, profileId, saving: false };
      setAccount(result.profile);
      setState(latest);
      setWeek(currentWeek(latest));
      setDate(today());
      setScreen('tracker');
      setStatus({ text: result.state ? 'Saved to MongoDB' : 'Progress saves to MongoDB' });
      setLinked(null);
      if (supportsFileLink()) {
        restoreLink(profileId).then((handle) => {
          if (sync.current.profileId === profileId) setLinked(handle);
        });
      }
      freezeToday(latest);
    } catch (error) {
      setScreen(error.status === 401 ? 'login' : 'error');
      if (error.status !== 401) setStatus({ text: error.message });
    }
  }

  useEffect(() => {
    load();
    const guard = (event) => {
      if (sync.current.pending) event.preventDefault();
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);

  useEffect(() => {
    function followToday() {
      const previous = lastToday.current;
      const next = today();
      if (previous === next) return;
      lastToday.current = next;
      if (date === previous && screen === 'tracker') {
        setDate(next);
        freezeToday(sync.current.latest);
      }
    }
    const interval = window.setInterval(followToday, 30_000);
    document.addEventListener('visibilitychange', followToday);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', followToday);
    };
  }, [date, screen]);

  async function flush() {
    const job = sync.current;
    if (job.saving || !job.pending) return;
    job.saving = true;
    setStatus({ text: 'Saving progress…' });
    try {
      while (job.pending) {
        const draft = job.pending;
        const response = await request('PUT', {
          state: draft,
          revision: job.revision,
          profileId: job.profileId,
        });
        job.revision = response.revision;
        if (job.pending === draft) job.pending = null;
      }
      setStatus({ text: 'Saved to MongoDB' });
    } catch (error) {
      setStatus({
        text: error.message,
        failed: true,
        conflict: error.status === 409,
        expired: error.status === 401,
      });
    } finally {
      job.saving = false;
    }
  }

  function replace(next) {
    const job = sync.current;
    job.latest = next;
    job.pending = next;
    setState(next);
    flush();
  }

  function update(change) {
    const draft = structuredClone(sync.current.latest);
    const result = change(draft);
    if (result !== false) replace(draft);
    return result;
  }

  function freezeToday(latest) {
    const key = today();
    if (key < latest.settings.startDate || latest.settings.dailyPlans[key]) return;
    update((draft) => {
      draft.settings.dailyPlans[key] = getPlan(draft, key);
    });
  }

  function navigate(next, day = date) {
    setPage(next);
    if (next === 'daily') {
      setDate(day);
      if (day === today()) freezeToday(sync.current.latest);
    }
    window.scrollTo(0, 0);
  }

  async function login(event) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get('password');
    setBusy(true);
    try {
      await request('POST', {
        password,
        ...(sync.current.pending ? { profileId: sync.current.profileId } : {}),
      });
      if (sync.current.pending) {
        setScreen('tracker');
        await flush();
      } else {
        await load();
      }
    } catch (error) {
      setStatus({ text: error.message });
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    if (sync.current.pending) return;
    try {
      await request('DELETE', { profileId: sync.current.profileId });
      sync.current.latest = null;
      sync.current.profileId = null;
      setState(null);
      setAccount(null);
      setEditor(null);
      setLinked(null);
      setPage('daily');
      setNotice('');
      setScreen('login');
      setStatus({ text: '' });
    } catch (error) {
      setNotice(error.message);
    }
  }

  function exportFile() {
    const json = JSON.stringify(exportProgress(sync.current.latest), null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: 'StudyOS-progress.json',
    });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice('Progress JSON downloaded.');
  }

  async function applyBackup(selected, profileId) {
    if (selected.size > 15 * 1024 * 1024) throw Error('The backup is larger than 15 MB.');
    const next = importProgress(JSON.parse(await selected.text()));
    if (sync.current.profileId !== profileId) return false;
    if (new Blob([JSON.stringify(next)]).size > 3_000_000)
      throw Error('The imported plan exceeds the cloud storage limit.');
    if (!confirm('Replace your current StudyOS plan with this JSON backup?')) return false;
    replace(next);
    freezeToday(next);
    setWeek(currentWeek(next));
    setDate(today());
    setPage('daily');
    setNotice('JSON backup loaded.');
    return true;
  }

  async function importFile(event) {
    const selected = event.target.files[0];
    const profileId = sync.current.profileId;
    event.target.value = '';
    if (!selected) return;
    try {
      await applyBackup(selected, profileId);
    } catch (error) {
      setNotice('Import failed. ' + error.message);
    }
  }

  async function linkedBackup(action) {
    const { profileId, latest } = sync.current;
    setFileBusy(true);
    try {
      if (action === 'save') {
        const handle = linked || (await createBackup());
        if (sync.current.profileId !== profileId) return;
        await writeBackup(handle, JSON.stringify(exportProgress(latest), null, 2));
        await rememberLink(handle, profileId);
        if (sync.current.profileId === profileId) {
          setLinked(handle);
          setNotice('Backup file saved.');
        }
      } else {
        const handle = action === 'choose' || !linked ? await openBackup() : linked;
        await checkPermission(handle, 'read');
        if (await applyBackup(await handle.getFile(), profileId)) {
          setLinked(handle);
          await rememberLink(handle, profileId);
        }
      }
    } catch (error) {
      if (error.name !== 'AbortError') setNotice(error.message);
    } finally {
      setFileBusy(false);
    }
  }

  function applyEditor(values) {
    const { kind, item } = editor;
    if (kind === 'settings') {
      if (!values.title.trim()) return;
      update((draft) => {
        Object.assign(draft.settings, {
          title: values.title.trim(),
          startDate: values.startDate,
          weeklyHours: Number(values.weeklyHours),
        });
      });
      setWeek(currentWeek(sync.current.latest));
      if (page === 'daily' && date === today()) freezeToday(sync.current.latest);
    } else {
      update((draft) => {
        if (kind === 'plan') {
          const plan = getPlan(draft, date);
          draft.settings.dailyPlans[date] = {
            ids: values,
            completed: (plan?.completed || []).filter((id) => values.includes(id)),
          };
        } else if (kind === 'session') {
          saveSession(draft, values, date, item);
        } else if (kind === 'topic') {
          if (!values.title.trim()) return;
          const topic = {
            ...values,
            title: values.title.trim(),
            week: +values.week,
            hours: +values.hours,
            confidence: +values.confidence,
          };
          const existing = draft.topics.find((row) => row.id === item?.id);
          if (existing) Object.assign(existing, topic);
          else draft.topics.push({ id: uid(), archived: false, ...topic });
        } else if (kind === 'course') {
          if (!values.name.trim()) return;
          const course = { name: values.name.trim(), color: values.color };
          const existing = draft.courses.find((row) => row.id === item?.id);
          if (existing) Object.assign(existing, course);
          else draft.courses.push({ id: uid(), ...course });
        }
      });
    }
    setEditor(null);
  }

  const open = (kind, item, preset) => setEditor({ kind, item, preset });
  function archive(topic, archived) {
    if (archived && !confirm('Archive this topic? Its study sessions will be kept.')) return;
    update((draft) => {
      draft.topics.find((row) => row.id === topic.id).archived = archived;
    });
    setEditor(null);
  }

  const common = {
    state,
    open,
    update,
    archive,
    removeSession: (session) => {
      if (!confirm('Remove this session? The topic will keep its current status.')) return;
      update((draft) => {
        draft.logs = draft.logs.filter((log) => log.id !== session.id);
      });
    },
    selectDay: (day) => navigate('daily', day),
  };

  function copyFriendTask(task) {
    const date = today();
    const title = task.title.trim().slice(0, 120);
    const plan = sync.current.latest;
    const matchName = (value) => value.trim().toLowerCase() === title.toLowerCase();
    const weekdays = task.weekdays || [];
    const duplicate = (plan.settings.targets || []).some(
      (rule) =>
        matchName(rule.title) &&
        rule.repeat === task.repeat &&
        (rule.repeat !== 'weekdays' ||
          (rule.weekdays.length === weekdays.length &&
            weekdays.every((day) => rule.weekdays.includes(day)))) &&
        (rule.repeat === 'once'
          ? rule.startDate === date
          : rule.startDate <= date && (!rule.endDate || rule.endDate >= date)),
    );
    const plannedSyllabus =
      task.repeat === 'once' &&
      getDayTasks(plan, date).some((row) => row.topicId && matchName(row.title));
    if (duplicate || plannedSyllabus || !title) return false;
    update((draft) =>
      addTarget(
        draft,
        {
          title,
          minutes: Math.max(1, Math.min(1440, Math.round(task.minutes) || 30)),
          repeat: task.repeat,
          ...(task.repeat === 'weekdays' ? { weekdays } : {}),
          ...(task.endDate ? { endDate: task.endDate } : {}),
        },
        date,
      ),
    );
    return true;
  }

  if (screen !== 'tracker') {
    return (
      <main className="auth">
        <section className="card">
          <h1>StudyOS</h1>
          {screen === 'login' && (
            <form onSubmit={login}>
              <label>
                Tracker password or friend login code
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  autoFocus
                />
              </label>
              <button className="btn primary" disabled={busy}>
                {busy ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          )}
          {screen === 'error' && (
            <button type="button" className="btn" onClick={load}>
              Retry
            </button>
          )}
          <p role="status">{screen === 'loading' ? 'Loading progress…' : status.text}</p>
        </section>
      </main>
    );
  }

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          StudyOS<small>{account.isOwner ? 'Personal study planner' : account.name}</small>
        </div>
        <nav className="nav" aria-label="Study pages">
          {Object.entries(pages).map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={key === page ? 'active' : ''}
              aria-current={key === page ? 'page' : undefined}
              onClick={() => navigate(key)}
            >
              {label}
            </button>
          ))}
        </nav>
        <div className="sidebar-tools">
          <button className="btn" onClick={() => open('settings')}>
            Plan settings
          </button>
          <button className="btn" onClick={exportFile}>
            Download progress JSON
          </button>
          <button className="btn" onClick={() => file.current.click()}>
            Import progress JSON
          </button>
          <input type="file" accept=".json,application/json" hidden ref={file} onChange={importFile} />
          <button className="btn" disabled={fileBusy || !!sync.current.pending} onClick={logout}>
            Sign out
          </button>
          <p className="muted" role="status">
            {status.failed ? 'Progress has unsaved changes' : status.text}
          </p>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <div className="eyebrow">{state.settings.title}</div>
            <h1>{pages[page]}</h1>
          </div>
        </header>
        {status.failed && (
          <section className="card sync-alert" role="alert">
            <p>{status.text}</p>
            <div className="row">
              <button className="btn" onClick={exportFile}>
                Download current version
              </button>
              {status.conflict ? (
                <button
                  className="btn"
                  onClick={() => {
                    if (confirm('Replace unsaved changes with the latest cloud version?')) load();
                  }}
                >
                  Load latest
                </button>
              ) : status.expired ? (
                <button
                  className="btn"
                  onClick={() => {
                    setStatus({ text: 'Sign in to save your pending edits.' });
                    setScreen('login');
                  }}
                >
                  Sign in again
                </button>
              ) : (
                <button className="btn" onClick={flush}>
                  Retry save
                </button>
              )}
            </div>
          </section>
        )}
        {notice && (
          <div className="notice" role="status">
            {notice}{' '}
            <button className="text-btn" onClick={() => setNotice('')}>
              Dismiss
            </button>
          </div>
        )}
        {page === 'daily' && (
          <Daily
            {...common}
            date={date}
            move={(offset) => navigate('daily', addDays(date, offset))}
            showWeek={(number) => {
              setWeek(number);
              navigate('weekly');
            }}
            showRoadmap={() => navigate('roadmap')}
          />
        )}
        {page === 'weekly' && <Weekly {...common} week={week} setWeek={setWeek} />}
        {page === 'roadmap' && <Roadmap {...common} />}
        {page === 'friends' && (
          <Friends request={request} onCopy={copyFriendTask} today={today()} profileId={account.id} />
        )}
        {supportsFileLink() && (
          <footer className="footer backup-tools">
            <span>{linked ? 'Linked backup · ' + linked.name : 'No local backup file linked'}</span>
            <button className="text-btn" disabled={fileBusy} onClick={() => linkedBackup('save')}>
              Save backup file
            </button>
            {linked && (
              <button className="text-btn" disabled={fileBusy} onClick={() => linkedBackup('load')}>
                Load linked backup
              </button>
            )}
            <button className="text-btn" disabled={fileBusy} onClick={() => linkedBackup('choose')}>
              {linked ? 'Change backup file' : 'Choose backup file'}
            </button>
          </footer>
        )}
      </main>
      {editor && (
        <Editor
          state={state}
          editor={editor}
          date={date}
          week={page === 'weekly' ? week : currentWeek(state)}
          onClose={() => setEditor(null)}
          onSave={applyEditor}
          onArchive={archive}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
