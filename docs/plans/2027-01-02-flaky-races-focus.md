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
4. Same pattern, after an awaited refusal in a dialog with `useFocusFirstError`: `hold-action-dialog.test.tsx:132`, `:500`; `incoming-count-weights.test.tsx:51`; `incoming-decision-defects.test.tsx:63`, `:103`; `incoming-full-inspection-quality.test.tsx:267`; `incoming-receive-dialog.test.tsx:1338`, `:1403`. Fix: `await waitFor(() => expect(document.activeElement).toBe(<target>))`, the form of 81 existing asserts. The assertion and its target stay the same. Eight asserts in all. `hold-action-dialog.test.tsx:475` stays bare: there the focus must stay in the field (CODE r1 F2).

5. Guard (user, 2027-01-02, after L153 and L524 did not stop seven unscoped reads): a convention test reads every SQL text with `pg_locks` under `apps/api/src/test/` and requires `current_database()` or a pid restriction.

6. M74-4 (found by the full API suite at 237da4e9d; user, 2027-01-02: fix on this branch). Symptom: `approve-races.test.ts:400` found no waiter; the approve answered 422 after 33163 ms (`/tmp/flaky-races-focus/final-gate-api2.log`). Root cause: `holdRows` (`recommendation-approval.fixtures.ts:155`) runs the holder in a Prisma transaction with `timeout: 30_000`; the test allows 120 s. Under load the 20 saves passed 30 s, Prisma rolled the holder back, and the lock went free. Fix: a holder outlives its test: `holdRows` and `holdUnitWhenGranted` (`approve-races.test.ts:169`) use 180 s, the longest test timeout of their callers.

## Tasks

