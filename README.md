# Warehouse Management System

A small warehouse management application: a 5×5 pallet floor with a transfer point at A1, live loading and unloading, shuttle status, an auditor dashboard with seven days of occupancy history, and admin user management. The UI is React (JavaScript) with Vite and Tailwind CSS; the API is Django REST Framework.

## Links

| | |
|---|---|
| Repository | https://github.com/sauravpunjabi/AeonScan-IITB-assessment (UI in [`warehouse-management-ui/`](warehouse-management-ui), API in [`warehouse-management-api/`](warehouse-management-api)) |
| Hosted UI | https://warehouse-ui-v3w9.onrender.com |
| Login page | https://warehouse-ui-v3w9.onrender.com/login |
| Hosted API | https://warehouse-sq.onrender.com (health check: https://warehouse-sq.onrender.com/health/) |
| Design notes | [DESIGN.md](DESIGN.md) |
| AI usage | [AI_USAGE.md](AI_USAGE.md) |
| API setup and endpoints | [warehouse-management-api/README.md](warehouse-management-api/README.md) |

**Repository layout.** The brief asks for two repositories with each application at its root. This submission uses **one repository with the two applications in sibling folders**. Run every API command inside `warehouse-management-api/` and every UI command inside `warehouse-management-ui/`; each folder works exactly as a standalone repository would.

## Demo accounts

| Role | Username | Can do |
|---|---|---|
| Admin | `demo_admin` | Everything, including user management |
| Auditor | `demo_auditor` | Read-only: floor map, pallet details, shuttle, dashboard |
| Technician | `demo_technician` | Floor map, pallet details, shuttle, load and unload |

Hosted passwords are submitted privately in the form and are not stored in this repository. Locally, `seed_demo` sets the passwords from `EVAL_ADMIN_PASSWORD`, `EVAL_AUDITOR_PASSWORD` and `EVAL_TECHNICIAN_PASSWORD`.

## Supported runtimes

