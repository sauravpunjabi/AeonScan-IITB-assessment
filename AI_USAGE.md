# AI usage

## Tools

- **Claude Code** in the Claude desktop app, running **Claude Opus 5.5**.
- **Skills used inside Claude Code:** *frontend-design* (visual direction and copy), *ui-ux-pro-max* (accessibility, form and navigation checklists), *dataviz* (the chart and its colour validator), *Ponytail* (keeping the code minimal) and *code-review* (correctness reviews of the API phases).
- No other AI tools were used.

## Who did what

Claude Code wrote the code, the tests and the documentation, and ran the verification. I set the requirements and the process, made the project-level decisions, and decided what was accepted.

- **Phase gates.** The work ran in eight phases. I approved or corrected each phase's scope and file list before any code was written, reviewed its report before committing, and made every commit and push myself.
- **Requirements I set for the implementation:**
  - A1 enforced by the API and the database, not only in the UI.
  - Conflicts and constraint violations, including SQLite concurrency, returned as clear 409 responses.
  - In-stock pallet details on the auditor dashboard.
  - Test credentials only from environment variables, and a secret scan before every commit.
- **Decisions:** JavaScript instead of TypeScript; one repository with the two applications in sibling folders; fixed evaluator usernames, with the seed validating its whole configuration before writing anything.
- **Reviews I requested:** an independent final review of the P1 data layer (A1 rule, migrations, user model, SQLite locking, history, secret key), and a security review of the login rate limiter against forged `X-Forwarded-For` headers.
- **Deployment.** I created the Neon database and the two Render services and configured them, following deployment steps Claude wrote. The hosted passwords are kept outside the repository.

## How outputs were checked

Each phase report had to show real command output, not a summary.

- **Automated tests:** 40 Django tests on Python 3.11, 3.12 and 3.13; 14 Playwright tests, run twice in a row against freshly started servers.
- **Browser checks in real Chromium:** login, navigation, keyboard use and the 375 px layout (P4, 37 checks); loading, unloading, cross-session timing and refresh failures (P5, 44); dashboard numbers, chart and user administration (P6, 33). Earlier phases' checks were re-run after later ones.
- **Live API checks:**
  - 8 simultaneous loads into one location gave one 201 and seven 409s.
  - 8 simultaneous unloads of one pallet gave one 200 and seven 409s.
  - Forged `X-Forwarded-For` headers were tested against the login limit.
  - The evaluator's setup was replayed on a fresh SQLite file.
- **Hosted checks:** HTTPS, the health check, refusal of anonymous requests and wrong passwords, cross-origin access from the UI's address only, and the API address built into the UI.
- **Every phase:** a secret scan of the changed files, a check that no password appears in output or test reports, and screenshots of key screens at 1280 px and 375 px.

## Problems found and fixed

From my review requests and corrections:

1. **Login rate limit bypass.** The rate-limiter review I asked for included a live test: with the first fix, 21 logins with forged `X-Forwarded-For` headers all got through. The limit now ignores the header by default; a trusted proxy count can be set once the host's proxy behaviour is verified.
2. **Evaluator accounts.** The seed now uses the fixed usernames `demo_admin`, `demo_auditor` and `demo_technician` and checks its configuration before writing. Conflicting settings stop it with exit code 1 and an unchanged database.

From the tests, reviews and checks each phase had to pass:

3. **Migration re-apply crash.** Rolling back and re-applying the 25-location migration crashed because its reverse step did nothing. It now has a real reverse, with a test.
4. **React Router 8** requires Node 22.22 or newer, which would have narrowed Vite's supported range, so React Router 7 is used.
5. **Focus after login** was lost; it now moves to the page.
6. **Dialog focus** didn't return to the button that opened the dialog; dialogs now close in a layout effect.
7. **Floor map height.** At 1280 × 900 the bottom row and the legend were below the fold, so the grid width is now capped.
8. **Chart colours.** The red and green failed the colour-vision check (ΔE 5.2). Free capacity is now an empty track, with values, a legend and a data table.

Several verification failures were in the test scripts themselves, for example reading the page before React re-rendered. Those were fixed in the scripts, not by changing the app.

## Remaining uncertainty

- **Render's proxy handling of `X-Forwarded-For`** isn't documented, so the hosted API runs with the safe default, where all visitors share one login allowance.
- **Postgres-specific behaviour** (race handling through unique indexes) is covered by design and a simulated test; the live concurrency runs were on SQLite.
- **Browser and assistive-technology coverage.** Only Chromium was tested. Accessibility was checked through roles, labels, focus and keyboard tests, not with a real screen reader.
- **Python 3.14** was not tested.
- **The single-repository layout** differs from the brief's two-repository convention.
