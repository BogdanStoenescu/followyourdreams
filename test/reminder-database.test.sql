-- Run against an isolated database after all migrations, never against production.
begin;
insert into auth.users(id, email, email_confirmed_at) values
 ('00000000-0000-0000-0000-000000000001', 'reminder@example.test', now()),
 ('00000000-0000-0000-0000-000000000002', 'other@example.test', now());
update public.memberships set membership = 'paid' where user_id = '00000000-0000-0000-0000-000000000001';
update public.memberships set membership = 'paid' where user_id = '00000000-0000-0000-0000-000000000002';
insert into public.items(id, user_id, type, title, due_date, due_time, due_timezone, reminder_days)
values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'action', 'Test',
 (now() at time zone 'Europe/Paris' + interval '2 hours')::date,
 date_trunc('minute', now() at time zone 'Europe/Paris' + interval '2 hours')::time, 'Europe/Paris', 1);

-- User writes must obey membership and shape rules; paused reminders can be edited or cleared.
update public.memberships set membership = 'free' where user_id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
update public.items set title = 'Paused edit' where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    insert into public.items(user_id, type, title, due_date, due_time, due_timezone, reminder_days)
      values ('00000000-0000-0000-0000-000000000002', 'action', 'Other user', current_date + 1, '12:00', 'UTC', 1);
    raise exception 'expected owner denial';
  exception when insufficient_privilege then
    if sqlerrm <> 'Invalid item owner' then raise; end if;
  end;
  begin
    insert into public.items(user_id, type, title, due_date, due_time, due_timezone, reminder_days)
      values ('00000000-0000-0000-0000-000000000001', 'action', 'No', current_date + 1, '12:00', 'UTC', 1);
    raise exception 'expected membership denial';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Only paid or admin accounts can set reminders' then raise; end if;
  end;
  begin
    update public.items set reminder_days = 7 where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'expected membership denial';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Only paid or admin accounts can set reminders' then raise; end if;
  end;
  begin
    perform * from public.claim_reminder(); raise exception 'claim unexpectedly accessible';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.reminder_deliveries; raise exception 'queue unexpectedly accessible';
  exception when insufficient_privilege then null; end;
end $$;
update public.items set reminder_days = null where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    update public.items set reminder_days = 1 where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'expected membership denial';
  exception when sqlstate 'P0001' then
    if sqlerrm <> 'Only paid or admin accounts can set reminders' then raise; end if;
  end;
end $$;
reset role;
update public.memberships set membership = 'paid' where user_id = '00000000-0000-0000-0000-000000000001';
update public.items set reminder_days = 1 where id = '10000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    update public.items set reminder_days = 2 where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'invalid lead time accepted';
  exception when check_violation then null; end;
  begin
    update public.items set due_time = '12:00:01' where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'seconds accepted';
  exception when check_violation then null; end;
  begin
    update public.items set due_time = '24:00' where id = '10000000-0000-0000-0000-000000000001';
    raise exception '24:00 accepted';
  exception when check_violation then null; end;
  begin
    update public.items set due_timezone = 'Not/A_Timezone' where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'invalid timezone accepted';
  exception when raise_exception then if sqlerrm <> 'Invalid due timezone' then raise; end if; end;
  begin
    update public.items set due_time = null, due_timezone = null where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'undated reminder accepted';
  exception when check_violation then null; end;
end $$;

