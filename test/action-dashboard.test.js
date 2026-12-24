import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionDateRange, actionsInRange } from '../lib/action-dashboard.js';

test('finds Monday to Sunday across month and year boundaries', () => {
  assert.deepEqual(actionDateRange('2027-01-03', 'week'), { start: '2026-12-28', end: '2027-01-03' });
  assert.deepEqual(actionDateRange('2026-12-30', 'day'), { start: '2026-12-30', end: '2026-12-30' });
});

test('selects one-time actions and interval occurrences using their scheduled local dates', () => {
  const items = [
    { id: 'goal', type: 'goal', dueDate: '2026-12-31' },
    { id: 'due', type: 'action', title: 'Due', dueDate: '2026-12-09', completed: true },
    { id: 'undated', type: 'action', dueDate: null },
    { id: 'recurring', type: 'action', parentId: 'goal', title: 'Recurring',
      recurrence: { timezone: 'Pacific/Auckland' }, occurrences: [
        { id: 'first', scheduledAt: '2026-12-08T11:00:00Z', completed: true },
        { id: 'second', scheduledAt: '2026-12-09T11:00:00Z', skipped: true }
      ] }
  ];
  assert.deepEqual(actionsInRange(items, '2026-12-09', '2026-12-09')
    .map(entry => entry.occurrence?.id ?? entry.item.id), ['due', 'first']);
  assert.deepEqual(actionsInRange(items, '2026-12-10', '2026-12-10')
    .map(entry => entry.occurrence?.id ?? entry.item.id), ['second']);
});

test('includes flexible targets only while their partial period overlaps the view', () => {
  const items = [
    { id: 'goal', type: 'goal', dueDate: '2026-12-11' },
    { id: 'target', type: 'action', parentId: 'goal', title: 'Target',
      recurrence: { timezone: 'Europe/Bucharest' }, occurrences: [
        { id: 'one', scheduledAt: '2026-12-06T22:00:00Z', availableAt: '2026-12-08T22:00:00Z', periodEnd: '2026-12-13', occurrenceNumber: 1 },
        { id: 'two', scheduledAt: '2026-12-06T22:00:00Z', availableAt: '2026-12-08T22:00:00Z', periodEnd: '2026-12-13', occurrenceNumber: 2 }
      ] }
  ];
  assert.equal(actionsInRange(items, '2026-12-08', '2026-12-08').length, 0);
  assert.equal(actionsInRange(items, '2026-12-09', '2026-12-09').length, 2);
  assert.equal(actionsInRange(items, '2026-12-12', '2026-12-12').length, 0);
  assert.equal(actionsInRange(items, '2026-12-07', '2026-12-13').length, 2);
});

test('day view carries unfinished weekly actions through the selected week', () => {
  const items = [
    { id: 'goal', type: 'goal', dueDate: '2026-12-13' },
    { id: 'weekly', type: 'action', parentId: 'goal', title: 'Weekly',
      recurrence: { unit: 'week', timezone: 'UTC' }, occurrences: [
        { id: 'monday', scheduledAt: '2026-12-07T09:00:00Z' },
        { id: 'done', scheduledAt: '2026-12-07T10:00:00Z', completed: true },
        { id: 'skipped', scheduledAt: '2026-12-07T11:00:00Z', skipped: true },
        { id: 'friday', scheduledAt: '2026-12-11T09:00:00Z' },
        { id: 'previous-week', scheduledAt: '2026-12-06T09:00:00Z' }
      ] }
  ];

  assert.deepEqual(actionsInRange(items, '2026-12-08', '2026-12-08')
    .map(entry => entry.occurrence.id), ['monday']);
});

test('day view includes unfinished weekly targets before they become available', () => {
  const items = [
    { id: 'goal', type: 'goal', dueDate: '2026-12-13' },
    { id: 'target', type: 'action', parentId: 'goal', title: 'Target',
      recurrence: { unit: 'week_target', timezone: 'UTC' }, occurrences: [
        { id: 'pending', scheduledAt: '2026-12-07T00:00:00Z', availableAt: '2026-12-08T00:00:00Z', periodEnd: '2026-12-13' },
        { id: 'done', scheduledAt: '2026-12-07T00:00:00Z', availableAt: '2026-12-08T00:00:00Z', periodEnd: '2026-12-13', completed: true }
      ] }
  ];

  assert.deepEqual(actionsInRange(items, '2026-12-07', '2026-12-07')
    .map(entry => entry.occurrence.id), ['pending']);
});

test('actionsUpTo includes everything on or before the date', async () => {
  const { actionsUpTo } = await import('../lib/action-dashboard.js');
  const items = [
    { id: 'a', type: 'action', title: 'A', dueDate: '2026-12-01' },
    { id: 'b', type: 'action', title: 'B', dueDate: '2026-12-10' },
    { id: 'c', type: 'action', title: 'C', dueDate: '2026-12-11' }
  ];
  assert.deepEqual(actionsUpTo(items, '2026-12-10').map(e => e.item.id), ['a', 'b']);
});

test('actionsUpTo includes one-time actions from their start date without duplicating overdue actions', async () => {
  const { actionsUpTo } = await import('../lib/action-dashboard.js');
  const items = [
    { id: 'goal', type: 'goal', dueDate: '2027-07-01' },
    { id: 'recurring', type: 'action', parentId: 'goal', title: 'Recurring',
      recurrence: { unit: 'day', timezone: 'UTC' }, occurrences: [
        { id: 'occurrence', scheduledAt: '2026-12-24T00:00:00Z' }
      ] },
    { id: 'extra', type: 'action', parentId: 'goal', title: 'Extra', startDate: '2026-12-24', dueDate: '2026-12-27' },
    { id: 'later', type: 'action', title: 'Later', startDate: '2026-12-25', dueDate: '2026-12-27' },
    { id: 'no-start', type: 'action', title: 'No start', dueDate: '2026-12-27' },
    { id: 'no-due', type: 'action', title: 'No due', startDate: '2026-12-01', dueDate: null }
  ];
  assert.deepEqual(actionsUpTo(items, '2026-12-23'), []);
  assert.deepEqual(actionsUpTo(items, '2026-12-24').map(e => e.occurrence?.id ?? e.item.id), ['occurrence', 'extra']);
  const due = actionsUpTo(items, '2026-12-27').map(e => e.occurrence?.id ?? e.item.id);
  assert.deepEqual(due, ['occurrence', 'extra', 'later', 'no-start']);
  assert.deepEqual(actionsUpTo(items, '2026-12-28').map(e => e.occurrence?.id ?? e.item.id), due);
});
