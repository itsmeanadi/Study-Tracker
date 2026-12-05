import React, { useLayoutEffect, useRef } from 'react';
import {
  activities,
  activeTopics,
  formatDate,
  getPlan,
  priorities,
  statuses,
  syllabusHours,
} from './model.js';

const options = (values) => values.map((value) => <option key={value}>{value}</option>);
const textArea = (label, name, value, placeholder) => (
  <label className="full">
    {label}
    <textarea name={name} rows="3" defaultValue={value} placeholder={placeholder} />
  </label>
);

export function Editor({ state, editor, date, week, onClose, onSave, onArchive }) {
  const dialog = useRef(null);
  const { kind, item, preset } = editor;
  const title = {
    settings: 'Plan settings',
    plan: 'Plan ' + formatDate(date),
    topic: item ? 'Update topic' : 'Add topic',
    course: item ? 'Edit course' : 'Add course',
    session: item ? 'Edit study session' : 'Log study',
  }[kind];

  useLayoutEffect(() => {
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, []);

  function submit(event) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    onSave(kind === 'plan' ? data.getAll('targets') : Object.fromEntries(data));
  }

  return (
    <dialog
      ref={dialog}
      className="modal"
      aria-labelledby="editor-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="modal-inner">
        <div className="sectionhead">
          <h2 id="editor-title">{title}</h2>
          <button className="btn small" onClick={onClose}>
            Close
          </button>
        </div>
        <form className="formgrid" onSubmit={submit}>
          {kind === 'settings' && (
            <>
              <label className="full">
                Degree / plan title
                <input name="title" required defaultValue={state.settings.title} />
              </label>
              <label>
                Start date (week 1)
                <input
                  name="startDate"
                  type="date"
                  min="0001-01-01"
                  max="9999-12-25"
                  required
                  defaultValue={state.settings.startDate}
                />
              </label>
              <label>
                Weekly study hours
                <input
                  name="weeklyHours"
                  type="number"
                  min="1"
                  max="168"
                  step="0.25"
                  required
                  defaultValue={state.settings.weeklyHours}
                />
              </label>
              <p className="muted full">
                Changing the start date shifts the planned weeks. Logged session dates stay fixed. The
                default syllabus estimates {syllabusHours} hours.
              </p>
            </>
          )}
          {kind === 'plan' && <PlanFields {...{ state, date }} />}
          {kind === 'session' && <SessionFields {...{ state, item, preset }} />}
          {kind === 'topic' && <TopicFields {...{ state, item, preset, week }} />}
          {kind === 'course' && (
            <>
              <label className="full">
                Course name
                <input name="name" required defaultValue={item?.name || ''} />
              </label>
              <label>
                Color
                <input name="color" type="color" defaultValue={item?.color || '#315bb5'} />
              </label>
            </>
          )}
          <div className="row full">
            <button className="btn primary" type="submit">
              {
                {
                  settings: 'Save settings',
                  plan: 'Save daily plan',
                  session: 'Save study session',
                  topic: 'Save topic',
                  course: 'Save course',
                }[kind]
              }
            </button>
            {kind === 'topic' && item && (
              <button
                type="button"
                className="btn danger"
                onClick={() => onArchive(item, !item.archived)}
              >
                {item.archived ? 'Restore' : 'Archive'}
              </button>
            )}
          </div>
        </form>
      </div>
    </dialog>
  );
}

function PlanFields({ state, date }) {
  const plan = getPlan(state, date);
  const ids = plan?.ids || [];
  const topics = state.topics
    .filter((topic) => !topic.archived || ids.includes(topic.id))
    .sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)) || a.week - b.week);
  return (
    <div className="full plan-choices">
      {!topics.length && (
        <p className="empty">No topics available. Add a topic from the roadmap first.</p>
      )}
      {topics.map((topic) => (
        <label key={topic.id}>
          <input
            name="targets"
            type="checkbox"
            value={topic.id}
            defaultChecked={ids.includes(topic.id)}
          />
          <span>
            {topic.title}
            <small className="muted">
              Week {topic.week} · {state.courses.find((course) => course.id === topic.courseId)?.name}
            </small>
          </span>
        </label>
      ))}
    </div>
  );
}

function SessionFields({ state, item, preset }) {
  const topics = activeTopics(state);
  const types = item?.type && !activities.includes(item.type) ? [...activities, item.type] : activities;
  return (
    <>
      <label className="full">
        Topic
        <select name="topicId" required defaultValue={item?.topicId || preset || ''}>
          <option value="">Choose a topic</option>
          {state.courses.map((course) => (
            <optgroup label={course.name} key={course.id}>
              {state.topics
                .filter(
                  (topic) =>
                    topic.courseId === course.id &&
                    (!topic.archived || topic.id === item?.topicId || topic.id === preset),
                )
                .map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    W{topic.week} · {topic.title}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </label>
      {!topics.length && !item && !preset && (
        <p className="muted full">Add a topic from the roadmap before logging a session.</p>
      )}
      <label>
        Minutes studied
        <input
          name="minutes"
          type="number"
          min="1"
          max="1440"
          required
          defaultValue={item?.minutes || 45}
        />
      </label>
      <label>
        Activity
        <select name="type" defaultValue={item?.type || 'Coding'}>
          {options(types)}
        </select>
      </label>
      <label className="full">
        Progress after this session
        <select name="statusAfter" defaultValue={item?.statusAfter || ''}>
          <option value="">Keep topic status</option>
          {options(statuses)}
        </select>
      </label>
      {textArea('What did you learn or build?', 'notes', item?.notes)}
      {textArea('Blockers or weak areas', 'blocker', item?.blocker)}
      <label className="full">
        Evidence (optional link or filename)
        <input name="evidence" defaultValue={item?.evidence} />
      </label>
    </>
  );
}

function TopicFields({ state, item, preset, week }) {
  return (
    <>
      <label className="full">
        Topic title
        <input name="title" required defaultValue={item?.title || ''} />
      </label>
      <label>
        Course
        <select
          name="courseId"
          required
          defaultValue={item?.courseId || preset || state.courses[0]?.id || ''}
        >
          {state.courses.map((course) => (
            <option key={course.id} value={course.id}>
              {course.name}
            </option>
          ))}
        </select>
      </label>
      {!state.courses.length && <p className="muted full">Add a course from the roadmap first.</p>}
      <label>
        Target week
        <input
          name="week"
          type="number"
          min="1"
          max="520"
          required
          defaultValue={item?.week || Math.min(520, week)}
        />
      </label>
      <label>
        Estimated hours
        <input name="hours" type="number" min="0" step="any" required defaultValue={item?.hours ?? 2} />
      </label>
      <label>
        Priority
        <select name="priority" defaultValue={item?.priority || 'Core'}>
          {options(priorities)}
        </select>
      </label>
      {textArea('Topics to study', 'detail', item?.detail)}
      {textArea('Practical completion test', 'proof', item?.proof)}
      <label className="full">
        Resource name
        <input name="resource" defaultValue={item?.resource} />
      </label>
      <label className="full">
        Resource URL
        <input name="url" type="url" defaultValue={item?.url} />
      </label>
      <label>
        Status
        <select name="status" defaultValue={item?.status || 'Not started'}>
          {options(statuses)}
        </select>
      </label>
      <label>
        Confidence (0–5)
        <input
          name="confidence"
          type="number"
          min="0"
          max="5"
          step="any"
          defaultValue={item?.confidence || 0}
        />
      </label>
      {textArea('Notes / evidence / weak areas', 'notes', item?.notes)}
    </>
  );
}
