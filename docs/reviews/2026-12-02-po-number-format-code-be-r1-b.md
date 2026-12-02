# CODE review be r1, slice B — po-number-format

- Reviewed commit: `8878c33ba` (diff `950ab91f8..8878c33ba` of the slice files; includes the contract lock `e42831ab0`)
- Stage: CODE, track `be`, round 1, slice B of 3 (A contract and data, B allocation and approve or submit, C amend)
- Reviewer: Antigravity 1.5.20 through Orca 1.4.286 (`worker-start --agent antigravity`, detached review worktree `po-number-format-review-be`), model `gemini-4-neon-xhigh`
- Builder: Claude Code `claude-opus-5-5` (Orca worker); orchestrator Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_2430d6055ff3`, dispatch `ctx_aac68935c932`, message `msg_4d896730bba2`
- Slice files:
  - `apps/api/src/modules/application/purchase/internal/purchase-order-number.shared.ts`
  - `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts`
  - `apps/api/src/modules/application/purchase/internal/purchase-document-number.shared.ts`
  - `apps/api/src/modules/application/purchase/po/approval/approval.service.ts`
  - `apps/api/src/test/purchase/po/po.number-format.test.ts`
  - `apps/api/src/test/purchase/po/po.approval.test.ts`
  - `apps/api/src/test/purchase/po/po.date-rule.test.ts`
  - `apps/api/src/test/purchase/po/po.decision.routes.test.ts`
  - `apps/api/src/test/purchase/po/po.flag-off-publish.test.ts`
  - `apps/api/src/test/purchase/po/po.publish-races.test.ts`
  - `apps/api/src/test/purchase/po/po.service.test.ts`

## Reviewer reply (verbatim)

```text
Verdict: REVISE
Summary: Reviewed all 11 files in Slice B at commit 8878c33ba against the module docs, plan (T4/T7/T8/T9, N1-N9), and backend rule catalog. The allocation, lock order, idempotency replay, and T7 test coverage are largely solid, with 1 medium bug in `isPurchaseOrderNumberHeld` (matching a PO's own current number violates BR10 on legacy fragrance date alignment) and 2 low findings (missing-row fallback in `lockPurchaseOrderNumberSequence` and test cleanup/finally-await hygiene).

Findings:
- id: BB-1
  severity: medium
  rule: - (BR10, docs/modules/purchase/po-number-format/README.md, flow.md:108-114)
  path: apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:717-730
  evidence: `isPurchaseOrderNumberHeld` runs `WHERE (registry.series_key = $1 AND registry.series_value = $2 AND registry.po_id <> $3) OR registry.po_number = $4`. The second disjunct omits a filter excluding this PO's own current row (`retired_at IS NULL` / `current_po_id = held.poId`), contradicting its own JSDoc at line 714 ("for this PO: one of its retired numbers") and breaking BR10 in `amend.service.ts:78-89`. Scenario: fragrance PO A (prefix `FOM`, `ORDERED`, no receipt/QC incoming, legacy mismatched date as documented in `README.md:108` and AC25) has `po_date = 2026-09-22` and current `po_number = "FOM20092026-026"` with no other PO holding `026` in `FOM:2026` and `last_value = 27` (or `999`). Input: `PATCH /:slug/amend` moving `po_date` to `2026-09-20` with no `po_number_change` (which `ui.md:138` previews as keeping `FOM20092026-026`). Actual result: `kept` is `"FOM20092026-026"`, `isPurchaseOrderNumberHeld` matches PO A's own current registry row and returns `true`, so `resolveAmendNumber` falls through to `allocatePurchaseOrderNumber`, retiring `FOM20092026-026`, advancing `last_value` to `28`, and issuing `FOM20092026-028` (or failing with 409 `PURCHASE_ORDER_NUMBER_EXHAUSTED` when `last_value = 999`). Expected result per BR10 and `flow.md:111`: because `FOM20092026-026` is not a retired number of PO A and no other PO holds `026`, PO A keeps `FOM20092026-026`, `po_date` updates to `2026-09-20`, nothing is retired, and `last_value` stays unchanged.
  fix: Narrow the `po_number` disjunct at `apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:726` to exclude this PO's own current row: `OR (registry.po_number = ${held.poNumber} AND (registry.po_id <> ${held.poId} OR registry.retired_at IS NOT NULL))` (equivalently `AND registry.current_po_id IS DISTINCT FROM ${held.poId}`), and add a service test covering a same-year fragrance `po_date` move that aligns with the stored number's date part.
- id: BB-2
  severity: low
  rule: D14
  path: apps/api/src/modules/application/purchase/internal/purchase-order.shared.ts:695-710
  evidence: `lockPurchaseOrderNumberSequence` ends with `return locked?.last_value ?? 0;` after `SELECT last_value ... FOR UPDATE`. Rule D14 (`rules/data.md:322`) requires treating a missing `FOR UPDATE` row as an error rather than zero because a missing row holds no lock. The comment at line 708 ("a caller that moves last_value updates it (P2025 if it is gone)") also does not apply to the two callers in `amend.service.ts:65` and `:82`, which take the lock without updating `last_value`. Low severity because no application code deletes from `purchase_order_number_sequences` (D11).
  fix: Throw a business error (`ConflictError` or `ValidationError`) when `locked === undefined` instead of falling back to `0`, matching the guard that the removed `lockPurchaseDocumentSequence` had.
- id: BB-3
  severity: low
  rule: T06, T07
  path: apps/api/src/test/purchase/po/po.approval.test.ts:35-55,247-279
  evidence: Two test-hygiene gaps in Slice B tests: (1) `po.approval.test.ts:35-55` (`cleanupFixtures`) and `po.decision.routes.test.ts:43-63` (`cleanup`) never remove the `purchase_order_number_sequences` rows created by their approval/publish tests (`('POL', <wall-clock today>)` in `po.approval.test.ts`, where test N3 at line 241 had to add an ad-hoc `deleteMany` and then leaves `last_value = 2`..`4` behind; and `('POL', '20261115')` in `po.decision.routes.test.ts`). (2) In both `po.approval.test.ts:260-264` (N3) and `po.number-format.test.ts:417-421` (AB2), `await approving` / `await calls` is placed after the `finally` block; if polling throws inside `try`, `finally` commits and closes `holder` without awaiting the in-flight approval calls, so they can outlive the test and race `afterEach` cleanup (unlike `po.publish-races.test.ts:141-150`).
  fix: Clean up the created `purchaseOrderNumberSequence` rows in `po.approval.test.ts` `cleanupFixtures` and `po.decision.routes.test.ts` `cleanup`, and move `await approving` / `await calls` inside `finally` (after releasing `holder`) in `po.approval.test.ts` and `po.number-format.test.ts`.

Verify after merge:
- Post-merge contract tightening in T16 (`packages/shared/src/purchase/po/amend/amend.schema.ts` and `po-date-rule.ts`): make `idempotency_key` required and remove root `po_number` and legacy manual number helpers after `fe` merges (plan N4, N6, T16).
- N8/N9 resend error-code parity between `approval.service.ts` (`submitPurchaseOrder`, `approvePurchaseOrder`) and `apps/web` command hooks (`use.po.ts`, `use.po-command.ts`), plus dialog error mapping for `PURCHASE_ORDER_NUMBER_EXHAUSTED`, `PURCHASE_FRAGRANCE_PREFIX_NOT_SET`, and `PURCHASE_ORDER_NUMBER_TAKEN` (AC59-AC61, plan N7-N9).
- Full `backend-verify`, `frontend-verify`, and `bun scripts/check-parity.ts --strict` on the integrated branch (plan N7).

Coverage:
- Verified `HEAD` is `8878c33ba` and inspected `git diff 950ab91f8..8878c33ba` plus full contents of all 11 Slice B files: `purchase-order-number.shared.ts`, `purchase-order.shared.ts`, `purchase-document-number.shared.ts`, `approval.service.ts`, `po.number-format.test.ts`, `po.approval.test.ts`, `po.date-rule.test.ts`, `po.decision.routes.test.ts`, `po.flag-off-publish.test.ts`, `po.publish-races.test.ts`, and `po.service.test.ts`.
- Read `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, `docs/conventions/testing-policy.md`, `docs/modules/purchase/po-number-format/{README,data,flow,api,ui}.md`, `docs/plans/2026-12-02-po-number-format.md`, `docs/reviews/2026-12-02-po-number-format-be-security.md`, and backend rule references (`rules.md`, `data.md`, `typescript-code.md`, `testing.md`, `security.md`).
- Checked supporting callers/contracts (`po-number-series.ts`, `po.schema.ts`, `purchase-request-replay.shared.ts`, `approval.controller.ts`, `approval.route.ts`, `amend.service.ts`, `purchase.coverage.shared.ts`, `po.service.ts`, `env.ts`, `schema.prisma`, `20261202041237_po_number_format/migration.sql`, `20261125050202_purchase_order_numbers/migration.sql`) and verified via `git grep` that no dangling callers remain for removed PO sequence helpers.
- Integrity checks: Idempotency (S11, T08) verified across `approval.service.ts`, `po.number-format.test.ts` (AC57, AC58, AC69), and `po.flag-off-publish.test.ts`; Race conditions and lock order (D12-D14, T07) verified across `allocatePurchaseOrderNumber`, `lockPurchaseOrderNumberSequence`, `approval.service.ts` (`submitPurchaseOrder`, `approvePurchaseOrder`), `po.number-format.test.ts` (AB2), and `po.approval.test.ts` (N3); N+1 (D09) verified by hand across all Slice B production functions (constant bounded queries, no `await` in loops); BR1-BR8, BR10, BR14, BR16 and T7 ACs (AC1-AC13, AC15-AC16, AC38, AC47-AC49, AC51, AC57-AC58, AC69-AC71 order, AC74, AB1-AB2, N3) audited against tests.

Limitations:
- Did not execute tests, `typecheck`, `check:conventions`, `check:arch`, or `check:security` (read-only code review per task rule 5); relied on `docs/reviews/2026-12-02-po-number-format-be-security.md` for gate run evidence.
- Audited only Slice B (11 files); AC14 (`env.test.ts`) and files belonging to Slices A and C (including full audit of `amend.service.ts`, `po.service.ts`, `migration.sql`, and `@erp/shared` schemas) are covered by the other review slices.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict REVISE: 0 high, 1 medium, 2 low. Each claim was checked against the code at `8878c33ba` before the disposition. The fix batch goes to the be worker; round 2 reviews the delta.

| ID | Severity | Disposition | Evidence and fix |
|---|---|---|---|
| BB-1 | medium | Accepted | `purchase-order.shared.ts:726`: the `po_number` disjunct also matches the PO's own current row, so a fragrance date move whose kept text equals the current number (legacy date mismatch, AC25) allocates a new number; BR10 keeps it. Fix: exclude the PO's own current row (`current_po_id IS DISTINCT FROM` the PO, or `po_id <> PO OR retired_at IS NOT NULL`). Test: a same-year fragrance move onto the date part of the stored number keeps the number, retires nothing, `last_value` unchanged |
| BB-2 | low | Accepted | `purchase-order.shared.ts:709` returns 0 for a missing locked row (D14). Fix: throw when the `FOR UPDATE` read returns no row; correct the comment |
| BB-3 | low | Accepted | Test hygiene: clean the sequence rows in `po.approval.test.ts` and `po.decision.routes.test.ts`; await the in-flight calls inside `finally` after the holder release in `po.approval.test.ts` (N3) and `po.number-format.test.ts` (AB2) |
