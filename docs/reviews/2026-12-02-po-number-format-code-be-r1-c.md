# CODE review be r1, slice C — po-number-format

- Reviewed commit: `8878c33ba` (diff `950ab91f8..8878c33ba` of the slice files; includes the contract lock `e42831ab0`)
- Stage: CODE, track `be`, round 1, slice C of 3 (A contract and data, B allocation and approve or submit, C amend)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-be`), model `gemini-4-neon-xhigh`
- Builder: Claude Code `claude-opus-5-5` (Orca worker); orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_a90c8d8b1e6c`, dispatch `ctx_67a865698ed5`, message `msg_ced2739456f3`
- Slice files:
  - `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`
  - `apps/api/src/modules/application/purchase/po/amend/amend.controller.ts`
  - `apps/api/src/modules/application/purchase/po/amend/amend.utils.ts`
  - `apps/api/src/modules/application/purchase/internal/purchase-request-replay.shared.ts`
  - `apps/api/src/modules/application/purchase/po/approval/decision-request.shared.ts (moved; removed at 8878c33ba)`
  - `apps/api/src/modules/application/purchase/internal/purchase-order.mapper.shared.ts`
  - `apps/api/src/modules/application/purchase/po/po.service.ts`
  - `apps/api/src/test/purchase/po/amend/amend.number.test.ts`
  - `apps/api/src/test/purchase/po/amend/amend.number.routes.test.ts`
  - `apps/api/src/test/purchase/po/amend/amend.replay.routes.test.ts`
  - `apps/api/src/test/purchase/po/amend/amend.service.test.ts`
  - `apps/api/src/test/purchase/po/po.number-locks.test.ts`
  - `apps/api/src/test/purchase/po/po.detail-number.test.ts`
  - `apps/api/src/test/integration/purchase-order.routes.test.ts`
  - `apps/api/src/test/inventory/rm/supplier-currency.races.test.ts`
  - `apps/api/src/test/purchase/po/po-discount.fixture.ts`
  - `apps/api/src/test/purchase/po/po.charge-choices.test.ts`
  - `apps/api/src/test/purchase/po/po.detail-extras.test.ts`
  - `apps/api/src/test/purchase/po/po.discount.routes.test.ts`
  - `apps/api/src/test/purchase/po/po.routes.test.ts`
  - `apps/api/src/test/qc/incoming/incoming.coverage.test.ts`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Reviewed all 21 files of Slice C at commit 8878c33ba (amend number step, replay helper move, detail number_series, and all 14 test files). The lock order (D14), idempotency replay (S11), N+1 profile (D09), resend error-code ordering (N9), and authorization gates (S01/S05) are sound, except for one medium bug in amend date comparison where same-day ISO timestamps trigger irreversible PO renumbering.

Findings:
- id: BC-1
  severity: medium
  rule: BR9, BR10, BR11, BR12 (H02)
  path: apps/api/src/modules/application/purchase/po/amend/amend.service.ts:27
  evidence: `sameDay` compares epoch milliseconds (`(left?.getTime() ?? null) === (right?.getTime() ?? null)`), and lines 124-126 assign `requestedPoDate = new Date(body.po_date)` without truncating to UTC midnight. `RequestPurchaseOrderAmendSchema.po_date` uses `zDate`, which explicitly accepts ISO timestamps with time-of-day (e.g., `"2026-12-03T10:30:00.000Z"` or `"2026-12-03T14:00:00+07:00"`), while Postgres `@db.Date` returns UTC midnight (`2026-12-03T00:00:00.000Z`). Scenario 1 (LOCAL/IMPORT, BR9/BR11): amending a `LOCAL` PO (`POL20261203001`, `po_date = 2026-12-03`) with `po_date: "2026-12-03T10:30:00.000Z"` sets `poDateChanged = true`, allocates `POL20261203002`, permanently retires `POL20261203001`, advances `POL:20261203` `last_value`, logs `tanggal 2026-12-03→2026-12-03`, and stores `after.po_date = "2026-12-03T10:30:00.000Z"` while Postgres stores unchanged `2026-12-03`. Scenario 2 (FRAGRANCE, BR10/BR11): amending `FOM22092026-026` (`po_date = 2026-09-22`) with `po_date: "2026-09-22T10:30:00.000Z"` sets `poDateChanged = true`, builds `kept = "FOM22092026-026"`, hits `isPurchaseOrderNumberHeld` on the PO's own current registry row (`OR registry.po_number = 'FOM22092026-026'`), and falls through to `allocatePurchaseOrderNumber`, retiring `FOM22092026-026` and allocating a new fragrance number. Scenario 3 (BR12/AC41): sending `po_date: "2026-11-26T10:30:00.000Z"` with `po_number_change: { mode: "AUTOMATIC" }` on a `2026-11-26` PO falsely rejects with 422 `"Format baru hanya bisa dipilih tanpa mengubah Tanggal PO"`. Scenario 4 (BR15): sending a same-day timestamp on a `PARTIALLY_RECEIVED` PO with an ETA change falsely rejects with 422 `STATUS` block.
  fix: Normalize calendar dates (`po_date` and `expected_delivery_date`) to UTC midnight (`const utcDay = (value: Date): Date => new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));`) at lines 124 and 338, compare UTC calendar days in `sameDay`, and add regression tests for same-day ISO timestamps (LOCAL no-op, FRAGRANCE no-op, and `AUTOMATIC` allowed).

