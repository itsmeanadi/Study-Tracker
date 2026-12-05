import seed from './syllabus.json' with { type: 'json' };

export const statuses = ['Not started', 'Learning', 'Practiced', 'Mastered'];
export const priorities = ['Core', 'Competitive', 'Extension'];
export const activities = [
  'Theory',
  'Coding',
  'Practice project',
  'Revision',
  'Viva practice',
  'Experiment',
];
export const uid = () => crypto.randomUUID();
export const today = () => dateKey(new Date());
const dayMs = 86_400_000;
const dateKey = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, i) => String(part).padStart(i ? 2 : 4, '0'))
    .join('-');
const dateTime = (date) => Date.parse(date + 'T00:00:00Z');
const daysBetween = (a, b) => (dateTime(a) - dateTime(b)) / dayMs;
const validDate = (date) =>
  typeof date === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(dateTime(date)) &&
  new Date(dateTime(date)).toISOString().slice(0, 10) === date;
export const addDays = (date, days) =>
  new Date(dateTime(date) + days * dayMs).toISOString().slice(0, 10);
export const formatDate = (date, options = { day: 'numeric', month: 'short' }) =>
  new Date(dateTime(date)).toLocaleDateString(undefined, { ...options, timeZone: 'UTC' });
export const weekStart = (state, week) => addDays(state.settings.startDate, (week - 1) * 7);
export const currentWeek = (state, date = today()) =>
  Math.max(1, Math.floor(daysBetween(date, state.settings.startDate) / 7) + 1);
export const activeTopics = (state) => state.topics.filter((topic) => !topic.archived);
export const weekTopics = (state, week) => activeTopics(state).filter((topic) => topic.week === week);
export function weekLogs(state, week) {
  const start = weekStart(state, week);
  const end = addDays(start, 6);
  return state.logs.filter((log) => log.date >= start && log.date <= end);
}
export const done = (topic) => ['Practiced', 'Mastered'].includes(topic.status);
export const percent = (topics) =>
  topics.length ? Math.round((topics.filter(done).length / topics.length) * 100) : 0;
export const totalMinutes = (logs) => logs.reduce((sum, log) => sum + log.minutes, 0);
export const hours = (minutes) => Math.round(minutes / 6) / 10 + 'h';
export const color = (course) =>
  /^#[0-9a-f]{6}$/i.test(course?.color || '') ? course.color : '#64748b';
