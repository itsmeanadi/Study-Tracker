import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  activeTopics,
  addTarget,
  addDays,
  addTomorrowTasks,
  color,
  currentWeek,
  dismissDayTask,
  done,
  formatDate,
  getCompletionSeries,
  getDayTasks,
  getPlan,
  getTomorrowTasks,
  hours,
  moveDayTask,
  percent,
  safeURL,
  setDayTaskCompleted,
  stopTarget,
  statuses,
  syllabusHours,
  today,
  totalMinutes,
  weekLogs,
  weekStart,
  weekTopics,
} from './model.js';
import { TopicHistory } from './topic-history.jsx';

const courseFor = (state, topic) => state.courses.find((course) => course.id === topic.courseId);
const weekRange = (state, week) => {
  const start = weekStart(state, week);
  return formatDate(start) + '–' + formatDate(addDays(start, 6));
};
const courseStyle = (course) => ({ '--course': color(course) });

function Bar({ progress, tint }) {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  return (
    <div className="bar" role="progressbar" aria-label="Progress" aria-valuenow={value}>
      <i style={{ width: value + '%', background: tint }} />
    </div>
  );
}

function ProgressHeading({ label, count, total, unit = 'topics', children }) {
  const progress = total ? Math.round((count / total) * 100) : 0;
  return (
    <>
      <div className="sectionhead">
        <div>
          <span className="eyebrow">{label}</span>
          <h2 className="big-progress">
            {count}
            <span>
              {' '}
              / {total} {unit} done
            </span>
          </h2>
        </div>
        <span className="percentage">{progress}%</span>
      </div>
      <Bar progress={progress} />
      <p className="sub">{children}</p>
    </>
  );
}

function CourseProgress({ state, topics, editCourse }) {
  return (
    <div className={editCourse ? 'overview-courses' : 'progress-courses'}>
      {state.courses.map((course) => {
        const group = topics.filter((topic) => topic.courseId === course.id);
        if (!group.length && !editCourse) return null;
        return (
          <div key={course.id}>
            <div className="row spread">
              <b>{course.name}</b>
              {editCourse ? (
                <button className="text-btn" onClick={() => editCourse('course', course)}>
                  Edit
                </button>
              ) : (
                <span className="muted">
                  {group.filter(done).length}/{group.length} · {percent(group)}%
                </span>
              )}
            </div>
            {editCourse && (
              <p className="muted">
                {group.filter(done).length}/{group.length} complete
              </p>
            )}
            <Bar progress={percent(group)} tint={color(course)} />
          </div>
        );
      })}
    </div>
  );
}

function CompletionChart({ state, week, selected, selectDay, showWeek }) {
  const syllabus = weekTopics(state, week);
  const days = getCompletionSeries(state, week);
  return (
    <section className="card activity">
      <div className="sectionhead">
        <h2>Content completion</h2>
        {showWeek && (
          <button className="text-btn" onClick={() => showWeek(week)}>
            Goals →
          </button>
        )}
      </div>
      <div className="weekly-number">
        {syllabus.filter(done).length}
        <span> / {syllabus.length} weekly topics</span>
      </div>
      <Bar progress={percent(syllabus)} />
      <div className="study-chart" role="group" aria-label="Daily target completion this week">
        {days.map(({ date, completed, total }) => (
          <button
            type="button"
            key={date}
            aria-pressed={date === selected}
            aria-label={formatDate(date) + ', ' + completed + ' of ' + total + ' targets complete'}
            onClick={() => selectDay(date)}
          >
            <span>{total ? completed + '/' + total : '–'}</span>
            <span className="study-chart-track">
              <i style={{ height: (total ? (completed / total) * 100 : 0) + '%' }} />
            </span>
            <span>{formatDate(date, { weekday: 'short' })}</span>
          </button>
        ))}
      </div>
      <p className="chart-guide">Daily targets completed / assigned · select a day</p>
    </section>
  );
}

