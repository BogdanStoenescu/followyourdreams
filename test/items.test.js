import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateItem, updateOccurrence } from '../lib/items.js';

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
