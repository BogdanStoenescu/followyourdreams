begin;

alter table public.items
  add column reminder_days integer,
  add column due_time time without time zone,
  add column due_timezone text,
  add constraint items_reminder_days_valid check (reminder_days is null or reminder_days in (1, 7)),
  add constraint items_due_time_minute_precision check (
    due_time is null or (due_time < time '24:00' and extract(second from due_time) = 0)
  ),
  add constraint items_due_time_valid check (
    (due_time is null and due_timezone is null) or
    (type = 'action' and recurrence_unit is null and due_date is not null and due_time is not null and due_timezone is not null)
  ),
  add constraint items_reminder_schedule_valid check (
    reminder_days is null or coalesce((type = 'action' and
      ((recurrence_unit is null and due_date is not null and due_time is not null and due_timezone is not null)
       or recurrence_unit in ('hour', 'day', 'week', 'month'))), false)
  );

create function public.validate_item_reminder()
returns trigger language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare account_membership text;
begin
  if auth.uid() is not null and auth.uid() <> new.user_id then
    raise exception 'Invalid item owner' using errcode = '42501';
  end if;
  if new.due_timezone is not null and not exists (
    select 1 from pg_catalog.pg_timezone_names where name = new.due_timezone
  ) then raise exception 'Invalid due timezone'; end if;
  if new.reminder_days is not null and
    (tg_op = 'INSERT' or old.reminder_days is distinct from new.reminder_days or old.user_id is distinct from new.user_id) then
    -- Serialize setting a reminder against membership changes.
    update public.memberships set membership = membership
      where user_id = new.user_id returning membership into account_membership;
    if account_membership is null or account_membership not in ('paid', 'admin') then
      raise exception 'Only paid or admin accounts can set reminders' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.validate_item_reminder() from public, anon, authenticated;
create trigger items_validate_reminder before insert or update on public.items
  for each row execute function public.validate_item_reminder();

-- Each row represents one reminder for one particular deadline and lead time.
create table public.reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null,
  -- Keep the original occurrence identity even if schedule synchronization deletes it.
  occurrence_id uuid,
  due_at timestamptz not null,
  reminder_days integer not null check (reminder_days in (1, 7)),
  lease_token uuid,
  lease_until timestamptz,
  next_attempt_at timestamptz not null default now(),
  first_attempt_at timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  recipient text,
  title text,
  timezone text,
  due_local text,
  foreign key (item_id, user_id) references public.items(id, user_id) on delete cascade
);
create unique index reminder_one_time_unique on public.reminder_deliveries(item_id, due_at, reminder_days) where occurrence_id is null;
create unique index reminder_occurrence_unique on public.reminder_deliveries(item_id, due_at, reminder_days) where occurrence_id is not null;
create index reminder_pending_idx on public.reminder_deliveries(next_attempt_at, due_at) where sent_at is null;
alter table public.reminder_deliveries enable row level security;
revoke all on public.reminder_deliveries from public, anon, authenticated;

-- Materialize only currently due notifications. The unique indexes also cover concurrent runs.
create function public.claim_reminder()
returns table (delivery_id uuid, token uuid)
language plpgsql security definer set search_path = pg_catalog, public
as $$
declare picked uuid; lease uuid := gen_random_uuid();
begin
  insert into public.reminder_deliveries (user_id, item_id, occurrence_id, due_at, reminder_days)
  select candidates.user_id, candidates.item_id, candidates.occurrence_id, candidates.due_at, candidates.reminder_days
  from (
    select i.user_id, i.id as item_id, null::uuid as occurrence_id,
      (i.due_date + i.due_time) at time zone i.due_timezone as due_at, i.reminder_days
    from public.items i join public.memberships m on m.user_id = i.user_id and m.membership in ('paid', 'admin')
    where i.type = 'action' and i.recurrence_unit is null and not i.completed and i.reminder_days is not null
    union all
    select i.user_id, i.id, o.id, o.scheduled_at, i.reminder_days
    from public.items i join public.memberships m on m.user_id = i.user_id and m.membership in ('paid', 'admin')
    join public.action_occurrences o on o.item_id = i.id and o.user_id = i.user_id
    where i.type = 'action' and i.recurrence_unit in ('hour', 'day', 'week', 'month')
      and not o.completed and o.period_unit = 'interval' and i.reminder_days is not null
  ) candidates
  where candidates.due_at > now() and candidates.due_at - make_interval(days => candidates.reminder_days) <= now()
    and not exists (select 1 from public.reminder_deliveries d
      where d.item_id = candidates.item_id and (d.occurrence_id is null) = (candidates.occurrence_id is null)
        and d.due_at = candidates.due_at and d.reminder_days = candidates.reminder_days)
  order by candidates.due_at limit 100
  on conflict do nothing;

  select d.id into picked from public.reminder_deliveries d
  join public.items i on i.id = d.item_id and i.user_id = d.user_id
  join public.memberships m on m.user_id = d.user_id and m.membership in ('paid', 'admin')
  join auth.users u on u.id = d.user_id and u.email_confirmed_at is not null and u.email is not null
  left join public.action_occurrences o on d.occurrence_id is not null and o.item_id = i.id
    and o.period_unit = 'interval' and o.scheduled_at = d.due_at
  where d.sent_at is null and d.due_at > clock_timestamp() + interval '10 seconds' and d.next_attempt_at <= now()
    and (d.lease_until is null or d.lease_until < now())
    and (d.first_attempt_at is null or d.first_attempt_at > now() - interval '23 hours')
    and (d.recipient is null or d.recipient = u.email)
    and i.type = 'action' and i.reminder_days = d.reminder_days
    and ((d.occurrence_id is null and i.recurrence_unit is null and not i.completed
          and (i.due_date + i.due_time) at time zone i.due_timezone = d.due_at)
      or (d.occurrence_id is not null and i.recurrence_unit in ('hour', 'day', 'week', 'month')
          and o.period_unit = 'interval' and not o.completed and o.scheduled_at = d.due_at))
  order by d.due_at, d.id for update of d skip locked limit 1;
  if picked is null then return; end if;
  update public.reminder_deliveries set lease_token = lease, lease_until = now() + interval '2 minutes'
    where id = picked;
  return query select picked, lease;
