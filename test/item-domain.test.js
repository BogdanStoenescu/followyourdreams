import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeItems, summarizeItems, validateDependencies, validateItemFields } from '../lib/item-domain.js';

const item = (id, type, parent_id = null, completed = false) => ({
  id, type, parent_id, title: id, description: '', due_date: null,
  priority: 'medium', completed, created_at: '2026-01-01T00:00:00.000Z'
});

test('computes draft, blocked, completion, and weighted progress across the hierarchy', () => {
  const rows = [
    item('dream', 'dream'),
    item('objective', 'objective', 'dream'),
    item('goal', 'goal', 'objective'),
    item('first', 'action', 'goal', true),
    item('second', 'action', 'goal'),
    item('other-dream', 'dream'),
    item('other-objective', 'objective', 'other-dream'),
    item('other-goal', 'goal', 'other-objective'),
    item('prerequisite', 'action', 'other-goal')
  ];
  let result = computeItems(rows, []);
  assert.equal(result.find(entry => entry.id === 'dream').status, 'active');
  assert.equal(result.find(entry => entry.id === 'dream').progress, 50);

  result = computeItems(rows, [{ item_id: 'second', prerequisite_id: 'prerequisite' }]);
  assert.equal(result.find(entry => entry.id === 'second').status, 'blocked');
  assert.equal(result.find(entry => entry.id === 'goal').status, 'blocked');
  assert.equal(result.find(entry => entry.id === 'dream').progress, 50);

  assert.equal(computeItems([item('empty', 'dream')], [])[0].status, 'draft');
});

test('summarizes totals and done items across all hierarchy levels', () => {
  const items = computeItems([
    item('dream', 'dream'),
    item('objective', 'objective', 'dream'),
    item('goal', 'goal', 'objective'),
    item('blocked', 'action', 'goal', true),
    item('done', 'action', 'goal', true),
    item('pending', 'action', 'goal')
  ], [{ item_id: 'blocked', prerequisite_id: 'pending' }]);
  assert.deepEqual(summarizeItems(items), {
    dream: { total: 1, done: 0 },
    objective: { total: 1, done: 0 },
    goal: { total: 1, done: 0 },
    action: { total: 3, done: 1 }
  });
  assert.deepEqual(summarizeItems([]).action, { total: 0, done: 0 });
});

test('validates fields and rejects dependency cycles and duplicate IDs', () => {
  assert.throws(() => validateItemFields({ title: ' ' }), /Title/);
  assert.throws(() => validateItemFields({ title: 'valid', dueDate: '2025-02-29' }), /valid/);
  assert.throws(() => validateItemFields({ title: 'valid', unknown: true }), /Invalid item fields/);

  const items = [
    { id: 'parent', parentId: null, dependencies: [] },
    { id: 'child', parentId: 'parent', dependencies: [] },
    { id: 'other', parentId: null, dependencies: [] }
  ];
  assert.throws(() => validateDependencies(items, 'child', ['parent']), /cycle/);
  assert.throws(() => validateDependencies(items, 'parent', ['other', 'other']), /unique/);
  assert.doesNotThrow(() => validateDependencies(items, 'parent', ['other']));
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
  assert.throws(() => validateItemFields({ type: 'action', title: 'Action', startDate: '2026-12-01' }), /Only goals/);
});
