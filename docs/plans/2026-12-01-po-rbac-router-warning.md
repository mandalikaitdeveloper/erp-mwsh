# Plan: PO RBAC test router warning

Date: 2026-12-01 · Branch: `bugfix/po-rbac-router-warning` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: [purchase](../modules/purchase/README.md)

## Brief

- Goal: `src/test/purchase/po/rbac.test.tsx` prints `Warning: useRouter must be used inside a <RouterProvider> component!` to stderr.
- Expected result: the test file runs with no router warning, and a guard fails if the warning comes back.
- Non-goals: production code. `PurchaseOrderDetail` always renders under `RouterProvider` in the app.

## Design

- Symptom: 9 stderr warnings, one per `render(<PurchaseOrderDetail …/>)` in the describe block
  "Purchase PO detail — action visibility by permission". The tests pass.
- Trigger: `bunx vitest run --config vitest.ui.config.ts --reporter=verbose --silent=false src/test/purchase/po/rbac.test.tsx`.
  The default reporter hides the stderr of a passed test in a non-TTY run.
- Expected result source: the user (bug report), and the repo pattern of mocking `useNavigate`
  in component tests (`src/test/prodev/ui/detail.test.tsx:38`, `src/test/forecast/recipe/components/index.test.tsx:30`).
- Root cause: `PurchaseOrderActiveDetail` calls `useNavigate()` (`apps/web/src/features/purchase/po/components/po-detail.tsx:98`).
  `useNavigate` calls `useRouter`, which warns when no router context exists
  (`@tanstack/react-router@1.170.42` `dist/esm/useRouter.js`). The test mock replaces only `Link`
  (`apps/web/src/test/purchase/po/rbac.test.tsx:39-42`).
- Fix: add `useNavigate: () => vi.fn()` to that mock. Add a `console.warn` spy to the describe block
  that fails when the router warning is logged (RED before the fix).
- Siblings: no other file logs the warning (full `test:ui` verbose run: 316 files, 3189 tests, 9 warnings, all in this file).

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | fe | FE | test | `apps/web/src/test/purchase/po/rbac.test.tsx` | `frontend-testing` | `bunx vitest run --config vitest.ui.config.ts --reporter=verbose --silent=false src/test/purchase/po/rbac.test.tsx` fails first on the warn guard, then passes with 0 `useRouter must` lines | – |

## Execution Context

- Plan approved: user, 2026-12-01 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- Main executor: claude:opus-5-5 (this session)
- Code reviewer: codex:gpt-6-luna medium
- Review cap: 5
- Finish: stop before push (default)
- Team mode: solo
- Positions: SA=solo; ARC=solo; BE=n/a; FE=solo; QA=n/a

## Ledger

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| repro | T1 | claude:opus-5-5 | 0c963f1dc | `bunx vitest run --config vitest.ui.config.ts --reporter=verbose --silent=false src/test/purchase/po/rbac.test.tsx` | 0 | 9 `useRouter must` lines; default reporter showed none (L387) |
| red | T1 | claude:opus-5-5 | 38c3a6513 + guard (uncommitted) | same | 1 | 9 detail tests fail: `expected "warn" to not be called with arguments` |
| green | T1 | claude:opus-5-5 | b74701cca | same | 0 | 19 passed, 0 warnings, 0 stderr blocks |
| typecheck | T1 | claude:opus-5-5 | b74701cca | `NODE_OPTIONS=--max-old-space-size=8192 bunx tsc --noEmit -p apps/web` | 0 | after `bunx prisma generate` (the new worktree had no client) |
| security | T1 | claude:opus-5-5 | b74701cca | `bun run check:security -- --base 0c963f1dc --head HEAD` | 0 | `security-quality: PASS (2 changed files, 0 security scope(s))` |
| code-review r1 | T1 | codex:gpt-6-luna medium | e62ba2ca0 | `codex exec -s read-only` | 0 | APPROVED |
| lesson | – | claude:opus-5-5 | 266e2669f | `lessons.ts check` | 0 | L387 (L369 on main); fold due 30 |
| code-review r2 | – | codex:gpt-6-luna medium | 266e2669f | `codex exec -s read-only` | 0 | APPROVED |

## Record

Bug: `src/test/purchase/po/rbac.test.tsx` prints `Warning: useRouter must be used inside a <RouterProvider> component!` 9 times (one per `PurchaseOrderDetail` render); the tests pass.
Root cause: `PurchaseOrderActiveDetail` calls `useNavigate()` (`apps/web/src/features/purchase/po/components/po-detail.tsx:98`), and `useRouter` warns without router context (`@tanstack/react-router@1.170.42` `dist/esm/useRouter.js`). The test mock replaced only `Link` (`rbac.test.tsx:39-42` before the fix) — evidence: verbose run, 9 `useRouter must` lines, all under the detail describe block.
Fix: mock `useNavigate: () => vi.fn()` next to `Link`; add a `console.warn` spy guard in `afterEach` of the detail describe block (b74701cca).
Test: the 9 detail tests of "Purchase PO detail — action visibility by permission" — failed before with `AssertionError: expected "warn" to not be called with arguments: [ StringContaining{…} ]` (guard only), pass after (19/19, 0 `useRouter must` lines, 0 stderr blocks).
Verification: `bunx vitest run --config vitest.ui.config.ts --reporter=verbose --silent=false src/test/purchase/po/rbac.test.tsx` exit 0, 19 passed; web `tsc --noEmit` exit 0 (after `bunx prisma generate` in the new worktree; before it, 1576 errors, all in `apps/api` from the missing Prisma client); `check:conventions` 0 error, 1 pre-existing warn (F005 integration-client); full `test:ui` before the fix: 316 files, 3189 tests, the only router warnings were these 9. Full gate follows in `branch-finish` §2.
Security: none — checked: the diff is test-only (`apps/web/src/test/`) plus this plan; no production source, no token, permission, or network code. `check:security` → `security-quality: PASS (2 changed files, 0 security scope(s))`, so no evidence file is required.
Review: `docs/reviews/2026-12-01-po-rbac-router-warning-code-branch-r1.md` APPROVED (e62ba2ca0); `docs/reviews/2026-12-01-po-rbac-router-warning-code-branch-r2.md` APPROVED (266e2669f, delta: lesson and skill line)
Related risks: none — no other `test:ui` file logs the warning.

QA report: n/a — test-only bug fix, solo mode

Lessons: L387 (L369 on main; renumbered in the staging back-merge)
Fold due: 30 active lessons
