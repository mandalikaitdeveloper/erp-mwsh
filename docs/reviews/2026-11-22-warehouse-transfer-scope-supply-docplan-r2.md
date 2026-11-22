# DESIGN+PLAN review r2 — warehouse transfer scope and supply

- Reviewed commit: `dbe997b1d`. Verdict: REVISE. 2 medium (S2-F1, S2-F2), 2 low. All accepted; fixed in `571861706`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:claude-opus-5-5` (doc author agent).

## Reply

Verdict: REVISE
Summary: [Certain] Round 1 findings S1-F2, S1-F4, S1-F5, S1-F6, S1-F8, and S1-F9 are fixed, and the per-side transfer scope mapping, lock-before-replay ordering, and new AC math are solid. Two medium defects remain in the Round 2 delta: `supply/flow.md` still allows `PUT /api/app/warehouse/:slug` to narrow `type` in a way that breaks BR2 and ASSUMPTION A8 for kept/existing supply relations, and `T14` omits `permission-level-control.tsx` while `transfer/ui.md` and `N5` leave the `"Pilih sisanya"` button unblocked for legacy AC51 Roles.

Findings:
- id: S2-F1
  severity: medium
  rule: D12, D14, module-documentation
  path: docs/modules/warehouse/supply/flow.md:28-36; docs/modules/warehouse/supply/api.md:27-28; docs/modules/warehouse/supply/README.md:88,199-201
  evidence: `supply/README.md:88` (BR2) requires both Warehouses of a relation to share at least one type, and the delta's `ASSUMPTION A8` (`supply/README.md:199-201`) states that update relation checks use the next `stock_role` and `type` against the relations that remain after the request. However, `supply/flow.md:30` (step 5) checks `nextType` only against partners in non-empty relation fields of the request, `supply/flow.md:32` (step 7) runs only when `nextRole` is not `STANDARD`, and `supply/flow.md:36` states "A request without a relation field keeps today's order, plus step 7 for a role change (BR6)" (today's `apps/api/src/modules/application/warehouse/warehouse.service.ts:255-259` checks only open transfers via `assertNoOpenTransfer`, not `warehouse_supplies`). If Warehouse B (`[RAW_MATERIAL, FINISH_GOODS]`) is supplied from A (`[RAW_MATERIAL]`): (1) `PUT /api/app/warehouse/b` with `{ type: ["FINISH_GOODS"] }` (no relation field) succeeds and leaves `A (RM) → B (FG)` with zero shared types; (2) `{ type: ["FINISH_GOODS"], supplies_to_warehouse_slugs: ["f"] }` (keeping `supplied_from: [A]`) also passes step 5 and leaves `A (RM) → B (FG)`; (3) concurrent `type`-narrowing updates on A and B (both initially `[RM, FG]`) lock only their own row and can both commit disjoint types.
  fix: Specify in `supply/flow.md` (steps 3, 7, and line 36), `supply/api.md:27-28`, `supply/README.md`, and `T7` that whenever `data.type` removes any type from `locked.type`, `update` locks the Warehouses of all remaining (non-replaced) supply rows in sorted id order together with the edited row and verifies that every remaining partner still shares at least one type with `nextType`, refusing with 409 `WAREHOUSE_HAS_SUPPLY` (naming the related Warehouses, mirroring `WAREHOUSE_HAS_TRANSFER` at `warehouse.service.ts:255-259`) otherwise. Add a service test case in `T7` (e.g. under AC11/AC12).

- id: S2-F2
  severity: medium
  rule: feature-plan (Files, Task rules), module-documentation
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:69,133-136; docs/modules/warehouse/transfer/ui.md:332
  evidence: The Round 2 delta in `transfer/ui.md:332`, `plan T14:69`, and `plan N5:133-135` specifies that while step 1 is `"Belum diatur"`, "an unticked checkbox, 'Pilih semua', and every level other than none are disabled; a ticked checkbox stays enabled and can be cleared". Two gaps exist against the actual components: (1) `apps/web/src/features/rbac/role/components/permission-level-control.tsx:12-38` accepts only a single `disabled?: boolean` prop applied to all four radio options (`"none"`, `"view"`, `"manage"`, `"full"`), so disabling non-`"none"` levels while keeping `"none"` enabled requires editing `permission-level-control.tsx`, which is omitted from `T14` `Files`. (2) `apps/web/src/features/rbac/role/components/permission-scope-panel.tsx:52-54` renders the bulk button as `"Pilih sisanya"` whenever `someOn && !allOn` — the exact state of a legacy AC51 Role holding `warehouse:transfer:send` — and clicking it calls `togglePermissionScope(selected, keys)`, which adds all 7 remaining transfer keys. Naming only `"Pilih semua"` leaves `"Pilih sisanya"` unblocked for AC51 Roles.
  fix: Add `apps/web/src/features/rbac/role/components/permission-level-control.tsx` to `T14` `Files`. Clarify in `transfer/ui.md:332`, `T14:69`, and `N5:133-135` that while step 1 is `"Belum diatur"`, `PermissionLevelControl` disables `"view"`, `"manage"`, and `"full"` while leaving `"none"` enabled, and the scope bulk button in `PermissionScopePanel` is disabled whenever `!allOn` (covering both `"Pilih semua"` and `"Pilih sisanya"`, while `"Batalkan pilihan"` when `allOn` stays enabled to clear).

- id: S2-F3
  severity: low
  rule: D01, backend-database
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:149-151
  evidence: `plan N8:149-151` writes: "One statement rewrites `roles.permissions` of each affected Role with `unnest` and `array_agg` (ordered by the key position, `DISTINCT` on the key)". In PostgreSQL, `array_agg(DISTINCT mapped ORDER BY ord)` fails with `SQLSTATE 42P10: in an aggregate with DISTINCT, ORDER BY expressions must appear in argument list`.
  fix: Clarify in `N8:150-151` that deduplication runs in a subquery before `array_agg` (e.g. `GROUP BY mapped` with `min(ord)`, then `array_agg(mapped ORDER BY min_ord)`), preserving key order and dropping duplicates without hitting PostgreSQL `42P10`.

- id: S2-F4
  severity: low
  rule: feature-plan (step 5, Checklist), docs/ai-development-flow.md §5
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:194,210,223
  evidence: `docs/ai-development-flow.md:212-215` and `feature-plan/SKILL.md:73,88,231` place the start bundle after doc review is `APPROVED` (and after `self-review ARC`), keeping `Execution mode: PENDING` until then. In response to S1-F7, the delta kept `Execution mode: 1` and added a ledger row `| approval | start bundle | user | b3862c5ff | ...` at line 223. That records Round 1 commit `b3862c5ff` (which received `REVISE` and predates ASSUMPTION A7/A8) as approved before doc review `APPROVED` and before `self-review SA`/`self-review ARC`, and contradicts line 210 (`Base commit: PENDING (the approval commit)`).
  fix: Keep `Execution mode: PENDING` and defer the `approval` ledger row and `Base commit` until the post-`APPROVED` approval commit (alongside `self-review SA` and `self-review ARC`), rather than citing `b3862c5ff`.

Coverage:
- `/private/tmp/warehouse-transfer/docplan-s1-r2/prev.md`
- `/private/tmp/warehouse-transfer/docplan-s1-r2/a/delta.diff`
- `docs/modules/warehouse/supply/{README,api,flow,ui}.md`
- `docs/modules/warehouse/transfer/{README,api,data,flow,ui}.md`
- `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `docs/plans/2026-11-21-warehouse-transfer.md` (Execution Context and Ledger)
- `docs/qa/2026-11-22-warehouse-transfer.md`
- `docs/ai-development-flow.md` (§5–§8)
- `.agents/skills/feature-plan/SKILL.md`
- `scripts/check-workflow.ts`
- `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql` (L250–350)
- `apps/api/src/modules/application/warehouse/{warehouse.route.ts,warehouse.schema.ts,warehouse.controller.ts,warehouse.service.ts}`
- `apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (L1–150)
- `packages/shared/src/warehouse/warehouse.schema.ts`
- `apps/web/src/features/warehouse/warehouse.service.ts`
- `apps/web/src/features/rbac/role/{permission-selection.ts,use.permission-editor.ts,components/permissions-dialog.tsx,components/permission-scope-panel.tsx,components/permission-level-control.tsx}`

Limitations:
- Read-only review with no shell: could not run git diff verification, SQL execution against Postgres, `prisma validate`, or `check:parity`.
- Focused on the Round 2 delta (`b3862c5ff..dbe997b1d`) and Round 1 findings per the Round 2 rule; did not re-read unchanged sections outside the delta unless needed for context.
