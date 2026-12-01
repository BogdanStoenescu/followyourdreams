import { InputError, validateDependencies, validateItemFields } from './item-domain.js';
import { computeItems } from './item-domain.js';

const types = ['dream', 'objective', 'goal', 'action'];

function throwOnError(error) {
  if (error) throw error;
}

export async function listItems(supabase) {
  const { data: rows, error } = await supabase
    .from('items')
    .select('id,type,parent_id,title,description,start_date,due_date,priority,completed,created_at')
    .order('created_at', { ascending: true });
  throwOnError(error);
  const { data: dependencies, error: dependencyError } = await supabase
    .from('dependencies')
    .select('item_id,prerequisite_id');
  throwOnError(dependencyError);
  return computeItems(rows, dependencies);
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
    if ((await getItem(supabase, input.parentId)).type !== types[index - 1]) {
      throw new InputError('Invalid parent type');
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
    priority: fields.priority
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
    completed: fields.completed
  }).eq('id', id);
  throwOnError(error);
  return getItem(supabase, id);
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
