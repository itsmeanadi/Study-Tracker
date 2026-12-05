import React, { useEffect, useRef, useState } from 'react';
import { formatDate } from './model.js';
import './friends.css';

const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function cadence(task) {
  if (task.repeat === 'daily') return 'Daily';
  if (task.repeat === 'weekdays') {
    return [1, 2, 3, 4, 5, 6, 0]
      .filter((day) => task.weekdays.includes(day))
      .map((day) => weekdayLabels[day])
      .join(', ');
  }
  return 'One time';
}

function Completion({ name, completed, total }) {
  const percent = total ? Math.round((completed / total) * 100) : 0;
  return (
    <div className="friend-completion">
      <div className="row spread">
        <b>{name}</b>
        <span className="muted">
          {completed}/{total} · {percent}%
        </span>
      </div>
      <div className="bar" role="progressbar" aria-label={name + ' completion'} aria-valuenow={percent}>
        <i style={{ width: percent + '%' }} />
      </div>
    </div>
  );
}

function FriendProgress({ friend, onCopy, today }) {
  const [feedback, setFeedback] = useState('');

  function copyTask(task) {
    if (onCopy(task) === false) {
      setFeedback('“' + task.title + '” is already in your plan.');
      return;
    }
    const weekday = new Date(today + 'T00:00:00Z').getUTCDay();
    const scheduledLater = task.repeat === 'weekdays' && !task.weekdays.includes(weekday);
    setFeedback(
      'Added “' + task.title + '” to ' + (scheduledLater ? 'your schedule.' : 'today’s plan.'),
    );
  }

  return (
    <section className="card focus-panel friends-detail" aria-label={friend.name + ' progress'}>
      <div className="sectionhead">
        <div>
          <h2>{friend.name}</h2>
          <p className="sub">Shared study progress</p>
        </div>
      </div>
      <Completion name="Syllabus topics" completed={friend.completed} total={friend.total} />
      {friend.courses.length > 0 && (
        <details className="friends-course-detail">
          <summary>Progress by course</summary>
          {friend.courses.map((course, index) => (
            <Completion key={index} {...course} />
          ))}
        </details>
      )}
      <div className="task-header">
        <h3>Shared tasks</h3>
      </div>
      {friend.tasks.length === 0 && <p className="empty">No current tasks shared.</p>}
      <div className="friends-rows">
        {friend.tasks.map((task) => (
          <div key={task.id} className="friend-row">
            <div>
              <b>{task.title}</b>
              <p className="muted">
                {[
                  task.minutes + ' min',
                  cadence(task),
                  task.endDate && 'Through ' + formatDate(task.endDate),
                  task.status || 'Planned',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <button
              className="btn small"
              type="button"
              aria-label={'Copy ' + task.title}
              onClick={() => copyTask(task)}
            >
              Copy task
            </button>
          </div>
        ))}
      </div>
      <p className="friends-feedback" role="status">
        {feedback}
      </p>
    </section>
  );
}

function FriendList({ selectedId, friends, busy, onSelect, onRefresh }) {
  return (
    <section className="card">
      <div className="sectionhead">
        <h2>Sharing progress</h2>
        <button className="text-btn" type="button" disabled={busy} onClick={onRefresh}>
          Refresh
        </button>
      </div>
      {!friends.length && <p className="muted">Friends appear here after they turn on sharing.</p>}
      {!!friends.length && (
        <ul className="friend-list">
          {friends.map((friend) => (
            <li key={friend.id}>
              <button
                className="btn"
                type="button"
                aria-pressed={selectedId === friend.id}
                onClick={() => onSelect(friend.id)}
              >
                {friend.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function SharingSettings({ profile, disabled, onSave }) {
  return (
    <section className="card">
      <h2>Your sharing settings</h2>
      <p className="sub">
        People invited to this StudyOS can see your completion totals and current tasks when sharing is
        on.
      </p>
      <form
        className="friends-form"
        key={profile.name + ':' + profile.sharing}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          onSave({
            name: String(form.get('name')).trim(),
            sharing: form.get('sharing') === 'on',
          });
        }}
      >
        <label>
          Display name
          <input name="name" defaultValue={profile.name} maxLength={40} required />
        </label>
        <label className="friends-checkbox">
          <input name="sharing" type="checkbox" defaultChecked={profile.sharing} />
          Share progress and tasks
        </label>
        <div>
          <button className="btn primary" disabled={disabled}>
            Save sharing settings
          </button>
        </div>
      </form>
    </section>
  );
}

function InviteFriends({ disabled, invitations, code, onInvite, onRevoke }) {
  const [copied, setCopied] = useState(false);
  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      document.getElementById('friend-login-code')?.select();
    }
  }

  return (
    <section className="card">
      <h2>Invite a friend</h2>
      <form
        className="friends-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const name = String(new FormData(form).get('name')).trim();
          setCopied(false);
          onInvite(name).then((created) => {
            if (created) form.reset();
          });
        }}
      >
        <label>
          Friend’s name
          <input name="name" placeholder="e.g. Priya" maxLength={40} required />
        </label>
        <div>
          <button className="btn primary" disabled={disabled}>
            Create invite
          </button>
        </div>
      </form>
      {code && (
        <div className="friend-invite-code">
          <label htmlFor="friend-login-code">Friend’s sign-in code</label>
          <p className="sub">
            Send this code privately with the StudyOS link. Your friend can save it for future sign-ins.
          </p>
          <div className="friends-code-row">
            <input
              id="friend-login-code"
              value={code}
              readOnly
              onFocus={(event) => event.target.select()}
            />
            <button className="btn small" type="button" onClick={copyCode}>
              {copied ? 'Copied' : 'Copy code'}
            </button>
          </div>
        </div>
      )}
      {!!invitations.length && (
        <details className="friends-invites-list">
          <summary>Manage invited friends</summary>
          <div className="friends-rows">
            {invitations.map((invite) => (
              <div className="friend-row" key={invite.id}>
                <div>
                  <b>{invite.name}</b>
                  <p className="muted">{invite.sharing ? 'Sharing on' : 'Sharing off'}</p>
                </div>
                <button
                  className="btn small danger"
                  type="button"
                  aria-label={'Revoke access for ' + invite.name}
                  disabled={disabled}
                  onClick={() => onRevoke(invite)}
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export function Friends({ request, onCopy, profileId, today }) {
  const [snapshot, setSnapshot] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [friend, setFriend] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingFriend, setLoadingFriend] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [message, setMessage] = useState('');
  const [code, setCode] = useState('');
  const latestList = useRef(0);
  const latestDetail = useRef(0);

  async function refresh(preferred = '') {
    const job = ++latestList.current;
    setLoading(true);
    setError('');
    try {
      const next = await request('GET', undefined, 'friends');
      if (job !== latestList.current) return;
      if (next.profile.id !== profileId)
        throw Error('The signed-in profile changed. Reload StudyOS to continue.');
      setSnapshot(next);
      setSelectedId(
        next.friends.some(({ id }) => id === preferred) ? preferred : next.friends[0]?.id || '',
      );
    } catch (failure) {
      if (job === latestList.current) setError(failure.message);
    } finally {
      if (job === latestList.current) setLoading(false);
    }
  }

  async function loadFriend(id) {
    const job = ++latestDetail.current;
    setFriend(null);
    setDetailError('');
    setLoadingFriend(!!id);
    if (!id) return;
    try {
      const query = new URLSearchParams({ id, ...(today ? { date: today } : {}) });
      const next = await request('GET', undefined, 'friend&' + query);
      if (job === latestDetail.current) setFriend(next);
    } catch (failure) {
      if (job === latestDetail.current) setDetailError(failure.message);
    } finally {
      if (job === latestDetail.current) setLoadingFriend(false);
    }
  }

  useEffect(() => {
    setSnapshot(null);
    setCode('');
    setSelectedId('');
    refresh();
    return () => {
      latestList.current += 1;
    };
  }, [profileId]);

  useEffect(() => {
    loadFriend(selectedId);
    return () => {
      latestDetail.current += 1;
    };
  }, [selectedId, profileId, today]);

  async function change(action, method, values, success) {
    setWorking(true);
    setError('');
    setMessage('');
    try {
      const result = await request(method, { ...values, profileId }, action);
      if (action === 'invite') setCode(method === 'POST' ? result.code : '');
      setMessage(success);
      await refresh(selectedId);
      return true;
    } catch (failure) {
      setError(failure.message);
      return false;
    } finally {
      setWorking(false);
    }
  }

  if (!snapshot || snapshot.profile.id !== profileId) {
    return (
      <section className="card" aria-label="Friends">
        {loading ? (
          <p role="status">Loading friends…</p>
        ) : (
          <>
            <p role="alert">{error}</p>
            <button className="btn" type="button" onClick={() => refresh()}>
              Retry
            </button>
          </>
        )}
      </section>
    );
  }

  return (
    <>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="notice" role="status">
          {message}
        </p>
      )}
      <div className="focus-layout friends-layout">
        <div className="focus-main">
          <FriendList
            friends={snapshot.friends}
            selectedId={selectedId}
            busy={loading || working}
            onSelect={setSelectedId}
            onRefresh={() => {
              refresh(selectedId);
              loadFriend(selectedId);
            }}
          />
          {loadingFriend && (
            <section className="card">
              <p role="status">Loading progress…</p>
            </section>
          )}
          {detailError && (
            <section className="card">
              <p role="alert">{detailError}</p>
              <button className="btn" type="button" onClick={() => loadFriend(selectedId)}>
                Retry
              </button>
            </section>
          )}
          {friend && <FriendProgress key={friend.id} friend={friend} onCopy={onCopy} today={today} />}
        </div>
        <aside className="focus-side">
          <SharingSettings
            profile={snapshot.profile}
            disabled={loading || working}
            onSave={(values) => change('profile', 'PUT', values, 'Sharing settings saved.')}
          />
          {snapshot.profile.isOwner && (
            <InviteFriends
              invitations={snapshot.invitations || []}
              code={code}
              disabled={loading || working}
              onInvite={(name) => change('invite', 'POST', { name }, 'Invite created.')}
              onRevoke={(invite) => {
                if (window.confirm('Revoke StudyOS access for ' + invite.name + '?')) {
                  change('invite', 'DELETE', { id: invite.id }, 'Access revoked.');
                }
              }}
            />
          )}
        </aside>
      </div>
    </>
  );
}
