import assert from 'node:assert/strict';
import test from 'node:test';
import * as model from '../src/model.js';

const monday = '2026-12-07';
const tuesday = '2026-12-08';
const wednesday = '2026-12-09';
const thursday = '2026-12-10';

test('missed syllabus work carries once and stays on the original day in history', () => {
  const state = model.fresh(monday);
  const original = model.getDayTasks(state, monday)[0];
  const overdue = model.getDayTasks(state, wednesday).filter((row) => row.topicId === original.topicId);
  assert.equal(overdue.length, 1);
  assert.equal(overdue[0].dueDate, monday);
  assert.equal(overdue[0].carried, true);
  model.setDayTaskCompleted(state, wednesday, overdue[0], true);
  assert.equal(
    model.getDayTasks(state, wednesday).find((row) => row.id === overdue[0].id).completed,
    true,
  );
  assert.equal(
    model.getDayTasks(state, thursday).some((row) => row.id === overdue[0].id),
    false,
  );
  assert.equal(
    model.getDayTasks(state, monday).find((row) => row.id === overdue[0].id).completed,
    false,
  );
  model.setDayTaskCompleted(state, wednesday, overdue[0], false);
  assert.equal(
    model.getDayTasks(state, thursday).some((row) => row.id === overdue[0].id),
    true,
  );
});

test('a saved day plan overrides default scheduling, and dismiss is persistent', () => {
  const state = model.fresh(monday);
  const original = model.getPlan(state, monday).ids[0];
  state.settings.dailyPlans[monday] = { ids: [], completed: [] };
  assert.equal(
    model.getDayTasks(state, tuesday).some((row) => row.topicId === original),
    false,
  );
  const row = model.getDayTasks(state, tuesday).find((task) => !task.carried);
  model.dismissDayTask(state, wednesday, row);
  assert.equal(
    model.getDayTasks(state, wednesday).some((task) => task.id === row.id),
    false,
  );
  assert.equal(
    model.getDayTasks(state, thursday).some((task) => task.id === row.id),
    false,
  );
  assert.equal(
    model.getDayTasks(state, tuesday).some((task) => task.id === row.id),
    true,
  );
});

test('daily target occurrences roll over separately, persist in JSON, and can stop', () => {
  const state = model.fresh(monday);
  const rule = model.addTarget(state, { title: ' DSA ', minutes: 30, repeat: 'daily' }, monday);
  const tasks = (day) => model.getDayTasks(state, day).filter((row) => row.recurringId === rule.id);
  assert.deepEqual(
    tasks(wednesday).map((row) => [row.title, row.minutes, row.dueDate]),
    [
      ['DSA', 30, monday],
      ['DSA', 30, tuesday],
      ['DSA', 30, wednesday],
    ],
  );
  model.setDayTaskCompleted(state, wednesday, tasks(wednesday)[0], true);
  model.dismissDayTask(state, wednesday, tasks(wednesday)[1]);
  model.stopTarget(state, rule.id, wednesday);
  assert.deepEqual(
    tasks(thursday).map((row) => row.dueDate),
    [wednesday],
  );
  const restored = model.importProgress(JSON.parse(JSON.stringify(model.exportProgress(state))));
  assert.deepEqual(model.getDayTasks(restored, thursday), model.getDayTasks(state, thursday));
});

test('a repeating target can be cancelled before its first due day', () => {
  const state = model.fresh(monday);
  const rule = model.addTarget(state, { title: 'DSA', minutes: 30, repeat: 'daily' }, wednesday);
  model.stopTarget(state, rule.id, tuesday);
  assert.equal(
    model.getDayTasks(state, wednesday).some((row) => row.recurringId === rule.id),
    false,
  );
});

test('the automatic catch-up day does not reassign already checked or dismissed work', () => {
  const state = model.fresh(monday);
  const reviewed = model.getDayTasks(state, monday)[0];
  const skipped = model.getDayTasks(state, tuesday).find((row) => row.topicId && !row.carried);
  model.setDayTaskCompleted(state, monday, reviewed, true);
  model.dismissDayTask(state, wednesday, skipped);
  const catchUp = model.getPlan(state, '2026-12-13');
  assert.equal(catchUp.ids.includes(reviewed.topicId), false);
  assert.equal(catchUp.ids.includes(skipped.topicId), false);
});

test('completion history counts finished tasks on the day completed, rather than study minutes', () => {
  const state = model.fresh(monday);
  const once = model.addTarget(state, { title: 'Flashcards', minutes: 30, repeat: 'once' }, monday);
  const row = model.getDayTasks(state, tuesday).find((task) => task.recurringId === once.id);
  model.setDayTaskCompleted(state, tuesday, row, true);
  const courseTask = model.getDayTasks(state, wednesday).find((task) => task.topicId && task.carried);
  model.saveSession(
    state,
    { topicId: courseTask.topicId, minutes: 45, statusAfter: 'Practiced' },
    wednesday,
  );
  const series = model.getCompletionSeries(state, 1);
  assert.deepEqual(
    series.slice(0, 4).map((point) => point.completed),
    [0, 1, 1, 0],
  );
  assert.ok(series.every((point) => point.completed <= point.total));
  assert.equal(
    model.getDayTasks(state, thursday).some((task) => task.id === courseTask.id),
    false,
  );
});

test('logging a carried topic as practiced preserves the task count already shown on earlier days', () => {
  const state = model.fresh(monday);
  const original = model.getDayTasks(state, monday).find((row) => row.topicId);
  const previousDay = model.getDayTasks(state, tuesday);
  assert.ok(previousDay.some((row) => row.topicId === original.topicId && row.carried));

  model.saveSession(
    state,
    { topicId: original.topicId, minutes: 30, statusAfter: 'Practiced' },
    wednesday,
  );
  const imported = model.importProgress(state);
  assert.equal(model.getDayTasks(imported, tuesday).length, previousDay.length);
  assert.equal(
    model.getDayTasks(imported, wednesday).find((row) => row.topicId === original.topicId)?.completed,
    true,
  );
  assert.equal(
    model.getDayTasks(imported, thursday).some((row) => row.topicId === original.topicId),
    false,
  );
});

test('freezing an automatic day does not reintroduce a topic completed ahead of schedule', () => {
  const state = model.fresh(monday);
  const topicId = model.getPlan(state, wednesday).ids[0];
  model.saveSession(state, { topicId, minutes: 30, statusAfter: 'Practiced' }, monday);
  assert.equal(
    model.getDayTasks(state, wednesday).some((row) => row.topicId === topicId),
    false,
  );

  state.settings.dailyPlans[wednesday] = model.getPlan(state, wednesday);
  assert.equal(
    model.getDayTasks(state, wednesday).some((row) => row.topicId === topicId),
    false,
  );
  assert.ok(model.getDayTasks(state, monday).some((row) => row.topicId === topicId && row.completed));
});
