import { test } from 'node:test';
import assert from 'node:assert/strict';
import { actionStatusByGoal } from '../lib/goal-progress.js';

test('counts one-time actions and individual recurring occurrences for each goal', () => {
  const items = [
    { id: 'goal-1', type: 'goal' },
    { id: 'goal-2', type: 'goal' },
    { id: 'empty', type: 'goal' },
    { type: 'action', parentId: 'goal-1', completed: true, skipped: false },
    { type: 'action', parentId: 'goal-1', completed: false, skipped: true },
    { type: 'action', parentId: 'goal-1', recurrence: {}, occurrences: [
      { completed: true, skipped: false },
      { completed: false, skipped: true },
      { completed: false, skipped: false }
    ] },
    { type: 'action', parentId: 'goal-1', recurrence: {}, occurrences: [] },
    { type: 'action', parentId: 'goal-2', completed: false, skipped: false }
  ];
  const summaries = actionStatusByGoal(items);
  assert.deepEqual(summaries.get('goal-1'), { active: 1, done: 2, notDone: 2, total: 5 });
  assert.deepEqual(summaries.get('goal-2'), { active: 1, done: 0, notDone: 0, total: 1 });
  assert.deepEqual(summaries.get('empty'), { active: 0, done: 0, notDone: 0, total: 0 });
});
