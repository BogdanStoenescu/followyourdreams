begin;

-- Keep the empty, read-only table until older deployed clients are replaced.
lock table public.dependencies in access exclusive mode;
delete from public.dependencies;
alter table public.dependencies add constraint dependencies_disabled check (false);
revoke insert, update, delete on public.dependencies from authenticated;
drop trigger dependencies_prevent_cycles on public.dependencies;
drop function public.prevent_dependency_cycles();
drop function public.replace_item_dependencies(uuid, uuid[]);

commit;
