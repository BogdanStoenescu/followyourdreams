alter table public.items
  drop constraint items_start_date_type,
  add constraint items_start_date_type check (start_date is null or type in ('dream', 'objective', 'goal')),
  add constraint items_objective_dates_order check (
    type <> 'objective' or start_date is null or due_date is null or start_date <= due_date
  );
