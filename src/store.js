import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const types = ['dream', 'objective', 'goal', 'action'];
const priorities = ['low', 'medium', 'high'];

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function text(value, name, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new InputError(`${name} must be ${required ? 'a non-empty' : 'a'} string of at most ${max} characters`);
  }
  return value.trim();
}

function date(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new InputError('Due date must be a valid YYYY-MM-DD date');
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new InputError('Due date must be a valid YYYY-MM-DD date');
  }
  return value;
}

function validateFields(input, existing = null) {
  const allowed = existing
    ? ['title', 'description', 'dueDate', 'priority', 'completed']
    : ['type', 'parentId', 'title', 'description', 'dueDate', 'priority'];
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key))) {
    throw new InputError('Invalid item fields');
  }
  const fields = {
    title: input.title === undefined && existing ? existing.title : text(input.title, 'Title', 200, true),
    description: input.description === undefined ? existing?.description ?? '' : text(input.description, 'Description', 5000),
    dueDate: input.dueDate === undefined ? existing?.dueDate ?? null : date(input.dueDate),
    priority: input.priority === undefined ? existing?.priority ?? 'medium' : input.priority,
    completed: input.completed === undefined ? existing?.completed ?? false : input.completed
  };
  if (!priorities.includes(fields.priority)) throw new InputError('Invalid priority');
  if (typeof fields.completed !== 'boolean') throw new InputError('Completed must be a boolean');
  if (existing && existing.type !== 'action' && input.completed !== undefined) {
    throw new InputError('Only actions can be completed directly');
  }
  return fields;
}

export class Store {
  constructor(path) {
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS items (
        id TEXT PRIMARY KEY, type TEXT NOT NULL, parent_id TEXT REFERENCES items(id) ON DELETE CASCADE,
        title TEXT NOT NULL, description TEXT NOT NULL, due_date TEXT, priority TEXT NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS dependencies (
        item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        prerequisite_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
        PRIMARY KEY (item_id, prerequisite_id)
      );
    `);
  }

  close() {
    this.db.close();
  }

  list() {
    const items = this.db.prepare('SELECT * FROM items ORDER BY created_at, rowid').all().map(row => ({
      id: row.id, type: row.type, parentId: row.parent_id, title: row.title,
      description: row.description, dueDate: row.due_date, priority: row.priority,
      completed: Boolean(row.completed), createdAt: row.created_at, dependencies: []
    }));
    const byId = new Map(items.map(item => [item.id, item]));
    const children = new Map(items.map(item => [item.id, []]));
    for (const item of items) {
      if (item.parentId) children.get(item.parentId).push(item);
    }
    for (const dep of this.db.prepare('SELECT item_id, prerequisite_id FROM dependencies').all()) {
      byId.get(dep.item_id).dependencies.push(dep.prerequisite_id);
    }
    const calculate = item => {
      if (item.status) return;
      const descendants = children.get(item.id);
      for (const child of descendants) calculate(child);
      for (const id of item.dependencies) calculate(byId.get(id));
      const waiting = item.dependencies.some(id => byId.get(id).status !== 'done');
      if (item.type !== 'action' && descendants.length === 0) item.status = 'draft';
      else if (waiting) item.status = 'blocked';
      else if (item.type === 'action') item.status = item.completed ? 'done' : 'active';
      else if (descendants.every(child => child.status === 'done')) item.status = 'done';
      else if (descendants.every(child => child.status === 'done' || child.status === 'blocked')) item.status = 'blocked';
      else item.status = 'active';
      item.progress = item.type === 'action'
        ? (item.status === 'done' ? 100 : 0)
        : descendants.length ? descendants.reduce((sum, child) => sum + child.progress, 0) / descendants.length : 0;
    };
    for (const item of items) calculate(item);
    return items;
  }

  get(id) {
    const item = this.list().find(entry => entry.id === id);
    if (!item) throw new InputError('Item not found', 404);
    return item;
  }

  create(input) {
    const fields = validateFields(input);
    const index = types.indexOf(input.type);
    if (index < 0) throw new InputError('Invalid item type');
    if (index === 0 && input.parentId != null) throw new InputError('Dreams cannot have a parent');
    if (index > 0) {
      if (typeof input.parentId !== 'string') throw new InputError('A parent is required');
      if (this.get(input.parentId).type !== types[index - 1]) throw new InputError('Invalid parent type');
    }
    const id = randomUUID();
    this.db.prepare(`INSERT INTO items
      (id, type, parent_id, title, description, due_date, priority, completed, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`).run(
      id, input.type, input.parentId ?? null, fields.title, fields.description,
      fields.dueDate, fields.priority, new Date().toISOString()
    );
    return this.get(id);
  }

  update(id, input) {
    const existing = this.get(id);
    const fields = validateFields(input, existing);
    if (input.completed === true && !existing.completed && existing.status === 'blocked') {
      throw new InputError('Complete the prerequisites first');
    }
    this.db.prepare(`UPDATE items SET title = ?, description = ?, due_date = ?, priority = ?, completed = ?
      WHERE id = ?`).run(fields.title, fields.description, fields.dueDate, fields.priority, Number(fields.completed), id);
    return this.get(id);
  }

  delete(id) {
    this.get(id);
    this.db.prepare('DELETE FROM items WHERE id = ?').run(id);
  }

  setDependencies(id, ids) {
    const items = this.list();
    const byId = new Map(items.map(item => [item.id, item]));
    if (!byId.has(id)) throw new InputError('Item not found', 404);
    if (!Array.isArray(ids) || ids.some(dep => typeof dep !== 'string') || new Set(ids).size !== ids.length) {
      throw new InputError('Dependencies must be an array of unique item IDs');
    }
    for (const dep of ids) {
      if (!byId.has(dep)) throw new InputError('Prerequisite not found');
      const seen = new Set();
      const reachesItem = current => {
        if (current === id) return true;
        if (seen.has(current)) return false;
        seen.add(current);
        const item = byId.get(current);
        return item.dependencies.some(reachesItem) ||
          items.some(child => child.parentId === current && reachesItem(child.id));
      };
      if (reachesItem(dep)) throw new InputError('Dependency would create a cycle');
    }
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM dependencies WHERE item_id = ?').run(id);
      const insert = this.db.prepare('INSERT INTO dependencies (item_id, prerequisite_id) VALUES (?, ?)');
      for (const dep of ids) insert.run(id, dep);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.get(id);
  }
}
