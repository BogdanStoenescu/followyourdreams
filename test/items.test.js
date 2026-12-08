import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createItem, updateItem, updateOccurrence } from '../lib/items.js';

test('completes an action without reading prerequisite links', async () => {
  const rows = [{
    id: 'action', type: 'action', parent_id: null, title: 'Action', description: '',
    start_date: null, due_date: null, priority: 'medium', completed: false,
    created_at: '2026-01-01T00:00:00Z', recurrence_unit: null
  }];
  const supabase = {
    from(table) {
      if (table === 'items') {
        return {
          select: () => ({ order: async () => ({ data: rows, error: null }) }),
          update: values => ({ eq: async () => {
            Object.assign(rows[0], values);
            return { error: null };
          } })
        };
      }
      if (table === 'action_occurrences') {
        const query = {
          select: () => query,
          order: () => query,
          range: async () => ({ data: [], error: null })
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
  const action = await updateItem(supabase, 'action', { completed: true });
  assert.equal(action.status, 'done');
  assert.equal(action.progress, 100);
});

test('preserves reminder settings when updating another action field', async () => {
  const rows = [{
    id: 'action', type: 'action', parent_id: null, title: 'Action', description: '',
    start_date: null, due_date: '2027-01-03', due_time: '09:30:00',
    due_timezone: 'Europe/Bucharest', reminder_days: 1, priority: 'medium', completed: false,
    created_at: '2026-01-01T00:00:00Z', recurrence_unit: null
  }];
  const supabase = {
    from(table) {
      if (table === 'items') return {
        select: () => ({ order: async () => ({ data: rows, error: null }) }),
        update: values => ({ eq: async () => {
          Object.assign(rows[0], values);
          return { error: null };
        } })
      };
      if (table === 'action_occurrences') {
        const query = { select: () => query, order: () => query, range: async () => ({ data: [], error: null }) };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
  const result = await updateItem(supabase, 'action', { title: 'Updated' });
  assert.equal(result.dueTime, '09:30');
  assert.equal(result.dueTimezone, 'Europe/Bucharest');
  assert.equal(result.reminderDays, 1);
});

test('skips and reopens individual occurrences without completing them', async () => {
  const rows = [{
    id: 'action', type: 'action', parent_id: null, title: 'Action', description: '',
    priority: 'medium', completed: false, skipped: false, recurrence_interval: 1,
    recurrence_unit: 'day', recurrence_timezone: 'UTC'
  }];
  const occurrences = [{ id: 'occurrence', item_id: 'action', completed: false, skipped: false }];
  const supabase = {
    from(table) {
      if (table === 'items') return { select: () => ({ order: async () => ({ data: rows, error: null }) }) };
      if (table === 'action_occurrences') {
        const query = {
          select: () => query,
          order: () => query,
          range: async offset => ({ data: offset ? [] : occurrences, error: null }),
          update: values => {
            Object.assign(occurrences[0], values);
            return query;
          },
          eq: () => query,
          maybeSingle: async () => ({ data: { id: 'occurrence' }, error: null })
        };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
  let action = await updateOccurrence(supabase, 'action', 'occurrence', { skipped: true });
  assert.equal(action.status, 'not done');
  assert.equal(action.progress, 0);
  action = await updateOccurrence(supabase, 'action', 'occurrence', { completed: false });
  assert.equal(action.status, 'active');
  assert.equal(action.occurrences[0].skipped, false);
  action = await updateOccurrence(supabase, 'action', 'occurrence', { completed: true });
  assert.equal(action.status, 'done');
  await assert.rejects(updateOccurrence(supabase, 'action', 'occurrence', { skipped: 'yes' }), /Invalid occurrence fields/);
});

test('inherits a due date only when creating a child with a blank due date', async () => {
  const rows = [
    { id: 'dream', type: 'dream', parent_id: null, title: 'Dream', start_date: '2026-01-01', due_date: '2026-12-31', priority: 'medium', completed: false },
    { id: 'objective', type: 'objective', parent_id: 'dream', title: 'Objective', start_date: '2026-01-01', due_date: '2026-11-30', priority: 'medium', completed: false },
    { id: 'goal', type: 'goal', parent_id: 'objective', title: 'Goal', start_date: '2026-01-01', due_date: '2026-10-31', priority: 'medium', completed: false }
  ];
  let nextId = 0;
  const supabase = {
    from(table) {
      if (table === 'items') return {
        select: () => ({ order: async () => ({ data: rows, error: null }) }),
        insert: values => ({ select: () => ({ single: async () => {
          const row = { ...values, id: `new-${++nextId}`, completed: false };
          rows.push(row);
          return { data: { id: row.id }, error: null };
        } }) }),
        update: values => ({ eq: async (_column, id) => {
          Object.assign(rows.find(row => row.id === id), values);
          return { error: null };
        } })
      };
      if (table === 'action_occurrences') {
        const query = { select: () => query, order: () => query, range: async () => ({ data: [], error: null }) };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
  for (const [type, parentId, expected] of [['objective', 'dream', '2026-12-31'], ['goal', 'objective', '2026-11-30'], ['action', 'goal', '2026-10-31']]) {
    const created = await createItem(supabase, 'user', { type, parentId, title: type, ...(type !== 'action' ? { startDate: '2026-01-01' } : {}), dueDate: '' });
    assert.equal(created.dueDate, expected);
  }
  const explicit = await createItem(supabase, 'user', { type: 'action', parentId: 'goal', title: 'Explicit', startDate: '2026-03-01', dueDate: '2026-09-01' });
  assert.equal(explicit.startDate, '2026-03-01');
  assert.equal(explicit.dueDate, '2026-09-01');
  const updated = await updateItem(supabase, explicit.id, { dueDate: '' });
  assert.equal(updated.dueDate, null);
  assert.equal(updated.startDate, '2026-03-01');
  rows.find(row => row.id === 'goal').due_date = null;
  await assert.rejects(createItem(supabase, 'user', { type: 'action', parentId: 'goal', title: 'Missing' }), /parent has no due date/);
  await assert.rejects(createItem(supabase, 'user', { type: 'dream', title: 'Dream', startDate: '2026-01-01' }), /Due date is required/);
});

test('requires a recurring action start within its goal', async () => {
  const rows = [{ id: 'goal', type: 'goal', parent_id: null, title: 'Goal', start_date: '2026-01-10', due_date: '2026-01-20', priority: 'medium', completed: false }];
  const supabase = {
    from(table) {
      if (table === 'items') return {
        select: () => ({ order: async () => ({ data: rows, error: null }) }),
        insert: values => ({ select: () => ({ single: async () => {
          rows.push({ ...values, id: 'action', completed: false });
          return { data: { id: 'action' }, error: null };
        } }) })
      };
      if (table === 'action_occurrences') {
        const query = { select: () => query, order: () => query, range: async () => ({ data: [], error: null }) };
        return query;
      }
      throw new Error(`Unexpected table: ${table}`);
    }
  };
  const input = { type: 'action', parentId: 'goal', title: 'Repeat', recurrence: { interval: 1, unit: 'day', timezone: 'UTC' } };
  await assert.rejects(createItem(supabase, 'user', { ...input, startDate: '2026-01-09' }), /within the goal/);
  await assert.rejects(createItem(supabase, 'user', { ...input, startDate: '2026-01-21' }), /within the goal/);
  assert.equal((await createItem(supabase, 'user', { ...input, startDate: '2026-01-15', dueDate: null })).startDate, '2026-01-15');
});