export const safeURL = (url) => (typeof url === 'string' && /^https?:\/\//i.test(url) ? url : undefined);
export const syllabusHours = seed.topics.reduce((sum, topic) => sum + topic.hours, 0);

export function fresh(startDate = today()) {
  return {
    schemaVersion: 1,
    settings: {
      title: 'IITM BS Degree',
      startDate,
      weeklyHours: 25,
      weeklyReview: {},
      dailyPlans: {},
      targets: [],
      taskOutcomes: {},
      contentVersion: 5,
    },
    courses: structuredClone(seed.courses),
    topics: structuredClone(seed.topics),
    logs: [],
  };
}

const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const recordId = (value) => typeof value === 'string' && !!value.length && value.length <= 200;
const numberIn = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const string = (value) => (typeof value === 'string' ? value : '');
const pickStrings = (source, keys) => Object.fromEntries(keys.map((key) => [key, string(source[key])]));

export function importProgress(input) {
  if (
    !object(input) ||
    input.schemaVersion !== 1 ||
    !object(input.settings) ||
    !validDate(input.settings.startDate) ||
    !numberIn(input.settings.weeklyHours, 1, 168) ||
    !Array.isArray(input.courses) ||
    !Array.isArray(input.topics) ||
    !Array.isArray(input.logs)
  ) {
    throw Error('Unsupported or invalid StudyOS progress JSON.');
  }
  const courseIds = new Set();
  const topicIds = new Set();
  const logIds = new Set();
  const courses = input.courses.map((course) => {
    if (
      !object(course) ||
      !recordId(course.id) ||
      courseIds.has(course.id) ||
      typeof course.name !== 'string'
    ) {
      throw Error('The backup contains an invalid course.');
    }
    courseIds.add(course.id);
    return { id: course.id, name: course.name, color: color(course) };
  });
  const topics = input.topics.map((topic) => {
    if (
      !object(topic) ||
      !recordId(topic.id) ||
      topicIds.has(topic.id) ||
      !courseIds.has(topic.courseId) ||
      typeof topic.title !== 'string' ||
      !Number.isInteger(topic.week) ||
      !numberIn(topic.week, 1, 520) ||
      !numberIn(topic.hours, 0, Number.MAX_SAFE_INTEGER) ||
      !statuses.includes(topic.status)
    ) {
      throw Error('The backup contains an invalid topic.');
    }
    topicIds.add(topic.id);
    return {
      ...pickStrings(topic, [
        'id',
        'courseId',
        'title',
        'status',
        'detail',
        'proof',
        'resource',
        'url',
        'notes',
      ]),
      week: topic.week,
      hours: topic.hours,
      archived: topic.archived === true,
      priority: priorities.includes(topic.priority) ? topic.priority : 'Core',
      confidence: numberIn(topic.confidence, 0, 5) ? topic.confidence : 0,
      ...(topic.parentModule ? { parentModule: string(topic.parentModule) } : {}),
      ...(topic.legacyModule === true ? { legacyModule: true } : {}),
    };
  });
  const logs = input.logs.map((log) => {
    if (
      !object(log) ||
      !recordId(log.id) ||
      logIds.has(log.id) ||
      !topicIds.has(log.topicId) ||
      !validDate(log.date) ||
      !numberIn(log.minutes, 1, 1440)
    ) {
      throw Error('The backup contains an invalid study session.');
    }
    logIds.add(log.id);
    return {
      ...pickStrings(log, [
        'id',
        'topicId',
        'date',
        'type',
        'notes',
        'blocker',
        'evidence',
        'createdAt',
        'updatedAt',
      ]),
      minutes: log.minutes,
      statusAfter: statuses.includes(log.statusAfter) ? log.statusAfter : '',
    };
  });
  const { settings: source } = input;
  const settings = {
    title: string(source.title) || 'IITM BS Degree',
    startDate: source.startDate,
    weeklyHours: source.weeklyHours,
    contentVersion: 5,
    weeklyReview: {},
    dailyPlans: {},
    targets: [],
    taskOutcomes: {},
  };
  if (object(source.weeklyReview)) {
    for (const [week, review] of Object.entries(source.weeklyReview)) {
      if (/^[1-9]\d*$/.test(week) && typeof review === 'string') settings.weeklyReview[week] = review;
    }
  }
  if (object(source.dailyPlans)) {
    for (const [date, plan] of Object.entries(source.dailyPlans)) {
      if (!validDate(date) || !Array.isArray(plan?.ids) || !Array.isArray(plan.completed)) continue;
      const ids = [...new Set(plan.ids)].filter((id) => topicIds.has(id));
      settings.dailyPlans[date] = {
        ids,
        completed: [...new Set(plan.completed)].filter((id) => ids.includes(id)),
      };
    }
  }
  if (source.contentVersion !== 5) {
    const originals = new Map(
      topics.filter((topic) => seed.legacyIds.includes(topic.id)).map((topic) => [topic.id, topic]),
    );
    if (originals.size) {
      settings.migratedFromBroadModules = true;
      for (const topic of originals.values())
        Object.assign(topic, { archived: true, legacyModule: true });
      for (const course of seed.courses) {
        if (!courseIds.has(course.id)) courses.push(structuredClone(course));
      }
      for (const topic of seed.topics) {
        const parent = originals.get(topic.parentModule);
        if (parent && !topicIds.has(topic.id))
          topics.push({ ...topic, week: parent.week, courseId: parent.courseId });
      }
    }
  }
  if (source.migratedFromBroadModules === true) settings.migratedFromBroadModules = true;
  settings.targets = importTargets(source.targets);
  settings.taskOutcomes = importTaskOutcomes(
    source.taskOutcomes,
    new Set(topics.map((topic) => topic.id)),
    settings.targets,
  );
  return { schemaVersion: 1, settings, courses, topics, logs };
}

function targetTitle(value) {
  return string(value).trim().slice(0, 120);
}

function importTargets(source) {
  if (!Array.isArray(source)) return [];
  const known = new Set();
  const targets = [];
  for (const entry of source) {
    if (
      !object(entry) ||
      !recordId(entry.id) ||
      known.has(entry.id) ||
      !targetTitle(entry.title) ||
      !Number.isInteger(entry.minutes) ||
      !numberIn(entry.minutes, 1, 1440) ||
      !['daily', 'once'].includes(entry.repeat) ||
      !validDate(entry.startDate)
    )
      continue;
    const target = {
      id: entry.id,
      title: targetTitle(entry.title),
      minutes: entry.minutes,
      repeat: entry.repeat,
      startDate: entry.startDate,
    };
    if (target.repeat === 'daily' && validDate(entry.endDate) && entry.endDate >= target.startDate) {
      target.endDate = entry.endDate;
    }
    known.add(target.id);
    targets.push(target);
  }
  return targets;
}

const topicTaskId = (topicId) => 'topic:' + topicId;
const targetTaskId = (targetId, date) => 'target:' + targetId + ':' + date;

function targetTaskParts(id) {
  return { targetId: id.slice(7, -11), dueDate: id.slice(-10) };
}

function importTaskOutcomes(source, topicIds, targets) {
  if (!object(source)) return {};
  const targetById = new Map(targets.map((target) => [target.id, target]));
  const outcomes = {};
  for (const [date, changes] of Object.entries(source)) {
    if (!validDate(date) || !object(changes)) continue;
    const valid = {};
    for (const [id, value] of Object.entries(changes)) {
      if (value !== 'finished' && value !== 'dismissed') continue;
      if (id.startsWith('topic:') && topicIds.has(id.slice(6))) valid[id] = value;
      if (!id.startsWith('target:') || id.at(-11) !== ':') continue;
      const { targetId, dueDate } = targetTaskParts(id);
      const target = targetById.get(targetId);
      if (
        target &&
        validDate(dueDate) &&
        dueDate <= date &&
        dueDate >= target.startDate &&
        (target.repeat !== 'once' || dueDate === target.startDate) &&
        (!target.endDate || dueDate <= target.endDate)
      )
        valid[id] = value;
    }
    if (Object.keys(valid).length) outcomes[date] = valid;
  }
  return outcomes;
}

export function getPlan(state, date) {
  if (state.settings.dailyPlans?.[date]) return state.settings.dailyPlans[date];
  if (date < state.settings.startDate) return null;
  const week = currentWeek(state, date);
  const weekday = daysBetween(date, weekStart(state, week));
  const sessionLogs = state.logs.filter((log) => log.date === date);
  let ids = [];
  if (weekday < 6) {
    const topics = weekTopics(state, week);
    for (const course of state.courses) {
      const group = topics.filter((topic) => topic.courseId === course.id);
      group.forEach((topic, index) => {
        if (assignmentDay(index, group.length) === weekday) ids.push(topic.id);
      });
    }
  } else {
    const { finished, dismissed, practicedLater } = taskHistory(state, date);
    ids = activeTopics(state)
      .filter((topic) => {
        const taskId = topicTaskId(topic.id);
        const outstanding = !done(topic) || practicedLater.has(topic.id);
        return topic.week <= week && outstanding && !finished.has(taskId) && !dismissed.has(taskId);
      })
      .sort((a, b) => a.week - b.week)
      .slice(0, 3)
      .map((topic) => topic.id);
  }
  for (const log of sessionLogs) {
    if (!ids.includes(log.topicId)) ids.push(log.topicId);
  }
  return {
    ids,
    completed: ids.filter((id) =>
      sessionLogs.some((log) => log.topicId === id && done({ status: log.statusAfter })),
    ),
  };
}

const assignmentDay = (index, count) => Math.floor(((index + 0.5) * 6) / count);

function syllabusSchedule(state) {
  const groups = new Map();
  for (const topic of activeTopics(state)) {
    const key = JSON.stringify([topic.courseId, topic.week]);
    const group = groups.get(key) || [];
    group.push(topic);
    groups.set(key, group);
  }
  const assigned = new Map();
  for (const group of groups.values()) {
    const start = weekStart(state, group[0].week);
    group.forEach((topic, index) => {
      assigned.set(topic.id, addDays(start, assignmentDay(index, group.length)));
    });
  }
  return assigned;
}

function taskHistory(state, date) {
  const finished = new Set();
  const dismissed = new Set();
  const practicedLater = new Set();
  for (const [key, actions] of Object.entries(state.settings.taskOutcomes || {})) {
    if (key > date) continue;
    for (const [id, action] of Object.entries(actions)) {
      if (action === 'dismissed') dismissed.add(id);
      if (key < date && action === 'finished') finished.add(id);
    }
  }
  for (const [key, plan] of Object.entries(state.settings.dailyPlans || {})) {
    if (key < date) for (const id of plan.completed) finished.add(topicTaskId(id));
  }
  for (const log of state.logs) {
    if (!done({ status: log.statusAfter })) continue;
    if (log.date < date) finished.add(topicTaskId(log.topicId));
    if (log.date > date) practicedLater.add(log.topicId);
  }
  return { finished, dismissed, practicedLater };
}

function addCustomDayTasks(rows, state, date, earlier, todayActions) {
  // Show the oldest pending occurrences first. More appear as those are resolved.
  const pageSize = 90;
  for (const target of state.settings.targets || []) {
    if (target.startDate > date) continue;
    const finalDate = target.repeat === 'once' ? target.startDate : target.endDate || date;
    const add = (dueDate) => {
      const id = targetTaskId(target.id, dueDate);
      if (earlier.dismissed.has(id) || earlier.finished.has(id)) return false;
      rows.push({
        id,
        title: target.title,
        minutes: target.minutes,
        recurringId: target.id,
        dueDate,
        carried: dueDate < date,
        completed: todayActions[id] === 'finished',
      });
      return true;
    };
    let pending = 0;
    let due = target.startDate;
    for (; due < date && due <= finalDate && pending < pageSize; due = addDays(due, 1)) {
      if (add(due) && todayActions[targetTaskId(target.id, due)] !== 'finished') pending++;
    }
    if (due < date && due <= finalDate) {
      for (const [id, value] of Object.entries(todayActions)) {
        if (value !== 'finished' || !id.startsWith('target:')) continue;
        const { targetId, dueDate } = targetTaskParts(id);
        if (targetId === target.id && dueDate >= due && dueDate < date && dueDate <= finalDate)
          add(dueDate);
      }
    }
    if (date <= finalDate) add(date);
  }
}

export function getDayTasks(state, date) {
  const base = getPlan(state, date);
  const baseIds = new Set(base?.ids || []);
  const baseCompleted = new Set(base?.completed || []);
  const actions = state.settings.taskOutcomes?.[date] || {};
  const history = taskHistory(state, date);
  const earliestDue = new Map();
  for (const [id, assignment] of syllabusSchedule(state)) {
    if (assignment < date && !Object.hasOwn(state.settings.dailyPlans || {}, assignment)) {
      earliestDue.set(id, assignment);
    }
  }
  for (const [plannedDate, plan] of Object.entries(state.settings.dailyPlans || {})) {
    if (plannedDate >= date) continue;
    for (const id of plan.ids) {
      if (!earliestDue.has(id) || plannedDate < earliestDue.get(id)) earliestDue.set(id, plannedDate);
    }
  }
  const rows = [];
  for (const topic of state.topics) {
    const id = topicTaskId(topic.id);
    const dueDate = earliestDue.get(topic.id);
    const completed = actions[id] === 'finished' || baseCompleted.has(topic.id);
    const outstandingThen = !done(topic) || history.practicedLater.has(topic.id);
    const carried = !!dueDate && !history.finished.has(id) && (outstandingThen || completed);
    const planned = baseIds.has(topic.id) && (!history.finished.has(id) || completed);
    if ((!planned && !carried) || history.dismissed.has(id)) continue;
    if (topic.archived && !completed && !planned) continue;
    rows.push({
      id,
      title: topic.title,
      minutes: Math.round(topic.hours * 60),
      topicId: topic.id,
      dueDate: carried ? dueDate : date,
      carried,
      completed,
    });
  }
  addCustomDayTasks(rows, state, date, history, actions);
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

function changeOutcome(state, date, id, value) {
  const outcomes = (state.settings.taskOutcomes ||= {});
  if (value) {
    const updates = (outcomes[date] ||= {});
    updates[id] = value;
  } else if (outcomes[date]) {
    delete outcomes[date][id];
    if (!Object.keys(outcomes[date]).length) delete outcomes[date];
  }
}

export function setDayTaskCompleted(state, date, row, checked) {
  const plan = row.topicId && getPlan(state, date);
  if (
    plan &&
    (plan.completed.includes(row.topicId) || (!row.carried && plan.ids.includes(row.topicId)))
  ) {
    const completed = new Set(plan.completed);
    if (checked) completed.add(row.topicId);
    else completed.delete(row.topicId);
    state.settings.dailyPlans[date] = { ...plan, completed: [...completed] };
    changeOutcome(state, date, row.id);
    return;
  }
  changeOutcome(state, date, row.id, checked ? 'finished' : undefined);
}

export function dismissDayTask(state, date, row) {
  changeOutcome(state, date, row.id, 'dismissed');
}

export function addTarget(state, fields, date) {
  const title = targetTitle(fields.title);
  const minutes = Number(fields.minutes);
  if (
    !title ||
    !Number.isInteger(minutes) ||
    !numberIn(minutes, 1, 1440) ||
    !['daily', 'once'].includes(fields.repeat) ||
    !validDate(date)
  ) {
    throw Error('Enter a target name and between 1 and 1440 minutes.');
  }
  const rule = { id: uid(), title, minutes, repeat: fields.repeat, startDate: date };
  (state.settings.targets ||= []).push(rule);
  return rule;
}

export function stopTarget(state, ruleId, date) {
  const rule = state.settings.targets?.find((target) => target.id === ruleId);
  if (rule?.repeat !== 'daily' || (rule.endDate && date >= rule.endDate)) return;
  if (date >= rule.startDate) rule.endDate = date;
  else state.settings.targets = state.settings.targets.filter((target) => target.id !== ruleId);
}

export function getCompletionSeries(state, week) {
  const start = weekStart(state, week);
  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(start, index);
    const rows = getDayTasks(state, date);
    return { date, completed: rows.filter((row) => row.completed).length, total: rows.length };
  });
}

