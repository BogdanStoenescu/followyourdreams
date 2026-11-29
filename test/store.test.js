import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Store } from '../src/store.js';

function setup(t) {
  const store = new Store(':memory:');
  t.after(() => store.close());
  const add = (type, parentId, title = type) => store.create({ type, parentId, title });
  return { store, add };
}

test('empty parents are draft and progress rolls up as children change', t => {
  const { store, add } = setup(t);
  const dream = add('dream', null);
  assert.equal(store.get(dream.id).status, 'draft');
  const objective = add('objective', dream.id);
  assert.equal(store.get(objective.id).status, 'draft');
  assert.equal(store.get(dream.id).status, 'active');
  const goal = add('goal', objective.id);
  assert.equal(store.get(goal.id).status, 'draft');
  const first = add('action', goal.id, 'first');
  const second = add('action', goal.id, 'second');
  store.update(first.id, { completed: true });
  assert.equal(store.get(dream.id).progress, 50);
  assert.equal(store.get(goal.id).status, 'active');
  store.update(second.id, { completed: true });
  assert.equal(store.get(dream.id).status, 'done');
  assert.equal(store.get(dream.id).progress, 100);
  store.delete(first.id);
  store.delete(second.id);
  assert.equal(store.get(goal.id).status, 'draft');
  assert.equal(store.get(dream.id).progress, 0);
});

test('dependencies block any level, roll up, and unblock when completed or deleted', t => {
  const { store, add } = setup(t);
  const dream = add('dream', null);
  const objective = add('objective', dream.id);
  const goal = add('goal', objective.id);
  const action = add('action', goal.id);
  const otherDream = add('dream', null, 'other');
  const otherObjective = add('objective', otherDream.id);
  const otherGoal = add('goal', otherObjective.id);
  const prerequisite = add('action', otherGoal.id, 'prerequisite');
  store.setDependencies(action.id, [prerequisite.id]);
  assert.equal(store.get(action.id).status, 'blocked');
  assert.equal(store.get(dream.id).status, 'blocked');
  assert.throws(() => store.update(action.id, { completed: true }), /prerequisites/);
  store.update(prerequisite.id, { completed: true });
  assert.equal(store.get(action.id).status, 'active');
  store.update(action.id, { completed: true });
  store.setDependencies(objective.id, [otherDream.id]);
  assert.equal(store.get(objective.id).status, 'done');
  store.update(prerequisite.id, { completed: false });
  assert.equal(store.get(objective.id).status, 'blocked');
  assert.equal(store.get(action.id).status, 'blocked');
  assert.equal(store.get(action.id).progress, 0);
  store.update(action.id, { title: 'renamed', completed: true });
  store.delete(otherDream.id);
  assert.equal(store.get(dream.id).status, 'done');
  assert.deepEqual(store.get(action.id).dependencies, []);
});

test('draft takes precedence and draft children can still be developed', t => {
  const { store, add } = setup(t);
  const first = add('dream', null);
  const second = add('dream', null);
  store.setDependencies(first.id, [second.id]);
  assert.equal(store.get(first.id).status, 'draft');
  const objective = add('objective', first.id);
  assert.equal(store.get(first.id).status, 'blocked');
  store.setDependencies(first.id, []);
  assert.equal(store.get(objective.id).status, 'draft');
  assert.equal(store.get(first.id).status, 'active');
});

test('rejects invalid hierarchy, cycles, and invalid input without changing dependencies', t => {
  const { store, add } = setup(t);
  const dream = add('dream', null);
  const objective = add('objective', dream.id);
  const goal = add('goal', objective.id);
  const action = add('action', goal.id);
  assert.throws(() => add('action', dream.id), /parent type/);
  assert.throws(() => store.setDependencies(action.id, [dream.id]), /cycle/);
  assert.throws(() => store.setDependencies(dream.id, [dream.id]), /cycle/);
  const other = add('dream', null);
  store.setDependencies(dream.id, [other.id]);
  assert.throws(() => store.setDependencies(other.id, [dream.id]), /cycle/);
  assert.throws(() => store.setDependencies(dream.id, ['missing']), /not found/);
  assert.deepEqual(store.get(dream.id).dependencies, [other.id]);
  assert.throws(() => store.update(goal.id, { completed: true }), /Only actions/);
  assert.throws(() => store.update(goal.id, { dueDate: '2025-02-29' }), /valid/);
  assert.throws(() => store.update(goal.id, { title: '  ' }), /Title/);
});
