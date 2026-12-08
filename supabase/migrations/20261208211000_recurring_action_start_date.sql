begin;

alter table public.items drop constraint items_start_date_type;
alter table public.items add constraint items_start_date_type check (
  start_date is null or type in ('dream', 'objective', 'goal') or (type = 'action' and recurrence_unit is not null)
);

update public.items a set start_date = g.start_date
from public.items g
where a.type = 'action' and a.recurrence_unit is not null and a.parent_id = g.id
  and a.user_id = g.user_id and g.type = 'goal' and a.start_date is null;

alter table public.items add constraint items_recurring_action_start_required check (
  recurrence_unit is null or start_date is not null
);

create function public.default_recurring_action_start()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if new.type = 'action' and new.recurrence_unit is not null and new.start_date is null then
    select g.start_date into new.start_date from public.items g
    where g.id = new.parent_id and g.user_id = new.user_id and g.type = 'goal';
  end if;
  return new;
end;
$$;
revoke all on function public.default_recurring_action_start() from public, anon, authenticated;
create trigger items_default_recurring_action_start
  before insert or update on public.items
  for each row execute function public.default_recurring_action_start();

create or replace function public.sync_action_occurrences(p_item_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  action_row public.items%rowtype;
  goal_row public.items%rowtype;
begin
  select * into action_row from public.items where id = p_item_id;
  if not found then return; end if;
  if action_row.recurrence_unit is null then
    delete from public.action_occurrences where item_id = p_item_id;
    return;
  end if;
  select * into goal_row from public.items
    where id = action_row.parent_id and user_id = action_row.user_id and type = 'goal'
    for update;
  if not found or goal_row.start_date is null or goal_row.due_date is null then
    raise exception 'A recurring action requires a goal with start and due dates';
  end if;
  if action_row.start_date < goal_row.start_date or action_row.start_date > goal_row.due_date then
    raise exception 'Recurring action start date must be within the goal dates';
  end if;
  if not exists (select 1 from pg_timezone_names where name = action_row.recurrence_timezone) then
    raise exception 'Invalid recurrence timezone';
  end if;
  with schedule as materialized (
    select * from public.action_occurrence_schedule(
      action_row.start_date, goal_row.due_date, action_row.recurrence_unit,
      action_row.recurrence_interval, action_row.recurrence_timezone
    )
  )
  delete from public.action_occurrences o
    where o.item_id = p_item_id and not exists (
      select 1 from schedule s where s.period_unit = o.period_unit
        and s.scheduled_at = o.scheduled_at and s.occurrence_number = o.occurrence_number
    );
  insert into public.action_occurrences (user_id, item_id, scheduled_at, occurrence_number, period_unit, period_end, available_at)
    select action_row.user_id, p_item_id, s.scheduled_at, s.occurrence_number, s.period_unit, s.period_end, s.available_at
    from public.action_occurrence_schedule(
      action_row.start_date, goal_row.due_date, action_row.recurrence_unit,
      action_row.recurrence_interval, action_row.recurrence_timezone
    ) as s
    on conflict (item_id, period_unit, scheduled_at, occurrence_number)
    do update set period_end = excluded.period_end, available_at = excluded.available_at;
end;
$$;

create or replace function public.sync_item_recurrence_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare child record;
begin
  if new.type = 'action' then
    perform public.sync_action_occurrences(new.id);
  elsif new.type = 'goal' then
    if (new.start_date is null or new.due_date is null) and exists (
      select 1 from public.items where parent_id = new.id and user_id = new.user_id and recurrence_unit is not null
    ) then
      raise exception 'A recurring action requires a goal with start and due dates';
    end if;
    update public.items set start_date = least(greatest(start_date, new.start_date), new.due_date)
      where parent_id = new.id and user_id = new.user_id and recurrence_unit is not null
        and (start_date < new.start_date or start_date > new.due_date);
    for child in select id from public.items
      where parent_id = new.id and user_id = new.user_id and recurrence_unit is not null
    loop
      perform public.sync_action_occurrences(child.id);
    end loop;
  end if;
  return new;
end;
$$;

drop trigger items_sync_recurrence_update on public.items;
create trigger items_sync_recurrence_update
  after update of recurrence_interval, recurrence_unit, recurrence_timezone, start_date, due_date on public.items
  for each row when (
    (new.type = 'action' and (
      old.recurrence_interval is distinct from new.recurrence_interval or
      old.recurrence_unit is distinct from new.recurrence_unit or
      old.recurrence_timezone is distinct from new.recurrence_timezone or
      old.start_date is distinct from new.start_date
    )) or
    (new.type = 'goal' and (
      old.start_date is distinct from new.start_date or old.due_date is distinct from new.due_date
    ))
  )
  execute function public.sync_item_recurrence_trigger();
commit;
