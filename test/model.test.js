import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, importProgress, getPlan, saveSession, currentWeek, totalMinutes } from '../src/model.js';

test('preserves the V5 syllabus and the day-seven catch-up plan', () => {
  const state = fresh('2026-12-06');
  assert.equal(state.courses.length, 4);
  assert.equal(state.topics.length, 144);
  assert.equal(currentWeek(state, '2026-12-13'), 2);
  assert.equal(getPlan(state, '2026-12-12').ids.length, 3);
});

test('records mastery and completes an existing target while keeping its session date on edit', () => {
  const state = fresh('2026-12-06');
  const date = '2026-12-06';
  const id = getPlan(state, date).ids[0];
  const entry = saveSession(state, { topicId: id, minutes: '45', statusAfter: 'Practiced' }, date);
  assert.equal(state.topics.find((topic) => topic.id === id).status, 'Practiced');
  assert.deepEqual(getPlan(state, date).completed, [id]);
  saveSession(state, { topicId: id, minutes: '60', statusAfter: '' }, '2026-12-07', entry);
  assert.equal(state.logs.length, 1);
  assert.equal(state.logs[0].date, date);
  assert.equal(totalMinutes(state.logs), 60);
});

test('imports V4 broad modules, preserving evidence and archived topics', () => {
  const state = fresh('2026-12-06');
  state.settings.contentVersion = 4;
  state.topics = [{ ...state.topics[0], id: 't001', notes: 'Old evidence' }];
  saveSession(state, { topicId: 't001', minutes: '30', statusAfter: '' }, '2026-12-06');
  const imported = importProgress(state);
  assert.equal(imported.topics.length, 4);
  assert.equal(imported.topics[0].archived, true);
  assert.equal(imported.topics[0].notes, 'Old evidence');
  assert.equal(imported.logs[0].topicId, 't001');
  assert.equal(state.topics[0].archived, false);
  assert.throws(() => importProgress({ ...state, logs: [{ ...state.logs[0], date: '2026-02-30' }] }));
});
