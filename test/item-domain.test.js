import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeItems, oneYearAfter, summarizeItems, validateItemFields } from '../lib/item-domain.js';

const item = (id, type, parent_id = null, completed = false) => ({
  id, type, parent_id, title: id, description: '', due_date: null,
  priority: 'medium', completed, created_at: '2026-01-01T00:00:00.000Z'
});

test('computes draft, completion, and weighted progress across the hierarchy', () => {
  const rows = [
    item('dream', 'dream'),
    item('objective', 'objective', 'dream'),
    item('goal', 'goal', 'objective'),
    item('first', 'action', 'goal', true),
    item('second', 'action', 'goal')
  ];
  const result = computeItems(rows);
  assert.equal(result.find(entry => entry.id === 'dream').status, 'active');
  assert.equal(result.find(entry => entry.id === 'dream').progress, 50);

  assert.equal(computeItems([item('empty', 'dream')])[0].status, 'draft');
});

test('summarizes totals and done items across all hierarchy levels', () => {
  const items = computeItems([
    item('dream', 'dream'),
    item('objective', 'objective', 'dream'),
    item('goal', 'goal', 'objective'),
    item('first', 'action', 'goal', true),
    item('done', 'action', 'goal', true),
    item('pending', 'action', 'goal')
  ]);
  assert.deepEqual(summarizeItems(items), {
    dream: { total: 1, done: 0 },
    objective: { total: 1, done: 0 },
    goal: { total: 1, done: 0 },
    action: { total: 3, done: 2 }
  });
  assert.deepEqual(summarizeItems([]).action, { total: 0, done: 0 });
});

test('validates item fields', () => {
  assert.throws(() => validateItemFields({ title: ' ' }), /Title/);
  assert.throws(() => validateItemFields({ title: 'valid', dueDate: '2025-02-29' }), /valid/);
  assert.throws(() => validateItemFields({ title: 'valid', unknown: true }), /Invalid item fields/);

});

test('requires dates for hierarchy items and validates goal date order', () => {
  for (const type of ['dream', 'objective', 'goal']) {
    assert.throws(() => validateItemFields({ type, title: 'Plan' }), /Due date is required/);
  }
  assert.throws(() => validateItemFields({ type: 'goal', title: 'Plan', dueDate: '2026-12-10' }), /start date is required/);
  assert.throws(() => validateItemFields({
    type: 'goal', title: 'Plan', startDate: '2026-12-11', dueDate: '2026-12-10'
  }), /must not be after/);
  assert.doesNotThrow(() => validateItemFields({
    type: 'goal', title: 'Plan', startDate: '2026-12-01', dueDate: '2026-12-10'
  }));
  assert.throws(() => validateItemFields({ title: 'Old dream' }, {
    type: 'dream', title: 'Old dream', dueDate: null
  }), /Due date is required/);
  assert.doesNotThrow(() => validateItemFields({ type: 'action', title: 'Action' }));
  assert.equal(validateItemFields({ type: 'action', title: 'Action', startDate: '2026-12-01' }).startDate, '2026-12-01');
});

test('calculates a due date one calendar year after the start date', () => {
  assert.equal(oneYearAfter('2026-12-08'), '2027-12-08');
  assert.equal(oneYearAfter('2024-02-29'), '2025-02-28');
  assert.equal(oneYearAfter('0099-03-01'), '0100-03-01');
  assert.throws(() => oneYearAfter(''), /Choose a start date/);
  assert.throws(() => oneYearAfter('2025-02-29'), /valid/);
  assert.throws(() => oneYearAfter('9999-12-31'), /year 9999/);
});

test('requires a valid objective start date when created or edited', () => {
  const objective = { type: 'objective', title: 'Objective', dueDate: '2026-12-10' };
  assert.throws(() => validateItemFields(objective), /Objective start date is required/);
  assert.throws(() => validateItemFields({ ...objective, startDate: '2026-12-11' }), /start date must not be after/);
  assert.equal(validateItemFields({ ...objective, startDate: '2026-12-01' }).startDate, '2026-12-01');
  assert.throws(() => validateItemFields({ title: 'Old objective' }, {
    ...objective, startDate: null
  }), /Objective start date is required/);
});