- id: BC-2
  severity: low
  rule: T06
  path: apps/api/src/test/purchase/po/po.number-locks.test.ts:56
  evidence: `cleanup()` deletes `loggingActivity` rows with `where: { email: EDITOR }`, but `amend` (line 126) passes `system` (`email: ACTOR = "number-locks@test.local"`) as `actor`, and `amend.service.ts:534` writes the activity log under `auditIdentityOf(actor)` (`ACTOR`). Activity log rows created by AB3, AB10, AB12, and AB13 remain uncleaned after each test.
  fix: Change line 56 to `await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, EDITOR] } } });` (matching `amend.number.test.ts:68`).

- id: BC-3
  severity: low
  rule: T11
  path: apps/api/src/test/purchase/po/amend/amend.number.routes.test.ts:293
  evidence: README `AB8` specifies both the 409 rejection cases (AC32, AC42, both tested at lines 293 and 314) and the positive boundary "A value of a retired number of this PO stays valid on another date when the text is new". No test in `amend.number.test.ts` or `amend.number.routes.test.ts` exercises saving `po_number_change: { mode: "MANUAL", sequence: "026" }` on a new date when this PO holds a retired number with value `026` on an earlier date (proving `isPurchaseOrderNumberHeld`'s `po_id <> po.id` clause does not over-reject).
  fix: Add a test case in `amend.number.routes.test.ts` (or `amend.number.test.ts`) where a fragrance PO with retired `FOM22092026-026` and current `FOM20092026-026` saves `po_date: "2026-09-21"` with `po_number_change: { mode: "MANUAL", sequence: "026" }` and receives 200 with `FOM21092026-026`.

- id: BC-4
  severity: low
  rule: -
  path: apps/api/src/test/purchase/po/amend/amend.number.test.ts:149
  evidence: `holdRetired` (lines 149-154) was added in this diff and is never called anywhere in `amend.number.test.ts`.
  fix: Remove the unused `holdRetired` helper from `amend.number.test.ts`.

Verify after merge:
- Task T16 post-merge contract tightening: remove root `po_number` from `RequestPurchaseOrderAmendSchema`, make `idempotency_key` required, remove `ManualPurchaseOrderNumberSchema` and `purchaseOrderNumberYyyymm` from `po-date-rule.ts`, and update `amend.service.ts` / `amend.number.routes.test.ts` accordingly.
- Compare the built amend resend error-code list (`N8`/`N9`) against the `apps/web` amend hook (`T11`) and run `bun scripts/check-parity.ts --strict` plus `apps/web` typecheck after merging the `fe` track.
- Verify UI consumption of `number_series`, `retired_po_numbers`, `po_number_change`, and `idempotency_key` replay (AC23, AC40, AC46, AC52, AC55, AC62, AC63, AC65, AC66, AC68, AC72, AC73).

Coverage:
- Verified HEAD equals `8878c33ba` and working tree is clean.
- Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/conventions/testing-policy.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `backend-code-review`, `backend-database`, `backend-security-review`, `docs/modules/purchase/po-number-format/{README,data,flow,api}.md`, `docs/plans/2026-12-02-po-number-format.md`, `docs/reviews/2026-12-02-po-number-format-be-security.md`, and `code-be-C.diff`.
- Opened and reviewed every Slice C file in full: `amend.service.ts`, `amend.controller.ts`, `amend.utils.ts`, `purchase-request-replay.shared.ts` (and removal of `decision-request.shared.ts`), `purchase-order.mapper.shared.ts`, `po.service.ts`, `amend.number.test.ts`, `amend.number.routes.test.ts`, `amend.replay.routes.test.ts`, `amend.service.test.ts`, `po.number-locks.test.ts`, `po.detail-number.test.ts`, `integration/purchase-order.routes.test.ts`, `supplier-currency.races.test.ts`, `po-discount.fixture.ts`, `po.charge-choices.test.ts`, `po.detail-extras.test.ts`, `po.discount.routes.test.ts`, `po.routes.test.ts`, `incoming.coverage.test.ts`.
- Cross-checked supporting contracts/dependencies (`amend.route.ts`, `amend.schema.ts`, `po-number-series.ts`, `po-date-rule.ts`, `po.schema.ts`, `boundary.ts`, `purchase-order-number.shared.ts`, `purchase-order.shared.ts`, `approval.service.ts`, `idempotency.ts`, `activity-logger.ts`, `validator.ts`, `migration.sql`, `schema.prisma`).
- Audited all three integrity classes: idempotency (`S11`, `T08`: scope, canonical hash, lookup-before-state, replay without duplicate log, conflict 409, parallel replay, per-actor scope), race conditions and lock order (`D12`-`D14`, `T07`: PO/supplier -> items -> RM -> WO -> supplier_materials -> sequence -> registry triggers with owner-row-first locks; AB3, AB4, AB10, AB12, AB13), and N+1 (`D09`, `T09`: detail `number_series` uses already-loaded supplier, list rows omit it, `po.detail-number.test.ts:287`).
- Audited N9 error-code ordering before vs after `findDecisionReplay`, N6 `idempotency_key` updates across all API amend callers, and BR9–BR17 / AC17–AC35, AC37, AC39–AC45, AC50, AC53, AC56, AC64, AC67 / AB1, AB3–AB10, AB12–AB13 coverage.

Limitations:
- Read-only static review per task rules: no tests, typecheck, `check:conventions`, `check:arch`, `check:parity`, or `check:security` commands were run; gate results rely on `docs/reviews/2026-12-02-po-number-format-be-security.md`.
- Review scope is Slice C only; contract/migration files (`T4`) and approval/generator/env files (`T7`) were inspected only as dependencies and are reviewed in Slices A and B.
- `apps/web` is not merged on this branch.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 3 low. Each claim was checked against the code at `8878c33ba` before the disposition. The fix batch goes to the be worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| BC-1 | medium | Accepted | `amend.service.ts:27,124`: `zDate` accepts an ISO timestamp, and `sameDay` compares milliseconds, while `@db.Date` stores the UTC day. A same-day timestamp counts as a date move: an irreversible renumber (BR9, BR10, BR11), a false 422 for AUTOMATIC (BR12), a false change block (BR15). Before this branch the same slip only rewrote the date. Fix: normalize `po_date` and `expected_delivery_date` to the UTC day, as Postgres stores them; compare UTC days; build the number and the series period from the normalized date. Tests: same-day timestamp keeps the number for LOCAL and fragrance, and AUTOMATIC stays allowed |
| BC-2 | low | Accepted | `po.number-locks.test.ts:56` deletes logs of `EDITOR` only; the amend logs under `ACTOR`. Fix as proposed |
| BC-3 | low | Accepted | AB8 positive boundary has no test: a retired value of this PO on another date with a new text saves. Fix: add the test |
| BC-4 | low | Accepted | `amend.number.test.ts:149` `holdRetired` is unused. Fix: use it in the BC-3 test or remove it |
