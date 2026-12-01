const types = ['dream', 'objective', 'goal', 'action'];
const priorities = ['low', 'medium', 'high'];

export function summarizeItems(items) {
  const summary = Object.fromEntries(types.map(type => [type, { total: 0, done: 0 }]));
  for (const item of items) {
    if (!summary[item.type]) throw new Error('Stored item has an invalid type');
    summary[item.type].total += 1;
    if (item.status === 'done') summary[item.type].done += 1;
  }
  return summary;
}

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'InputError';
    this.status = status;
  }
}

function text(value, name, max, required = false) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new InputError(`${name} must be ${required ? 'a non-empty' : 'a'} string of at most ${max} characters`);
  }
  return value.trim();
}

function date(value, name = 'Due date') {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new InputError(`${name} must be a valid YYYY-MM-DD date`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new InputError(`${name} must be a valid YYYY-MM-DD date`);
  }
  return value;
}

export function validateItemFields(input, existing = null) {
  const allowed = existing
    ? ['title', 'description', 'startDate', 'dueDate', 'priority', 'completed', 'recurrence']
    : ['type', 'parentId', 'title', 'description', 'startDate', 'dueDate', 'priority', 'recurrence'];
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).some(key => !allowed.includes(key))) {
    throw new InputError('Invalid item fields');
  }
  const type = existing?.type ?? input.type;
  const fields = {
    title: input.title === undefined && existing ? existing.title : text(input.title, 'Title', 200, true),
    description: input.description === undefined ? existing?.description ?? '' : text(input.description, 'Description', 5000),
    dueDate: input.dueDate === undefined ? existing?.dueDate ?? null : date(input.dueDate),
    startDate: input.startDate === undefined ? existing?.startDate ?? null : date(input.startDate, 'Start date'),
    priority: input.priority === undefined ? existing?.priority ?? 'medium' : input.priority,
    completed: input.completed === undefined ? existing?.completed ?? false : input.completed,
    recurrence: input.recurrence === undefined ? existing?.recurrence ?? null : input.recurrence
  };
  if (!['dream', 'objective', 'goal'].includes(type) && input.startDate !== undefined) {
    throw new InputError('Only dreams, objectives and goals have a start date');
  }
  if (['dream', 'objective', 'goal'].includes(type) && !fields.dueDate) {
    throw new InputError('Due date is required');
  }
  if (['dream', 'objective', 'goal'].includes(type)) {
    const name = type[0].toUpperCase() + type.slice(1);
    if (!fields.startDate) throw new InputError(`${name} start date is required`);
    if (fields.startDate > fields.dueDate) {
      throw new InputError(`${name} start date must not be after its due date`);
    }
  }
  if (!priorities.includes(fields.priority)) throw new InputError('Invalid priority');
  if (typeof fields.completed !== 'boolean') throw new InputError('Completed must be a boolean');
  if (fields.recurrence !== null) {
    const recurrence = fields.recurrence;
    if (type !== 'action' || typeof recurrence !== 'object' || Array.isArray(recurrence) ||
        Object.keys(recurrence).some(key => !['interval', 'unit', 'timezone'].includes(key)) ||
        !Number.isInteger(recurrence.interval) || recurrence.interval < 1 || recurrence.interval > 100000 ||
        !['hour', 'day', 'week', 'month'].includes(recurrence.unit) ||
        typeof recurrence.timezone !== 'string' || recurrence.timezone.length > 100) {
      throw new InputError('Invalid recurrence');
    }
    try {
      new Intl.DateTimeFormat('en', { timeZone: recurrence.timezone });
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      throw new InputError('Invalid recurrence timezone');
    }
    if (input.completed !== undefined) throw new InputError('Complete individual occurrences instead');
    fields.completed = false;
  }
  if (existing && existing.type !== 'action' && input.completed !== undefined) {
    throw new InputError('Only actions can be completed directly');
  }
  return fields;
}

export function computeItems(rows, dependencyRows, occurrenceRows = []) {
  const items = rows.map(row => ({
    id: row.id,
    type: row.type,
    parentId: row.parent_id,
    title: row.title,
    description: row.description,
    startDate: row.start_date,
    dueDate: row.due_date,
    priority: row.priority,
    completed: row.completed,
    recurrence: row.recurrence_unit ? {
      interval: row.recurrence_interval,
      unit: row.recurrence_unit,
      timezone: row.recurrence_timezone
    } : null,
    occurrences: [],
    createdAt: row.created_at,
    dependencies: []
  }));
  const byId = new Map(items.map(item => [item.id, item]));
  for (const occurrence of occurrenceRows) {
    const item = byId.get(occurrence.item_id);
    if (!item || !item.recurrence) throw new Error('Stored occurrence references a non-recurring action');
    item.occurrences.push({ id: occurrence.id, scheduledAt: occurrence.scheduled_at, completed: occurrence.completed });
  }
  const children = new Map(items.map(item => [item.id, []]));
  for (const item of items) {
    if (item.parentId) {
      const siblings = children.get(item.parentId);
      if (!siblings) throw new Error('Stored item has a missing parent');
      siblings.push(item);
    }
  }
  for (const dependency of dependencyRows) {
    const item = byId.get(dependency.item_id);
    if (!item || !byId.has(dependency.prerequisite_id)) {
      throw new Error('Stored dependency references a missing item');
    }
    item.dependencies.push(dependency.prerequisite_id);
  }

  const calculating = new Set();
  const calculate = item => {
    if (item.status) return;
    if (calculating.has(item.id)) throw new Error('Stored item graph contains a cycle');
    calculating.add(item.id);
    const descendants = children.get(item.id);
    for (const child of descendants) calculate(child);
    for (const id of item.dependencies) calculate(byId.get(id));
    const waiting = item.dependencies.some(id => byId.get(id).status !== 'done');
    if (item.type !== 'action' && descendants.length === 0) item.status = 'draft';
    else if (waiting) item.status = 'blocked';
    else if (item.type === 'action') item.status = (
      item.recurrence ? item.occurrences.length > 0 && item.occurrences.every(entry => entry.completed) : item.completed
    ) ? 'done' : 'active';
    else if (descendants.every(child => child.status === 'done')) item.status = 'done';
    else if (descendants.every(child => child.status === 'done' || child.status === 'blocked')) item.status = 'blocked';
    else item.status = 'active';
    item.progress = item.type === 'action'
      ? (waiting ? 0 : item.recurrence && item.occurrences.length
        ? 100 * item.occurrences.filter(entry => entry.completed).length / item.occurrences.length
        : item.status === 'done' ? 100 : 0)
      : descendants.length ? descendants.reduce((sum, child) => sum + child.progress, 0) / descendants.length : 0;
    calculating.delete(item.id);
  };
  for (const item of items) calculate(item);
  return items;
}

export function validateDependencies(items, id, ids) {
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
}