export function saveSession(state, fields, date, existing) {
  const topic = state.topics.find((item) => item.id === fields.topicId);
  if (!topic) throw Error('Choose a topic.');
  const timestamp = new Date().toISOString();
  const session = {
    ...pickStrings(fields, ['topicId', 'type', 'statusAfter', 'notes', 'blocker', 'evidence']),
    id: existing?.id || uid(),
    date: existing?.date || date,
    minutes: Number(fields.minutes),
    createdAt: existing?.createdAt || timestamp,
    updatedAt: timestamp,
  };
  if (existing) state.logs[state.logs.findIndex((log) => log.id === existing.id)] = session;
  else state.logs.push(session);
  if (done({ status: session.statusAfter })) {
    const row = getDayTasks(state, session.date).find((task) => task.topicId === topic.id);
    if (row) setDayTaskCompleted(state, session.date, row, true);
  }
  if (session.statusAfter) topic.status = session.statusAfter;
  else if (topic.status === 'Not started') topic.status = 'Learning';
  return session;
}

export function exportProgress(state) {
  const topics = activeTopics(state);
  const week = currentWeek(state);
  const mastered = (topic) => topic.status === 'Mastered';
  return {
    ...state,
    exportedAt: new Date().toISOString(),
    summary: {
      currentWeek: week,
      activeModules: topics.length,
      practicedOrMastered: topics.filter(done).length,
      mastered: topics.filter(mastered).length,
      totalMinutes: totalMinutes(state.logs),
      weeklyMinutes: totalMinutes(weekLogs(state, week)),
      byCourse: state.courses.map((course) => {
        const group = topics.filter((topic) => topic.courseId === course.id);
        const topicIds = new Set(
          state.topics.filter((topic) => topic.courseId === course.id).map((topic) => topic.id),
        );
        return {
          course: course.name,
          totalModules: group.length,
          completed: group.filter(done).length,
          mastered: group.filter(mastered).length,
          minutes: totalMinutes(state.logs.filter((log) => topicIds.has(log.topicId))),
          pending: group
            .filter((topic) => !done(topic))
            .map(({ title, week, status, confidence }) => ({ title, week, status, confidence })),
        };
      }),
    },
    reviewPrompt:
      'Review my BS degree progress using this JSON. Identify completed and weak topics, overdue goals, practical evidence, actual study time, and suggest the next 7-day plan. Treat practiced/mastered as self-reported.',
  };
}