do $$
declare c record; other record; prepared record; local_due text;
begin
  update public.items set skipped = true where id = '10000000-0000-0000-0000-000000000001';
  if exists (select 1 from public.claim_reminder()) then raise exception 'skipped reminder materialized'; end if;
  update public.items set skipped = false where id = '10000000-0000-0000-0000-000000000001';
  select * into c from public.claim_reminder();
  if c.delivery_id is null then raise exception 'expected a claim'; end if;
  select * into other from public.claim_reminder();
  if other.delivery_id is not null then raise exception 'leased event claimed twice'; end if;
  update public.memberships set membership = 'free' where user_id = '00000000-0000-0000-0000-000000000001';
  select * into prepared from public.prepare_reminder(c.delivery_id, c.token);
  if prepared.delivery_id is not null then raise exception 'downgraded reminder prepared'; end if;
  perform public.finish_reminder(c.delivery_id, c.token, false);
  update public.memberships set membership = 'paid' where user_id = '00000000-0000-0000-0000-000000000001';
  update public.reminder_deliveries set next_attempt_at = now() where id = c.delivery_id;
  select * into c from public.claim_reminder();
  select * into prepared from public.prepare_reminder(c.delivery_id, c.token);
  if prepared.recipient <> 'reminder@example.test' then raise exception 'missing recipient'; end if;
  select to_char(due_at at time zone 'Europe/Paris', 'YYYY-MM-DD HH24:MI:SS')
    into local_due from public.reminder_deliveries where id = c.delivery_id;
  if prepared.timezone <> 'Europe/Paris' or prepared.due_local <> local_due or
     local_due = (select to_char(due_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS')
       from public.reminder_deliveries where id = c.delivery_id) then
    raise exception 'incorrect local due time';
  end if;
  update public.items set title = 'Changed title' where id = '10000000-0000-0000-0000-000000000001';
  select * into prepared from public.prepare_reminder(c.delivery_id, c.token);
  if prepared.title <> 'Paused edit' or prepared.due_local <> local_due then raise exception 'payload not frozen'; end if;
  update public.items set completed = true where id = '10000000-0000-0000-0000-000000000001';
  select * into prepared from public.prepare_reminder(c.delivery_id, c.token);
  if prepared.delivery_id is not null then raise exception 'completed reminder prepared'; end if;
  update public.items set completed = false, skipped = true where id = '10000000-0000-0000-0000-000000000001';
  select * into prepared from public.prepare_reminder(c.delivery_id, c.token);
  if prepared.delivery_id is not null then raise exception 'skipped reminder prepared'; end if;
  perform public.finish_reminder(c.delivery_id, c.token, false);
  update public.reminder_deliveries set next_attempt_at = now() where id = c.delivery_id;
  if exists (select 1 from public.claim_reminder()) then raise exception 'skipped reminder claimed'; end if;
  update public.items set skipped = false where id = '10000000-0000-0000-0000-000000000001';
  select * into c from public.claim_reminder();
  if c.delivery_id is null then raise exception 'reopened reminder not claimed'; end if;
  perform public.finish_reminder(c.delivery_id, c.token, true);
  select * into c from public.claim_reminder();
  if c.delivery_id is not null then raise exception 'sent reminder claimed again'; end if;
end $$;
insert into public.items(user_id, type, title, due_date, due_time, due_timezone, reminder_days)
values
 ('00000000-0000-0000-0000-000000000001', 'action', 'Past', current_date - 1, '12:00', 'UTC', 1),
 ('00000000-0000-0000-0000-000000000001', 'action', 'Future', current_date + 10, '12:00', 'UTC', 7);
do $$ begin
  if exists (select 1 from public.claim_reminder()) then raise exception 'outside-window reminder claimed'; end if;
end $$;

-- A recurring schedule has independent delivery identities per occurrence.
insert into public.items(id, user_id, type, title, start_date, due_date)
values ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
  'goal', 'Goal', current_date, current_date + 3);
insert into public.items(id, user_id, parent_id, type, title, recurrence_interval, recurrence_unit, recurrence_timezone, reminder_days)
values ('30000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001', 'action', 'Recurring', 1, 'day', 'UTC', 7);
do $$
declare first_claim record; second_claim record; payload record; first_due timestamptz;
begin
  select * into first_claim from public.claim_reminder();
  select * into second_claim from public.claim_reminder();
  if first_claim.delivery_id is null or second_claim.delivery_id is null or
     first_claim.delivery_id = second_claim.delivery_id then raise exception 'occurrences were not claimed independently'; end if;
  update public.action_occurrences set completed = true where id = (
    select occurrence_id from public.reminder_deliveries where id = first_claim.delivery_id
  );
  select * into payload from public.prepare_reminder(first_claim.delivery_id, first_claim.token);
  if payload.delivery_id is not null then raise exception 'completed occurrence prepared'; end if;
  perform public.finish_reminder(first_claim.delivery_id, first_claim.token, true);
  select due_at into first_due from public.reminder_deliveries where id = first_claim.delivery_id;
  delete from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000001' and scheduled_at = first_due;
  insert into public.action_occurrences (user_id, item_id, scheduled_at)
    values ('00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', first_due);
  if not exists (select 1 from public.reminder_deliveries where id = first_claim.delivery_id and sent_at is not null)
    then raise exception 'schedule replacement lost delivery history'; end if;
  select * into payload from public.prepare_reminder(second_claim.delivery_id, second_claim.token);
  if payload.delivery_id is null then raise exception 'incomplete occurrence not prepared'; end if;
  update public.action_occurrences set skipped = true where id = (
    select occurrence_id from public.reminder_deliveries where id = second_claim.delivery_id
  );
  select * into payload from public.prepare_reminder(second_claim.delivery_id, second_claim.token);
  if payload.delivery_id is not null then raise exception 'skipped occurrence prepared'; end if;
  perform public.finish_reminder(second_claim.delivery_id, second_claim.token, false);
  update public.reminder_deliveries set first_attempt_at = now() - interval '23 hours',
    next_attempt_at = now() where id = second_claim.delivery_id;
  if exists (select 1 from public.claim_reminder() where delivery_id = second_claim.delivery_id)
    then raise exception 'skipped occurrence reclaimed'; end if;
  update public.action_occurrences set skipped = false where id = (
    select occurrence_id from public.reminder_deliveries where id = second_claim.delivery_id
  );
  -- The ambiguous attempt must not be sent again after the safe retry window.
  select * into payload from public.prepare_reminder(second_claim.delivery_id, second_claim.token);
  if payload.delivery_id is not null then raise exception 'expired attempt prepared'; end if;
  if exists (select 1 from public.claim_reminder() where delivery_id = second_claim.delivery_id)
    then raise exception 'expired attempt reclaimed'; end if;
  if (select count(*) from public.reminder_deliveries where item_id = '30000000-0000-0000-0000-000000000001' and due_at = first_due) <> 1
    then raise exception 'schedule replacement duplicated a reminder'; end if;
