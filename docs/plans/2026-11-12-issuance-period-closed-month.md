# Plan: issuance-period-closed-month

Date: 2026-11-12 · Branch: `bugfix/issuance-period-closed-month` (flow §2.0) · Tier: Full
Modules: inventory issuance FG and RM (no `docs/modules/` folder; legacy:
[`apps/api/docs/fg-issuance-import.md`](../../apps/api/docs/fg-issuance-import.md))

Tier: Full, because the change has a backend and a frontend track (`docs/ai-development-flow.md`
§2, PLAN review r1 F1). The user skipped the module docs on 2026-11-12 (AGENTS.md: an explicit
user instruction takes precedence). Gates: contract lock (T1), then the security review and the
CODE review per track (`be`, `fe`), then verify.

## Change brief

Users enter FG and RM issuance for a period that has ended. Today the API accepts periods up to
the current month + 1, and the forms default to the current month. The user decided on
2026-11-12 that the latest allowed period is the previous business month. Example: in November
2026, October 2026 is the latest period; November and December are refused.

This replaces rule I9 of `docs/superpowers/specs/2026-07-21-fg-issuance-design.md:351`
(current month + 1). That spec is history; it is not edited.

User decisions (2026-11-12):
1. The rule applies to FG and RM: bulk save, CSV import execute, and lock/unlock.
2. The latest allowed period is the previous month. The current month and later are refused.
3. The business month is the Asia/Jakarta calendar month (`BUSINESS_TIME_ZONE`).
4. The forms default to the previous month. The default list range ends at the previous month.
5. Lock and unlock use the same rule.
6. The error code changes from `PERIOD_TOO_FAR_FUTURE` to `PERIOD_NOT_CLOSED`, with the message
   `Periode hanya boleh sampai bulan lalu`.

Design note:
- Approach: one shared helper returns the latest closed period (`see N1`). Each service checks
  the period against it before any read or write. The UI caps every period picker that writes
  data at the same value and starts from it.
- Permissions: no change. Data: no Prisma change; inspected models `FGIssuance` and
  `RMIssuance` (`year`, `month` ints). Existing rows for the current month or later stay in the
  database and stay visible in the list; they cannot be saved, imported, locked, or unlocked
  any more (`see N4`).
- Contract: no wire schema change. `@erp/shared/lib/period-month` gets one new helper.
  The request schemas do not get a time-dependent refine: the service is the authority.

Codebase findings (`docs/conventions/discovery.md` §5):
- Period guard, server-local time, current month + 1:
  `fg/issuance.service.ts:295-302`, `rm/issuance.service.ts:310-317`,
  `fg/import/import.service.ts:143-147`, `rm/import/import.service.ts:110-114`
  (all under `apps/api/src/modules/application/inventory/issuance/`).
- `lock` in both services has no period check (`fg/issuance.service.ts:388`, `rm/issuance.service.ts:395`).
- Default list range ends at current month + 1: `resolveDefaultRange` (`fg/issuance.service.ts:115`, `rm/issuance.service.ts:111`) and
  `defaultListRange` in `apps/web/src/features/inventory/issuance/{fg,rm}/components/index.tsx:30`.
- Form default = list end filter or the current month: `activePeriod` in both `index.tsx:67`.
  Rekap default = the current month: `defaultRekapPeriod` in both `use.issuance.ts:212`, and the
  rekap link in `index.tsx:136`. Import preview default = the current month:
  `{fg,rm}/import/components/preview-table.tsx:38`.
- `MonthPicker` (`apps/web/src/components/ui/form/month-picker.tsx:11-19`, 27 callers) has no
  upper limit.
