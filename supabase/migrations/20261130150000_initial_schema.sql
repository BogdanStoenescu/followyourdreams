create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  type text not null check (type in ('dream', 'objective', 'goal', 'action')),
  parent_id uuid,
  title text not null,
  description text not null default '',
  due_date date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  completed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  constraint items_parent_owner_fk
    foreign key (parent_id, user_id) references public.items(id, user_id) on delete cascade
);

create index items_user_created_idx on public.items(user_id, created_at);
create index items_parent_idx on public.items(parent_id);

create table public.dependencies (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null,
  prerequisite_id uuid not null,
  primary key (item_id, prerequisite_id),
  constraint dependencies_not_self check (item_id <> prerequisite_id),
  constraint dependencies_item_owner_fk
    foreign key (item_id, user_id) references public.items(id, user_id) on delete cascade,
  constraint dependencies_prerequisite_owner_fk
    foreign key (prerequisite_id, user_id) references public.items(id, user_id) on delete cascade
);

create index dependencies_prerequisite_idx on public.dependencies(prerequisite_id);

alter table public.items enable row level security;
alter table public.dependencies enable row level security;

grant select, insert, update, delete on public.items to authenticated;
grant select, insert, delete on public.dependencies to authenticated;
revoke all on public.items, public.dependencies from anon;

create policy "Users manage their own items"
  on public.items for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users read their own dependencies"
  on public.dependencies for select to authenticated
  using (auth.uid() = user_id);

create policy "Users create their own dependencies"
  on public.dependencies for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users delete their own dependencies"
  on public.dependencies for delete to authenticated
  using (auth.uid() = user_id);

create or replace function public.prevent_dependency_cycles()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext(new.user_id::text)::bigint);
  if exists (
    with recursive graph_edges(from_id, to_id) as (
      select item_id, prerequisite_id
      from public.dependencies
      where user_id = new.user_id
      union all
      select parent_id, id
      from public.items
      where user_id = new.user_id and parent_id is not null
    ),
    reachable(id) as (
      select new.prerequisite_id
      union
      select edge.to_id
      from graph_edges edge
      join reachable previous on edge.from_id = previous.id
    )
    select 1 from reachable where id = new.item_id
  ) then
    raise exception 'Dependency would create a cycle';
  end if;
  return new;
end;
$$;

create trigger dependencies_prevent_cycles
  before insert on public.dependencies
  for each row execute function public.prevent_dependency_cycles();

create or replace function public.replace_item_dependencies(
  p_item_id uuid,
  p_prerequisite_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  unique_count integer;
begin
  if auth.uid() is null or not exists (
    select 1 from public.items where id = p_item_id and user_id = auth.uid()
  ) then
    raise exception 'Item not found';
  end if;
  if p_prerequisite_ids is null then
    raise exception 'Dependencies must be an array';
  end if;
  if array_position(p_prerequisite_ids, null) is not null then
    raise exception 'Dependencies cannot contain null IDs';
  end if;
  select count(distinct prerequisite_id) into unique_count
  from unnest(p_prerequisite_ids) as requested(prerequisite_id);
  if unique_count <> cardinality(p_prerequisite_ids) then
    raise exception 'Dependencies must contain unique IDs';
  end if;

  delete from public.dependencies where item_id = p_item_id and user_id = auth.uid();
  insert into public.dependencies (user_id, item_id, prerequisite_id)
  select auth.uid(), p_item_id, prerequisite_id
  from unnest(p_prerequisite_ids) as requested(prerequisite_id);
end;
$$;

revoke all on function public.replace_item_dependencies(uuid, uuid[]) from public;
grant execute on function public.replace_item_dependencies(uuid, uuid[]) to authenticated;