function SyllabusChart({ topics }) {
  const byWeek = new Map();
  for (const topic of topics) {
    if (!byWeek.has(topic.week)) byWeek.set(topic.week, []);
    byWeek.get(topic.week).push(topic);
  }
  if (!byWeek.size) return null;
  const groups = [...byWeek.entries()].sort(([a], [b]) => a - b);
  return (
    <section className="syllabus-completion">
      <h2>Syllabus completion by week</h2>
      <div className="study-chart syllabus-chart" role="group" aria-label="Syllabus completion by week">
        {groups.map(([week, items]) => (
          <div className="syllabus-chart-week" key={week}>
            <span>
              {items.filter(done).length}/{items.length}
            </span>
            <span className="study-chart-track" aria-hidden="true">
              <i style={{ height: percent(items) + '%' }} />
            </span>
            <span>Week {week}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Sessions({ state, sessions, open, removeSession }) {
  return sessions.map((session) => {
    const topic = state.topics.find((topic) => topic.id === session.topicId);
    const course = courseFor(state, topic);
    const evidenceURL = safeURL(session.evidence);
    return (
      <article className="log" key={session.id}>
        <div className="row spread">
          <div>
            <span className="course-tag" style={{ '--tag': color(course) }}>
              {course?.name}
            </span>{' '}
            <b>{topic.title}</b>
          </div>
          <b>{hours(session.minutes)}</b>
        </div>
        <p className="muted">
          {[formatDate(session.date), session.type || 'Study', session.statusAfter]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {session.notes && <p className="detail">{session.notes}</p>}
        {session.blocker && <p className="warn">Blocker · {session.blocker}</p>}
        {session.evidence && (
          <p className="detail">
            Evidence ·{' '}
            {evidenceURL ? (
              <a href={evidenceURL} target="_blank" rel="noreferrer">
                {session.evidence}
              </a>
            ) : (
              session.evidence
            )}
          </p>
        )}
        <div className="row">
          <button className="text-btn" onClick={() => open('session', session)}>
            Edit session
          </button>
          <button className="text-btn" onClick={() => removeSession(session)}>
            Remove
          </button>
        </div>
      </article>
    );
  });
}

function TopicCard({ state, topic, open, historySessions }) {
  const course = courseFor(state, topic);
  const link = safeURL(topic.url);
  return (
    <article className="compact-topic" style={courseStyle(course)}>
      <div className="compact-row">
        <span
          className={
            'status-dot ' + (done(topic) ? 'complete' : topic.status === 'Learning' ? 'learning' : '')
          }
          aria-hidden="true"
        />
        <div className="topic-info">
          <b className="topic-title">{topic.title}</b>
          <div className="muted">
            {course?.name} · {topic.hours}h · {topic.priority} · {topic.status}
          </div>
        </div>
        <button className="btn small" onClick={() => open('topic', topic)}>
          Edit
        </button>
      </div>
      <details className="topic-details">
        <summary>Topic details</summary>
        {topic.detail && <p>{topic.detail}</p>}
        {topic.proof && (
          <p>
            <b>Completion test</b> · {topic.proof}
          </p>
        )}
        <p className="muted">Confidence {topic.confidence || 0}/5</p>
        {topic.notes && (
          <p>
            <b>Notes</b> · {topic.notes}
          </p>
        )}
        {link ? (
          <a href={link} target="_blank" rel="noreferrer">
            {topic.resource || 'Open resource'}
          </a>
        ) : (
          topic.resource
        )}
      </details>
      {historySessions && <TopicHistory sessions={historySessions} />}
    </article>
  );
}

const weekdays = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];

function QuickTarget({ date, update }) {
  const [adding, setAdding] = useState(false);
  const [repeat, setRepeat] = useState('daily');
  const [scheduleError, setScheduleError] = useState('');
  function close() {
    setAdding(false);
    setRepeat('daily');
    setScheduleError('');
  }
  return adding ? (
    <form
      className="target-quick-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const title = form.get('title').trim();
        if (!title) return;
        const selected = form.getAll('weekdays').map(Number);
        if (repeat === 'weekdays' && !selected.length) {
          setScheduleError('Choose at least one weekday.');
          event.currentTarget.querySelector('[name="weekdays"]')?.focus();
          return;
        }
        const fields = { title, minutes: Number(form.get('minutes')), repeat };
        if (repeat === 'weekdays') fields.weekdays = selected;
        if (repeat !== 'once' && form.get('endDate')) fields.endDate = form.get('endDate');
        try {
          update((draft) => addTarget(draft, fields, date));
        } catch (error) {
          setScheduleError(error.message);
          return;
        }
        close();
      }}
    >
      <label>
        Target
        <input name="title" required maxLength={120} placeholder="e.g. DSA practice" autoFocus />
      </label>
      <label>
        Minutes
        <input name="minutes" type="number" min="1" max="1440" required defaultValue="30" />
      </label>
      <label>
        Repeat
        <select
          name="repeat"
          value={repeat}
          onChange={(event) => {
            setRepeat(event.target.value);
            setScheduleError('');
          }}
        >
          <option value="daily">Every day</option>
          <option value="weekdays">Selected weekdays</option>
          <option value="once">Once</option>
        </select>
      </label>
      {repeat !== 'once' && (
        <div className="target-schedule">
          {repeat === 'weekdays' && (
            <fieldset className="target-weekdays">
              <legend>Repeat on</legend>
              <div>
                {weekdays.map(([day, label]) => (
                  <label key={day}>
                    <input
                      type="checkbox"
                      name="weekdays"
                      value={day}
                      onChange={() => setScheduleError('')}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <label className="target-end-date">
            End date (optional)
            <input
              type="date"
              name="endDate"
              min={date}
              max="9999-12-31"
              onChange={() => setScheduleError('')}
            />
          </label>
          {scheduleError && <p role="alert">{scheduleError}</p>}
        </div>
      )}
      <div className="row target-quick-actions">
        <button type="submit" className="btn primary">
          Add
        </button>
        <button type="button" className="text-btn" onClick={close}>
          Cancel
        </button>
      </div>
    </form>
  ) : (
    <button className="btn primary small" onClick={() => setAdding(true)}>
      + Add target
    </button>
  );
}

function TomorrowTaskPicker({ tasks, onAdd, onClose }) {
  const dialog = useRef(null);
  const [selected, setSelected] = useState(() => new Set());
  const selectedIds = tasks.filter((task) => selected.has(task.id)).map((task) => task.id);
  useLayoutEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  function close() {
    dialog.current.close();
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="tomorrow-task-title"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div className="modal-inner">
        <div className="sectionhead">
          <h2 id="tomorrow-task-title">Start tomorrow’s tasks</h2>
          <button type="button" className="btn small" onClick={close}>
            Close
          </button>
        </div>
        {tasks.length ? (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!selectedIds.length) return;
              onAdd(selectedIds);
              close();
            }}
          >
            <div
              className="plan-choices tomorrow-task-choices"
              role="group"
              aria-label="Tomorrow’s pending tasks"
            >
              {tasks.map((task) => (
                <label key={task.id}>
                  <input
                    type="checkbox"
                    checked={selected.has(task.id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSelected((previous) => {
                        const next = new Set(previous);
                        if (checked) next.add(task.id);
                        else next.delete(task.id);
                        return next;
                      });
                    }}
                  />
                  <span>
                    <strong>{task.title}</strong>
                    <small className="muted">
                      Due {formatDate(task.dueDate)} · {task.minutes} min
                      {task.scheduledDate && ' · Moved to ' + formatDate(task.scheduledDate)}
                    </small>
                  </span>
                </label>
              ))}
            </div>
            <div className="tomorrow-task-actions">
              <button type="submit" className="btn primary" disabled={!selectedIds.length}>
                Add to today
              </button>
            </div>
          </form>
        ) : (
          <p className="empty">No pending tasks for tomorrow.</p>
        )}
      </div>
    </dialog>
  );
}

function StartTomorrowTasks({ state, date, update }) {
  const [open, setOpen] = useState(false);
  function add(ids) {
    if (date === today()) update((draft) => addTomorrowTasks(draft, date, ids) || false);
  }
  return (
    <>
      <button type="button" className="btn small" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Start tomorrow’s tasks
      </button>
      {open && (
        <TomorrowTaskPicker
          tasks={getTomorrowTasks(state, date)}
          onAdd={add}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function DailyTask({ state, task, date, open, update, onMove, showDueDate }) {
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState('');
  const topic = state.topics.find((topic) => topic.id === task.topicId);
  const course = topic && courseFor(state, topic);
  const checked = task.completed;
  const showDue = showDueDate || task.early || task.completedEarly;
  const dueLabel = 'Due ' + formatDate(task.dueDate);
  const canMove = !task.early && !checked && (task.carried || task.scheduledDate) && date < '9999-12-31';
  function move(event) {
    event.preventDefault();
    const destination = new FormData(event.currentTarget).get('date');
    if (onMove(task, destination)) {
      setMoving(false);
    } else {
      setMoveError('This task could not be moved from this day.');
    }
  }
  return (
    <article className={'target ' + (checked ? 'checked' : '')} style={courseStyle(course)}>
      <div className="target-main">
        <button
          className="target-check"
          aria-pressed={checked}
          disabled={task.completedEarly}
          aria-label={
            (task.completedEarly ? 'Completed early' : checked ? 'Undo' : 'Complete') +
            ' daily target: ' +
            task.title +
            (showDue || task.carried || task.scheduledDate ? ' due ' + formatDate(task.dueDate) : '')
          }
          onClick={() => update((draft) => setDayTaskCompleted(draft, date, task, !checked))}
        >
          {checked ? '✓' : ''}
        </button>
        <div className="topic-info">
          <b className="topic-title">{task.title}</b>
          <p className="muted">
            {[
              topic ? course?.name : 'Custom target',
              task.minutes + ' min',
              topic?.status,
              !showDue && task.scheduledDate ? 'Originally due ' + formatDate(task.dueDate) : null,
              task.scheduledDate ? 'Moved to ' + formatDate(task.scheduledDate) : null,
              !showDue && task.carried && !task.scheduledDate ? dueLabel : null,
              task.completedEarly ? 'Completed early' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {showDue && <span className="task-due muted">{dueLabel}</span>}
        </div>
        <div className="task-actions">
          {topic && (
            <button className="text-btn" onClick={() => open('session', null, topic.id)}>
              Log study
            </button>
          )}
          {canMove && (
            <button
              className="text-btn"
              aria-expanded={moving}
              aria-label={'Move to… ' + task.title + ' due ' + formatDate(task.dueDate)}
              onClick={() => {
                setMoving(!moving);
                setMoveError('');
              }}
            >
              Move to…
            </button>
          )}
          {!task.early && (task.carried || task.recurringId || task.scheduledDate) && !checked && (
            <button
              className="text-btn"
              aria-label={'Dismiss ' + task.title + ' due ' + formatDate(task.dueDate)}
              onClick={() => update((draft) => dismissDayTask(draft, date, task))}
            >
              Skip
            </button>
          )}
        </div>
      </div>
      {canMove && moving && (
        <form className="task-move-form" onSubmit={move}>
          <label>
            New date
            <input
              aria-label={'New date for ' + task.title}
              type="date"
              name="date"
              min={addDays(date, 1)}
              max="9999-12-31"
              required
              autoFocus
              onChange={() => setMoveError('')}
            />
          </label>
          <button type="submit" className="btn primary small">
            Move task
          </button>
          <button type="button" className="text-btn" onClick={() => setMoving(false)}>
            Cancel
          </button>
          {moveError && <p role="alert">{moveError}</p>}
        </form>
      )}
      {topic && (topic.detail || topic.proof) && (
        <details className="topic-details">
          <summary>Topic details</summary>
          {topic.detail && <p>{topic.detail}</p>}
          {topic.proof && (
            <p>
              <b>Completion test</b> · {topic.proof}
            </p>
          )}
          <button className="text-btn" onClick={() => open('topic', topic)}>
            Edit topic
          </button>
        </details>
      )}
    </article>
  );
}

export function Daily({
  state,
  date,
  move,
  selectDay,
  showWeek,
  showRoadmap,
  open,
  update,
  removeSession,
}) {
  const [moveNotice, setMoveNotice] = useState(null);
  const week = currentWeek(state, date);
  const plan = getPlan(state, date);
  const targets = getDayTasks(state, date);
  const planned = targets.filter((task) => !task.carried);
  const backlog = targets.filter((task) => task.carried);
  const earlyTitles = new Set(targets.filter((task) => task.early).map((task) => task.title));
  const countedTargets = targets.filter((task) => !task.completedEarly);
  const repeaters = (state.settings.targets || []).filter(
    (rule) => rule.repeat !== 'once' && (!rule.endDate || rule.endDate > today()),
  );
  const sessions = state.logs
    .filter((log) => log.date === date)
    .slice()
    .reverse();
  const completed = countedTargets.filter((task) => task.completed).length;
  function onMove(task, destination) {
    if (!destination || destination <= date) return false;
    const moved = update((draft) => moveDayTask(draft, date, task, destination));
    if (moved) setMoveNotice({ title: task.title, origin: date, destination });
    return moved;
  }
  return (
    <>
      <div className="datebar">
        <div className="row">
          <button className="btn small" aria-label="Previous day" onClick={() => move(-1)}>
            ‹
          </button>
          <input
            type="date"
            aria-label="Study date"
            min="0001-01-01"
            max="9999-12-31"
            value={date}
            onChange={(event) => {
              if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) selectDay(event.target.value);
            }}
          />
          <button className="btn small" aria-label="Next day" onClick={() => move(1)}>
            ›
          </button>
          {date !== today() && (
            <button className="text-btn" onClick={() => selectDay(today())}>
              Today
            </button>
          )}
        </div>
        <span className="muted">
          Week {week} · {weekRange(state, week)}
        </span>
      </div>
      <div className="focus-layout">
        <div className="focus-main">
          <section className="card focus-panel">
            <ProgressHeading
              label={date === today() ? 'Today’s plan' : formatDate(date) + ' plan'}
              count={completed}
              total={countedTargets.length}
              unit="targets"
            >
              {countedTargets.length - completed} remaining · {hours(totalMinutes(sessions))} studied
            </ProgressHeading>
            <div className="task-header">
              <h2>Tasks</h2>
              <div className="row target-header-actions">
                <button className="text-btn" onClick={() => open('plan')}>
                  {plan ? 'Edit plan' : 'Plan day'}
                </button>
                {date === today() && (
                  <StartTomorrowTasks key={'tomorrow-' + date} {...{ state, date, update }} />
                )}
                <QuickTarget key={date} {...{ date, update }} />
              </div>
            </div>
            {moveNotice?.origin === date && (
              <div className="notice task-move-notice" role="status">
                {moveNotice.title} moved to {formatDate(moveNotice.destination)}.
                <button className="text-btn" onClick={() => selectDay(moveNotice.destination)}>
                  View day
                </button>
              </div>
            )}
            {planned.length ? (
              <div className="target-list">
                {planned.map((task) => (
                  <DailyTask
                    key={date + task.id}
                    {...{ state, task, date, open, update, onMove }}
                    showDueDate={earlyTitles.has(task.title)}
                  />
                ))}
              </div>
            ) : (
              <p className="empty">Nothing scheduled for this day.</p>
            )}
            {!!backlog.length && (
              <details
                className="backlog-section"
                key={date}
                open={backlog.length <= 12 ? true : undefined}
              >
                <summary>
                  Backlog{' '}
                  <span className="muted">
                    · {backlog.filter((task) => !task.completed).length} remaining
                  </span>
                </summary>
                <div className="target-list">
                  {backlog.map((task) => (
                    <DailyTask
                      key={date + task.id}
                      {...{ state, task, date, open, update, onMove }}
                      showDueDate={earlyTitles.has(task.title)}
                    />
                  ))}
                </div>
              </details>
            )}
            {!!repeaters.length && (
              <details className="backlog-section">
                <summary>Manage recurring targets</summary>
                {repeaters.map((rule) => (
                  <div className="row spread recurring-rule" key={rule.id}>
                    <span>
                      {rule.title}{' '}
                      <small className="muted">
                        · {rule.minutes} min{' '}
                        {rule.repeat === 'daily'
                          ? 'daily'
                          : weekdays
                              .filter(([day]) => rule.weekdays?.includes(day))
                              .map(([, label]) => label)
                              .join(', ')}
                        {rule.endDate ? ' · Through ' + formatDate(rule.endDate) : ''}
                      </small>
                    </span>
                    <button
                      className="text-btn"
                      onClick={() => {
                        if (confirm('Stop scheduling new occurrences of this target?')) {
                          update((draft) => stopTarget(draft, rule.id, today()));
                        }
                      }}
                    >
                      Stop repeating
                    </button>
                  </div>
                ))}
              </details>
            )}
            <p className="quiet-note">
              Daily checks record your work. Topic mastery is tracked separately. Day 7 is for review and
              catch-up.
            </p>
          </section>
          <section className="card session-panel">
            <div className="sectionhead">
              <div>
                <h2>Study sessions</h2>
                <p className="sub">
                  {sessions.length} recorded · {hours(totalMinutes(sessions))}
                </p>
              </div>
              <button className="btn primary" onClick={() => open('session')}>
                + Log study
              </button>
            </div>
            {sessions.length ? (
              <details>
                <summary>View session history</summary>
                <Sessions {...{ state, sessions, open, removeSession }} />
              </details>
            ) : (
              <p className="muted">No sessions logged yet.</p>
            )}
          </section>
        </div>
        <aside className="focus-side">
          <CompletionChart {...{ state, week, selectDay, showWeek }} selected={date} />
          <section className="side-progress">
            <div className="sectionhead">
              <h2>Course progress</h2>
              <button className="text-btn" onClick={showRoadmap}>
                View →
              </button>
            </div>
            <CourseProgress state={state} topics={activeTopics(state)} />
          </section>
        </aside>
      </div>
    </>
  );
}

export function Weekly({ state, week, setWeek, selectDay, open, update, removeSession }) {
  const topics = weekTopics(state, week);
  const sessions = weekLogs(state, week)
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));
  const overdue = activeTopics(state).filter((topic) => topic.week < week && !done(topic));
  const current = currentWeek(state);
  const max = Math.max(8, week, current, ...activeTopics(state).map((topic) => topic.week));
  const totalHours = Math.round(topics.reduce((sum, topic) => sum + topic.hours, 0) * 10) / 10;
  return (
    <>
      <div className="datebar">
        <div className="weeknav">
          <button
            className="btn small"
            aria-label="Previous week"
            disabled={week <= 1}
            onClick={() => setWeek(week - 1)}
          >
            ‹
          </button>
          <select
            value={week}
            aria-label="Week"
            onChange={(event) => setWeek(Number(event.target.value))}
          >
            {Array.from({ length: Math.min(520, max) }, (_, i) => (
              <option key={i} value={i + 1}>
                Week {i + 1}
              </option>
            ))}
            {week > 520 && <option value={week}>Week {week}</option>}
          </select>
          <button
            className="btn small"
            aria-label="Next week"
            disabled={week >= 520}
            onClick={() => setWeek(week + 1)}
          >
            ›
          </button>
          <button className="text-btn" onClick={() => setWeek(current)}>
            Current
          </button>
        </div>
        <span className="muted">{weekRange(state, week)}</span>
      </div>
      <div className="focus-layout">
        <div className="focus-main">
          <section className="card focus-panel">
            <ProgressHeading
              label="Weekly goals"
              count={topics.filter(done).length}
              total={topics.length}
            >
              {totalHours}h planned · {overdue.length} overdue
            </ProgressHeading>
            <div className="task-header">
              <h2>Week {week} syllabus</h2>
              <button className="text-btn" onClick={() => open('topic')}>
                + Goal
              </button>
            </div>
            {!topics.length && <p className="empty">No goals assigned.</p>}
            {state.courses.map((course) => {
              const group = topics.filter((topic) => topic.courseId === course.id);
              return (
                group.length > 0 && (
                  <div className="course-group" key={course.id} style={courseStyle(course)}>
                    <div className="row spread">
                      <h3 className="course-heading">{course.name}</h3>
                      <span className="muted">
                        {group.filter(done).length}/{group.length}
                      </span>
                    </div>
                    {group.map((topic) => (
                      <TopicCard {...{ state, topic, open }} key={topic.id} />
                    ))}
                  </div>
                )
              );
            })}
            {!!overdue.length && (
              <details className="section">
                <summary>{overdue.length} overdue topics</summary>
                {overdue.map((topic) => (
                  <TopicCard {...{ state, topic, open }} key={topic.id} />
                ))}
              </details>
            )}
          </section>
          <section className="card">
            <details key={week}>
              <summary className="section-summary">Weekly reflection</summary>
              <form
                className="reflection"
                onSubmit={(event) => {
                  event.preventDefault();
                  const review = new FormData(event.currentTarget).get('review').trim();
                  update((draft) => {
                    draft.settings.weeklyReview[week] = review;
                  });
                }}
              >
                <textarea
                  aria-label="Weekly reflection"
                  rows="4"
                  name="review"
                  placeholder="Wins, blockers and next steps"
                  defaultValue={state.settings.weeklyReview[week] || ''}
                />
                <button className="btn primary">Save reflection</button>
              </form>
            </details>
          </section>
        </div>
        <aside className="focus-side">
          <CompletionChart {...{ state, week, selectDay }} />
          <section className="side-progress">
            <details>
              <summary className="section-summary">{sessions.length} study sessions</summary>
              <Sessions {...{ state, sessions, open, removeSession }} />
            </details>
          </section>
        </aside>
      </div>
    </>
  );
}

export function Roadmap({ state, open, archive }) {
  const [courseFilter, setCourse] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const historyByTopic = useMemo(() => {
    const history = new Map();
    for (const session of state.logs) {
      if (!history.has(session.topicId)) history.set(session.topicId, []);
      history.get(session.topicId).push(session);
    }
    return history;
  }, [state.logs]);
  const topics = activeTopics(state);
  const list = topics.filter(
    (topic) =>
      (!courseFilter || topic.courseId === courseFilter) &&
      (!status || topic.status === status) &&
      [topic.title, topic.detail, topic.resource]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const archived = state.topics.filter((topic) => topic.archived);
  const weeks = [...new Set(list.map((topic) => topic.week))].sort((a, b) => a - b);
  return (
    <>
      <section className="card overview-panel">
        <ProgressHeading
          label="Degree progress"
          count={topics.filter(done).length}
          total={topics.length}
        >
          {topics.filter((topic) => topic.status === 'Mastered').length} mastered ·{' '}
          {hours(totalMinutes(state.logs))} studied
        </ProgressHeading>
        <CourseProgress state={state} topics={topics} editCourse={open} />
        <SyllabusChart topics={topics} />
      </section>
      <section className="card roadmap-panel">
        <div className="sectionhead">
          <h2>Expandable syllabus</h2>
          <div className="actions">
            <button className="btn" onClick={() => open('course')}>
              + Course
            </button>
            <button className="btn primary" onClick={() => open('topic', null, courseFilter)}>
              + Topic
            </button>
          </div>
        </div>
        <details className="mastery-help">
          <summary>How progress is measured</summary>
          <p className="muted">
            Learning means studied. Practiced means the completion test passed. Mastered means
            independent implementation and explanation. Practiced and Mastered both count toward
            progress.
          </p>
        </details>
        <div className="filters">
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            type="search"
            aria-label="Search topics"
            placeholder="Search topics"
          />
          <select
            value={courseFilter}
            onChange={(event) => setCourse(event.target.value)}
            aria-label="Course filter"
          >
            <option value="">All courses</option>
            {state.courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.name}
              </option>
            ))}
          </select>
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
            aria-label="Status filter"
          >
            <option value="">All statuses</option>
            {statuses.map((label) => (
              <option key={label}>{label}</option>
            ))}
          </select>
        </div>
        {!weeks.length && <p className="empty">No matching topics.</p>}
        {weeks.map((week) => {
          const group = list.filter((topic) => topic.week === week);
          const filtering = !!(search.trim() || courseFilter || status);
          return (
            <details
              key={week + '-' + filtering}
              className="roadmap-week"
              open={filtering || currentWeek(state) === week ? true : undefined}
            >
              <summary>
                <span>
                  <b>Week {week}</b>
                  <small>{weekRange(state, week)}</small>
                </span>
                <span className="muted">
                  {group.filter(done).length}/{group.length} complete
                </span>
              </summary>
              {state.courses.map((course) => {
                const items = group.filter((topic) => topic.courseId === course.id);
                return (
                  items.length > 0 && (
                    <div className="course-group" style={courseStyle(course)} key={course.id}>
                      <h3 className="course-heading">{course.name}</h3>
                      {items.map((topic) => (
                        <TopicCard
                          {...{ state, topic, open }}
                          key={topic.id}
                          historySessions={historyByTopic.get(topic.id) || []}
                        />
                      ))}
                    </div>
                  )
                );
              })}
            </details>
          );
        })}
        {!!archived.length && (
          <details className="section">
            <summary>Archived topics &amp; previous broad modules</summary>
            {archived.map((topic) => (
              <div className="topic" key={topic.id}>
                <div className="row spread">
                  <button className="text-btn" onClick={() => open('topic', topic)}>
                    {topic.title}
                  </button>
                  <button className="btn small" onClick={() => archive(topic, false)}>
                    Restore
                  </button>
                </div>
                <TopicHistory sessions={historyByTopic.get(topic.id)} />
              </div>
            ))}
          </details>
        )}
      </section>
      <Resources />
    </>
  );
}

function Resources() {
  return (
    <section className="card section">
      <details>
        <summary className="section-summary">Resource library &amp; study strategy</summary>
        <div className="topic">
          <b>MLP · Hands-On Machine Learning, third edition</b>
          <p className="detail">
            Study classical ML in chapters 1–9 and implement the examples independently.{' '}
            <a href="https://github.com/ageron/handson-ml3" target="_blank" rel="noreferrer">
              Companion notebooks
            </a>
          </p>
        </div>
        <div className="topic">
          <b>DL &amp; GenAI · PyTorch</b>
          <p className="detail">
            Read chapters 10–17 selectively for concepts. For coding, use{' '}
            <a href="https://pytorch.org/tutorials/" target="_blank" rel="noreferrer">
              PyTorch tutorials
            </a>
            ,{' '}
            <a href="https://karpathy.ai/zero-to-hero.html" target="_blank" rel="noreferrer">
              Karpathy
            </a>
            , and{' '}
            <a href="https://huggingface.co/learn" target="_blank" rel="noreferrer">
              Hugging Face Learn
            </a>
            .
          </p>
        </div>
        <div className="topic">
          <b>MAD 1 · Flask and SQL</b>
          <p className="detail">
            <a
              href="https://flask.palletsprojects.com/en/stable/tutorial/"
              target="_blank"
              rel="noreferrer"
            >
              Flask tutorial
            </a>
            ,{' '}
            <a href="https://sqlbolt.com/" target="_blank" rel="noreferrer">
              SQLBolt
            </a>
            , and{' '}
            <a href="https://getbootstrap.com/docs/" target="_blank" rel="noreferrer">
              Bootstrap documentation
            </a>
            . Build a role-based booking app from scratch.
          </p>
        </div>
        <p className="note">
          The default preparation plan estimates {syllabusHours} hours across eight weeks. Verify the
          official IITM syllabus, allowed tools, grading, and deadlines for your term.
        </p>
      </details>
    </section>
  );
}
