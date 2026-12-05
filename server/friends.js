import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { activeTopics, addDays, done, getDayTasks, nextTargetDate, today } from '../src/model.js';
import { ownerId } from './store.js';

export const codeFormat = /^studyos_[A-Za-z0-9_-]{43}$/;
export const codeDigest = (code) => createHash('sha256').update(code).digest('hex');

export function publicProfile(id, details) {
  return {
    id,
    name: details?.name ?? 'Tracker owner',
    isOwner: id === ownerId,
    sharing: details?.sharing === true,
  };
}

const profileName = (value) =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 40
    ? value.trim()
    : null;

function summary(profile, state, requestedDate) {
  const topics = state ? activeTopics(state) : [];
  const serverDate = today();
  const date = [addDays(serverDate, -1), serverDate, addDays(serverDate, 1)].includes(requestedDate)
    ? requestedDate
    : serverDate;
  const scheduled = state ? getDayTasks(state, date) : [];
  const pendingIds = new Set(scheduled.filter((row) => !row.completed).map((row) => row.topicId));
  const syllabus = topics
    .filter((topic) => topic.status === 'Learning' || (!done(topic) && pendingIds.has(topic.id)))
    .map((topic) => ({
      id: 'topic:' + topic.id,
      title: topic.title,
      minutes: Math.max(1, Math.min(1440, Math.round(topic.hours * 60))),
      repeat: 'once',
      status: topic.status,
    }));
  const occurrences = new Map();
  for (const row of scheduled) {
    if (!row.recurringId) continue;
    const previous = occurrences.get(row.recurringId);
    if (!previous || (previous.completed && !row.completed)) occurrences.set(row.recurringId, row);
  }
  const custom = (state?.settings.targets || []).flatMap((target) => {
    const row = occurrences.get(target.id);
    if (!row) return [];
    const repeat = nextTargetDate(target, addDays(date, 1)) ? target.repeat : 'once';
    return [
      {
        id: 'target:' + target.id,
        title: target.title,
        minutes: target.minutes,
        repeat,
        ...(repeat === 'weekdays' ? { weekdays: target.weekdays } : {}),
        ...(repeat !== 'once' && target.endDate ? { endDate: target.endDate } : {}),
        status: row.completed ? 'Completed' : row.carried ? 'Carried over' : 'Scheduled',
      },
    ];
  });
  return {
    id: profile.id,
    name: profile.name,
    completed: topics.filter(done).length,
    total: topics.length,
    courses: (state?.courses || []).map((course) => {
      const group = topics.filter((topic) => topic.courseId === course.id);
      return { name: course.name, completed: group.filter(done).length, total: group.length };
    }),
    tasks: [...custom, ...syllabus],
  };
}

export function friendActions(store) {
  return {
    async 'GET friends'(req, res) {
      const current = req.profile;
      const profiles = await store.listProfiles();
      res.json({
        profile: current,
        friends: profiles
          .filter((profile) => profile.sharing && profile.id !== current.id)
          .map(({ id, name }) => ({ id, name })),
        invitations: current.isOwner
          ? profiles
              .filter((profile) => profile.id !== ownerId)
              .map(({ id, name, sharing }) => ({ id, name, sharing }))
          : [],
      });
    },
    async 'GET friend'(req, res) {
      const id = req.query.id;
      if (typeof id !== 'string' || id === req.profile.id) {
        return res.status(404).json({ error: 'That friend is unavailable.' });
      }
      const profile = await store.profile(id);
      if (!profile || profile.revokedAt || profile.sharing !== true) {
        return res.status(404).json({ error: 'That friend is unavailable.' });
      }
      const tracker = await store.read(id);
      res.json(summary(profile, tracker?.state, req.query.date));
    },
    async 'POST invite'(req, res) {
      if (!req.profile.isOwner)
        return res.status(403).json({ error: 'Only the tracker owner can create invitations.' });
      const name = profileName(req.body?.name);
      if (!name) return res.status(400).json({ error: 'Enter a display name of up to 40 characters.' });
      const id = randomUUID();
      const code = 'studyos_' + randomBytes(32).toString('base64url');
      await store.createProfile({ id, name, sharing: false, codeHash: codeDigest(code) });
      res.status(201).json({ id, name, code });
    },
    async 'PUT profile'(req, res) {
      const name = profileName(req.body?.name);
      const sharing = req.body?.sharing;
      if (!name || typeof sharing !== 'boolean') {
        return res.status(400).json({ error: 'Enter a display name and choose a sharing setting.' });
      }
      const profile = await store.updateProfile(req.profile.id, { name, sharing });
      if (!profile) return res.status(401).json({ error: 'This profile is no longer available.' });
      res.json({ profile: publicProfile(req.profile.id, profile) });
    },
    async 'DELETE invite'(req, res) {
      if (!req.profile.isOwner)
        return res.status(403).json({ error: 'Only the tracker owner can revoke invitations.' });
      const id = req.body?.id;
      if (typeof id !== 'string' || id === ownerId || !(await store.revokeProfile(id))) {
        return res.status(404).json({ error: 'That invitation is unavailable.' });
      }
      res.json({ ok: true });
    },
  };
}