test('requires a valid dream start date when created or edited', () => {
  const dream = { type: 'dream', title: 'Dream', dueDate: '2026-12-10' };
  assert.throws(() => validateItemFields(dream), /Dream start date is required/);
  assert.throws(() => validateItemFields({ ...dream, startDate: '2026-12-11' }), /start date must not be after/);
  assert.equal(validateItemFields({ ...dream, startDate: '2026-12-01' }).startDate, '2026-12-01');
  assert.throws(() => validateItemFields({ title: 'Old dream' }, {
    ...dream, startDate: null
  }), /Dream start date is required/);
});

test('validates recurrence settings for actions', () => {
  const recurrence = { interval: 3, unit: 'hour', timezone: 'Europe/Bucharest' };
  const startDate = '2026-01-01';
  assert.deepEqual(validateItemFields({ type: 'action', title: 'Action', recurrence, startDate }).recurrence, recurrence);
  for (const unit of ['week_target', 'month_target']) {
    assert.equal(validateItemFields({ type: 'action', title: 'Action', startDate, recurrence: { ...recurrence, unit } }).recurrence.unit, unit);
  }
  assert.throws(() => validateItemFields({ type: 'action', title: 'Action', recurrence: { ...recurrence, interval: 0 } }), /recurrence/);
  assert.throws(() => validateItemFields({ type: 'action', title: 'Action', startDate, recurrence: { ...recurrence, timezone: 'not/a-zone' } }), /timezone/);
  assert.throws(() => validateItemFields({ type: 'goal', title: 'Goal', startDate: '2026-01-01', dueDate: '2026-01-02', recurrence }), /recurrence/);
  assert.throws(() => validateItemFields({ recurrence }, { type: 'action', title: 'Action' }), /start date is required/);
  assert.throws(() => validateItemFields({ recurrence, startDate, dueDate: '2026-01-03' }, { type: 'action', title: 'Action' }), /goal end date/);
  assert.throws(() => validateItemFields({ recurrence, startDate, completed: true }, { type: 'action', title: 'Action' }), /individual occurrences/);
});

test('validates one-time and recurring reminder schedules', () => {
  const action = { type: 'action', title: 'Action', dueDate: '2027-01-03', dueTime: '09:30', dueTimezone: 'Europe/Bucharest', reminderDays: 1 };
  assert.equal(validateItemFields(action).reminderDays, 1);
  assert.equal(validateItemFields({ title: 'Updated' }, action).dueTime, '09:30');
  assert.throws(() => validateItemFields({ ...action, dueTime: '25:30' }), /Due time/);
  assert.throws(() => validateItemFields({ ...action, dueTime: false }), /Due time/);
  assert.throws(() => validateItemFields({ ...action, dueDate: null }), /due date/);
  assert.throws(() => validateItemFields({ ...action, dueTimezone: 'invalid' }), /timezone/);
  assert.throws(() => validateItemFields({ ...action, reminderDays: 2 }), /1 day or 1 week/);
  assert.throws(() => validateItemFields({ ...action, reminderDays: '1' }), /1 day or 1 week/);
  assert.throws(() => validateItemFields({ ...action, dueTime: null, dueTimezone: null }), /Reminders require/);
  const recurrence = { interval: 1, unit: 'day', timezone: 'UTC' };
  assert.equal(validateItemFields({ type: 'action', title: 'Repeat', startDate: '2027-01-01', recurrence, reminderDays: 7 }).reminderDays, 7);
  assert.throws(() => validateItemFields({ type: 'action', title: 'Repeat', startDate: '2027-01-01', recurrence: { ...recurrence, unit: 'week_target' }, reminderDays: 1 }), /non-flexible/);
  assert.throws(() => validateItemFields({ type: 'dream', title: 'Dream', startDate: '2027-01-01', dueDate: '2027-01-03', reminderDays: 1 }), /Only actions/);
});

test('exposes flexible occurrence period and availability data', () => {
  const rows = [
    { ...item('recurring', 'action'), recurrence_interval: 3, recurrence_unit: 'week_target', recurrence_timezone: 'UTC' }
  ];
  const [recurring] = computeItems(rows, [{
    id: 'one', item_id: 'recurring', scheduled_at: '2026-12-07T00:00:00Z', completed: false,
    occurrence_number: 2, period_end: '2026-12-13', available_at: '2026-12-08T00:00:00Z'
  }]);
  assert.deepEqual(recurring.occurrences[0], {
    id: 'one', scheduledAt: '2026-12-07T00:00:00Z', completed: false, skipped: false,
    occurrenceNumber: 2, periodEnd: '2026-12-13', availableAt: '2026-12-08T00:00:00Z'
  });
});

