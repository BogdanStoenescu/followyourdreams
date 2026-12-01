alter table public.items
  add column recurrence_interval integer,
  add column recurrence_unit text,
  add column recurrence_timezone text,
  add constraint items_recurrence_valid check (
    (recurrence_interval is null and recurrence_unit is null and recurrence_timezone is null)
    or (type = 'action' and recurrence_interval is not null and recurrence_interval between 1 and 100000
      and recurrence_unit is not null and recurrence_unit in ('hour', 'day', 'week', 'month')
      and recurrence_timezone is not null)
  );

create table public.action_occurrences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  item_id uuid not null,
  scheduled_at timestamptz not null,
  completed boolean not null default false,
  unique (item_id, scheduled_at),
  foreign key (item_id, user_id) references public.items(id, user_id) on delete cascade
);

alter table public.action_occurrences enable row level security;
grant select, update on public.action_occurrences to authenticated;
revoke all on public.action_occurrences from anon;

create policy "Users read their own occurrences"
  on public.action_occurrences for select to authenticated
  using (auth.uid() = user_id);
create policy "Users update their own occurrences"
  on public.action_occurrences for update to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Only completion is user-editable; generated occurrence identities and times are not.
revoke update on public.action_occurrences from authenticated;
grant update (completed) on public.action_occurrences to authenticated;

create function public.recurrence_times(
  p_start date, p_end date, p_unit text, p_interval integer, p_timezone text
)
returns setof timestamptz
language sql stable
set search_path = public, pg_temp
as $$
  select value
  from generate_series(
    p_start::timestamp at time zone p_timezone,
    ((p_end + 1)::timestamp at time zone p_timezone) - interval '1 microsecond',
    make_interval(hours => p_interval)
  ) as value
  where p_unit = 'hour'
  union all
  select (p_start::timestamp + make_interval(days => n * p_interval *
    case when p_unit = 'week' then 7 else 1 end)) at time zone p_timezone
  from generate_series(0, (p_end - p_start) /
    (p_interval * case when p_unit = 'week' then 7 else 1 end)) as n
  where p_unit in ('day', 'week')
  union all
  select (p_start::timestamp + make_interval(months => n * p_interval)) at time zone p_timezone
  from generate_series(0, (
    (extract(year from p_end)::integer - extract(year from p_start)::integer) * 12
    + extract(month from p_end)::integer - extract(month from p_start)::integer
  ) / p_interval) as n
  where p_unit = 'month'
    and (p_start::timestamp + make_interval(months => n * p_interval))::date <= p_end;
$$;

create function public.sync_action_occurrences(p_item_id uuid)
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
    select scheduled from public.recurrence_times(
      goal_row.start_date, goal_row.due_date, action_row.recurrence_unit,
      action_row.recurrence_interval, action_row.recurrence_timezone
    ) as scheduled
  )
  delete from public.action_occurrences o
    where o.item_id = p_item_id and not exists (
      select 1 from schedule where scheduled = o.scheduled_at
    );
  insert into public.action_occurrences (user_id, item_id, scheduled_at)
    select action_row.user_id, p_item_id, scheduled
    from public.recurrence_times(
      goal_row.start_date, goal_row.due_date, action_row.recurrence_unit,
      action_row.recurrence_interval, action_row.recurrence_timezone
    ) as scheduled
    on conflict (item_id, scheduled_at) do nothing;
end;
$$;

revoke all on function public.sync_action_occurrences(uuid) from public;
revoke all on function public.recurrence_times(date, date, text, integer, text) from public;

create function public.sync_item_recurrence_trigger()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  child record;
begin
  if new.type = 'action' then
    perform public.sync_action_occurrences(new.id);
  elsif new.type = 'goal' then
    for child in select id from public.items
      where parent_id = new.id and user_id = new.user_id and recurrence_unit is not null
    loop
      perform public.sync_action_occurrences(child.id);
    end loop;
  end if;
  return new;
end;
$$;

create trigger items_sync_recurrence_insert
  after insert on public.items
  for each row when (new.type = 'action' and new.recurrence_unit is not null)
  execute function public.sync_item_recurrence_trigger();
create trigger items_sync_recurrence_update
  after update of recurrence_interval, recurrence_unit, recurrence_timezone, start_date, due_date on public.items
  for each row when (
    (new.type = 'action' and (
      old.recurrence_interval is distinct from new.recurrence_interval or
      old.recurrence_unit is distinct from new.recurrence_unit or
      old.recurrence_timezone is distinct from new.recurrence_timezone
    )) or
    (new.type = 'goal' and (
      old.start_date is distinct from new.start_date or old.due_date is distinct from new.due_date
    ))
  )
  execute function public.sync_item_recurrence_trigger();
