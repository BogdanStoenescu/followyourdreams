import { InputError, validateDependencies, validateItemFields } from './item-domain.js';
import { computeItems } from './item-domain.js';

const types = ['dream', 'objective', 'goal', 'action'];

function throwOnError(error) {
  if (error) throw error;
}

export async function listItems(supabase) {
  const { data: rows, error } = await supabase
    .from('items')
    .select('id,type,parent_id,title,description,start_date,due_date,priority,completed,created_at,recurrence_interval,recurrence_unit,recurrence_timezone')
    .order('created_at', { ascending: true });
  throwOnError(error);
  const { data: dependencies, error: dependencyError } = await supabase
    .from('dependencies')
    .select('item_id,prerequisite_id');
  throwOnError(dependencyError);
  const occurrences = [];
  for (let offset = 0; ;) {
    const { data: page, error: occurrenceError } = await supabase.from('action_occurrences')
      .select('id,item_id,scheduled_at,completed')
      .order('scheduled_at', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + 999);
    throwOnError(occurrenceError);
    occurrences.push(...page);
    if (!page.length) break;
    offset += page.length;
  }
  return computeItems(rows, dependencies, occurrences);
}

async function getItem(supabase, id) {
  const item = (await listItems(supabase)).find(entry => entry.id === id);
  if (!item) throw new InputError('Item not found', 404);
  return item;
}

export async function createItem(supabase, userId, input) {
  const fields = validateItemFields(input);
  const index = types.indexOf(input.type);
  if (index < 0) throw new InputError('Invalid item type');
  if (index === 0 && input.parentId != null) throw new InputError('Dreams cannot have a parent');
  if (index > 0) {
    if (typeof input.parentId !== 'string') throw new InputError('A parent is required');
    const parent = await getItem(supabase, input.parentId);
    if (parent.type !== types[index - 1]) {
      throw new InputError('Invalid parent type');
    }
    if (fields.recurrence && (!parent.startDate || !parent.dueDate)) {
      throw new InputError('Set the goal start and due dates before adding a recurring action');
    }
  }
  const { data, error } = await supabase.from('items').insert({
    user_id: userId,
    type: input.type,
    parent_id: input.parentId ?? null,
    title: fields.title,
    description: fields.description,
    start_date: fields.startDate,
    due_date: fields.dueDate,
    priority: fields.priority,
    recurrence_interval: fields.recurrence?.interval ?? null,
    recurrence_unit: fields.recurrence?.unit ?? null,
    recurrence_timezone: fields.recurrence?.timezone ?? null
  }).select('id').single();
  throwOnError(error);
  return getItem(supabase, data.id);
}

export async function updateItem(supabase, id, input) {
  const existing = await getItem(supabase, id);
  const fields = validateItemFields(input, existing);
  if (input.completed === true && !existing.completed && existing.status === 'blocked') {
    throw new InputError('Complete the prerequisites first');
  }
  const { error } = await supabase.from('items').update({
    title: fields.title,
    description: fields.description,
    start_date: fields.startDate,
    due_date: fields.dueDate,
    priority: fields.priority,
    completed: fields.completed,
    recurrence_interval: fields.recurrence?.interval ?? null,
    recurrence_unit: fields.recurrence?.unit ?? null,
    recurrence_timezone: fields.recurrence?.timezone ?? null
  }).eq('id', id);
  throwOnError(error);
  return getItem(supabase, id);
}

export async function updateOccurrence(supabase, itemId, occurrenceId, completed) {
  if (typeof completed !== 'boolean') throw new InputError('Completed must be a boolean');
  const item = await getItem(supabase, itemId);
  const occurrence = item.occurrences.find(entry => entry.id === occurrenceId);
  if (!item.recurrence || !occurrence) throw new InputError('Occurrence not found', 404);
  if (completed && !occurrence.completed && item.status === 'blocked') {
    throw new InputError('Complete the prerequisites first');
  }
  const { data, error } = await supabase.from('action_occurrences')
    .update({ completed }).eq('item_id', itemId).eq('id', occurrenceId).select('id').maybeSingle();
  throwOnError(error);
  if (!data) throw new InputError('Occurrence not found', 404);
  return getItem(supabase, itemId);
}

export async function deleteItem(supabase, id) {
  await getItem(supabase, id);
  const { error } = await supabase.from('items').delete().eq('id', id);
  throwOnError(error);
}

export async function replaceDependencies(supabase, id, ids) {
  const items = await listItems(supabase);
  validateDependencies(items, id, ids);
  const { error } = await supabase.rpc('replace_item_dependencies', {
    p_item_id: id,
    p_prerequisite_ids: ids
  });
  throwOnError(error);
  return getItem(supabase, id);
}
