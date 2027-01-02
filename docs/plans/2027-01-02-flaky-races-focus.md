# Plan: flaky lock probes and focus asserts

Date: 2027-01-02 · Branch: `bugfix/flaky-races-focus` (flow §2.0) · Tier: Bug · Job: bugfix
Modules: `-` (test code only: `apps/api/src/test/`, `apps/web/src/test/`)

## Brief

- Goal: remove two flakes that fail CI under load: M74-3 (API) and the hold action dialog AC14 focus check (web).
- Expected result: each test asserts only its own state and passes under the parallel suite and under CI load.
- Non-goals: no production code change; no change to what the tests prove.

## Design

1. M74-3. Symptom: `recommendation-cross-track.approve-races.test.ts:348` receives a second granted `ShareLock` on SUPPLIER_CATEGORY from a foreign pid (log `/tmp/po-date-created-day/o7/backend-final2.log`). Root cause: `domainLocksOf` (`:119`) reads `pg_locks` for the whole cluster. The parallel suite gives each worker its own database clone (ADR 0011), so an approve in another worker shows up. `waiters()` (`:95`) already filters `a.datname = current_database()`. Rule source: L153, L524. Repro (no code change): one session in `flamboyan_frf` holds `pg_advisory_lock_shared(7302001)`; the test fails with the same diff (`/tmp/flaky-races-focus/m743-repro.log`).
2. Same cause, six more unscoped reads (audit `/tmp/flaky-races-focus/pg-locks-audit.txt`): `recommendation-action-request.test.ts:262`, `recommendation-flow.content.test.ts:247`, `supplier-category-lock.fixture.ts:35`, `auth.access-revocation.test.ts:320`, `po.service.test.ts:367` and `:386`. Fix: join `pg_stat_activity` and filter `datname = current_database()` (the form of `item-group-move.test.ts:336`; it also covers `transactionid` waits, whose `database` is null).
3. Focus AC14. Symptom: `hold-action-dialog.test.tsx:119` got another textarea as `document.activeElement` (CI frontend-ui (1), `/tmp/po-eta-lead-time/o7/ci-logs/frontend-ui_1_.log`). Root cause: `useFocusFirstError` (`apps/web/src/hooks/use-focus-first-error.ts`) moves the focus in a passive effect after the render that shows the error (L590). The test awaits the message and then asserts the focus at once. Probe: at the first moment the message shows, the focus has not moved in 30 of 30 runs (`/tmp/flaky-races-focus/probe.txt`); the test passes only when the effect runs before `waitFor` returns.
4. Same pattern, after an awaited refusal in a dialog with `useFocusFirstError`: `hold-action-dialog.test.tsx:132`, `:475`, `:500`; `incoming-count-weights.test.tsx:51`; `incoming-decision-defects.test.tsx:63`, `:103`; `incoming-full-inspection-quality.test.tsx:267`; `incoming-receive-dialog.test.tsx:1338`, `:1403`. Fix: `await waitFor(() => expect(document.activeElement).toBe(<target>))`, the form of 81 existing asserts. The assertion and its target stay the same.

5. Guard (user, 2027-01-02, after L153 and L524 did not stop seven unscoped reads): a convention test reads every SQL text with `pg_locks` under `apps/api/src/test/` and requires `current_database()` or a pid restriction.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts`, `apps/api/src/test/forecast/sign-off/recommendation-action-request.test.ts`, `apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts`, `apps/api/src/test/suppliers/supplier-category-lock.fixture.ts`, `apps/api/src/test/auth/auth.access-revocation.test.ts`, `apps/api/src/test/purchase/po/po.service.test.ts` | `backend-testing` | With a foreign-database holder of `pg_advisory_lock_shared(7302001)`, `bun run --cwd apps/api test src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts` fails first (M74-3) and passes after; the six files pass; `bun run --cwd apps/api typecheck` exits 0 | – |
| T2 | fe | FE | tests | `apps/web/src/test/qc/incoming/hold-action-dialog.test.tsx`, `apps/web/src/test/qc/incoming/incoming-count-weights.test.tsx`, `apps/web/src/test/qc/incoming/incoming-decision-defects.test.tsx`, `apps/web/src/test/qc/incoming/incoming-full-inspection-quality.test.tsx`, `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx` | `frontend-testing` | The probe of Design 3 shows the window first; then `bun run --cwd apps/web test:ui src/test/qc/incoming` passes, also 3 times under a CPU load of `yes` processes; `bun run --cwd apps/web typecheck` exits 0 | – |
| T3 | be | BE | tests | `apps/api/src/test/conventions/pg-locks-scope.test.ts` | `backend-testing` | The check fails first on the tree of 79058e7a3 (the seven unscoped reads) and passes on the T1 tree; its own positive control flags an unscoped sample and accepts the scoped forms; `bun run --cwd apps/api test src/test/conventions/pg-locks-scope.test.ts` and `bun run --cwd apps/api typecheck` exit 0 | T1 |

## Execution Context

- Plan approved: user, 2027-01-02 (Plan stop, flow §5)
- Execution mode: 1 (after the Plan stop; flow §5)
- Transport: inline. When the Main executor is not this session, hand the plan mini to that
  executor's session; it runs inline there. A plan mini never goes to the `orchestrator`
- be executor: claude:sonnet-5-6 (Orca worker, this worktree)
- fe executor: claude:sonnet-5-6 (Orca worker, worktree `../ERP-FLAMBOYAN-flaky-races-focus-fe`, branch `bugfix/flaky-races-focus-fe`)
- GitHub tracking: no
- Code reviewer: codex:gpt-6-luna high
- Review cap: 5
- Finish: push + PR to staging + CI, merge when the Manual merge rule holds (user: "bantu sampai merge semuanya", flake fix "mulai sekarang")
- Team mode: team
- Positions: SA=n/a; ARC=mikaeladityan.99; BE=mikaeladityan.99; FE=mikaeladityan.99; QA=n/a

## Ledger

Format: `docs/ai-development-flow.md` §7. Each position adds a `self-review <code>` row before
its hand-off.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|

## Record

QA report: n/a — test code only; no endpoint, screen, or form change.

Lessons: PENDING
