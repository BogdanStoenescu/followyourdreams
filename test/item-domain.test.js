import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeItems, validateDependencies, validateItemFields } from '../lib/item-domain.js';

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