- Reuse: `currentPeriodMonth` and `addPeriodMonths` in `packages/shared/src/lib/period-month.ts:31,39`
  already compute the Asia/Jakarta month (issue #140).
- Non-goals: the list filter pickers stay unlimited (they read data); no data change on old rows;
  the forecast reads of issuance do not change.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/lib/period-month.ts`, `packages/shared/src/lib/period-month.test.ts` | `backend-dev-flow`, `backend-testing` | A02, T01 | `cd packages/shared && bun test src/lib/period-month.test.ts` (new `latestClosedPeriod` cases fail first: mid-month, January → December of the year before, 2026-10-31T17:30Z = November in Jakarta); `bun run --cwd packages/shared gate` | – |
| T2 | be | service | `apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts`, `apps/api/src/test/inventory/issuance/fg/issuance.service.test.ts`, `issuance.lock.test.ts`, `issuance.routes.test.ts`, `issuance.rbac.test.ts`, `issuance.export.test.ts` | `backend-endpoint`, `backend-testing` | A02, A05, E01, T01, T03 | `bun run --cwd apps/api test src/test/inventory/issuance/fg/issuance.service.test.ts src/test/inventory/issuance/fg/issuance.lock.test.ts` fails first: save and lock for the current month → 400 `PERIOD_NOT_CLOSED`; previous month → success; default list range ends at the previous month. Then the whole folder `src/test/inventory/issuance/fg/` passes (`see N2`) | T1 |
| T3 | be | service | `apps/api/src/modules/application/inventory/issuance/rm/issuance.service.ts`, `apps/api/src/test/inventory/issuance/rm/issuance.service.test.ts`, `issuance.routes.test.ts`, `issuance.rbac.test.ts` | `backend-endpoint`, `backend-testing` | A02, A05, E01, T01, T03 | `bun run --cwd apps/api test src/test/inventory/issuance/rm/issuance.service.test.ts` fails first (same cases as T2, RM); then `src/test/inventory/issuance/rm/` passes | T1 |
| T4 | be | jobs (import execute) | `apps/api/src/modules/application/inventory/issuance/fg/import/import.service.ts`, `apps/api/src/modules/application/inventory/issuance/rm/import/import.service.ts`, `apps/api/src/test/inventory/issuance/fg/import/`, `apps/api/src/test/inventory/issuance/rm/import/` | `import-pipeline`, `backend-jobs`, `backend-testing` | A02, A05, E01, T01, T03 | `bun run --cwd apps/api test src/test/inventory/issuance/fg/import/import.service.test.ts src/test/inventory/issuance/rm/import/import.service.test.ts` fails first: execute for the current month → 400 `PERIOD_NOT_CLOSED`, no Redis lock taken; then both `import/` folders pass | T1 |
| T5 | fe | ui | `apps/web/src/components/ui/form/month-picker.tsx`, `apps/web/src/test/components/form/month-picker.test.tsx` | `frontend-ui`, `frontend-testing` | FU01 | `bun run --cwd apps/web test:ui src/test/components/form/month-picker.test.tsx` fails first: with `max`, later months are disabled and the next-year button is disabled at the max year; without `max`, no change (`see N3`) | – |
| T6 | fe | form, ui | `apps/web/src/features/inventory/issuance/fg/components/index.tsx`, `fg/components/form/bulk-save-dialog.tsx`, `fg/components/form/lock-dialog.tsx`, `fg/import/components/preview-table.tsx`, `fg/use.issuance.ts`, `apps/web/src/test/inventory/issuance/fg/components/`, `apps/web/src/test/inventory/issuance/fg/import/components/index.test.tsx`, `apps/web/src/test/inventory/issuance/fg/use.issuance.test.tsx` | `frontend-forms`, `frontend-ui`, `import-pipeline`, `frontend-testing` | FF01, FQ01, FU01 | `bun run --cwd apps/web test:logic src/test/inventory/issuance/fg/use.issuance.test.tsx` fails first (rekap default = previous month); `bun run --cwd apps/web test:ui src/test/inventory/issuance/fg/components src/test/inventory/issuance/fg/import/components` fails first (dialog default = previous month even when the list end filter is later; picker max = previous month; import execute sends the previous month, today `index.test.tsx:541,550` expect the current month); `visual: Pengeluaran FG → Catat, Kunci, Import preview` | T1, T5 |
| T7 | fe | form, ui | the same files under `apps/web/src/features/inventory/issuance/rm/` and `apps/web/src/test/inventory/issuance/rm/` | `frontend-forms`, `frontend-ui`, `import-pipeline`, `frontend-testing` | FF01, FQ01, FU01 | Same as T6 for `rm`, including `apps/web/src/test/inventory/issuance/rm/import/components/index.test.tsx`; `visual: Pengeluaran RM → Catat, Kunci, Import preview` | T1, T5 |
| T8 | docs | docs | `apps/api/docs/fg-issuance-import.md`, `docs/testing/fg-issuance-multichannel-fe-uit.md`, this plan's ledger | `module-documentation` | – | `rg -n "PERIOD_TOO_FAR_FUTURE" apps packages docs/testing` → no hit outside history; UIT has cases for the previous-month cap (FG and RM); runs before the CODE review | T2–T7 |

T1 is the contract lock. No Prisma change, so it has no migration (inspected models above).

Notes (only decisions a skill template cannot show):
- N1: `latestClosedPeriod(now = new Date())` returns `{ year, month }` of
  `addPeriodMonths(currentPeriodMonth(now), -1)`. Backend compares `year * 12 + month`. The
  frontend uses the same helper, so the UI and the API agree on the Jakarta month.
- N2: Existing tests use the current month as a writable period (list in T2–T4 `Files`). Move
  them to `latestClosedPeriod()`. A test that asserts `PERIOD_TOO_FAR_FUTURE` changes to
  `PERIOD_NOT_CLOSED` with the current month as input.
- N3: `MonthPicker` gets an optional `max?: { year: number; month: number }`. No `min`.
  The list filter pickers do not pass it.
- N4: Rows saved for November or December 2026 under the old rule stay. Bulk save of such a
  row is refused, so the user cannot clear it from the UI. If they must go, that is a separate,
  user-approved data change. User decision 2026-11-12: clean them later, outside this plan.
- N5: Form default = the earlier of the list end filter and `latestClosedPeriod()`.

## Ownership

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:opus-5-5 (this session) | `bugfix/issuance-period-closed-month` | `packages/shared/src/lib/period-month.ts`, `packages/shared/src/lib/period-month.test.ts` | `apps/web/`, `apps/api/src/` |
| be | claude:opus-5-5 (this session) | `bugfix/issuance-period-closed-month` | `apps/api/src/modules/application/inventory/issuance/`, `apps/api/src/test/inventory/issuance/` | `apps/web/`, `packages/` |
| fe | claude:opus-5-5 (this session) | `bugfix/issuance-period-closed-month` | `apps/web/src/components/ui/form/month-picker.tsx`, `apps/web/src/test/components/form/month-picker.test.tsx`, `apps/web/src/features/inventory/issuance/`, `apps/web/src/test/inventory/issuance/` | `apps/api/`, `packages/` |
| docs | claude:opus-5-5 (plan owner) | `bugfix/issuance-period-closed-month`, after T2–T7 | `apps/api/docs/fg-issuance-import.md`, `docs/testing/fg-issuance-multichannel-fe-uit.md`, this plan's ledger | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: `1` (Full execution; user, 2026-11-12, plan approved at `65a64fbb`)
- Transport: `cli` (no `ORCA_TERMINAL_HANDLE`; Claude 2.1.311 sonnet worker row pass 2026-11-06)
- Orchestrator: `claude:opus-5-5` (this session)
- Doc author: `claude:opus-5-5`
- Doc reviewer: `codex:gpt-6-luna` (effort medium)
- Main executor (contract + be): `claude:opus-5-5` (this session)
- Parallel executors (fe, be-<module>, or `none`): fe = `claude:sonnet-5-5`, `--max-budget-usd 15` per launch
- Code reviewer: `codex:gpt-6-luna` (effort medium)
- Review cap: `5`
- Finish: `stop before push`
- GitHub tracking: `no`
- Team mode: `solo`
- Contract SHA: `53e0e89b`
- Fork SHA (track worktrees start here): `53e0e89b`
- Base commit: `64883152`
- Environment per track (development database, test database, `REDIS_DB` index, API port, Vite port):
  | Owner | Checkout / branch | Test database | `REDIS_DB` | Scope |
  |---|---|---|---|---|
  | contract + be (`claude:opus-5-5`) | main checkout, `bugfix/issuance-period-closed-month` (the orchestrator is the be executor, so be commits land on the plan branch; no be worktree) | `flamboyan_test` | 4 (`env REDIS_DB=4` on each command; index 2 holds foreign `member_auth.mail:*` keys, L105) | `bun test` api + shared |
  | fe (`claude:sonnet-5-5`) | `../ERP-FLAMBOYAN-issuance-period-closed-month-fe`, `bugfix/issuance-period-closed-month-fe` | none | none | Vitest only |
  No development database, API port, or Vite port: no migration, no browser run.

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| contract | T1 | claude:opus-5-5 | `1be31c58` → `53e0e89b` | `cd packages/shared && bun test src/lib/period-month.test.ts` (RED: missing export, then 12 pass); `bun run --cwd packages/shared gate`; `bun run check:parity` | 1 → 0; 0; 0 | 1289 pass; parity 0 error |
| be | T2 | claude:opus-5-5 | `f048854a` → `24e8ea74` | `bun test --serial src/test/inventory/issuance/fg/issuance.service.test.ts src/test/inventory/issuance/fg/issuance.lock.test.ts` (RED 3 fail), then `src/test/inventory/issuance/fg/` | 1 → 0 | RED: save, lock, default window; GREEN 223 pass. Baseline note: `resetDatabase()` failed on a leftover `purchase_order_payment_term_documents` row (not in `src/test/setup.ts` delete order); the row was deleted from `flamboyan_test`; separate problem, reported |
| be | T3 | claude:opus-5-5 | `24e8ea74` → `8dd93f50` | `bun test --serial src/test/inventory/issuance/rm/issuance.service.test.ts` (RED with the service change stashed), then `src/test/inventory/issuance/rm/` | 1 → 0 | RED 3 fail; GREEN 66 pass |
| be | T4 | claude:opus-5-5 | `8dd93f50` → `2749b6ce` | `bun test --serial src/test/inventory/issuance/{fg,rm}/import/import.service.test.ts` (RED 2 fail), then `src/test/inventory/issuance/` | 1 → 0 | GREEN 290 pass; `apps/api gate` 0; `check:parity` 0 error |
| be | security | claude:opus-5-5 | `2749b6ce` → `97148ff2` | `backend-security-review`; `bun run check:security` | 0 | `docs/reviews/2026-11-12-issuance-period-closed-month-be-security.md`: no finding, PASS |
| fe | launch 1 (T5–T7 + security) | claude:sonnet-5-5 | `53e0e89b` → `efe88d5f` | `claude -p --permission-mode acceptEdits` + `CLAUDE_WORKER_TOOLS`, `--max-budget-usd 15`, spec `/tmp/issuance-period-closed-month/fe-1.spec` | 0 | Outcome: checkpoint, no security finding. T5 `f191ac48` (RED 4 → GREEN 4), T6 `5641524a` (logic 2 → 11, ui 9 fail → 54), T7 `7f7e78c5` (logic 2 → 11, ui 8 fail → 41); web gate 0 (2609 logic); verify-greps no hit; worker admits two piped test runs (L110), evidence from unpiped reruns. New file `features/inventory/issuance/issuance-period.ts` (inside ownership) |
| fe | settle check | claude:opus-5-5 | `efe88d5f` | `bun run --cwd apps/web test:ui src/test/inventory/issuance src/test/components/form` (orchestrator rerun) | 0 | 16 files, 115 pass; helper reuses `latestClosedPeriod`; track settled (no security finding, no continuation needed) |
| review | CODE be r1 | codex:gpt-6-luna medium | `29393f93` | `codex exec -s read-only` | 0 | REVISE, F1 medium (workers do not recheck the period); `docs/reviews/2026-11-12-issuance-period-closed-month-code-be-r1.md` |
| be | fix be r1 F1 | claude:opus-5-5 | `29393f93` → `7dd08228` | `bun test --serial src/test/inventory/issuance/{fg,rm}/import/import.worker.test.ts` (RED 2 fail), then `src/test/inventory/issuance/`; `bunx tsc --noEmit` | 1 → 0 | GREEN 292 pass; tsc 0 |
| review | CODE fe r1 | codex:gpt-6-luna medium | `efe88d5f` | `codex exec -s read-only` | 0 | APPROVED, no finding; `docs/reviews/2026-11-12-issuance-period-closed-month-code-fe-r1.md` |
| review | CODE be r2 | codex:gpt-6-luna medium | `bd7b1758` | `codex exec -s read-only` (new session) | 0 | APPROVED, no finding; `docs/reviews/2026-11-12-issuance-period-closed-month-code-be-r2.md` |
| integration | merge fe | claude:opus-5-5 | `4a285c46` → `a0e13694` | `git merge --no-ff bugfix/issuance-period-closed-month-fe` | 0 | no conflict |
| docs | T8 | claude:opus-5-5 | `a0e13694` → `b2bbfe6c` | `grep -rn PERIOD_TOO_FAR_FUTURE apps packages docs/testing`; `git diff --check` | 1 (no hit); 0 | legacy import doc and UIT FGI-15..17 |
| verify | O7 baseline be | claude:opus-5-5 | `b2bbfe6c` | `backend-verify.ts` (`SEED_TARGET_DB=flamboyan_test`); `--skip migrate`; full `bun run test` twice; `--only parity,web,security` | see evidence | bun, prisma, conventions, arch, typecheck, shared, parity, web, security ✅. migrate ❌ env: dev DB `flamboyan` lacks 3 `main` migrations (test DB up to date). test: run 1 5329 pass 4 fail, run 2 5332 pass 1 fail; the remaining fail `forecast-growth.seed` also fails on `main` `8a7db6ac` (probe worktree, 5326 pass 1 fail); the 3 other forecast fails did not repeat (flaky) |
| verify | O7 baseline fe | claude:opus-5-5 | `b2bbfe6c` | `apps/web check`; `test:logic`; `test:ui`; route tree; `verify-greps.ts --include-ui`; `check:security` | 0 | 0 error (1 old warn F003 forecast); 2609 pass; 1764 pass; tree clean; no hit (488 lines); PASS. Build skipped: no route, config, or dependency change |
| review | CODE branch r1 | codex:gpt-6-luna medium | `f934fbbf` | `codex exec -s read-only` (new session) | 0 | APPROVED, no finding; `docs/reviews/2026-11-12-issuance-period-closed-month-code-branch-r1.md` |
| finish | lessons | claude:opus-5-5 | `55c7eb63` | `lessons.ts new` ×3; `lessons.ts check` | 0 | PLAN r1 F1 → L143; PLAN r2 F1 → no lesson (L121 already asks to grep every caller and fixture); PLAN r3 F1 → no lesson (one-step slip); CODE be r1 F1 → L142; baseline reset failure → L144; `.env.test` `REDIS_DB` 2 held foreign keys → no lesson (L105 covers the dbsize check); fe worker piped two test runs → no lesson (L110 exists, evidence rerun unpiped) |
| review | CODE branch r2 (scope-limited) | codex:gpt-6-luna medium | `48860520` | `codex exec -s read-only` | 0 | APPROVED, no finding; `docs/reviews/2026-11-12-issuance-period-closed-month-code-branch-r2.md` |
