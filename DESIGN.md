# Design notes

## Interpretation of the brief

- **The floor** is fixed: columns A–E, rows 1–5. A1 is the transfer point and every other cell is a storage location for one pallet. A1 never holds stock.
- **Loading** means building the pallet at A1 and having the shuttle move it straight to a free storage location. **Unloading** means the shuttle brings the pallet back through A1 and it leaves stock in the same step, so there is nothing to clear at A1. Both complete instantly.
- **Roles.** Admin can do everything. Technicians load and unload. Auditors are read-only and are the only non-admins who see the dashboard. Every role sees the floor map, pallet details and shuttle status. Admins create and edit **auditor and technician** accounts only; admin accounts come from the seed.
- **The shuttle** is shown as stored data (identifier, status, battery). The brief excludes simulating it.
- **History** is derived from real pallet records rather than stored as separate daily snapshots (see [7-day history](#7-day-history)).

## Architecture

```
Browser ── React SPA (Vite build, Render static site)
   │  HTTPS, JSON, header "Authorization: Token <key>"
   ▼
Django + Django REST Framework (gunicorn on a Render free web service)
   │
   ▼
Postgres (Neon) when hosted · SQLite at SQLITE_PATH locally and during evaluation
```

- **UI (`warehouse-management-ui/src`):**
  - `api.js` is the only module that talks to the API: base URL, token header, JSON, and error normalisation (`ApiError` with `status` and per-field messages).
  - `AuthProvider.jsx` holds the session.
  - `Layout.jsx` is the shell and role-based navigation.
  - The pages are the floor map, shuttle, dashboard, users and login. Dialogs use the native `<dialog>` element.
  - `usePolling.js` refreshes data every few seconds.
- **API (`warehouse-management-api`):**
  - One Django app, `warehouse`.
  - `permissions.py` holds the role table, `serializers.py` the input rules, and `views.py` the endpoints and the conflict handler.
  - `management/commands/seed_demo.py` is the seed command.
- **No component, state or charting library.** The app is small, and native elements cover dialogs and forms. The chart is plain HTML and CSS.

## Data model

| Table | Fields | Notes |
|---|---|---|
| `User` (Django's user plus `role`) | username, password hash, `role` ADMIN, AUDITOR or TECHNICIAN, `is_active` | Removing access means deactivating, so history keeps pointing at the user |
| `Location` | `code` (primary key, A1–E5), `kind` TRANSFER or STORAGE | 25 rows created by a migration |
| `Pallet` | pallet number, barcode, product name, quantity, `location`, `loaded_at`, `loaded_by`, `unloaded_at`, `unloaded_by` | **One row per stay.** `unloaded_at` is empty while the pallet is in stock |
| `Shuttle` | code, status, battery %, updated at | One row, created by the seed |
| DRF `Token` | key, user | One per user |

Database rules, enforced by the database itself and not only by the API:
- A pallet can never be stored at A1.
- Quantity must be above 0, and battery can't exceed 100.
- A pallet can't be unloaded before it was loaded.
- Three partial unique indexes that apply only while `unloaded_at` is empty: one in-stock pallet per location, a unique in-stock pallet number, and a unique in-stock barcode. Numbers and barcodes become reusable once a pallet leaves.

## Authentication and authorization

- **Login** returns a DRF token and the user's role. The UI keeps it in `sessionStorage`, so each browser tab has its own session, and a refresh keeps it while a new tab needs its own login.
- **Header tokens instead of cookies.** The UI and API are on different origins, so cookies would bring cross-site cookie restrictions and CSRF handling. Header tokens avoid both.
- **Ending sessions.**
  - Logout deletes the token on the server.
  - A role change, password reset or deactivation also deletes the user's tokens, so the next request gets 401 and they log in again with the new rights.
  - When the UI receives a 401, it ends the local session and returns to the login page with a notice.
- **Authorization is enforced by the API.**
  - Every endpoint requires a login unless it opts out; only `/health/` and login do.
  - Each endpoint lists its allowed roles (`permissions.py`), and DRF checks them before the endpoint runs: 401 without a login, 403 for the wrong role.
  - The UI mirrors the same table to hide navigation and buttons and to show a "No access" page, but that is presentation only. The end-to-end tests call the API directly to prove auditors and technicians are refused.
- **Protected accounts.** Admin accounts and the three evaluator accounts can't be changed through the API, so one reviewer can't lock the others out of the shared hosted demo.
- **Login rate limit.** 20 attempts per minute per client. By default the client is identified by the connection address and `X-Forwarded-For` is ignored, because a client can forge it. A proxy count can be set after verifying the host's proxy behaviour.

## Workflows

- **Floor map.**
  - The map refreshes every 3 seconds while the tab is visible, so changes from other sessions appear within the brief's 5 seconds. The tests measured about 1.4–1.9 s.
  - A refresh is skipped while the previous one is still running, as can happen on a sleeping free host, and only the newest response updates the screen.
  - If a refresh fails, the last map stays visible with a "Live updates paused" message.
  - Selecting a cell opens `/locations/<code>`, which can be linked to and works with Back.
- **Load.**
  - A dialog collects pallet number, barcode, product name, quantity and a destination chosen from the free storage locations.
  - On success the map refreshes at once and the new location is selected.
- **Unload.**
  - A confirmation dialog explains that the pallet leaves through A1. Cancel is focused so Enter can't unload by accident.
  - The request names the pallet's id, not just the location. If the location changed after the screen showed it, the API answers 409 instead of unloading the pallet that replaced it.
- **User administration.**
  - Add an auditor or technician, change role, reset password, deactivate with confirmation, or reactivate.

## Validation decisions

- All load fields are required and trimmed. Pallet number, barcode and product name have length limits (32, 64, 120).
- Quantity is a whole number from 1 to 1,000,000.
- Location codes aren't case-sensitive ("b2" means B2). Pallet numbers and barcodes are case-sensitive.
- The destination must exist, must be a storage location (A1 is refused with "A1 is the transfer point…") and must be free.
- Duplicates are checked only against pallets **in stock**, so a pallet that left can come back with the same number.
- Passwords set by an admin follow Django's validators with a minimum of 12 characters. The seed applies no strength rules to the evaluator's supplied passwords.

## Failure handling

| Situation | Response |
|---|---|
| Invalid input | 400, with messages per field. The UI shows each one under its field and moves focus to the first |
| Not logged in, or session revoked | 401. The UI ends the session and returns to login with "Your session has ended" |
| Wrong role, or a protected account | 403, with a clear message |
| Clash with current stock (location occupied, pallet number or barcode in stock) | 409, naming the field and the pallet involved |
| Two requests racing for the same data | SQLite takes the write lock when a transaction starts (waiting up to 20 s), so they queue and the later one gets the friendly 409. On Postgres a lost race hits a unique index; one handler turns that into a 409 instead of a 500 and logs it |
| The same pallet unloaded twice | One conditional update, so exactly one succeeds and the other gets 409 |
| API unreachable or asleep | The UI shows "Can't reach the warehouse server…". Login shows a "waking up the server" hint after 3 s, and a request to `/health/` on page load starts the host early without delaying login |
| Too many logins | 429 |

The live checks sent 8 simultaneous loads into one location and got one 201 and seven 409s. The same happened with 8 loads sharing one pallet number, and 8 simultaneous unloads of one pallet gave one 200 and seven 409s. There were no 500 errors.

## 7-day history

- **Definition.** For each of the six previous days, the value is the number of storage locations holding a pallet **at midnight (Asia/Kolkata) at the end of that day**. A stay counts if it was loaded before that midnight and not unloaded before it. **Today's** value is the live count, so the last bar always equals the floor map. Free capacity = 24 − occupied.
- **Why derived, not stored.** Free hosting has no scheduled jobs to write daily snapshots, and snapshots would drift from the real data. Counting from the pallet records keeps one source of truth, and every real load and unload changes the chart immediately.
- **Sample data.** The seed adds 17 synthetic stays at fixed times on the nine days before it runs: 11 still in stock and 6 unloaded. A fresh seed always shows 9, 10, 10, 11, 10, 11, 11 (oldest first), ending on the seed day. No timestamp is ever in the future.
- **How it relates to current state.** The sample stays *are* the current stock: the 11 pallets still in stock are the floor map's pallets. On a long-lived database, such as the hosted demo, the sample movements leave the 7-day window a week after seeding, and from then on the chart shows real activity only.
- **Chart design.** Occupied is a red fill rising from the baseline, and free capacity is the empty track above it. A red-green pair failed a colour-vision check for this chart, so free capacity isn't drawn in green. Each bar has its value written above it, a tooltip and a legend, and "Show the numbers" opens the same data as a table.

## Engineering trade-offs

- **Polling instead of WebSockets.** It meets the 5-second requirement with plain HTTP and works on free hosting. The cost is a request every 3 s per open map.
- **One token per user** (DRF's built-in tokens). It's simple and the server can revoke it, but logging out ends that user's sessions everywhere, and tokens don't expire.
- **`sessionStorage`** gives per-tab sessions, so a reviewer can watch a technician tab and an auditor tab side by side. A script injected into the page could still read it; React's escaping and the absence of raw HTML injection reduce that risk.
- **Seed on every hosted deploy.** It's idempotent and never touches stock; it only re-applies the evaluator accounts.
- **A login rate limit in process memory.** It's correct with one worker, which is how the host runs it. Several workers would need a shared cache.
- **Single repository**, at the owner's request, with the two apps in sibling folders.

## Deferred

WebSockets for instant updates; token expiry and multi-device sessions; an audit-log page for the pallet history; arrow-key navigation inside the grid; shuttle simulation and status editing; dark mode; pagination for large user or pallet lists; translations.
