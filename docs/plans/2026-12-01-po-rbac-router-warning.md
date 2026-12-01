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

## Record

QA report: n/a — test-only bug fix, solo mode

Lessons: PENDING
