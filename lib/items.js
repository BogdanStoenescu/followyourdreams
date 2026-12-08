import { InputError, validateItemFields } from './item-domain.js';
import { computeItems } from './item-domain.js';

const types = ['dream', 'objective', 'goal', 'action'];

function throwOnError(error) {
  if (error) throw error;
}

export async function listItems(supabase) {
  const { data: rows, error } = await supabase
    .from('items')
    .select('id,type,parent_id,title,description,start_date,due_date,due_time,due_timezone,reminder_days,priority,completed,skipped,created_at,recurrence_interval,recurrence_unit,recurrence_timezone')
    .order('created_at', { ascending: true });
  throwOnError(error);
  const occurrences = [];
  for (let offset = 0; ;) {
    const { data: page, error: occurrenceError } = await supabase.from('action_occurrences')
      .select('id,item_id,scheduled_at,completed,skipped,occurrence_number,period_end,available_at')
      .order('scheduled_at', { ascending: true })
      .order('occurrence_number', { ascending: true })
      .order('id', { ascending: true })
      .range(offset, offset + 999);
    throwOnError(occurrenceError);
    occurrences.push(...page);
    if (!page.length) break;
    offset += page.length;
  }
  return computeItems(rows, occurrences);
}

async function getItem(supabase, id) {
  const item = (await listItems(supabase)).find(entry => entry.id === id);
  if (!item) throw new InputError('Item not found', 404);
  return item;
}

export async function createItem(supabase, userId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new InputError('Invalid item fields');
  const index = types.indexOf(input.type);
  if (index < 0) throw new InputError('Invalid item type');
  if (index === 0 && input.parentId != null) throw new InputError('Dreams cannot have a parent');
  let parent = null;
  if (index > 0) {
    if (typeof input.parentId !== 'string') throw new InputError('A parent is required');
    parent = await getItem(supabase, input.parentId);
    if (parent.type !== types[index - 1]) {
      throw new InputError('Invalid parent type');
    }
    if ((input.dueDate === '' || input.dueDate == null) && !input.recurrence) {
      if (!parent.dueDate) throw new InputError('The parent has no due date; enter a due date');
      input = { ...input, dueDate: parent.dueDate };
    }
  }
  const fields = validateItemFields(input);
  if (fields.recurrence) validateRecurringDates(fields, parent);
  const { data, error } = await supabase.from('items').insert({
    user_id: userId,
    type: input.type,
    parent_id: input.parentId ?? null,
    title: fields.title,
    description: fields.description,
    start_date: fields.startDate,
    due_date: fields.dueDate,
    due_time: fields.dueTime,
    due_timezone: fields.dueTimezone,
    reminder_days: fields.reminderDays,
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
  if (fields.recurrence) validateRecurringDates(fields, await getItem(supabase, existing.parentId));
  const { error } = await supabase.from('items').update({
    title: fields.title,
    description: fields.description,
    start_date: fields.startDate,
    due_date: fields.dueDate,
    due_time: fields.dueTime,
    due_timezone: fields.dueTimezone,
    reminder_days: fields.reminderDays,
    priority: fields.priority,
    completed: fields.completed,
    skipped: fields.skipped,
    recurrence_interval: fields.recurrence?.interval ?? null,
    recurrence_unit: fields.recurrence?.unit ?? null,
    recurrence_timezone: fields.recurrence?.timezone ?? null
  }).eq('id', id);
  throwOnError(error);
  return getItem(supabase, id);
}

function validateRecurringDates(fields, parent) {
  if (!parent || parent.type !== 'goal' || !parent.startDate || !parent.dueDate) {
    throw new InputError('Set the goal start and due dates before adding a recurring action');
  }
  if (fields.startDate < parent.startDate || fields.startDate > parent.dueDate) {
    throw new InputError('Recurring action start date must be within the goal dates');
  }
}

export async function updateOccurrence(supabase, itemId, occurrenceId, input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).length !== 1 || !['completed', 'skipped'].includes(Object.keys(input)[0]) ||
      typeof Object.values(input)[0] !== 'boolean') throw new InputError('Invalid occurrence fields');
  const item = await getItem(supabase, itemId);
  const occurrence = item.occurrences.find(entry => entry.id === occurrenceId);
  if (!item.recurrence || !occurrence) throw new InputError('Occurrence not found', 404);
  const completed = input.completed ?? false;
  const skipped = input.skipped ?? false;
  const { data, error } = await supabase.from('action_occurrences')
    .update({ completed, skipped }).eq('item_id', itemId).eq('id', occurrenceId).select('id').maybeSingle();
  throwOnError(error);
  if (!data) throw new InputError('Occurrence not found', 404);
  return getItem(supabase, itemId);
}

export async function deleteItem(supabase, id) {
  await getItem(supabase, id);
  const { error } = await supabase.from('items').delete().eq('id', id);
  throwOnError(error);
}
