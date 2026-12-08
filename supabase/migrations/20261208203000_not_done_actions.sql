begin;

alter table public.items
  add column skipped boolean not null default false,
  add constraint items_skipped_valid check (
    not skipped or (type = 'action' and recurrence_unit is null and not completed)
  );
alter table public.action_occurrences
  add column skipped boolean not null default false,
  add constraint occurrences_skipped_valid check (not skipped or not completed);
grant update (skipped) on public.action_occurrences to authenticated;

create or replace function public.prevent_future_occurrence_completion()
returns trigger language plpgsql set search_path = public, pg_temp
as $$
begin
  if ((new.completed and not old.completed) or (new.skipped and not old.skipped))
    and new.available_at is not null and new.available_at > now() then
    raise exception 'This occurrence cannot be resolved before its period starts';
  end if;
  return new;
end;
$$;
drop trigger action_occurrences_prevent_future_completion on public.action_occurrences;
create trigger action_occurrences_prevent_future_completion
  before update of completed, skipped on public.action_occurrences
  for each row execute function public.prevent_future_occurrence_completion();

create or replace function public.claim_reminder()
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
    where i.type = 'action' and i.recurrence_unit is null and not i.completed and not i.skipped and i.reminder_days is not null
    union all
    select i.user_id, i.id, o.id, o.scheduled_at, i.reminder_days
    from public.items i join public.memberships m on m.user_id = i.user_id and m.membership in ('paid', 'admin')
    join public.action_occurrences o on o.item_id = i.id and o.user_id = i.user_id
    where i.type = 'action' and i.recurrence_unit in ('hour', 'day', 'week', 'month')
      and not o.completed and not o.skipped and o.period_unit = 'interval' and i.reminder_days is not null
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
    and ((d.occurrence_id is null and i.recurrence_unit is null and not i.completed and not i.skipped
          and (i.due_date + i.due_time) at time zone i.due_timezone = d.due_at)
      or (d.occurrence_id is not null and i.recurrence_unit in ('hour', 'day', 'week', 'month')
          and o.period_unit = 'interval' and not o.completed and not o.skipped and o.scheduled_at = d.due_at))
  order by d.due_at, d.id for update of d skip locked limit 1;
  if picked is null then return; end if;
  update public.reminder_deliveries set lease_token = lease, lease_until = now() + interval '2 minutes'
    where id = picked;
  return query select picked, lease;
end;
$$;

create or replace function public.prepare_reminder(p_id uuid, p_token uuid)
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
    and ((d.occurrence_id is null and i.recurrence_unit is null and not i.completed and not i.skipped
          and (i.due_date + i.due_time) at time zone i.due_timezone = d.due_at)
      or (d.occurrence_id is not null and i.recurrence_unit in ('hour', 'day', 'week', 'month')
          and exists (select 1 from public.action_occurrences o
            where o.item_id = i.id and o.period_unit = 'interval' and not o.completed and not o.skipped and o.scheduled_at = d.due_at)))
  returning d.id, d.recipient, d.title, d.due_at, d.timezone, d.due_local, d.reminder_days, d.first_attempt_at, d.lease_until;
end;
$$;
commit;
