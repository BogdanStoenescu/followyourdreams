begin;

alter table public.items drop constraint items_recurrence_valid;
alter table public.items add constraint items_recurrence_valid check (
  (recurrence_interval is null and recurrence_unit is null and recurrence_timezone is null)
  or (type = 'action' and recurrence_interval is not null and recurrence_interval between 1 and 100000
    and recurrence_unit is not null and recurrence_unit in ('hour', 'day', 'week', 'month', 'week_target', 'month_target')
    and recurrence_timezone is not null)
);

alter table public.action_occurrences
  add column occurrence_number integer not null default 1 check (occurrence_number > 0),
  add column period_unit text not null default 'interval' check (period_unit in ('interval', 'week_target', 'month_target')),
  add column period_end date,
  add column available_at timestamptz,
  drop constraint action_occurrences_item_id_scheduled_at_key,
  add constraint action_occurrences_schedule_key unique (item_id, period_unit, scheduled_at, occurrence_number),
  add constraint action_occurrences_period_fields check (
    (period_unit = 'interval' and period_end is null and available_at is null and occurrence_number = 1)
    or (period_unit <> 'interval' and period_end is not null and available_at is not null)
  );

create function public.action_occurrence_schedule(
  p_start date, p_end date, p_unit text, p_interval integer, p_timezone text
)
returns table (scheduled_at timestamptz, occurrence_number integer, period_unit text, period_end date, available_at timestamptz)
language sql stable
set search_path = public, pg_temp
as $$
  with periods as (
    select period::date as first_day,
      (period + case when p_unit = 'week_target' then interval '1 week' else interval '1 month' end - interval '1 day')::date as last_day
    from generate_series(
      date_trunc(case when p_unit = 'week_target' then 'week' else 'month' end, p_start::timestamp),
      date_trunc(case when p_unit = 'week_target' then 'week' else 'month' end, p_end::timestamp),
      case when p_unit = 'week_target' then interval '1 week' else interval '1 month' end
    ) as period
    where p_unit in ('week_target', 'month_target')
  )
  select p.first_day::timestamp at time zone p_timezone, number, p_unit, p.last_day,
    greatest(p.first_day, p_start)::timestamp at time zone p_timezone
  from periods p
  cross join lateral generate_series(1, ceil(
    p_interval::numeric * (least(p.last_day, p_end) - greatest(p.first_day, p_start) + 1)
    / (p.last_day - p.first_day + 1)
  )::integer) as number
  union all
  select scheduled, 1, 'interval'::text, null::date, null::timestamptz
  from public.recurrence_times(p_start, p_end, p_unit, p_interval, p_timezone) as scheduled
  where p_unit in ('hour', 'day', 'week', 'month');
$$;
revoke all on function public.action_occurrence_schedule(date, date, text, integer, text) from public;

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
  if not exists (select 1 from pg_timezone_names where name = action_row.recurrence_timezone) then
    raise exception 'Invalid recurrence timezone';
  end if;
  with schedule as materialized (
    select * from public.action_occurrence_schedule(
      goal_row.start_date, goal_row.due_date, action_row.recurrence_unit,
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
      goal_row.start_date, goal_row.due_date, action_row.recurrence_unit,
      action_row.recurrence_interval, action_row.recurrence_timezone
    ) as s
    on conflict (item_id, period_unit, scheduled_at, occurrence_number)
    do update set period_end = excluded.period_end, available_at = excluded.available_at;
end;
$$;

create function public.prevent_future_occurrence_completion()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.completed and not old.completed and new.available_at is not null and new.available_at > now() then
    raise exception 'This occurrence cannot be completed before its period starts';
  end if;
  return new;
end;
$$;
revoke all on function public.prevent_future_occurrence_completion() from public;

create trigger action_occurrences_prevent_future_completion
  before update of completed on public.action_occurrences
  for each row execute function public.prevent_future_occurrence_completion();

commit;
