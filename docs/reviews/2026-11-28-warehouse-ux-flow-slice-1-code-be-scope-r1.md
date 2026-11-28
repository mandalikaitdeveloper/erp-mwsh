# CODE review r1 — ux-flow slice 1, track be, Outlet scope change (T9, T23, T24, T25, fixes)

- Reviewed commit: 3706272a7 (delta `git diff 998dfdd62..3706272a7 -- apps/api packages/shared`)
- Reviewer: codex:gpt-6-luna medium (five slices). The AGY fallback reached its quota (resets in about 7 days) before it answered.

## be-3a — reply (verbatim, msg_0eedab7d4469)

Verdict: REVISE
Summary: Reviewed commit 3706272a7 and the requested controller, route, service, and lock-order documentation. Found a concurrency defect in the create lock path. The findings below need correction before approval.

Findings:
- id: F1
  severity: high
  rule: D14
  path: apps/api/src/modules/application/outlet/outlet.service.ts:81
  evidence: resolveSupplyWarehouses selects matching warehouse rows FOR SHARE, but does not verify that every requested slug was returned before continuing; PostgreSQL row locks skip missing rows, so concurrent creation of a Warehouse with that slug can race past the subsequent lookup/insert path (the SELECT and ORM lookup are separate statements).
  fix: Establish the locking/read check atomically for requested slugs, and ensure no missing or out-of-scope row can become eligible between the FOR SHARE statement and validation; add held-lock concurrency coverage.

Coverage: controller, route, service diffs and flow.md Outlet supply save/Lock order; commit hash verified.
Limitations: Did not inspect tests or rules catalog because task step sequence ended after the specified files; did not run tests.

## be-3b — reply (verbatim, msg_f3ca4a8ce8ee)

Verdict: APPROVED. Summary: [Certain] Reviewed the requested test diffs for T24, SEC-6..SEC-9, AC30/AC31, scope, lock race, and body limits; found no review findings. Coverage: outlet.create-race.test.ts, outlet.routes.test.ts, outlet.security.routes.test.ts, and outlet.service.test.ts diffs; no tests were run. Findings: none. Limitations: implementation files, referenced flow/rules, and runtime behavior were not checked.

## be-4a — reply (verbatim, msg_975f9507e993)

Verdict: REVISE
Summary: Review found a lock-order regression when promoting unchanged outlets. The diff and flow requirements were checked; tests were not run as instructed.

Findings:
- id: F1
  severity: high
  rule: D14
  path: apps/api/src/modules/application/warehouse/outlet-supply/outlet-supply.service.ts:112
  evidence: Newly included primaryIds are read and locked with rowsOfOutlets, while  already holds the Warehouse FOR SHARE lock. The flow requires locks only for added ∪ removed and states no Outlet lock may precede a conflicting Warehouse lock; when primary update touches outlets, this reverses the documented writer sequence against another writer holding Outlet then requiring warehouse key-share for FK writes.
  fix: Align promotion locking with the approved lock order and update the flow with a race-safe protocol before expanding the lock set.

Coverage: Reviewed the requested controller diff, outlet supply service diff, warehouse service diff, and outlet save flow including Lock order.
Limitations: Did not inspect test diffs or run tests; requested review scope focused on three code diffs and the specified flow excerpt.

## be-4b — reply (verbatim, msg_1bb58adf9e87)

Verdict: APPROVED
Summary: Reviewed the requested four diffs at commit 3706272a7. No findings in scope.
Findings: None.
Coverage: Reviewed all four specified test diffs for AC33, AC14, AC9, authorization and scope assertions, lock races, contract direction, and behavior-based checks.
Limitations: Did not inspect warehouse.service.test.ts changes or execute tests, per scope and instruction.

## be-5 — reply (verbatim, msg_bfc781de0457)

Verdict: REVISE. Summary: Schema changes add validation and field stripping, but this slice violates the documented breaking contract and tests do not validate the required single primary field transition. Findings: F1 medium H06 packages/shared/src/outlet/outlet.schema.ts:37 — RequestOutletSchema still requires supply_warehouse_slugs while new field is optional; this does not implement C10's required primary_warehouse_slug replacing supply_warehouse_slugs, and simultaneous migration-era API is explicitly incompatible with contract. Fix contract atomically and update apps/web consumers. Coverage: HEAD and all four diffs plus API contract section; validation/tests reviewed. Limitations: runtime authorization, routes, locks, activity logging, and AC behavior outside these shared files were not inspected; no tests run per instruction.

## Dispositions

- be-3b, be-4b: APPROVED.
- be-3a F1 (high → low): **accepted as low**. The Warehouse lock (`SELECT id … FOR SHARE`) and the read (`tx.warehouse.findMany`) are two statements in `outlet.service.ts` resolveSupplyWarehouses; a Warehouse committed between them is read without a lock. The window needs a new Warehouse with the requested slug created and soft-deleted in parallel; impact: an Outlet linked to a just-created Warehouse. Fix: one locked read.
- be-4a F1 (high): **rejected**. `primaryIds` ⊆ `requested` ⊆ `lockIds`; `lockIds` is locked `FOR UPDATE` in one sorted statement before any read or write of supply rows (`outlet-supply.service.ts:71-75`, comment at `:108`). The order is Warehouse `FOR SHARE`, then Outlet `FOR UPDATE`, as `flow.md` → Lock order states. `rowsOfOutlets` only reads rows of locked Outlets.
- be-5 F1 (medium): **rejected**. The additive window is the approved plan: N7 (`RequestOutletCreateSchema` accepts exactly one of the two fields), N8 and task T28 drop `supply_warehouse_slugs` after both tracks merge (L246). C10 describes the end state after T28.
