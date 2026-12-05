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
  return { schemaVersion: 1, settings, courses, topics, logs };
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
        if (Math.floor(((index + 0.5) * 6) / group.length) === weekday) ids.push(topic.id);
      });
    }
  } else {
    ids = activeTopics(state)
      .filter((topic) => topic.week <= week && !done(topic))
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
  const plan = getPlan(state, session.date);
  if (done({ status: session.statusAfter }) && plan?.ids.includes(topic.id)) {
    state.settings.dailyPlans[session.date] = {
      ...plan,
      completed: [...new Set([...plan.completed, topic.id])],
    };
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
