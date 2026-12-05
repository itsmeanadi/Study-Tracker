import React from 'react';
import { formatDate, safeURL, totalMinutes } from './model.js';
import './topic-history.css';

const historyDate = (date) => formatDate(date, { day: 'numeric', month: 'short', year: 'numeric' });
const formatNumber = new Intl.NumberFormat();
const minutesLabel = (minutes) =>
  formatNumber.format(minutes) + (minutes === 1 ? ' minute' : ' minutes');

function Evidence({ value }) {
  const url = safeURL(value);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer">
      {value}
    </a>
  ) : (
    value
  );
}

export function TopicHistory({ sessions = [] }) {
  // Backups can lack creation timestamps. Retain reverse logging order for ties.
  const history = [...sessions]
    .reverse()
    .sort(
      (a, b) => b.date.localeCompare(a.date) || (b.createdAt || '').localeCompare(a.createdAt || ''),
    );
  const latestNotes = history.find((session) => session.notes?.trim());
  const latestEvidence = history.find((session) => session.evidence?.trim());
  return (
    <details className="topic-history">
      <summary>
        <span>Study history</span>
        <span className="topic-history-count">
          {history.length} {history.length === 1 ? 'session' : 'sessions'} ·{' '}
          {minutesLabel(totalMinutes(history))}
        </span>
      </summary>
      {history.length ? (
        <>
          <dl className="topic-history-latest">
            <div>
              <dt>Latest notes</dt>
              <dd>
                {latestNotes ? (
                  <>
                    <time className="muted" dateTime={latestNotes.date}>
                      {historyDate(latestNotes.date)}
                    </time>
                    <p>{latestNotes.notes}</p>
                  </>
                ) : (
                  <p className="muted">No notes recorded.</p>
                )}
              </dd>
            </div>
            <div>
              <dt>Latest evidence</dt>
              <dd>
                {latestEvidence ? (
                  <>
                    <time className="muted" dateTime={latestEvidence.date}>
                      {historyDate(latestEvidence.date)}
                    </time>
                    <p>
                      <Evidence value={latestEvidence.evidence} />
                    </p>
                  </>
                ) : (
                  <p className="muted">No evidence recorded.</p>
                )}
              </dd>
            </div>
          </dl>
          <ol className="topic-history-sessions" aria-label="Study sessions, newest first">
            {history.map((session) => (
              <li key={session.id}>
                <div className="row spread">
                  <b>
                    <time dateTime={session.date}>{historyDate(session.date)}</time>
                  </b>
                  <span>{minutesLabel(session.minutes)}</span>
                </div>
                <p className="muted">
                  {[session.type || 'Study', session.statusAfter].filter(Boolean).join(' · ')}
                </p>
                {session.notes && <p>{session.notes}</p>}
                {session.blocker && (
                  <p>
                    <b>Blocker</b> · {session.blocker}
                  </p>
                )}
                {session.evidence && (
                  <p>
                    <b>Evidence</b> · <Evidence value={session.evidence} />
                  </p>
                )}
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="muted">No study sessions recorded for this topic.</p>
      )}
    </details>
  );
}
