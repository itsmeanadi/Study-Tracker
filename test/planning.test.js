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

test('selected weekdays produce only those occurrences and include the optional end date', () => {
  const state = model.fresh(monday);
  const rule = model.addTarget(
    state,
    { title: 'Python', minutes: 25, repeat: 'weekdays', weekdays: [4, 2, 2], endDate: thursday },
    monday,
  );
  const daily = model.addTarget(
    state,
    { title: 'Water', minutes: 2, repeat: 'daily', endDate: tuesday },
    monday,
  );
  assert.deepEqual(rule.weekdays, [2, 4]);
  assert.equal(model.isTargetDue(rule, monday), false);
  assert.equal(model.isTargetDue(rule, tuesday), true);
  assert.equal(model.isTargetDue(rule, thursday), true);
  assert.equal(model.isTargetDue(rule, '2026-12-15'), false);
  const restored = model.importProgress(JSON.parse(JSON.stringify(model.exportProgress(state))));
  const tasks = (id) =>
    model.getDayTasks(restored, '2026-12-16').filter((row) => row.recurringId === id);
  assert.deepEqual(
    tasks(rule.id).map((row) => row.dueDate),
    [tuesday, thursday],
  );
  assert.deepEqual(
    tasks(daily.id).map((row) => row.dueDate),
    [monday, tuesday],
  );
  model.stopTarget(restored, rule.id, wednesday);
  assert.deepEqual(
    tasks(rule.id).map((row) => row.dueDate),
    [tuesday],
  );
  assert.throws(() =>
    model.addTarget(state, { title: 'Bad', minutes: 10, repeat: 'weekdays', weekdays: [] }, monday),
  );
  assert.throws(
    () =>
      model.addTarget(
        state,
        { title: 'Too short', minutes: 10, repeat: 'weekdays', weekdays: [4], endDate: tuesday },
        monday,
      ),
    /end date.*selected weekday/i,
  );
});

test('moving one recurring occurrence preserves its due date and the rest of the schedule', () => {
  const state = model.fresh(monday);
  const saturday = '2026-12-12';
  const sunday = '2026-12-13';
  const rule = model.addTarget(
    state,
    { title: 'Python', minutes: 30, repeat: 'weekdays', weekdays: [2, 4] },
    monday,
  );
  const tasks = (plan, day) => model.getDayTasks(plan, day).filter((row) => row.recurringId === rule.id);
  const [missed] = tasks(state, wednesday);
  assert.equal(missed.dueDate, tuesday);
  assert.equal(model.moveDayTask(state, wednesday, missed, tuesday), false);
  assert.equal(model.moveDayTask(state, wednesday, missed, saturday), true);
  assert.deepEqual(
    tasks(state, tuesday).map((row) => row.id),
    [missed.id],
  );
  assert.deepEqual(
    tasks(state, thursday).map((row) => row.dueDate),
    [thursday],
  );
  const restored = model.importProgress(JSON.parse(JSON.stringify(model.exportProgress(state))));
  const moved = tasks(restored, saturday).find((row) => row.id === missed.id);
  assert.equal(moved.dueDate, tuesday);
  assert.equal(moved.scheduledDate, saturday);
  assert.equal(moved.carried, false);
  assert.equal(tasks(restored, sunday).find((row) => row.id === missed.id).carried, true);
  assert.equal(model.moveDayTask(restored, saturday, moved, sunday), true);
  assert.equal(
    tasks(restored, saturday).some((row) => row.id === missed.id),
    false,
  );
  const rescheduled = tasks(restored, sunday).find((row) => row.id === missed.id);
  model.setDayTaskCompleted(restored, sunday, rescheduled, true);
  assert.equal(tasks(restored, sunday).find((row) => row.id === missed.id).completed, true);
  assert.equal(
    tasks(restored, '2026-12-14').some((row) => row.id === missed.id),
    false,
  );
  assert.equal(
    tasks(restored, '2026-12-14').some((row) => row.dueDate === thursday),
    true,
  );
});

test('a moved syllabus topic appears on its new day and stays resolved after a study session', () => {
  const state = model.fresh(monday);
  const original = model.getDayTasks(state, monday).find((row) => row.topicId);
  const backlog = model.getDayTasks(state, tuesday).find((row) => row.id === original.id);
  assert.equal(model.moveDayTask(state, tuesday, backlog, thursday), true);
  state.settings.dailyPlans[thursday] = { ids: [], completed: [] };
  const before = model.getDayTasks(state, monday).length;
  model.saveSession(
    state,
    { topicId: original.topicId, minutes: 45, statusAfter: 'Practiced' },
    thursday,
  );
  const restored = model.importProgress(state);
  assert.equal(model.getDayTasks(restored, monday).length, before);
  assert.equal(
    model.getDayTasks(restored, wednesday).some((row) => row.id === original.id),
    false,
  );
  const moved = model.getDayTasks(restored, thursday).find((row) => row.id === original.id);
  assert.equal(moved.scheduledDate, thursday);
  assert.equal(moved.dueDate, monday);
  assert.equal(moved.completed, true);
  assert.equal(
    model.getDayTasks(restored, '2026-12-11').some((row) => row.id === original.id),
    false,
  );
});

test('a move from an older date cannot cover a recorded later completion', () => {
  const state = model.fresh(monday);
  const once = model.addTarget(state, { title: 'Flashcards', minutes: 15, repeat: 'once' }, monday);
  const original = model.getDayTasks(state, tuesday).find((row) => row.recurringId === once.id);
  model.setDayTaskCompleted(state, wednesday, original, true);
  assert.equal(model.moveDayTask(state, tuesday, original, thursday), false);
  assert.ok(model.getDayTasks(state, wednesday).find((row) => row.id === original.id)?.completed);
});

test('a syllabus session completed before the destination resolves the pending move', () => {
  const state = model.fresh(monday);
  const original = model.getDayTasks(state, monday).find((row) => row.topicId);
  const backlog = model.getDayTasks(state, tuesday).find((row) => row.id === original.id);
  assert.equal(model.moveDayTask(state, tuesday, backlog, thursday), true);
  state.settings.dailyPlans[wednesday] = { ids: [], completed: [] };
  model.saveSession(
    state,
    { topicId: original.topicId, minutes: 45, statusAfter: 'Mastered' },
    wednesday,
  );
  const completed = model.getDayTasks(state, wednesday).find((row) => row.id === original.id);
  assert.equal(completed?.completed, true);
  assert.equal(completed.dueDate, monday);
  assert.equal(completed.scheduledDate, thursday);
  assert.equal(
    model.getDayTasks(state, thursday).some((row) => row.id === original.id),
    false,
  );
});
