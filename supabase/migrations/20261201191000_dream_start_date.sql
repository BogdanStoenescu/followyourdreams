alter table public.items
  drop constraint items_start_date_goal,
  add constraint items_start_date_type check (start_date is null or type in ('dream', 'goal')),
  add constraint items_dream_dates_order check (
    type <> 'dream' or start_date is null or due_date is null or start_date <= due_date
  );
