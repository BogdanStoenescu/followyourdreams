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