- **Python 3.11, 3.12 or 3.13** for the API. The API test suite was run on 3.11.15, 3.12.13 and 3.13.12.
- **Node.js 20.19+ or 22.12+** for the UI (Vite 8's requirement). Developed and tested on Node 22.17.0 with npm 10.9.
- **Chromium** through Playwright 1.65.1 for the end-to-end tests.

## Run locally

**API** (first terminal):

```bash
cd warehouse-management-api
python -m venv .venv
source .venv/bin/activate                 # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
export SQLITE_PATH="$PWD/warehouse.sqlite3"
export EVAL_ADMIN_PASSWORD='choose-one' EVAL_AUDITOR_PASSWORD='choose-another' EVAL_TECHNICIAN_PASSWORD='choose-a-third'
python manage.py migrate --noinput        # schema and the 25 floor locations
python manage.py seed_demo                # demo accounts, shuttle, sample stock and 7-day history
python manage.py runserver 127.0.0.1:8000 --noreload
```

`seed_demo` is safe to run again: it never duplicates accounts or resets stock. `evaluation.json` in the API folder runs it as the setup command and uses `/health/` as the readiness check. Every API setting is listed in the [API README](warehouse-management-api/README.md#environment-variables).

**UI** (second terminal):

```bash
cd warehouse-management-ui
npm install
VITE_API_BASE_URL=http://127.0.0.1:8000 npm start   # serves on HOST:PORT, default 127.0.0.1:5173
```

## UI environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `VITE_API_BASE_URL`, `REACT_APP_API_BASE_URL`, `API_BASE_URL` | App | The API's base URL. The first one set wins; the default is `http://127.0.0.1:8000`. |
| `HOST`, `PORT` | `npm start` | Address of the dev server (default `127.0.0.1:5173`). A busy port stops the server instead of moving to another one. |
| `UI_BASE_URL` or `BASE_URL` | Tests | Address of the running UI. |
| `API_BASE_URL` | Tests | Address of the running API, for setup, clean-up and permission checks. |
| `EVAL_ADMIN_PASSWORD`, `EVAL_AUDITOR_PASSWORD`, `EVAL_TECHNICIAN_PASSWORD` | Tests | Passwords of the demo accounts. Required. |
| `EVAL_*_USERNAME` | Tests | Optional; defaults to the demo usernames above. |
| `PLAYWRIGHT_JSON_OUTPUT_FILE` | Tests | Where the full JSON report is written (default `test-results/results.json`). |

`.env.example` in each folder lists the variables with placeholders only.

## Tests

**API** (unit and API tests, no server needed):

```bash
cd warehouse-management-api && python manage.py test
```

**End-to-end** (Playwright, Chromium). Start the API and the UI as above, then:

```bash
cd warehouse-management-ui
npx playwright install chromium
UI_BASE_URL=http://127.0.0.1:5173 API_BASE_URL=http://127.0.0.1:8000 \
EVAL_ADMIN_PASSWORD=… EVAL_AUDITOR_PASSWORD=… EVAL_TECHNICIAN_PASSWORD=… npm test
```

`npm test` runs `playwright test` with no prompts, writes a list to the terminal and the full JSON report to `PLAYWRIGHT_JSON_OUTPUT_FILE`, and does not start any server. The tests find free and occupied locations through the API, use unique pallet numbers and usernames, and unload what they load, so they can run repeatedly on the same database.

### Recorded results (1 December 2026, Windows 11)

| Suite | Result |
|---|---|
| API, `python manage.py test` | **40 passed** on Python 3.13.12, 3.12.13 and 3.11.15 |
| End-to-end, `npm test` run 1 (fresh seed) | **14 passed** in 32.4 s, exit code 0. JSON report: expected 14, unexpected 0, skipped 0, flaky 0 |
| End-to-end, `npm test` run 2 (same database, straight after) | **14 passed** in 31.8 s, exit code 0 |
| End-to-end with a missing `EVAL_TECHNICIAN_PASSWORD` | Exit code 1 with a message naming the missing variable |

No test is skipped and none was retried. The end-to-end tests cover: logging in with the form as each role and seeing only that role's sections; a wrong password; anonymous visitors being sent to the login page; the floor map, legend and A1; pallet details; a technician loading a pallet that a second session sees within 5 seconds, then unloading it with confirmation; a duplicate pallet number being rejected; auditors and technicians being refused in the UI **and** by the API (403); admin user management; the dashboard's 7-day history; and the shuttle status.

## How the 7-day history works

Each pallet record is one stay in the warehouse, from `loaded_at` to `unloaded_at`. For each of the six previous days the dashboard counts the stays that were in stock at the end of that day (midnight, Asia/Kolkata); today's value is the live count, so the last bar always matches the floor map. Free capacity is 24 minus occupied. The seed adds a reproducible week of sample stays ending on the day it ran. Details: [DESIGN.md](DESIGN.md#7-day-history).

## Known limitations

- **One repository instead of two.** The apps are in sibling folders rather than each at a repository root.
- **Free hosting.** The API (Render free web service) sleeps after 15 idle minutes, and the first request afterwards takes about a minute; the login page says so while it waits. The database (Neon free Postgres) is persistent.
- **Sessions.** Django REST Framework's built-in tokens: one token per user, so logging out ends that account's sessions in every tab and browser. Tokens don't expire and are stored unhashed; logout, deactivation, role changes and password resets delete them.
- **Login rate limit.** 20 attempts per minute, counted in the API process. On the hosted demo every visitor arrives through Render's proxy and shares one allowance until `TRUSTED_PROXY_COUNT` is verified (see the API README).
- **Sample history.** On the hosted database the sample movements leave the 7-day window a week after seeding; from then on the chart shows real activity only.
- **Shuttle.** Status and battery are read from the database and are not simulated; operations complete instantly.
- **Accessibility.** The 25 floor cells are 25 Tab stops (no arrow-key navigation), and chart tooltips appear on mouse hover only; the "Show the numbers" table carries the same values.
- Each end-to-end run leaves one deactivated test user behind; the API deliberately cannot delete users.

## Credits

Started from Vite's React template (`create-vite`) and Django's `startproject` layout. Built with Django, Django REST Framework, django-cors-headers, dj-database-url, psycopg, gunicorn, React, React Router, Tailwind CSS, Vite, oxlint, Playwright and the Barlow Semi Condensed font (Fontsource).
