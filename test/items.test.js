import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateItem } from '../lib/items.js';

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
