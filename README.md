# Follow Your Dreams

A single-account web app for turning dreams into objectives, goals and actions.

## Run locally

Requires Node.js 22.13 or newer. No packages need to be installed. Set your
username and a long, unique password in `.env`. If the file doesn't exist,
copy `.env.example` to `.env` first.

```sh
npm start
```

Open http://localhost:3000 and sign in with those credentials. Data is stored in
`data/app.sqlite`; sessions are kept in memory and expire after 12 hours or a
server restart. Run tests with `npm test`.

The `.env` file is ignored by Git. Environment variables already set in your
shell take precedence over values in the file; you can also set credentials
entirely through the shell without an `.env` file.

Optional environment variables: `PORT` (default `3000`), `HOST` (default
`127.0.0.1`), `APP_ORIGIN` (default `http://localhost:PORT`), and
`DATABASE_PATH` (default `data/app.sqlite`). `APP_ORIGIN` must match the browser
URL exactly, including its scheme and port. The server checks the request host
and mutation origin against it.

The default setup is intended for local use. For remote use, provide HTTPS with
a properly configured reverse proxy, set `APP_ORIGIN` to the external HTTPS
origin, and preserve the original Host header. Treat environment credentials as
secrets. Login throttling and sessions are process-local; this is not a
multi-user or production-hardened authentication system.

## How it works

- Each dream contains objectives, each objective contains goals, and each goal
  contains actions. Delete an item to delete all its descendants.
- Only actions are checked off directly. Progress is the average of immediate
  children's progress; each action contributes 0% or 100%. Children are equally
  weighted at each level, not globally weighted by action count.
- A dream, objective or goal without children is **Draft**, even if it has
  unfinished prerequisites. Otherwise, an item with an unfinished prerequisite
  is **Blocked**. Actions without unfinished prerequisites are **Done** when
  checked off, otherwise **Active**.
- A parent without unfinished prerequisites is **Done** when all children are
  done; it is **Blocked** when every child is done or blocked and at least one
  is blocked; otherwise it is **Active**. Draft children can still be developed.
- Any item can depend on any other item, provided the resulting dependency and
  parent-child graph is acyclic. A prerequisite is satisfied only when its
  computed status is Done. A parent's prerequisite affects that parent's status,
  not its children's ability to be completed. Progress reflects children, so a
  blocked parent can show 100% while waiting for its own prerequisite.
- If a prerequisite becomes unfinished again, a checked action depending on it
  becomes Blocked and contributes 0% until the prerequisite is Done again.
  Deleting a prerequisite removes its dependency links. Details and prerequisite
  edits are saved separately.

Use the dashboard and breadcrumb navigation to drill down through the levels.
Items support a description, due date and priority. Due dates are informational;
reminders, collaboration and automated backups are not included. To back up the
database, stop the server and copy the SQLite file to a secure location. Restore
by replacing the database file while the server is stopped.

## API

All API responses are JSON. Sign in with `POST /api/login` and a JSON object
containing `username` and `password`; subsequent requests use the session cookie.
Mutations require an `Origin` header matching `APP_ORIGIN` and, when they have a
body, `Content-Type: application/json`. `POST /api/logout` ends the session.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/items` | List all items with computed `status`, `progress`, and dependency IDs |
| GET | `/api/items/:id` | Read an item |
| POST | `/api/items` | Create an item with `type`, `title`, and `parentId` (null for dreams) |
| PATCH | `/api/items/:id` | Update `title`, `description`, `dueDate`, `priority`, or an action's boolean `completed` |
| DELETE | `/api/items/:id` | Delete an item and descendants |
| PUT | `/api/items/:id/dependencies` | Replace prerequisites with `{ "ids": ["item-id"] }` |

Creation also accepts `description`, `dueDate` (`YYYY-MM-DD` or null), and
`priority` (`low`, `medium`, or `high`). Errors return a JSON `error` message
and an appropriate HTTP status.