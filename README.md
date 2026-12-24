# Follow Your Dreams

A Next.js app for turning dreams into objectives, goals and actions. Supabase
provides email/password authentication and a PostgreSQL database protected by
row-level security. The app can be deployed to Vercel.

## Local setup

Requires Node.js 22.13 or newer.

1. Create a Supabase project.
2. In the Supabase SQL Editor, run the files in
   [`supabase/migrations/`](./supabase/migrations/) in filename order.
3. If `.env` does not exist, copy `.env.example` to `.env`. Otherwise, add the
   following settings to the existing file without replacing its contents:
   - `NEXT_PUBLIC_SUPABASE_URL` to the project URL.
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the project's publishable key.
4. In Supabase Auth URL configuration, allow `http://localhost:3000/auth/confirm`,
   `http://localhost:3000/auth/callback` and `http://localhost:3000/auth/reset-password`.
5. Install dependencies and start the app:

   ```sh
   npm install
   npm run dev
   ```

Open http://localhost:3000 and create an account. If email confirmation is
enabled in Supabase Auth, registration opens a check-email page; confirm the
address before signing in. For privacy, signup does not confirm whether an
email address is already registered; the page also offers sign-in and password
reset options.
New passwords must be at least 8 characters and contain a letter, a number,
and a special character. The password must be repeated when registering;
existing users can continue signing in with their current passwords.
Set the Supabase **Confirm signup** email template link to
`{{ .RedirectTo }}?token_hash={{ .TokenHash }}`. The app asks the user to
confirm on its own domain before redeeming the one-time link, preventing
email link scanners from consuming it.

Supabase email registration and login work independently of the app's tables.
Until the migration is applied, a signed-in user sees a database setup notice
instead of the workspace.

Run the unit tests with `npm test` and create a production build with
`npm run build`.

Use the theme button at the top of any page to switch between light and dark
appearance. The choice is saved in the current browser.

## Support and legal pages

The public pages are `/support`, `/privacy-policy`, and `/terms-of-service`.
The support form sends messages to `support@dreamsdojo.com` using Resend.
Set the server-only `RESEND_API_KEY` and `REMINDER_FROM_EMAIL` to a Resend API
key and a sender on a verified domain, as for email reminders below. Without
them the form reports an error and visitors can email support directly.
Configure platform-level rate limiting for `/api/support` before deployment
to limit automated submissions and email costs. Review the policy and terms
against the actual deployment and applicable legal requirements before use.

Signed-in users can view their email address, verification status and date
joined under **Account → Account info**. They can also change their password
there by entering the current password and confirming the new one; the same
password requirements as registration apply.

Users who cannot sign in can request a password reset from the sign-in page.
The default Supabase recovery email links through Supabase before returning to
the app. Email security scanners can consume these single-use links; request a
new one if needed. The default SMTP service only sends to project-team email
addresses. Configure custom SMTP before offering recovery to other users.

## Account deletion

Set `SUPABASE_SERVICE_ROLE_KEY` to a Supabase secret key in the server
environment to enable account deletion. Keep this key private and never use a
`NEXT_PUBLIC_` prefix. A signed-in user can select **Account → More → Delete
account**, then enter their password and confirm the permanent deletion of
their workspace data.

## Memberships

Memberships are managed manually in the Supabase SQL Editor. Existing accounts
are set to `admin` when the membership migration is applied; new accounts start
as `free`. Free accounts can have at most two dreams. `paid` and `admin`
accounts can have any number of dreams; `admin` does not grant access to other
users' data or an in-app administration interface. Changing an account to
`free` keeps its existing dreams but prevents creating more until it has fewer
than two.

To change an account's membership, find its user ID under **Supabase Dashboard
→ Authentication → Users**, then replace the placeholder in this SQL:

```sql
update public.memberships
set membership = 'paid'
where user_id = '<USER_ID>';
```

Use `free`, `paid`, or `admin` as the membership value. Only a privileged
database administrator can change memberships; users can read their own
membership but cannot change it. This does not collect payments.

## Email reminders

Paid and admin accounts can set a reminder for one or seven days before an
action's due time (24 or 168 elapsed hours). One-time actions need a date, minute-precision time and
timezone; interval recurrences use each occurrence's scheduled time and
recurrence timezone. Flexible weekly/monthly targets cannot have reminders.
Downgrading pauses existing reminders without deleting them; upgrading resumes
eligible reminders. Free accounts can remove a paused reminder, but cannot
set or change one. Only verified account email addresses receive reminders.

