begin;

alter table public.memberships
  add column stripe_customer_id text unique,
  add column stripe_subscription_id text,
  add column subscription_status text,
  add column current_period_end timestamptz;

-- Only the service role (Stripe webhook) writes these columns; users keep read-only access.

commit;
