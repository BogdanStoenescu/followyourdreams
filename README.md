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
address before signing in.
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
  summarizes totals and completed items at each level. Select a dream to explore
  its hierarchy; add dreams directly from the dashboard. The app title and
  **Home** link return to this overview.
- The separate **Tree view** shows all dreams in an indented hierarchy, with
  branches initially collapsed. Select an item with children to expand or
  collapse its branch, or select **Open** to view and edit that item.
- Each dream contains objectives, each objective contains goals, and each goal
  contains actions. The current item is shown separately from its children;
  edit buttons and dialogs identify the item being changed. Deleting an item
  deletes its descendants.
- Only actions are checked off directly. Progress is the average of immediate
  children's progress. A one-time action contributes 0% or 100%; a recurring
  action contributes its completed occurrence percentage. Children are equally
  weighted at each level, not globally weighted by action count.
- A dream, objective or goal without children is **Draft**. An action is
  **Done** when checked off, or when all its recurring occurrences are checked
  off; otherwise it is **Active**.
- A parent is **Done** when all its children are done; otherwise it is
  **Active**. Draft children can still be developed.
- Dreams, objectives, and goals require a due date when created or edited.
  They also require a start date, defaulting to the current local
  date, which cannot be after their due date. Existing undated items remain
  available until edited. Choosing a past start date for a dream asks for
  confirmation.
- A recurring action repeats every chosen number of hours, days, weeks or
  months from midnight on its goal's start date through the goal's due date,
  using the timezone of the device on which the recurrence was created.
  Hourly intervals measure elapsed hours; other intervals preserve local
  midnight across daylight-saving changes. Monthly intervals use the start
  day, or the last day of shorter months. The action card shows up to three
  incomplete occurrences, including overdue ones, which can be completed
  directly. Use **Edit** to see all occurrences or undo a completion.
  Changing the goal dates or recurrence removes
  occurrences outside the new schedule, including completed occurrences.
  Unchanged occurrences retain their completion state.
- Alternatively, recurring actions can have a flexible number of occurrences
  per calendar week (Monday to Sunday) or month. Complete each occurrence on
  any day in that period, after the goal has started. Partial periods use the
  target multiplied by the fraction of days covered by the goal, rounded up.
  Future periods cannot be completed early. Periods use the recurrence's saved
  timezone and are synchronized when the goal dates or target change.
- One-time action due dates are optional and informational. Reminders,
  collaboration and automated backups are not included.