The migration must be applied manually before enabling this feature. Verify
your sending domain in Resend, including the DNS records Resend provides, and
wait until its dashboard reports it verified. Set these **server-only** app
environment variables (never `NEXT_PUBLIC_`):

- `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` for the same project.
- `RESEND_API_KEY` and `REMINDER_FROM_EMAIL` (a sender on the verified domain).
- `REMINDER_SCHEDULER_SECRET`: a randomly generated secret of at least 32
  bytes, distinct from other keys.

Redeploy after setting these values. The private endpoint is
`POST /api/reminders/run`, authenticated by `Authorization: Bearer <secret>`.
Do not invoke it from browser code or expose its token. Only this endpoint
uses the Resend API: Supabase Auth remains responsible for signup, recovery and
other authentication emails. To send those through Resend as well, configure
**Supabase Dashboard → Authentication → SMTP Settings** with Resend's SMTP
host `smtp.resend.com`, port `465` (or `587`), username `resend`, a Resend API
key as password, and a sender on the verified domain. Follow the current Resend
and Supabase dashboard instructions and test Auth emails separately.

### Schedule and monitoring

Enable the Supabase `pg_cron` and `pg_net` extensions. In Supabase Vault,
create secrets named `reminder_endpoint_url` (the full HTTPS URL ending in
`/api/reminders/run`) and `reminder_scheduler_secret` (the exact same secret
as the app). Use the Vault dashboard or another secure provisioning method;
do not put secret values in migration files, source control or shared SQL
history. Then run this **once** in the SQL Editor:

```sql
select cron.schedule('reminder-delivery', '* * * * *', $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_endpoint_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reminder_scheduler_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 55000
  );
$job$);
```

Use unique Vault secret names. To change the schedule, first run
`select cron.unschedule('reminder-delivery');` and schedule it again. Rotate
the app and Vault secrets together. Restrict Vault, Cron and pg_net access to
administrators; the request contains a bearer secret. Monitor Cron job runs
and pg_net HTTP responses (`net._http_response`) for failures, and alert on
non-2xx responses. A 503 is a delivery/configuration failure, not success.

Each invocation processes at most two emails, so provision and monitor for
your load. Reminders are attempted from their lead time until shortly before
the due time; a late scheduler, unverified address or prolonged outage can
mean no email. The database rechecks completion, due time, membership and
recipient immediately before sending, but changes racing an in-flight network
request cannot be recalled. Provider acceptance is not proof of inbox delivery.
Retries use a stable Resend idempotency key and frozen recipient, title and
due time; changing the sender during a pending retry can make Resend reject
the changed payload. Ambiguous attempts are never retried after 23 hours, within Resend's 24-hour
idempotency window. They may require operator investigation and can be missed.
Do not manually replay an ambiguous send after that window. Application and
database clocks should be synchronized. Delivery records and their frozen
recipient/title remain in the database until their item or account is deleted;
restrict service-role access and database backups accordingly.

## Import existing SQLite data

The original SQLite database is not changed or deleted. To import its items
into the account that will own them:

1. Create/sign into that account in the app and copy its user ID from
   **Supabase Dashboard → Authentication → Users**.
2. Temporarily add these values to your local `.env`:
   - `SUPABASE_SERVICE_ROLE_KEY`: the project's secret service-role key.
   - `SUPABASE_IMPORT_USER_ID`: the account's user ID.
   - Optionally `DATABASE_PATH` if the SQLite file is not `data/app.sqlite`.
3. Run `npm run import:sqlite`.

The import preserves item IDs and dates and can be rerun. Prerequisite links
in the original database are not imported. Keep
the service-role key private and never add it to a `NEXT_PUBLIC_` variable.
Remove it from `.env` after the import unless it is needed for account deletion.

## Deploy to Vercel

Import this repository in Vercel and set
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in the
project's environment variables. Add `SUPABASE_SERVICE_ROLE_KEY` as a
server-only environment variable to enable account deletion. Deploy; Vercel detects and builds the Next.js
app without a custom `vercel.json`. Set the Supabase Auth Site URL to the
production site and add its `/auth/confirm`, `/auth/callback` and
`/auth/reset-password` URLs to the allowed redirect URLs. Keep `/auth/callback`
for previously sent links.

