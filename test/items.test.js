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
