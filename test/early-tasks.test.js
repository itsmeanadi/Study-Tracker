import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addTarget,
  addTomorrowTasks,
  exportProgress,
  fresh,
  getCompletionSeries,
  getDayTasks,
  getTomorrowTasks,
  importProgress,
  moveDayTask,
  saveSession,
  setDayTaskCompleted,
  stopTarget,
} from '../src/model.js';

const monday = '2026-12-07';
const tuesday = '2026-12-08';
const wednesday = '2026-12-09';
const thursday = '2026-12-10';

function customPlan() {
  const state = fresh(monday);
  state.courses = [];
  state.topics = [];
  return state;
}
const roundTrip = (state) => importProgress(JSON.parse(JSON.stringify(exportProgress(state))));

test('finishing a pulled-in occurrence credits today exactly once and shows it completed on its scheduled day', () => {
  const state = customPlan();
  addTarget(state, { title: 'Proof', minutes: 30, repeat: 'once' }, tuesday);
  const [task] = getTomorrowTasks(state, monday);
  assert.equal(addTomorrowTasks(state, monday, [task.id, task.id]), 1);
  assert.equal(addTomorrowTasks(state, monday, [task.id]), 0);
  const [early] = getDayTasks(state, monday);
  assert.equal(early.id, task.id);
  assert.equal(early.dueDate, tuesday);
  assert.equal(early.earlyFor, tuesday);
  assert.equal(early.early, true);
  assert.equal(early.carried, false);
  setDayTaskCompleted(state, monday, early, true);
  const restored = roundTrip(state);
  const [scheduled] = getDayTasks(restored, tuesday);
  assert.equal(scheduled.id, task.id);
  assert.equal(scheduled.completed, true);
  assert.equal(scheduled.completedEarly, true);
  assert.deepEqual(getDayTasks(restored, wednesday), []);
  assert.deepEqual(getCompletionSeries(restored, 1).slice(0, 3), [
    { date: monday, completed: 1, total: 1 },
    { date: tuesday, completed: 0, total: 0 },
    { date: wednesday, completed: 0, total: 0 },
  ]);
});

test('an unfinished early selection stays pending on the original day without entering backlog early', () => {
  const state = customPlan();
  addTarget(state, { title: 'Proof', minutes: 30, repeat: 'once' }, tuesday);
  const [task] = getTomorrowTasks(state, monday);
  addTomorrowTasks(state, monday, [task.id]);
  const restored = roundTrip(state);
  const [early] = getDayTasks(restored, monday);
  assert.equal(early.id, task.id);
  assert.equal(early.carried, false);
  assert.equal(early.completed, false);
  const [scheduled] = getDayTasks(restored, tuesday);
  assert.equal(scheduled.id, task.id);
  assert.equal(scheduled.completed, false);
  assert.equal(scheduled.carried, false);
  assert.ok(!scheduled.early);
  assert.equal(getDayTasks(restored, wednesday)[0].carried, true);
});

test('today, tomorrow and later occurrences of a recurring target stay independent', () => {
  const state = customPlan();
  addTarget(state, { title: 'Flashcards', minutes: 15, repeat: 'daily' }, monday);
  const [today] = getDayTasks(state, monday);
  const [tomorrow] = getTomorrowTasks(state, monday);
  assert.notEqual(today.id, tomorrow.id);
  assert.equal(today.title, tomorrow.title);
  addTomorrowTasks(state, monday, [tomorrow.id]);
  const rows = getDayTasks(state, monday);
  assert.deepEqual(
    rows.map((row) => row.dueDate),
    [monday, tuesday],
  );
  setDayTaskCompleted(state, monday, rows[1], true);
  assert.equal(getDayTasks(state, monday).find((row) => row.id === today.id).completed, false);
  assert.deepEqual(
    getDayTasks(state, tuesday).map((row) => [row.dueDate, row.completed]),
    [
      [monday, false],
      [tuesday, true],
    ],
  );
  assert.deepEqual(
    getDayTasks(state, wednesday).map((row) => [row.dueDate, row.completed]),
    [
      [monday, false],
      [wednesday, false],
    ],
  );
});