The Supabase migration must be applied before the app can read or write data.
The existing local `.env` is not overwritten by this migration; it may still
contain the old, now-unused `APP_USERNAME` and `APP_PASSWORD` settings.

## Behavior

- The signed-out page includes a playable **Crafting your dream into reality**
  video alongside the sign-in and sign-up form.
- The signed-in dashboard includes a playable **What is a dream?** video and
  summarizes totals and completed items at each level. Select a summary tile to
  list all items at that level, then open an item to view its details. Select a
  dream to explore its hierarchy; add dreams directly from the dashboard. The
  app title and **Home** link return to this overview.
- The separate **Tree view** shows all dreams in an indented hierarchy, with
  branches initially collapsed. Select an item with children to expand or
  collapse its branch, or select **Open** to view and edit that item.
- The **Goal progress** page lists every goal with its calculated completion
  percentage and existing status. Its action-status breakdown counts each
  one-time action and each recurring occurrence, including future occurrences,
  as active, done or not done. **Not done** does not change a goal's derived status.
- The **Actions** dashboard shows one-time actions from their start date, as
  well as actions and recurring occurrences due by the selected date. One-time
  actions without a start date appear on their due date; overdue actions remain
  visible. Change statuses directly, including reopening completed or skipped
  actions using the status filters. Recurring dates use each action's saved
  timezone; flexible targets belong to their entire period, not an individual
  day. Actions without a due date remain accessible through the hierarchy.
- Each dream contains objectives, each objective contains goals, and each goal
  contains actions. Select a child card to open its page, or use **Back to**
  and the hierarchy breadcrumbs to return to a parent. The current item is shown separately from its children;
  edit buttons and dialogs identify the item being changed. Deleting an item
  deletes its descendants.
- Only actions are marked directly. One-time actions and individual recurring
  occurrences can be marked **Not done** when skipped, and reopened later. A
  skipped action or occurrence contributes 0% and receives no reminder.
  A goal's progress is the percentage of its one-time actions and recurring
  occurrences that are done, counting each equally and including future
  occurrences. A recurring action without occurrences contributes no count; a
  goal with no counted actions or occurrences is 0%. A recurring action's own
  progress is the percentage of its occurrences that are done. Objective and
  dream progress remain the average of their immediate children's progress.
- A dream, objective or goal without children is **Draft**. An action is
  **Done** when completed, or when all its recurring occurrences are completed.
  A recurring action is **Not done** when all occurrences are resolved and at
  least one was skipped; otherwise it is **Active**.
- A parent is **Done** when all its children are done; otherwise it is
  **Active**. Draft children can still be developed.
- Dreams require a due date. When creating an objective, goal, or one-time
  action, leaving the due date blank copies its parent's due date; enter one
  explicitly if the parent has none. The copy does not change when the parent
  changes. Dreams, objectives, and goals require a start date, defaulting to
  the current local date, which cannot be after their due date. Existing
  undated items remain available until edited. Choosing a past start date for
  a dream asks for confirmation. One-time actions can also have a start date.
  Use the due-date shortcut to set the date one year after the start; February
  29 becomes February 28 in the following year.
- A recurring action repeats every chosen number of hours, days, weeks or
  months from midnight on its own start date through the goal's due date,
  using the timezone of the device on which the recurrence was created.
  Its start defaults to today and must be within the goal's dates. When goal
  dates change, out-of-range action starts move to the nearest goal boundary.
  Hourly intervals measure elapsed hours; other intervals preserve local
  midnight across daylight-saving changes. Monthly intervals use the start
  day, or the last day of shorter months. The action card shows up to three
  incomplete occurrences, including overdue ones, which can be completed
  directly. Use **Edit** to see all occurrences or undo a completion.
  Changing the goal dates, action start date or recurrence removes
  occurrences outside the new schedule, including completed or skipped occurrences.
  Unchanged occurrences retain their completion state.
- Alternatively, recurring actions can have a flexible number of occurrences
  per calendar week (Monday to Sunday) or month. Complete each occurrence on
  any day in that period, after the action has started. Partial periods use the
  target multiplied by the fraction of days covered by the action, rounded up.
  Future periods cannot be completed early. Periods use the recurrence's saved
  timezone and are synchronized when the goal dates or target change.
- One-time action due dates may be cleared after creation. Collaboration and
  automated backups are not included.
