# DESIGN+PLAN review r3 — warehouse transfer scope and supply

- Reviewed commit: `571861706`. Verdict: APPROVED. 1 low (S3-F1, plan note N3) fixed by the orchestrator in the approval commit.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `claude:claude-opus-5-5` (doc author agent).

## Reply

Verdict: APPROVED
Summary: [Certain] All four Round 2 findings (`S2-F1`, `S2-F2`, `S2-F3`, `S2-F4`) are resolved cleanly across the module docs and the plan, with no high or medium defects remaining. One low staleness remains in plan note `N3`, which still describes three lock sets for relation-field requests only while `supply/flow.md` and `T7` now mandate locking remaining partners for type-removing updates as well.

Findings:
- id: S3-F1
  severity: low
  rule: feature-plan (Notes consistency), D14
  path: docs/plans/2026-11-22-warehouse-transfer-scope-supply.md:62,117-120
  evidence: `T7` (`plan:62`) references `See N3` and verifies `BR8` (`AC14`, `AC15`, `AB6` held-lock race for type-removing updates with or without a relation field), and `docs/modules/warehouse/supply/flow.md:22-23,29,37-38` now specifies four lock sets (`FOR UPDATE` in sorted id order) including every partner Warehouse of the remaining rows of both sides when a request removes a type, replacing the single row lock of `update` even without a relation field. However, `plan N3:117-120` was not updated in the Round 3 delta and still reads: "A relation save locks three sets of Warehouses `FOR UPDATE` in sorted id order before any check: the edited Warehouse, the Warehouses of the request, and the Warehouses of the current rows of that side. For a request with a relation field, this replaces the single row lock of `update`."
  fix: Update `N3:117-120` to include the fourth lock set from `supply/flow.md:29` (when a request removes a type, every partner Warehouse of the remaining rows of both sides) and state that this replaces the single row lock of `update` for any request with a relation field, a role change, or a removed type.

Coverage:
- `/private/tmp/warehouse-transfer/docplan-s1-r3/prev.md`
- `/private/tmp/warehouse-transfer/docplan-s1-r3/a/delta.diff`
- `docs/modules/warehouse/supply/{README,api,data,flow,ui}.md`
- `docs/modules/warehouse/transfer/{README,api,data,flow,ui}.md` (README L101–400, L550–693; ui.md L280–360)
- `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `apps/api/src/modules/application/warehouse/{warehouse.shared.ts,warehouse.service.ts}` (warehouse.service.ts L170–310)
- `apps/api/prisma/migrations/20261122150100_stock_transfers/migration.sql` (L220–359)
- `packages/shared/src/rbac/{permission-dependencies.ts,warehouse-access.ts}`
- `apps/web/src/features/rbac/role/{permission-selection.ts,use.permission-editor.ts,components/permissions-dialog.tsx,components/permission-scope-panel.tsx,components/permission-level-control.tsx}`

Limitations:
- Read-only review with no shell: could not run git commands, SQL execution against PostgreSQL, `prisma validate`, or `check:parity`.
- Scoped to the Round 3 delta (`dbe997b1d..571861706`), Round 2 findings, and directly affected code/docs per the Round 3 rule.
