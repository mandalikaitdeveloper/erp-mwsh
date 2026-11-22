# CODE review fe r3 — warehouse transfer scope and supply

- Reviewed commit: `6c12078f3` (feature/warehouse-transfer-fe). Verdict: APPROVED. 1 low (SF3-F1, test assertion), fixed in `46abb7f91`.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`). Author: `codex:gpt-6-luna`.

## Reply

Verdict: APPROVED
Summary: Round 3 fixes all three Round 2 medium findings (`SF2-F1`–`SF2-F3`) and the low finding (`SF2-F4`) cleanly without introducing regressions. One low-severity test tightening finding remains (`SF3-F1`), so no high or medium finding is open.

Findings:
- id: SF3-F1
  severity: low
  rule: FQ02, FF06
  path: apps/web/src/test/warehouse/transfer/components/transfer-form-screen.test.tsx:153-156
  evidence: The production fix in `apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:95-98` maps 400 `STOCK_TRANSFER_ROUTE_INVALID` to `destination_warehouse_slug` and returns before `root.server`. However, `transfer-form-screen.test.tsx:156` asserts only `screen.getByText("Gudang tujuan tidak dipasok dari gudang asal")`. Because `transfer-form.tsx:100,143` also renders the same `error.message` under `root.server` if the `STOCK_TRANSFER_ROUTE_INVALID` branch is removed, this test would still pass on a regression back to `root.server`.
  fix: Assert that `screen.getByRole("combobox", { name: "Gudang tujuan" }).className` includes `"border-destructive"` (from `SelectForm` at `apps/web/src/components/ui/form/select.tsx:107`), or scope the text lookup to the `Gudang tujuan` field container.

Coverage:
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`
- `/private/tmp/warehouse-transfer/s2/code-fe-r3/prev.md`
- `/private/tmp/warehouse-transfer/s2/code-fe-r3/delta.diff`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/transfer/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/modules/warehouse/supply/ui.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/docs/reviews/2026-11-22-warehouse-transfer-scope-supply-fe-security.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/.agents/skills/frontend-dev-flow/references/rules.md`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/warehouse.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/warehouse/transfer/transfer.schema.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/packages/shared/src/rbac/warehouse-access.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/lib/api.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/components/ui/form/select.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/{permission-selection,use.permission-editor}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/rbac/role/components/{permissions-dialog,permission-scope-panel,permission-level-control,transfer-access-steps}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/{warehouse.service,warehouse.queries,use.warehouse}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/components/{warehouse-supply-section,warehouse-supply-dialog}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/{transfer.service,transfer.queries,use.transfer}.ts`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/features/warehouse/transfer/components/{transfer-form,transfer-detail,transfer-detail-sections,transfer-list,transfer-prepare,transfer-receive,warehouse-transfer-section}.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/components/warehouse-supply-dialog.test.tsx`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/ERP-FLAMBOYAN-whtransfer-fe/apps/web/src/test/warehouse/transfer/{use.transfer.test.tsx,transfer-print.test.ts,components/transfer-form-screen.test.tsx,components/transfer-list.test.tsx}`

Limitations:
- Read-only review with no shell execution: Vitest suites (`test:logic`, `test:ui`, `check:arch`), `check:conventions`, `typecheck`, `vite build`, `check:parity`, and live browser rendering were not run.
