begin;

create table public.memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  membership text not null default 'free' check (membership in ('free', 'paid', 'admin'))
);

alter table public.memberships enable row level security;
revoke all on public.memberships from public, anon, authenticated;
grant select on public.memberships to authenticated;

create policy "Users read their own membership"
  on public.memberships for select to authenticated
  using (auth.uid() = user_id);

create function public.create_membership_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.memberships (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function public.create_membership_for_new_user() from public;

create trigger users_create_membership
  after insert on auth.users
  for each row execute function public.create_membership_for_new_user();

insert into public.memberships (user_id, membership)
  select id, 'admin' from auth.users;

create function public.enforce_dream_limit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  account_membership text;
begin
  if new.type <> 'dream' then return new; end if;
  if tg_op = 'UPDATE' and old.type = 'dream' and old.user_id = new.user_id then return new; end if;
  if auth.uid() is not null and auth.uid() <> new.user_id then
    raise exception 'Invalid item owner' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    perform 1 from public.items
      where id = new.id and user_id = new.user_id and type = 'dream' for update;
    if found then return new; end if;
  end if;

  -- The write serializes membership changes and competing inserts, including at repeatable read.
  update public.memberships set membership = membership
    where user_id = new.user_id returning membership into account_membership;
  if not found then raise exception 'Membership record is missing'; end if;
  if account_membership = 'free' and (
    select count(*) from public.items where user_id = new.user_id and type = 'dream'
  ) >= 2 then
    raise exception 'Free accounts can have at most two dreams' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.enforce_dream_limit() from public;

create trigger items_enforce_dream_limit_insert
  before insert on public.items
  for each row execute function public.enforce_dream_limit();
create trigger items_enforce_dream_limit_update
  before update of type, user_id on public.items
  for each row execute function public.enforce_dream_limit();

commit;