test('not-done actions and occurrences are resolved without adding progress', () => {
  const rows = [
    item('goal', 'goal'),
    { ...item('skipped', 'action', 'goal'), skipped: true },
    { ...item('recurring', 'action', 'goal'), recurrence_interval: 1, recurrence_unit: 'day', recurrence_timezone: 'UTC' }
  ];
  const occurrences = [
    { id: 'one', item_id: 'recurring', completed: true },
    { id: 'two', item_id: 'recurring', completed: false, skipped: true }
  ];
  let result = computeItems(rows, occurrences);
  assert.equal(result[1].status, 'not done');
  assert.equal(result[1].progress, 0);
  assert.equal(result[2].status, 'not done');
  assert.equal(result[2].progress, 50);
  assert.equal(result[0].status, 'active');
  assert.equal(result[0].progress, 100 / 3);
  result = computeItems(rows, occurrences.map(entry => ({ ...entry, skipped: false })));
  assert.equal(result[2].status, 'active');
  result = computeItems(rows.map(row => ({ ...row, skipped: false })), occurrences);
  assert.equal(result[1].status, 'active');
});

test('validates and reverses one-time not-done status', () => {
  const action = { type: 'action', title: 'Action', completed: false, skipped: false };
  assert.equal(validateItemFields({ skipped: true }, action).skipped, true);
  const reopened = validateItemFields({ completed: true }, { ...action, skipped: true });
  assert.equal(reopened.completed, true);
  assert.equal(reopened.skipped, false);
  assert.throws(() => validateItemFields({ completed: true, skipped: true }, action), /both/);
  assert.throws(() => validateItemFields({ skipped: 'yes' }, action), /boolean/);
  assert.throws(() => validateItemFields({ skipped: true }, { type: 'goal', title: 'Goal', startDate: '2026-01-01', dueDate: '2026-01-02' }), /Only actions/);
  assert.throws(() => validateItemFields({ skipped: true }, {
    ...action, startDate: '2026-01-01', recurrence: { interval: 1, unit: 'day', timezone: 'UTC' }
  }), /individual occurrences/);
});

test('computes recurring action completion from individual occurrences', () => {
  const rows = [
    item('goal', 'goal'),
    { ...item('recurring', 'action', 'goal'), recurrence_interval: 1, recurrence_unit: 'day', recurrence_timezone: 'UTC' }
  ];
  const occurrences = [
    { id: 'one', item_id: 'recurring', scheduled_at: '2026-01-01T00:00:00Z', completed: true },
    { id: 'two', item_id: 'recurring', scheduled_at: '2026-01-02T00:00:00Z', completed: false }
  ];
  let items = computeItems(rows, occurrences);
  assert.equal(items[1].status, 'active');
  assert.equal(items[1].progress, 50);
  assert.equal(items[0].progress, 50);
  items = computeItems(rows, occurrences.map(entry => ({ ...entry, completed: true })));
  assert.equal(items[1].status, 'done');
  assert.equal(items[0].status, 'done');
});

test('weights a goal by each one-time action and occurrence across its full schedule', () => {
  const rows = [
    item('dream', 'dream'),
    item('objective', 'objective', 'dream'),
    item('goal', 'goal', 'objective'),
    item('one-time', 'action', 'goal', true),
    { ...item('recurring', 'action', 'goal'), recurrence_interval: 2, recurrence_unit: 'week_target', recurrence_timezone: 'UTC' }
  ];
  const occurrences = Array.from({ length: 63 }, (_, index) => ({
    id: `occurrence-${index}`, item_id: 'recurring',
    completed: index < 7, skipped: index === 7
  }));
  const items = computeItems(rows, occurrences);
  assert.equal(items.find(entry => entry.id === 'recurring').progress, 100 * 7 / 63);
  for (const id of ['goal', 'objective', 'dream']) {
    assert.equal(items.find(entry => entry.id === id).progress, 12.5);
    assert.equal(items.find(entry => entry.id === id).status, 'active');
  }
});

test('does not count a recurring action with no occurrences toward goal progress', () => {
  const rows = [
    item('goal', 'goal'),
    item('one-time', 'action', 'goal', true),
    { ...item('recurring', 'action', 'goal'), recurrence_interval: 1, recurrence_unit: 'day', recurrence_timezone: 'UTC' }
  ];
  const items = computeItems(rows);
  assert.equal(items[0].progress, 100);
  assert.equal(items[0].status, 'active');
  assert.equal(computeItems([rows[0], rows[2]])[0].progress, 0);
});
