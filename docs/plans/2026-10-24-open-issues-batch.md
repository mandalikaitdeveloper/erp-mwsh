# Plan: open issues batch

Date: 2026-10-24 · Branch: `bugfix/open-issues-batch` (flow §2.0) · Tier: Standard (a `bugfix`
escalated: `@erp/shared` contract change in #144 and #143, RBAC race in #133)
Modules: `purchase` and `forecast` (shared decimal rules), `inventory` (FG adjust qty),
`user` (Role re-check), `forecast` (test), every module with raw SQL `NOW()` (#147)

## Change brief

Fix five open GitHub issues on one branch, at the user's request (2026-10-24). No new endpoint,
no migration, no permission key. Non-goals: #140 (stock period zone, own design), #135, #136,
#141, #110, #111, #114, #131 (deploy check, stays open).

Design note:
- **#144 decimal precision.** `hasPrecision` in `packages/shared/src/purchase/po/po.schema.ts:19`
  (and the inline copy at `:46`), `purchase/approval/approval.schema.ts:27`, and
  `forecast/forecast.schema.ts:20` compare `value * scale` with a fixed `1e-8`. Values of 10,000,000
  or more fail at random. Fix: one helper `hasMaxDecimals(decimals)` in
  `packages/shared/src/lib/decimal.ts` with the `toFixed` round trip that `lib/unit-price.ts:12`
  already uses. Replace only the defective checks (see N1). Contract change: the rules accept
  more valid values; nothing that passes today fails.
- **#143a FG adjust cap.** `RequestAdjustFGStockSchema.qty` (`inventory/fg/stock/stock.schema.ts:30`)
  has no upper cap. Fix: use `FGStockQuantitySchema` (max 1,000,000,000). The web adjust dialog
  reads the same schema, so it gets the cap with no FE edit.
- **#143b fixture leak.** Reproduced 2026-10-24: `rm-issuance-order.test.ts` + `inventory/rm/stock`
  in one run → 3 fail; RM stock alone → 81 pass. Cause: the FO-ALK test (`:98-105`) upserts RM
  `FO-ALK` and never deletes it. Fix: delete the row in that test only when the test created it.
- **#133 Role re-check.** `changeStatus`, `resetPassword`, `hardDelete`
  (`apps/api/src/modules/application/user/user.service.ts:215-300`) check the protected Role before
  the write, outside the lock that `changeRole` takes. Fix: each write runs in a transaction that
  takes `RBAC_GRANT` first (`src/lib/rbac/locks.ts`), then re-reads the Account with its Role and
  re-checks the protected Role (and `SUSPENDED` for `hardDelete`). See N2.
- **#137 flaky test.** `settings.service.test.ts:305` reads `items[0]` of an unfiltered list. The
  list order already has an `id` tie-breaker (`settings.service.ts:401`), so the cause is a group
  from another test file, not the order. Fix: filter the list with `search: PREFIX`.
- **#147 raw `NOW()`.** 61 lines with a bare `NOW()` or `now()` in 18 production files write
  `timestamp without time zone` in the session zone (inventory in N5). Storage stays UTC (user
  decision 2026-10-24: ERP serves WIB, WITA, and WIT users; the UI converts to the browser zone).
  Fix: `NOW() AT TIME ZONE 'UTC'`, the pattern the `qc` module already uses. Add convention rule
  R010 that rejects `now()` in any letter case, `CURRENT_TIMESTAMP`, and `LOCALTIMESTAMP` without
  `AT TIME ZONE 'UTC'` in `apps/api/src` outside tests. See N3.

Codebase findings:
- Exists: `UnitPriceSchema` round-trip rule (`packages/shared/src/lib/unit-price.ts:12`);
  `FGStockQuantitySchema` (`inventory/stock-condition/stock-condition.schema.ts:20`); `takeLock`,
  `RBAC_GRANT` (`apps/api/src/lib/rbac/locks.ts`); lock-wait test helper `runBehindLock`
  (`apps/api/src/test/rbac/lock-wait.service.test.ts:30`); `NOW() AT TIME ZONE 'UTC'` in
  `qc/attachment`, `qc/handover`, `qc/issue`.
- Reuse: the round-trip rule for #144; `takeLock` and the lock-wait pattern for #133.
- Affected: shared purchase, approval, forecast, FG stock schemas; `user.service.ts`; 18 raw-SQL
  files (N5); `apps/api/scripts/check-conventions.ts`.
- Not found: a shared decimal-places helper (five local copies of the correct rule exist).
- Local check: dev DB session zone `UTC`, test DB `Asia/Jakarta`, so the test DB reproduces #147.

## Tasks

| # | Track | Layer | Files | REQUIRED SKILL | Rules | Verification | Depends |
|---|---|---|---|---|---|---|---|
| T1 | contract | shared contract | `packages/shared/src/lib/decimal.ts`, `decimal.test.ts`, `purchase/po/po.schema.ts`, `po.schema.test.ts`, `purchase/approval/approval.schema.ts`, `approval.schema.test.ts`, `forecast/forecast.schema.ts` | `bug-fix`, `backend-dev-flow`, `backend-testing` | H01, H06, T03, T05 | `cd packages/shared && bun test src/lib/decimal.test.ts src/purchase src/forecast` fails first on `8456892.37`, `163170507.45`, `999999999.99`, a 4- and 6-decimal value above 1,000,000, and a seeded `n / 100` sweep; then passes; `1.005` and one extra decimal still fail; `bun run --cwd packages/shared gate` | – |
| T2 | contract | shared contract | `packages/shared/src/inventory/fg/stock/stock.schema.ts`, `stock.schema.test.ts` | `bug-fix`, `backend-testing` | H01, H06, T03 | `cd packages/shared && bun test src/inventory/fg/stock` fails first on `qty: 1_000_000_001`, then passes; `bun run --cwd apps/web typecheck` | – |
| T3 | be | tests | `apps/api/src/test/forecast/rm/rm-issuance-order.test.ts` | `bug-fix`, `backend-testing` | T04, T06 | `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/rm/rm-issuance-order.test.ts src/test/inventory/rm/stock` 3 fail first (reproduced), then 0 fail | – |
| T4 | be | service | `apps/api/src/modules/application/user/user.service.ts`, `apps/api/src/test/user/user.service.test.ts` | `bug-fix`, `backend-auth`, `backend-database`, `backend-testing` | D03, D14, S05, T03, T07 | per function a deterministic race test (see N2) fails first; then `cd apps/api && NODE_ENV=test bun test --serial src/test/user src/test/rbac` passes | – |
| T5 | be | tests | `apps/api/src/test/forecast/settings/settings.service.test.ts` | `bug-fix`, `backend-testing` | T05, T06 | a group with a newer `updated_at` from another prefix makes the old assertion fail first (deterministic); then `cd apps/api && NODE_ENV=test bun test --serial src/test/forecast/settings/settings.service.test.ts` passes 3 times in a row | – |
| T6 | be | service | the 18 files in N5, `apps/api/src/test/lib/stock-ledger.test.ts` or the nearest existing test of one writer | `bug-fix`, `backend-database`, `backend-testing` | D04, T03, T04 | on the `Asia/Jakarta` test DB, one raw-SQL writer stores `updated_at` within 1 minute of `new Date()` read through Prisma (fails first by 7 h); then the case-insensitive scan in N5 returns 0 lines outside tests; `bun run --cwd apps/api test` passes | – |
| T7 | be | tests | `apps/api/scripts/conventions/r010-raw-sql-utc-now.ts`, `apps/api/scripts/conventions/index.ts` (register R010), `apps/api/src/test/conventions/r010.test.ts` | `backend-dev-flow`, `backend-testing` | R010 (new), T05 | `r010.test.ts` flags fixtures with `NOW()`, `now()`, `CURRENT_TIMESTAMP`, `LOCALTIMESTAMP`, and accepts `NOW() AT TIME ZONE 'UTC'`, `Date.now()`, and test files; `bun run --cwd apps/api check:conventions` 0 violations after T6 | T6 |
| T8 | docs | docs | `apps/api/docs/application/inventory/fg/stock/README.md`, `apps/api/docs/DATABASE.md`, `.agents/skills/backend-dev-flow/references/rules.md` (R010 row), every `R001–R009` reference (L005: `backend-code-review`, `backend-verify` skill and script, `backend-dev-flow/references/bootstrap.md`, `apps/api/docs/CONVENTIONS.md`), this plan's ledger, `docs/reviews/2026-10-24-open-issues-batch-security.md` | `module-documentation` | – | FG adjust `qty` max documented; raw SQL timestamp rule documented; `bun run check:security` | T1, T2, T3, T4, T5, T6, T7 |

Notes:
- N1: Replace only the defective `1e-8` checks (`po.schema.ts` `hasPrecision` and line 46,
  `approval.schema.ts` `hasPrecision`, `forecast.schema.ts` `Decimal18x2Schema`). The five local
  `toFixed` copies are correct; leave them and mention them in the PR as a later cleanup.
- N2: Lock order in each of the three functions: `takeLock(tx, RBAC_GRANT)` → read Account with
  Role inside `tx` → re-check protected Role and own account → write. `hardDelete` keeps the
  `status: "SUSPENDED"` guard on `deleteMany`. The pre-transaction `fetchManageable` stays as the
  fast 404/403 path.
  Race test order per function: (1) a holder transaction takes `RBAC_GRANT` and sets the target
  `role_id` to a protected Role, not committed yet: the same lock and write as `changeRole`
  (`user.service.ts:198-205`), without its assignability check; (2) start the operation: its
  `fetchManageable` reads the committed, unprotected Role and passes; (3) wait until the operation
  waits on `RBAC_GRANT` (`pg_locks`, the `runBehindLock` pattern of
  `src/test/rbac/lock-wait.service.test.ts:30`); (4) commit the holder; (5) expect 403 and the
  Account status, password hash, or row unchanged. Before the fix, step 5 fails.
- N3: Session-level `TimeZone=UTC` on the `pg` pool was rejected: a connection pooler can refuse the
  `options` startup parameter [Guessing], and it hides the rule from the SQL. Raw `INSERT` that
  omits a defaulted timestamp column: none found (scan of every `INSERT INTO` column list in
  `apps/api/src` against the `@default(now())` columns of `schema.prisma`, 2026-10-24). Prisma
  writes are correct in any session zone: for `@default(now())` the Prisma client sends the value,
  so the column `DEFAULT CURRENT_TIMESTAMP` is not used. The database default itself is wrong on a
  non-UTC session, so only a raw `INSERT` that omits the column is exposed, and none exists. Probe
  2026-10-24 on `flamboyan_test` (session `Asia/Jakarta`, one transaction, rolled back, UTC before
  `04:50:45.151Z`): `issuanceChannel.create` without `created_at` stored `04:50:45.289`; a raw
  `INSERT` without `created_at` stored `11:50:45.272` (+7 h). R010 cannot see an omitted column;
  the review checklist covers it (T8, `DATABASE.md`). After T6 and T7 the application writes
  no longer depend on the production session zone, so the production `SHOW timezone;` check is
  not a blocker. It stays as an optional read-only check for manual SQL; owner: the user.
- N4: T8 touches `.agents/skills/` (one rule row). The reviewer covers it (flow §2.0).
- N5: #147 inventory, from `grep -rniE "\bnow\(\)" apps/api/src`, excluding `/test/`, `Date.now()`,
  and `AT TIME ZONE` (count = lines): `lib/stock-ledger.ts` 2; under
  `modules/application/`: `forecast/internal/forecast.mutation.shared.ts` 8,
  `forecast/internal/forecast.run.shared.ts` 4, `forecast/recipe/import/bulk/bulk.upsert.ts` 3,
  `forecast/rm/internal/rm-forecast.mutation.shared.ts` 1, `forecast/rm/internal/rm-forecast.run.shared.ts` 4,
  `forecast/settings/settings.service.ts` 5, `inventory/fg/import/bulk/bulk.upsert.ts` 3,
  `inventory/issuance/fg/import/bulk/bulk.upsert.ts` 2, `inventory/issuance/fg/issuance.service.ts` 2,
  `inventory/issuance/rm/import/bulk/bulk.upsert.ts` 2, `inventory/issuance/rm/issuance.service.ts` 2,
  `inventory/rm/import/bulk/bulk.upsert.ts` 4, `purchase/internal/purchase.coverage.shared.ts` 2,
  `purchase/po/amend/amend.service.ts` 2, `purchase/po/po.service.ts` 5,
  `purchase/po/receipt/receipt.service.ts` 9, `rbac/position/position.service.ts` 1. Total 61.
  `CURRENT_TIMESTAMP`, `LOCALTIMESTAMP`, `CURRENT_DATE`: 0 in production SQL.

## Ownership

Inline run: one session writes every path, in task order. No parallel tracks.

| Track | Owner | Worktree / branch | May write | Must not write |
|---|---|---|---|---|
| contract | claude:claude-opus-5-5 | `bugfix/open-issues-batch` | `packages/shared/src/lib/decimal*.ts`, `packages/shared/src/purchase/{po,approval}/`, `packages/shared/src/forecast/forecast.schema.ts`, `packages/shared/src/inventory/fg/stock/` | `apps/web/`, `apps/api/src/` |
| be | claude:claude-opus-5-5 | `bugfix/open-issues-batch` | `apps/api/src/modules/application/`, `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/test/`, `apps/api/scripts/conventions/` | `apps/web/`, `packages/` |
| docs | claude:claude-opus-5-5 | `bugfix/open-issues-batch` | `apps/api/docs/`, `.agents/skills/backend-dev-flow/references/`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/backend-verify/`, `docs/reviews/`, this plan | `apps/*/src/`, `packages/` |

## Execution Context

- Execution mode: 1 (Full execution), user, 2026-10-24
- Transport: inline
- Orchestrator: none
- Doc author: claude:claude-opus-5-5 (this session)
- Doc reviewer: codex:gpt-6-luna (effort medium)
- Main executor (contract + be): claude:claude-opus-5-5 (this session)
- Parallel executors: none
- Code reviewer: codex:gpt-6-luna (effort medium)
- Review cap: 2 (Standard, flow §7)
- Finish: push + PR (user, 2026-10-24 12:04: "kerjakan sampai approved dan selesai mau ke PR"; was: stop before push)
- GitHub tracking: no
- Team mode: solo
- Contract SHA: n/a (inline, no frontend track)
- Fork SHA: n/a
- Base commit: dd016caa
- Environment: `apps/api/.env` → local dev DB (session zone UTC); `.env.test` → local `flamboyan_test` (session zone `Asia/Jakarta`), `REDIS_DB` from `.env.test`; one runner, no parallel tests

## Ledger

Format and writer: `docs/ai-development-flow.md` §7.

| Stage | Task | Agent:model | Commit in → out | Command | Exit | Evidence |
|---|---|---|---|---|---|---|
| plan | – | codex:gpt-6-luna | 1ed751c2 → 824774ca | PLAN r1 | 0 | `docs/reviews/2026-10-24-open-issues-batch-plan-r1.md`, REVISE, 2 medium fixed |
| plan | – | codex:gpt-6-luna | 824774ca → f9a2849d | PLAN r2 | 0 | `…-plan-r2.md`, REVISE, F1 F3 fixed, F2 rejected with probe |
| plan | – | codex:gpt-6-luna | f9a2849d → 9e61d179 | PLAN r3 closing round | 0 | `…-plan-r3.md`, REVISE F2 partly accepted, N3 rewritten; cap reached, user approved, mode 1 (44e75229) |
| task | T1 | claude:claude-opus-5-5 | 44e75229 → 078be0d0 | `bun test src/lib/decimal.test.ts src/purchase src/forecast` (RED 5 fail → 449 pass); `bun run --cwd packages/shared gate` | 0 | 909 pass; no lesson |
| task | T2 | claude:claude-opus-5-5 | 078be0d0 → 4ba38b0d | `bun test src/inventory/fg/stock` (RED 1 fail → 27 pass); `bun run --cwd apps/web typecheck` | 0 | no lesson |
| task | T3 | claude:claude-opus-5-5 | 4ba38b0d → bb81a718 | issuance-order + `inventory/rm/stock` in one run (RED 3 fail → 86 pass) | 0 | cause: FO-ALK row never deleted; no lesson |
| task | T4 | claude:claude-opus-5-5 | bb81a718 → 5b1c9b71 | race tests (RED 3 fail); `src/test/user src/test/rbac` 152 pass; lock removed → 3 fail (mutation check) | 0 | no lesson |
| task | T5 | claude:claude-opus-5-5 | 5b1c9b71 → 0a183747 | newer other group (RED 1 fail); file 3 runs 28 pass each | 0 | cause: unfiltered list, not order; no lesson |
| task | T6 | claude:claude-opus-5-5 | 0a183747 → e5e9a505 | RM adjust UTC test on `Asia/Jakarta` DB (RED drift 7 h → 28 pass); scan 0 lines; API tsc exit 0 | 0 | 73 edits, 18 files; no lesson |
| task | T7 | claude:claude-opus-5-5 | e5e9a505 → 6ff8d868 | `bun test src/test/conventions/r010.test.ts` (RED missing module → 3 pass); `check:conventions` 0 error; old `stock-ledger.ts` → 2 R010 errors | 0 | no lesson |
| task | T8 | claude:claude-opus-5-5 | 6ff8d868 → a97bb715 | L005 grep `R001–R009` → 0 left | 0 | no lesson |
| security | – | claude:claude-opus-5-5 | a97bb715 | backend-security-review | 0 | `docs/reviews/2026-10-24-open-issues-batch-security.md`, 0 findings, Status PASS |
| code | – | codex:gpt-6-luna | a97bb715 | CODE r1, slices A and B | 0 | `…-code-branch-r1-A.md` REVISE F1 rejected with evidence + guard test; `…-code-branch-r1-B.md` APPROVED |
| incident | – | claude:claude-opus-5-5 | a97bb715 → 123772c1 | `bun test r010.test.ts` started while the full API suite ran | 1 | full suite 5 fail (amend, reject); both files 61 pass alone; lesson L031 guard extended in `feature-execute` (123772c1, a7ab1d10) |
| code | – | codex:gpt-6-luna | 123772c1 | CODE r2 on fix diff | 0 | `…-code-branch-r2.md` APPROVED |
| verify | – | claude:claude-opus-5-5 | 123772c1 / 9bce0ac9 | `bun run test` alone (123772c1); `backend-verify --skip test` (9bce0ac9); web `test:ui` stock-condition, `test:logic` inventory | 0 | 3990 pass; bun, prisma, migrate, conventions, arch, typecheck, shared, parity, web, security ✅; web 5 + 267 pass |
