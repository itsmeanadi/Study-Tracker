import React, { useState } from 'react';
import {
  activeTopics,
  addDays,
  color,
  currentWeek,
  done,
  formatDate,
  getPlan,
  hours,
  percent,
  safeURL,
  statuses,
  syllabusHours,
  today,
  totalMinutes,
  weekLogs,
  weekStart,
  weekTopics,
} from './model.js';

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

function ProgressHeading({ label, count, total, children }) {
  const progress = total ? Math.round((count / total) * 100) : 0;
  return (
    <>
      <div className="sectionhead">
        <div>
          <span className="eyebrow">{label}</span>
          <h2 className="big-progress">
            {count}
            <span> / {total} topics done</span>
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

function Activity({ state, week, selected, selectDay, showWeek }) {
  const logs = weekLogs(state, week);
  const start = weekStart(state, week);
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(start, index);
    return { date, minutes: totalMinutes(logs.filter((log) => log.date === date)) };
  });
  const goal = state.settings.weeklyHours * 60;
  const max = Math.max(goal / 7, ...days.map((day) => day.minutes));
  return (
    <section className="card activity">
      <div className="sectionhead">
        <h2>{showWeek ? 'This week' : 'Study activity'}</h2>
        {showWeek && (
          <button className="text-btn" onClick={() => showWeek(week)}>
            Goals →
          </button>
        )}
      </div>
      <div className="weekly-number">
        {hours(totalMinutes(logs))}
        <span> / {state.settings.weeklyHours}h</span>
      </div>
      <Bar progress={(totalMinutes(logs) / goal) * 100} />
      <div className="study-chart" aria-label="Daily study time this week">
        {days.map(({ date, minutes }) => (
          <button
            type="button"
            key={date}
            aria-pressed={date === selected}
            aria-label={formatDate(date) + ', ' + minutes + ' minutes studied'}
            onClick={() => selectDay(date)}
          >
            <span>{hours(minutes)}</span>
            <span className="study-chart-track">
              <i style={{ height: (minutes / max) * 100 + '%' }} />
            </span>
            <span>{formatDate(date, { weekday: 'short' })}</span>
          </button>
        ))}
      </div>
      <p className="chart-guide">Study hours · select a day</p>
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

function TopicCard({ state, topic, open }) {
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
  const week = currentWeek(state, date);
  const plan = getPlan(state, date);
  const targets = (plan?.ids || []).map((id) => state.topics.find((topic) => topic.id === id));
  const sessions = state.logs
    .filter((log) => log.date === date)
    .slice()
    .reverse();
  const completed = plan?.completed.length || 0;
  function toggle(id) {
    update((draft) => {
      const selection = getPlan(draft, date);
      const list = selection.completed;
      draft.settings.dailyPlans[date] = {
        ...selection,
        completed: list.includes(id) ? list.filter((item) => item !== id) : [...list, id],
      };
    });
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
              total={targets.length}
            >
              {targets.length - completed} remaining · {hours(totalMinutes(sessions))} studied
            </ProgressHeading>
            <div className="task-header">
              <h2>Tasks</h2>
              <button className="text-btn" onClick={() => open('plan')}>
                {plan ? 'Edit plan' : '+ Plan day'}
              </button>
            </div>
            {targets.length ? (
              <div className="target-list">
                {targets.map((topic) => {
                  const checked = plan.completed.includes(topic.id);
                  const course = courseFor(state, topic);
                  return (
                    <article
                      className={'target ' + (checked ? 'checked' : '')}
                      key={topic.id}
                      style={courseStyle(course)}
                    >
                      <div className="target-main">
                        <button
                          className="target-check"
                          aria-pressed={checked}
                          aria-label={(checked ? 'Undo' : 'Complete') + ' daily target: ' + topic.title}
                          onClick={() => toggle(topic.id)}
                        >
                          {checked ? '✓' : ''}
                        </button>
                        <div className="topic-info">
                          <b className="topic-title">{topic.title}</b>
                          <p className="muted">
                            {course?.name} · {topic.hours}h · {topic.status}
                          </p>
                        </div>
                        <button className="text-btn" onClick={() => open('session', null, topic.id)}>
                          Log study
                        </button>
                      </div>
                      {(topic.detail || topic.proof) && (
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
                })}
              </div>
            ) : (
              <p className="empty">Nothing scheduled for this day.</p>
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
          <Activity {...{ state, week, selectDay, showWeek }} selected={date} />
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
          <Activity {...{ state, week, selectDay }} />
          <section className="side-progress">
            <h2>Daily targets</h2>
            <div className="day-goals">
              {Array.from({ length: 7 }, (_, i) => {
                const date = addDays(weekStart(state, week), i);
                const plan = getPlan(state, date);
                return (
                  <button className="day-target" key={date} onClick={() => selectDay(date)}>
                    {formatDate(date, { weekday: 'short' })}
                    <strong>{plan ? plan.completed.length + '/' + plan.ids.length : '–'}</strong>
                    {plan && (
                      <Bar
                        progress={plan.ids.length ? (plan.completed.length / plan.ids.length) * 100 : 0}
                        tint="#13896e"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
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
                        <TopicCard {...{ state, topic, open }} key={topic.id} />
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
              <div className="topic row spread" key={topic.id}>
                <button className="text-btn" onClick={() => open('topic', topic)}>
                  {topic.title}
                </button>
                <button className="btn small" onClick={() => archive(topic, false)}>
                  Restore
                </button>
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