| # | Track | Owner | Layer | Files | REQUIRED SKILL | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | be | BE | tests | `apps/api/src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts`, `apps/api/src/test/forecast/sign-off/recommendation-action-request.test.ts`, `apps/api/src/test/forecast/sign-off/recommendation-flow.content.test.ts`, `apps/api/src/test/suppliers/supplier-category-lock.fixture.ts`, `apps/api/src/test/auth/auth.access-revocation.test.ts`, `apps/api/src/test/purchase/po/po.service.test.ts`, `apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.fixtures.ts` (Design 6) | `backend-testing` | With a foreign-database holder of `pg_advisory_lock_shared(7302001)`, `bun run --cwd apps/api test src/test/forecast/recommendation/recommendation-cross-track.approve-races.test.ts` fails first (M74-3) and passes after; the six files pass; Design 6: with the holder timeout set to 1 s in a local mutation, M74-4 fails with the 422 before the release, and passes with 180 s; `bun run --cwd apps/api typecheck` exits 0 | – |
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
| repro | – | claude:opus | e831016f7 | M74-3 with a `flamboyan_frf` holder of `pg_advisory_lock_shared(7302001)`; focus probe (30 runs) in a scratch worktree | 1; 0 | M74-3 1 fail with a foreign pid (`/tmp/flaky-races-focus/m743-repro.log`); focus not moved at the message in 30 of 30 (`/tmp/flaky-races-focus/probe.txt`); scratch removed |
| build | T1 | claude:sonnet-5-6 (Orca ctx_75e090b5f055) | 79058e7a3 → bf1c74c34 | approve-races with the foreign holder (RED, GREEN); six T1 paths; api typecheck | 1 → 0; 0; 0 | RED 7/1, GREEN 8/0, 555 pass 0 fail. Orchestrator rerun GREEN with a holder: 8/0 |
| build | T2 | claude:sonnet-5-6 (Orca ctx_9f9d4293c17b) | 79058e7a3 → 1cab2a6a4 (bugfix/flaky-races-focus-fe) | probe; `test:ui src/test/qc/incoming` x1 and x3 under 8 `yes` processes; web typecheck | 0 | probe 30/30 unfocused; 1367 pass each run (`/tmp/flaky-races-focus/t2-load.log`) |
| fix dispatch | T2 | claude:sonnet-5-6 (Orca ctx_07b2b9e5afcc) | 1cab2a6a4 → fd13e614b | restore the bare assert at `hold-action-dialog.test.tsx:475` (the focus must stay there; the plan listed it by mistake, worker note accepted) | 0 | hold-action-dialog 40 pass; web typecheck 0. No lesson: a plan line slip found at once |
| merge fe track | T2 | claude:opus | bf1c74c34 → 88eb7c15c | `git merge --no-ff bugfix/flaky-races-focus-fe` | 0 | no conflict |
| plan change | T3 | claude:opus | 88eb7c15c → c92094d64 | user chose a machine guard after L153 and L524 did not stop seven unscoped reads | 0 | T3 added |
| build | T3 | claude:sonnet-5-6 (Orca ctx_6bfe2a4ef4eb) | c92094d64 → 6c6641320 | `test src/test/conventions/pg-locks-scope.test.ts`; api typecheck; check:conventions | 0 | 2 pass; RED 7 of 7 flagged on 79058e7a3, 0 on HEAD (`/tmp/flaky-races-focus/t3-red.log`). Orchestrator rerun 2/0 |
| lessons | – | claude:opus | 6c6641320 | `lessons.ts new` L711; L153 owner line in `backend-testing/references/integrity.md` names the new guard; `frontend-testing` flaky row | 0 | `lessons.ts check` ok (fold warning: 150 active) |
| security | T1–T3 | claude:opus | 6c6641320 | `check:security` from e831016f7 | 0 | PASS (12 changed files, 0 security scope(s)); test files only, no production source |
| review CODE r1 | T1–T3 | codex:gpt-6-luna high (Orca ctx_4b7ade549518) | f13c0a924 | whole branch from e831016f7; the CLI reviewer failed first (`~/.codex` login revoked, exit 1), the user chose Orca | 0 | REVISE: F1 medium (T3 guard passes on `current_database()` in a comment), F2 low (focus assert counts). Both accepted; F2 fixed in this commit. Record `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r1.md`. No lesson for F2 (count slip); F1 gets its lesson with the fix |
| fix dispatch | T3 | claude:sonnet-5-6 (Orca ctx_c2527f62d066) | 7dc1d3d75 → d3c2a49ba | CODE r1 F1: strip `--` and `/* */` comments; count `current_database()` only in a `datname =` comparison; 3 unscoped and 1 scoped controls added | 0 | guard 2 pass; RED 7 on 79058e7a3, 0 on HEAD; api typecheck 0; check:conventions 0 errors. Orchestrator rerun 2/0. Lesson: L296 owner line (`docs/conventions/architecture-tests.md`) now covers SQL text in strings |
| review CODE r2 | T1–T3 | codex:gpt-6-luna high (Orca ctx_8b890f5bc469) | 237da4e9d | delta f13c0a924..237da4e9d | 0 | APPROVED, 0 findings; the text-level guard limit judged acceptable. Record `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r2.md` |
| gate (f13c0a924) | – | claude:opus | f13c0a924 | check:bun; api gate; api test (parallel); web gate; test:ui; check-parity --strict | 0 | api 15607 pass 0 fail; web gate 8339 pass 6 skipped; test:ui 8152 pass; parity 0 (`/tmp/flaky-races-focus/final-gate.log`). The web side has no change after f13c0a924 |
| self-review BE | T1, T3 | claude:opus (BE) | 237da4e9d | `backend-testing` checklist | 0 | T1 RED/GREEN with a foreign holder; each read keeps its assertion; T3 guard with positive and negative controls (L542); no production source |
| self-review FE | T2 | claude:opus (FE) | 237da4e9d | `frontend-testing` checklist | 0 | each waitFor keeps its target (L583); line 475 stays bare; 3 runs under CPU load green; no production source |
| gate (237da4e9d) | – | claude:opus | 237da4e9d | api gate; api test (parallel) | 0; 1 | gate 0; 15606 pass 1 fail: M74-4 got 422 after 33163 ms, `waiters()` empty at line 400 (`/tmp/flaky-races-focus/final-gate-api2.log`). Root cause: the `holdRows` holder transaction timeout (30 s) ran out under load. User chose to fix it on this branch (plan Design 6, 4dd939b62) |
| fix dispatch | T1 | claude:sonnet-5-6 (Orca ctx_aefa251d1839) | 4dd939b62 → 6cc721099 | Design 6: `holdRows` timeout 30 s → 180 s with a comment; `holdUnitWhenGranted` 60 s → 180 s; M74-4 RED (1 s mutation) and GREEN; recommendation, recommendation-approval, amend paths; api typecheck | 1 → 0; 0; 0 | RED 1 pass 1 fail (`t1b-red.log`), GREEN 2/0 (`t1b-green.log`), 621 pass 0 fail in 55 files. Orchestrator rerun GREEN 2/0 (`t1b-green-orch.log`). Lesson L712 |
| lessons | – | claude:opus | 6cc721099 → cdd4abc37 | `lessons.ts new` L712; integrity.md held-lock line; ledger and Record for Design 6 | 0 | `lessons.ts check` ok (fold warning: 151 active) |
| review CODE r3 | T1 | codex:gpt-6-luna high (Orca ctx_7158d602371d) | cdd4abc37 | delta 88ebf7861..cdd4abc37 | 0 | REVISE: F1 medium (T07): the 180 s `holdRows` default keeps a failed test's locks in files without holder cleanup. Accepted. Record `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r3.md`. The API suite started at cdd4abc37 was stopped (code changes next); its orphan backend ended by pid |
| fix dispatch | T1 | claude:sonnet-5-6 (Orca ctx_d3c9878e7cb4) | cdd4abc37 → 0de710ba8 | CODE r3 F1: `holdRows` optional `timeout`, default 30 s; only `holdUnit` of approve-races (afterEach releases every holder) passes 180 s; M74-4 RED (1 s) and GREEN; scoped paths; api typecheck | 1 → 0; 0; 0 | RED 1/1, GREEN 2/0, 621 pass 0 fail in 55 files; typecheck 0 (the first run without NODE_OPTIONS hit heap OOM, exit 134: known L067; one GREEN run with a wrong filter ran no test: a one-step slip, no lesson). Orchestrator rerun GREEN 2/0 (`t1c-green-orch.log`). L712 rule narrowed |
| review CODE r4 | T1 | codex:gpt-6-luna high (Orca ctx_2389dcc87aee) | e79c72257 | delta cdd4abc37..e79c72257 | 0 | APPROVED, 0 findings. Record `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r4.md` |
| gate (e79c72257) | – | claude:opus | e79c72257 | api gate; api test (parallel); then `recipe.report.test.ts` alone | 0; 1; 0 | gate 0 (130 pass); 15606 pass 1 fail: `recipe.report.test.ts` AC23/AB7 57014 statement timeout under host load 5–7, a file this branch does not touch (L201); rerun alone 23 pass 0 fail (`/tmp/flaky-races-focus/final-gate-api3.log`, `recipe-report-rerun.log`). M74-3 and M74-4 passed in the suite. The web side has no change after f13c0a924 (gate f13c0a924 reused) |

