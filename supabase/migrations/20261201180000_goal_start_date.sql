alter table public.items
  add column start_date date,
  add constraint items_start_date_goal check (start_date is null or type = 'goal'),
  add constraint items_goal_dates_order check (
    type <> 'goal' or start_date is null or due_date is null or start_date <= due_date
  );