end $$;
do $$ begin
  begin
    update public.items set recurrence_unit = 'week_target' where id = '30000000-0000-0000-0000-000000000001';
    raise exception 'flexible reminder accepted';
  exception when check_violation then null; end;
end $$;

insert into public.items(id, user_id, type, title, start_date, due_date)
values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
  'goal', 'Future goal', current_date + 15, current_date + 30);
insert into public.items(id, user_id, parent_id, type, title, recurrence_interval, recurrence_unit, recurrence_timezone)
values ('30000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000002', 'action', 'Future target', 1, 'week_target', 'UTC');
set local role authenticated;
do $$ begin
  begin
    update public.action_occurrences set skipped = true where item_id = '30000000-0000-0000-0000-000000000002';
    raise exception 'future occurrence skipped';
  exception when raise_exception then
    if sqlerrm <> 'This occurrence cannot be resolved before its period starts' then raise; end if;
  end;
  begin
    update public.items set skipped = true where id = '30000000-0000-0000-0000-000000000002';
    raise exception 'recurring action skipped directly';
  exception when check_violation then null; end;
  begin
    update public.items set completed = true, skipped = true where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'completed and skipped action accepted';
  exception when check_violation then null; end;
end $$;
reset role;

insert into public.items(id, user_id, type, title, start_date, due_date)
values ('20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
  'goal', 'Schedule dates', '2026-01-01', '2026-01-08');
insert into public.items(id, user_id, parent_id, type, title, start_date, recurrence_interval, recurrence_unit, recurrence_timezone)
values ('30000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000003', 'action', 'Schedule', '2026-01-04', 1, 'day', 'UTC');
do $$ begin
  if (select count(*) from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003') <> 5
    then raise exception 'incorrect action start schedule'; end if;
  update public.action_occurrences set completed = true
    where item_id = '30000000-0000-0000-0000-000000000003' and scheduled_at = '2026-01-06 00:00+00';
  update public.items set start_date = '2026-01-05' where id = '30000000-0000-0000-0000-000000000003';
  if (select count(*) from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003') <> 4
    or not exists (select 1 from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003'
      and scheduled_at = '2026-01-06 00:00+00' and completed)
    then raise exception 'action start update did not preserve matching occurrences'; end if;
  begin
    update public.items set start_date = '2026-01-09' where id = '30000000-0000-0000-0000-000000000003';
    raise exception 'out-of-range action start accepted';
  exception when raise_exception then
    if sqlerrm <> 'Recurring action start date must be within the goal dates' then raise; end if;
  end;
  update public.items set start_date = '2026-01-06', due_date = '2026-01-07'
    where id = '20000000-0000-0000-0000-000000000003';
  if (select start_date from public.items where id = '30000000-0000-0000-0000-000000000003') <> '2026-01-06'
    or (select count(*) from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003') <> 2
    or not exists (select 1 from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003'
      and scheduled_at = '2026-01-06 00:00+00' and completed)
    then raise exception 'goal date update did not clamp and synchronize'; end if;
  update public.items set start_date = '2026-01-01', due_date = '2026-01-03'
    where id = '20000000-0000-0000-0000-000000000003';
  if (select start_date from public.items where id = '30000000-0000-0000-0000-000000000003') <> '2026-01-03'
    or (select count(*) from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000003') <> 1
    then raise exception 'goal end did not clamp action start'; end if;
end $$;

insert into public.items(id, user_id, type, title, start_date, due_date)
values ('20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001',
  'goal', 'Flexible schedule', '2026-01-05', '2026-01-11');
insert into public.items(id, user_id, parent_id, type, title, start_date, recurrence_interval, recurrence_unit, recurrence_timezone)
values ('30000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000004', 'action', 'Flexible', '2026-01-08', 7, 'week_target', 'UTC');
do $$ begin
  if (select count(*) from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000004') <> 4
    or exists (select 1 from public.action_occurrences where item_id = '30000000-0000-0000-0000-000000000004'
      and available_at <> '2026-01-08 00:00+00')
    then raise exception 'flexible schedule did not use action start'; end if;
end $$;
insert into public.items(id, user_id, type, title, start_date, due_date)
values ('30000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000001',
  'action', 'One-time start', '2026-01-02', '2027-01-02');
update public.items set start_date = '2026-02-01' where id = '30000000-0000-0000-0000-000000000005';
do $$ begin
  if (select start_date from public.items where id = '30000000-0000-0000-0000-000000000005') <> '2026-02-01'
    then raise exception 'one-time start date was not retained'; end if;
end $$;
rollback;