## Record

Bug: (1) M74-3 of `recommendation-cross-track.approve-races.test.ts` saw a second granted ShareLock of a foreign pid under the parallel suite. (2) The AC14 focus assert of `hold-action-dialog.test.tsx` saw another textarea focused in CI frontend-ui (1). (3) M74-4 of the same API file got 422 after 33163 ms in the full suite at 237da4e9d.
Root cause: (1) `domainLocksOf` read `pg_locks` for the whole cluster; each parallel worker has its own database clone — evidence: foreign-database holder repro (`/tmp/flaky-races-focus/m743-repro.log`). Six more reads had the same gap. (2) `useFocusFirstError` moves the focus in a passive effect after the error render; the test asserted the focus at once — evidence: probe 30 of 30 unfocused at the message (`/tmp/flaky-races-focus/probe.txt`). Eight more asserts had the same form. (3) The `holdRows` holder transaction had a 30 s timeout; under load the 20 saves of M74-4 outlasted it, Prisma rolled the holder back, and the approve ran early — evidence: `/tmp/flaky-races-focus/final-gate-api2.log`, RED with a 1 s timeout (`t1b-red.log`).
Fix: T1 joins `pg_stat_activity` and filters `datname = current_database()` in the seven reads (bf1c74c34). T2 waits for the moved focus with `waitFor` in nine asserts: AC14 and eight more (1cab2a6a4, fd13e614b). T3 adds the guard `src/test/conventions/pg-locks-scope.test.ts` (6c6641320). T1 Design 6 gives the M74-4 holders 180 s: `holdRows` takes an optional `timeout` (default 30 s), and approve-races passes 180 s for `holdUnit` and `holdUnitWhenGranted`; that file releases every holder in `afterEach` (6cc721099, 0de710ba8).
Test: M74-3 with a foreign holder — 7/1 before, 8/0 after; the guard flags 7 of 7 reads on 79058e7a3 and 0 on HEAD; `test:ui src/test/qc/incoming` 1367 pass, 3 times under CPU load; M74-4 1 fail with a 1 s holder timeout, 2/0 with 180 s.
Verification: T1 six paths 555 pass, 0 fail; Design 6 paths 621 pass, 0 fail; api typecheck 0; T3 2 pass; check:conventions 0 errors; web typecheck 0; `check:security` PASS (0 security scope). The full gate follows in `branch-finish` §2.
Security: none — checked: test code and skill docs only; no production source, route, query of the app, or secret changes; the new test reads files under `src/test/` only.
Review: `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r1.md` (REVISE: F1 medium, F2 low, both fixed), `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r2.md` (APPROVED at 237da4e9d), `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r3.md` (REVISE: F1 medium, fixed in 0de710ba8), `docs/reviews/2027-01-02-flaky-races-focus-code-branch-r4.md` (APPROVED at e79c72257)
Related risks: the T3 guard reads SQL as text; it does not prove that a `datname` predicate binds the `pg_locks` relation itself (worker note after F1). A bare focus assert stays right when the focus moves in a click handler or must stay; the web side has no machine check (L711 names why).
QA report: n/a — test code only; no endpoint, screen, or form change.

Lessons: L711 (new); L712 (new, M74-4; rule narrowed after CODE r3 F1); L153 owner line updated with the T3 guard; L296 owner line covers SQL text in strings (CODE r1 F1).