end;
$$;

-- Recheck eligibility just before contacting the provider and freeze the payload for retries.
create function public.prepare_reminder(p_id uuid, p_token uuid)
returns table (delivery_id uuid, recipient text, title text, due_at timestamptz, timezone text,
  due_local text, reminder_days integer, first_attempt_at timestamptz, lease_until timestamptz)
language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  return query
  update public.reminder_deliveries d set
    first_attempt_at = coalesce(d.first_attempt_at, now()), attempts = d.attempts + 1,
    recipient = coalesce(d.recipient, u.email), title = coalesce(d.title, i.title),
    timezone = coalesce(d.timezone, case when d.occurrence_id is null then i.due_timezone else i.recurrence_timezone end),
    due_local = coalesce(d.due_local, to_char(
      d.due_at at time zone coalesce(d.timezone, case when d.occurrence_id is null then i.due_timezone else i.recurrence_timezone end),
      'YYYY-MM-DD HH24:MI:SS'))
  from public.items i join public.memberships m on m.user_id = i.user_id
  join auth.users u on u.id = i.user_id
  where d.id = p_id and d.lease_token = p_token and d.lease_until > now() and d.sent_at is null
    and d.due_at > clock_timestamp() + interval '10 seconds' and (d.first_attempt_at is null or d.first_attempt_at > now() - interval '23 hours')
    and i.id = d.item_id and i.user_id = d.user_id and i.type = 'action'
    and m.membership in ('paid', 'admin') and u.email_confirmed_at is not null and u.email is not null
    and (d.recipient is null or d.recipient = u.email) and i.reminder_days = d.reminder_days
    and ((d.occurrence_id is null and i.recurrence_unit is null and not i.completed
          and (i.due_date + i.due_time) at time zone i.due_timezone = d.due_at)
      or (d.occurrence_id is not null and i.recurrence_unit in ('hour', 'day', 'week', 'month')
          and exists (select 1 from public.action_occurrences o
            where o.item_id = i.id and o.period_unit = 'interval' and not o.completed and o.scheduled_at = d.due_at)))
  returning d.id, d.recipient, d.title, d.due_at, d.timezone, d.due_local, d.reminder_days, d.first_attempt_at, d.lease_until;
end;
$$;

create function public.finish_reminder(p_id uuid, p_token uuid, p_sent boolean)
returns boolean language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  update public.reminder_deliveries set sent_at = case when p_sent then now() else null end,
    lease_token = null, lease_until = null, next_attempt_at = now() + interval '2 minutes'
  where id = p_id and lease_token = p_token and sent_at is null;
  return found;
end;
$$;
revoke all on function public.claim_reminder() from public, anon, authenticated;
revoke all on function public.prepare_reminder(uuid, uuid) from public, anon, authenticated;
revoke all on function public.finish_reminder(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.claim_reminder() to service_role;
grant execute on function public.prepare_reminder(uuid, uuid) to service_role;
grant execute on function public.finish_reminder(uuid, uuid, boolean) to service_role;
commit;
