# CODE review r2 — warehouse-transfer, track be

- Reviewed commit: `30be4568d` (delta `ac023b422..30be4568d`, 19 files)
- Builder: `claude:sonnet`. Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).
- Round: 2 of 5. Verdict: APPROVED. Findings: 2 low. The track CODE review gate is closed.
- Track checks of the worker on `30be4568d`: API gate 0, warehouse 355, integration 337, middleware 209, shared 1649, build 0, parity 0.

## Accepted risks (low only)

- R2-F1: two unused test imports. R2-F2: one test title names a parallel case its body does not run (the parallel case exists in its own block). Test-only; no new round.

## Reply

Verdict: APPROVED
Summary: All 22 accepted findings from round 1 (3 high, 13 medium, 6 low) are resolved at commit `30be4568d`, including strict `expected_version` enforcement in both `transfer.route.ts` and `assertVersion`, the LOSS-only decider CHECK migration (`20261122030000_stock_transfer_loss_decider_check`), `FinishGood.deleted_at` filtering, `writeEvent` P2002 handling, locked `warehouse.service.ts` `clean()`, and the test/race/act-as fixes. The test adapters (`transfer-api.ts` and `callV`) stay strictly in test code while production routes and services enforce `expected_version` unconditionally and dedicated tests exercise missing/stale versions via `rawTransfers` and raw `call`. No high or medium findings remain; two minor low-severity cleanup items are noted below.

Findings:
- id: R2-F1
  severity: low
  rule: -
  path: apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts:3; apps/api/src/test/warehouse/warehouse.service.test.ts:12
  evidence: The delta adds two unused imports: `rawTransfers` in `transfer.draft.service.test.ts:3` (`import { transfers as transferService, rawTransfers } from "../../fixtures/transfer-api.js";`) and `holdWarehouseLock` in `warehouse.service.test.ts:12` (`import { holdLock, holdWarehouseLock, waitForLockWaiters } from "../fixtures/race.js";`, where both lock tests at lines 458 and 496 call `holdLock`).
  fix: Remove the unused `rawTransfers` and `holdWarehouseLock` bindings from those two import statements.

- id: R2-F2
  severity: low
  rule: T06
  path: apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts:636
  evidence: Part 1 of B4-F4 added the missing parallel-identical `Promise.all` coverage in a new `describe` block at lines 848-898 (closing the T08 gap), but the existing loop test title at line 636 still reads `` `${c.name}: replay is replayed true with one effect; another payload is IDEMPOTENCY_CONFLICT; parallel identical calls run once` `` even though its body (lines 637-648) runs only sequential calls (`first`, `second`, `tweak`).
  fix: Drop `; parallel identical calls run once` from the test title at line 636 so each test title matches its body.

Coverage:
- `/private/tmp/warehouse-transfer/code-be-r2/prev.md` (lines 1-291, full)
- `/private/tmp/warehouse-transfer/code-be-r2/delta.diff` (lines 1-1284, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md` (lines 1-197, full)
- Context files read at commit `30be4568d` in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-be`:
  - `apps/api/prisma/migrations/20261122030000_stock_transfer_loss_decider_check/migration.sql` (full)
  - `apps/api/prisma/migrations/20261121130100_stock_transfers/migration.sql` (lines 320-359)
  - `packages/shared/src/warehouse/transfer/transfer.schema.ts` (lines 1-150)
  - `apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (full)
  - `apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts` (full)
  - `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 100-678)
  - `apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (lines 100-210)
  - `apps/api/src/modules/application/warehouse/transfer/carry/carry.service.ts` (full)
  - `apps/api/src/modules/application/warehouse/warehouse.service.ts` (lines 280-387)
  - `apps/api/src/modules/application/qc/handover/handover.route.ts` (lines 1-65)
  - `apps/api/src/test/fixtures/transfer-api.ts` (full)
  - `apps/api/src/test/fixtures/transfer.ts` (full)
  - `apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (lines 100-215)
  - `apps/api/src/test/warehouse/transfer/transfer.carry.service.test.ts` (lines 100-146)
  - `apps/api/src/test/warehouse/transfer/transfer.carry.worker.test.ts` (full)
  - `apps/api/src/test/warehouse/transfer/transfer.cross-module.test.ts` (lines 1-60)
  - `apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` (full)
  - `apps/api/src/test/warehouse/transfer/transfer.policy.routes.test.ts` (full)
  - `apps/api/src/test/warehouse/transfer/transfer.policy.service.test.ts` (lines 90-129)
  - `apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` (lines 1-115, 610-710, plus full delta hunks)
  - `apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts` (lines 1-105)
  - `apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-270, plus full delta hunks)
  - `apps/api/src/test/warehouse/warehouse.service.test.ts` (lines 1-50, 440-513)
  - `tsconfig.base.json` (full), `apps/api/tsconfig.json` (full), `apps/api/scripts/check-conventions.ts` (full)

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun test`, `bun run typecheck`, `check:conventions`, `check:arch`, `check:security`, `prisma migrate status`, or `git` commands; verification is based on static analysis of `delta.diff` and the checked-out files at commit `30be4568d`.