test('the picker includes scheduled weekday and moved tasks, and excludes carried or ended work', () => {
  const state = customPlan();
  const moved = addTarget(state, { title: 'Moved', minutes: 15, repeat: 'once' }, monday);
  addTarget(state, { title: 'Backlog', minutes: 15, repeat: 'daily', endDate: tuesday }, monday);
  addTarget(state, { title: 'Thursday', minutes: 15, repeat: 'weekdays', weekdays: [4] }, monday);
  addTarget(state, { title: 'Friday', minutes: 15, repeat: 'weekdays', weekdays: [5] }, monday);
  const original = getDayTasks(state, tuesday).find((row) => row.recurringId === moved.id);
  assert.equal(moveDayTask(state, tuesday, original, thursday), true);
  const eligible = getTomorrowTasks(state, wednesday);
  assert.deepEqual(
    eligible.map((row) => row.title),
    ['Moved', 'Thursday'],
  );
  addTomorrowTasks(state, wednesday, [original.id]);
  const early = getDayTasks(state, wednesday).find((row) => row.id === original.id);
  assert.equal(early.earlyFor, thursday);
  assert.equal(early.dueDate, monday);
  assert.equal(early.scheduledDate, thursday);
  assert.equal(moveDayTask(state, wednesday, early, '2026-12-12'), false);
  const canonical = getDayTasks(roundTrip(state), thursday).find((row) => row.id === original.id);
  assert.equal(canonical.scheduledDate, thursday);
  assert.equal(moveDayTask(state, thursday, canonical, '2026-12-12'), true);
  assert.ok(!getDayTasks(state, wednesday).some((row) => row.id === original.id));
});

test('logging an early syllabus task as Practiced resolves the same occurrence once', () => {
  const state = fresh(monday);
  const [task] = getTomorrowTasks(state, monday).filter((row) => row.topicId);
  addTomorrowTasks(state, monday, [task.id]);
  saveSession(state, { topicId: task.topicId, minutes: 15, statusAfter: 'Learning' }, monday);
  const pending = getDayTasks(state, monday).filter((row) => row.id === task.id);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].early, true);
  assert.equal(pending[0].completed, false);
  saveSession(state, { topicId: task.topicId, minutes: 30, statusAfter: 'Practiced' }, monday);
  const restored = roundTrip(state);
  const actual = getDayTasks(restored, monday).filter((row) => row.id === task.id);
  assert.equal(actual.length, 1);
  assert.equal(actual[0].completed, true);
  assert.equal(actual[0].early, true);
  const scheduled = getDayTasks(restored, tuesday).find((row) => row.id === task.id);
  assert.equal(scheduled.completedEarly, true);
  assert.equal(getCompletionSeries(restored, 1)[0].completed, 1);
  assert.equal(getCompletionSeries(restored, 1)[1].completed, 0);
});

test('stopping a recurring rule keeps a completed early occurrence in history and backups', () => {
  for (const start of [monday, tuesday]) {
    const state = customPlan();
    const rule = addTarget(state, { title: 'Flashcards', minutes: 15, repeat: 'daily' }, start);
    const [task] = getTomorrowTasks(state, monday);
    addTomorrowTasks(state, monday, [task.id]);
    const early = getDayTasks(state, monday).find((row) => row.early);
    setDayTaskCompleted(state, monday, early, true);
    stopTarget(state, rule.id, monday);
    const restored = roundTrip(state);
    assert.equal(getDayTasks(restored, monday).find((row) => row.id === task.id)?.completed, true);
    assert.equal(getDayTasks(restored, tuesday).find((row) => row.id === task.id)?.completedEarly, true);
    assert.ok(!getDayTasks(restored, wednesday).some((row) => row.dueDate >= tuesday));
  }
});
