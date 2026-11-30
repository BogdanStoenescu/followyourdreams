import { createClient } from '@supabase/supabase-js';
import { DatabaseSync } from 'node:sqlite';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const userId = process.env.SUPABASE_IMPORT_USER_ID;
const databasePath = process.env.DATABASE_PATH ?? 'data/app.sqlite';

if (!url || !serviceRoleKey || !userId) {
  throw new Error('Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SUPABASE_IMPORT_USER_ID');
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false }
});
const db = new DatabaseSync(databasePath, { readOnly: true });

try {
  const items = db.prepare(`SELECT id, type, parent_id, title, description, due_date, priority,
    completed, created_at FROM items ORDER BY created_at, rowid`).all().map(row => ({
    id: row.id,
    user_id: userId,
    type: row.type,
    parent_id: row.parent_id,
    title: row.title,
    description: row.description,
    due_date: row.due_date,
    priority: row.priority,
    completed: Boolean(row.completed),
    created_at: row.created_at
  }));
  const dependencies = db.prepare('SELECT item_id, prerequisite_id FROM dependencies').all().map(row => ({
    user_id: userId,
    item_id: row.item_id,
    prerequisite_id: row.prerequisite_id
  }));

  if (items.length) {
    const { error } = await supabase.from('items').upsert(items, { onConflict: 'id' });
    if (error) throw error;
  }
  if (dependencies.length) {
    const { error } = await supabase.from('dependencies').upsert(dependencies, {
      onConflict: 'item_id,prerequisite_id'
    });
    if (error) throw error;
  }
  console.log(`Imported ${items.length} items and ${dependencies.length} dependencies.`);
} finally {
  db.close();
}
