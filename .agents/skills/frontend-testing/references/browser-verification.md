# Browser verification (Playwright) — authenticated module evidence

Complements, never replaces, Vitest. Use this when the work needs **visual or
behavioral evidence in a real browser**: UI/UX changes under
`docs/conventions/frontend-sop-design-rules.md`, a permission gate you must see
render, or a bug that only reproduces against the live stack.

Mechanics of Playwright itself (decision tree, `with_server.py`, reconnaissance
pattern) live in the **`webapp-testing`** skill — load it for those. This file
owns only what is specific to ERP Flamboyan: getting past login and onto a
module.

## Prerequisites

1. `python3 -m playwright install chromium` (one-off).
2. Postgres + Redis running; `apps/api/.env` points at the **dev** database.
   Never point this flow at `flamboyan_test` — `bun test`'s preload wipes it.
3. Seed at least once so an ACTIVE account exists:
   `cd apps/api && bunx prisma db seed`.
4. Export credentials for a seeded ACTIVE account — the helper ships none:
   ```bash
   export E2E_EMAIL='...'
   export E2E_PASSWORD='...'
   ```
   Never commit these, never paste them into a report or commit message.

## Why both servers, and why always port 3001

The refresh cookie is `SameSite=Strict`, set by the API on `:3000`. Vite's dev
proxy (`apps/web/vite.config.ts`) forwards `/api/*` to `:3000`, which makes the
cookie same-origin from the browser's point of view. Drive the app on
**`http://localhost:3001`**. Navigating `:3000` directly loses the session and
you land back on `/login` with no useful error.

So both processes must be up:

```bash
python3 .claude/skills/webapp-testing/scripts/with_server.py \
  --server "cd apps/api && bun run dev" --port 3000 \
  --server "cd apps/web && bun run dev" --port 3001 \
  -- python3 your_automation.py
```

If you already have both dev servers running in your own terminals, skip
`with_server.py` and run `python3 your_automation.py` directly.

## Logging in

`assets/browser-session.py` does the login and yields an authenticated page:

```python
from browser_session import login, shot

with login() as (browser, page):
    page.goto("http://localhost:3001/purchase")
    page.wait_for_load_state("networkidle")   # CRITICAL before any assertion
    print(page.url)
    shot(page, "purchase-list")
```

Run it from the assets directory, or add it to `sys.path`:

```bash
python3 .claude/skills/frontend-testing/assets/browser-session.py   # smoke: login + dashboard shot
```

What the helper encodes, and why you should not re-derive it:

- fills `input[name="email"]` / `input[name="password"]` — react-hook-form
  registers by `name`; the visible labels mix Indonesian and English, so
  `getByLabel` is the brittle choice here.
- waits for the URL to leave `/login`. `LoginForm` calls `router.invalidate()`
  before navigating, so a fixed timeout races the redirect.
- streams `console` and `pageerror` to stdout — a blank module page is almost
  always a client-side throw, not a routing problem.

## Reaching a module and its permission state

Routes are file-based under `apps/web/src/app/(application)/[module]/`, so the
URL mirrors the directory: `/purchase`, `/inventory/...`, `/suppliers`,
`/master/...`. The protected shell guard runs `resolveAuthToken`; individual
routes layer `requirePermission`, which **redirects to `/` when the account
lacks the key**. So:

- landing on `/` instead of the module means the account is missing that
  permission — not a broken route. Check the seeded position's permissions
  before assuming a bug.
- `requirePermission` is skipped on the server and skipped while `/me` is still
  resolving. Always `wait_for_load_state("networkidle")` before judging what
  rendered, or you will screenshot the pre-guard frame.
- to verify a gate *denies*, log in as a lower-privileged seeded account via
  `E2E_EMAIL`/`E2E_PASSWORD` rather than editing permissions in the dev DB.

## Recording the evidence

`shot(page, "<name>")` writes to `/tmp/erp-browser-evidence/` (override with
`E2E_SHOT_DIR`). In the verification report, cite the screenshot paths, the
routes visited, the account role used (role only — never the credentials), and
any console errors captured. Screenshots are evidence for the review; do not
commit them into the repo.

## Boundaries

- This flow runs against the **dev** database and can mutate real dev rows.
  Treat writes (create/approve/delete) as destructive: confirm scope with the
  user before automating them, and prefer read-only navigation for pure UI
  evidence.
- It is not a CI gate. `bun run test:logic` and `bun run test:ui` remain the
  mandatory suites; browser evidence is an addition to them.
- Do not convert these scripts into a parallel E2E suite in `src/test/` — they
  are throwaway automation for a specific verification, kept outside the Vitest
  trees.
