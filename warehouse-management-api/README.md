# Warehouse Management API

Django REST Framework backend for the warehouse management take-home. It stores a 5×5 warehouse floor (A1 is the transfer point), pallet stock and its history, one shuttle, and three user roles. The React UI is in the sibling folder [`warehouse-management-ui/`](../warehouse-management-ui); the project-level documentation is at the repository root: [README](../README.md), [DESIGN](../DESIGN.md) and [AI_USAGE](../AI_USAGE.md). Run every command below from this folder.

## Requirements

- Python 3.11, 3.12 or 3.13. Developed on 3.13.12; the full test suite also passes on 3.11 and 3.12.
- No database server for local use (SQLite). The hosted demo uses Postgres.

## Setup

```bash
python -m venv .venv
source .venv/bin/activate              # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python manage.py migrate --noinput     # creates the schema and the 25 floor locations
```

## Environment variables

`.env.example` lists every variable with placeholders. Django doesn't read `.env` files, so export the variables in your shell, for example by loading a filled-in copy of `.env.example` (in bash, single-quote any value that contains `$`):

```bash
set -a; . ./.env; set +a
```

```powershell
Get-Content .env | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { $name, $value = $_ -split '=', 2; Set-Item "env:$name" $value }
```

| Variable | Default | Purpose |
|---|---|---|
| `SQLITE_PATH` | `db.sqlite3` next to `manage.py` | SQLite database file. Takes priority over `DATABASE_URL`. |
| `DATABASE_URL` | unset | Postgres URL for the hosted demo. Used only when `SQLITE_PATH` is unset. |
| `DJANGO_SECRET_KEY` | random per process | Set a fixed value when hosted. Locally nothing depends on it: tokens are stored in the database and nothing is signed. |
| `DJANGO_DEBUG` | `false` | `true` shows Django's debug pages. |
| `DJANGO_ALLOWED_HOSTS` | `127.0.0.1,localhost` | Comma-separated host names the API answers to. |
| `CORS_ALLOWED_ORIGINS` | none | Comma-separated UI origins allowed to call the API (a trailing `/` is ignored). `http://localhost` and `http://127.0.0.1` on any port are always allowed. |
| `TRUSTED_PROXY_COUNT` | `0` | Proxies trusted to append to `X-Forwarded-For`. See [Login rate limit and proxies](#login-rate-limit-and-proxies). |
| `EVAL_ADMIN_PASSWORD`, `EVAL_AUDITOR_PASSWORD`, `EVAL_TECHNICIAN_PASSWORD` | none | Passwords that `seed_demo` sets on the fixed accounts `demo_admin`, `demo_auditor` and `demo_technician`. |
| `EVAL_ADMIN_USERNAME`, `EVAL_AUDITOR_USERNAME`, `EVAL_TECHNICIAN_USERNAME` | none | Optional. If set, each must equal its fixed username, otherwise `seed_demo` stops without changing anything. |

## Seed demo data

```bash
python manage.py seed_demo
```

- **Accounts.** The evaluator accounts have fixed usernames: `demo_admin`, `demo_auditor` and `demo_technician`. The command reads all six `EVAL_*` variables and checks them before changing anything. If an `EVAL_<ROLE>_USERNAME` is set to anything other than its fixed name, or two of them share a value, it stops with an error (exit code 1) and the database is left untouched.
- Each `EVAL_<ROLE>_PASSWORD` becomes that account's password. The account is created if missing, given its role and re-activated. A missing password skips that account with a warning. There are no default passwords, and passwords are never printed. Re-running with the same passwords changes nothing; existing logins end only if a password changed.
- **Shuttle.** `SH-01` (Idle, 87 %) is created if missing. Existing values are kept.
- **Sample stock and history** are added only when the warehouse has no pallet records, i.e. on a fresh database: 17 synthetic pallet stays at fixed times over the previous 9 days, 11 of them still in stock.
- **Re-running** never changes stock, history, the shuttle or other users. The whole run is one transaction.

`evaluation.json` runs `seed_demo` as the evaluator's setup command and uses `/health/` as the readiness check.

### How the 7-day history is calculated

Each pallet record is one stay in the warehouse: from `loaded_at` to `unloaded_at` (empty while in stock). For each of the six previous days, the dashboard counts the stays that were in stock at the end of that day (midnight, Asia/Kolkata): loaded before midnight and not unloaded before it. Today's value is the live count, so the last bar always matches the map. Free = 24 − occupied. There is no snapshot table: the history comes from the same records as the map, so real loads and unloads show up in it immediately.

The sample stays are all timed on earlier days, so a fresh seed always produces occupied counts 9, 10, 10, 11, 10, 11, 11 (oldest first), ending on the day the seed ran. On a long-lived database such as the hosted demo, the sample movements leave the 7-day window a week after seeding; from then on the chart shows real activity only.

## Run

```bash
python manage.py runserver 127.0.0.1:8000 --noreload
curl http://127.0.0.1:8000/health/     # {"status": "ok"}
```

`/health/` needs no login. It returns 200 once the database is reachable and migrated, and 503 otherwise.

## Tests

```bash
python manage.py test
```

40 tests cover the database constraints, every endpoint for every role, load validation and conflicts, unloading, the 7-day history, user administration, CORS, the login rate limit and `seed_demo`.

## API

Every endpoint except `/health/` and login requires the header `Authorization: Token <token>`. Requests and responses are JSON.

| Method and path | Roles | Purpose |
|---|---|---|
| `POST /api/auth/login/` | anyone (rate-limited) | `{username, password}` → `{token, user: {id, username, role}}` |
| `POST /api/auth/logout/` | any logged-in user | Deletes the token (204) |
| `GET /api/locations/` | all | The 25 locations: `{code, kind, pallet}`; `pallet` is `null` when free |
| `POST /api/pallets/` | admin, technician | Load: `{pallet_number, barcode, product_name, quantity, location}` → 201 |
| `POST /api/pallets/{id}/unload/` | admin, technician | Unload that pallet → 200 |
| `GET /api/shuttles/` | all | `[{code, status, battery_percent, updated_at}]` |
| `GET /api/dashboard/` | admin, auditor | `{storage_locations, occupied, free, occupancy_percent, history: [{date, occupied, free}]}` |
| `GET /api/users/` | admin | `[{id, username, role, is_active, protected}]` |
| `POST /api/users/` | admin | Create `{username, password, role}` with role `AUDITOR` or `TECHNICIAN` |
| `PATCH /api/users/{id}/` | admin | Change any of `{role, is_active, password}` |

A pallet is `{id, pallet_number, barcode, product_name, quantity, location, loaded_at, loaded_by, unloaded_at, unloaded_by}`.

| Status | Meaning |
|---|---|
| 400 | Invalid input. The body maps field names to messages. |
| 401 | Missing, unknown or revoked token. |
| 403 | The user's role doesn't allow this, or the account is protected. |
| 404 | Unknown pallet or user. |
| 409 | Conflicts with current stock, or another request changed the same data first. |
| 429 | Too many login attempts. |

### Roles

- **All roles:** warehouse map, pallet details, shuttle status.
- **Technician and admin:** load and unload.
- **Auditor and admin:** dashboard.
- **Admin:** user administration — create auditors and technicians, change roles, reset passwords, deactivate accounts. Admin accounts and the seeded evaluator accounts can't be changed through the API.

The server checks the role on every request (`warehouse/permissions.py`) before the endpoint runs. Any change to an account ends that account's sessions, so the next login gets the new rights.

### Load and unload rules

- A1 is the transfer point and never a destination; the database itself also refuses pallets at A1.
- A storage location holds one pallet. Pallet numbers and barcodes must be unique among pallets in stock (case-sensitive) and can be reused after unloading. Location codes are not case-sensitive.
- Quantity is a whole number from 1 to 1,000,000.
- Unload targets a pallet id, so an out-of-date screen can't unload a different pallet. The pallet leaves stock in one step through A1; there is nothing to clear.
- **Concurrency.** Clashes return 409. On SQLite each transaction takes the write lock when it starts (waiting up to 20 s), so concurrent loads queue and the later one gets a 409 naming the field. On Postgres a load that loses a race is rejected by the database's in-stock unique indexes and gets a general 409. Two unloads of the same pallet: one succeeds, the other gets 409.

## Deployment (Render and Neon, free tiers)

The hosted demo uses Postgres because Render's free disk is wiped on every restart.

1. **Neon:** create a free project (region Singapore) and copy its direct (not pooled) connection string, including its `sslmode=require` parameter.
2. **Render:** create a Web Service from this repository on the free instance type (region Singapore, Python runtime). Render reads the Python version from `.python-version`.
   - Build command: `pip install -r requirements.txt && python manage.py migrate --noinput && python manage.py seed_demo`
   - Start command: `gunicorn config.wsgi --bind 0.0.0.0:$PORT --workers 1 --threads 4`
   - Environment: `DATABASE_URL`, `DJANGO_SECRET_KEY` (Render can generate one), `DJANGO_ALLOWED_HOSTS=<service>.onrender.com`, `CORS_ALLOWED_ORIGINS=https://<ui-host>`, and the three `EVAL_*_PASSWORD` values (stored outside git; the `EVAL_*_USERNAME` variables can be left out or set to the fixed names). Leave `TRUSTED_PROXY_COUNT` unset until verified as described below.
3. Every deploy runs the migrations and `seed_demo`: stock is kept and only the evaluator accounts are re-applied.
4. Free instances sleep after 15 idle minutes, and the first request afterwards takes about a minute.

One worker process keeps the login rate limit counted in one place, since the count lives in process memory.

### Login rate limit and proxies

Login allows 20 attempts per minute per client. `TRUSTED_PROXY_COUNT` decides what counts as one client:

- **`0` (default):** the address of the incoming connection. `X-Forwarded-For` is ignored because any client can forge it. This is correct locally and under evaluation. Behind Render's proxy every visitor arrives from the proxy's address, so all hosted users share one allowance: forged headers can't get around it, but a flood of bad logins can delay everyone's login by up to a minute.
- **`N`:** the N-th address from the end of `X-Forwarded-For`, the one added by the outermost of N proxies that each append to the header. A value that is too high hands that choice back to the client and reopens the bypass.

Render's documentation doesn't state how its proxy handles `X-Forwarded-For`, and community reports say it appends to the header rather than replacing it. The hosted demo therefore runs with the default. To give each visitor their own allowance, verify on the deployed service first:

1. Set `TRUSTED_PROXY_COUNT=1` and redeploy.
2. Send 21 wrong-password logins, each with a different forged header, e.g. `curl -X POST https://<api-host>/api/auth/login/ -H "Content-Type: application/json" -H "X-Forwarded-For: 10.0.0.$i" -d '{"username":"nobody","password":"wrong"}'`.
3. If the 21st attempt returns 429, forged values are not used and the setting can stay. If none returns 429, remove the variable.

## Local and hosted differences

| | Local and evaluation | Hosted |
|---|---|---|
| Database | SQLite at `SQLITE_PATH` | Postgres (Neon) via `DATABASE_URL` |
| Concurrent writes | Queued by the SQLite write lock; clashes reported per field | Run in parallel; a lost race gets a general 409 |
| Secret key | Random per process | Fixed |
| Availability | Always on | Sleeps after 15 idle minutes |
| HTTPS | Plain HTTP on 127.0.0.1 | HTTPS terminated by Render |

## Known limitations

- One token per user (Django REST Framework's built-in tokens): logging out ends that account's sessions everywhere, so people sharing a demo account log each other out.
- Tokens don't expire and are stored unhashed in the database. Logout, deactivation and password changes delete them.
- The login rate limit lives in process memory: it is counted per worker process and resets on restart.
- URLs outside the API return Django's plain HTML 404 page.
- The sample history leaves the 7-day window a week after seeding.

## Project layout

```
config/       settings, URL routes, WSGI entry point
warehouse/    models, migrations, permissions, serializers, views,
              management/commands/seed_demo.py, tests
```

`manage.py` and `config/wsgi.py` follow Django's `startproject` template.
