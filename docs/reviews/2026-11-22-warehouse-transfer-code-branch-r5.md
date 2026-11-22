# CODE review r5 — warehouse-transfer, whole branch

- Reviewed commit: `c60145d52` (delta `548823d8a..c60145d52`). Verdict: APPROVED. No finding.
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).

## Reply

Verdict: APPROVED
Summary: [Certain] All three Round 4 findings (B4-F1, B4-F2, B4-F3) are completely resolved with no new defects: `permission.service.ts`, `role.service.ts`, and `stock.service.ts` exclude `stock_role = 'IN_TRANSIT'` with matching route tests and module doc entries, `NOT_SYSTEM_WAREHOUSE` is shared cleanly via `warehouse.shared.ts` without violating A02, `flow.md`/`api.md` line citations match `warehouse.service.ts` exactly, and `permissions.test.ts` aligns with `warehouse:stock:read`. Inspection of all services under `apps/api/src/modules/application/rbac` and `apps/api/src/modules/application/warehouse` confirms no remaining user-facing `warehouses` reader returns the system Warehouse.

Findings:
None.

Coverage:
- `/private/tmp/warehouse-transfer/code-branch-r5/prev.md` (lines 1–93, full)
- `/private/tmp/warehouse-transfer/code-branch-r5/a/delta.diff` (lines 1–236, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.shared.ts` (lines 1–32, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.service.ts` (lines 1–409, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.route.ts` (lines 1–73, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.controller.ts` (lines 1–60, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.service.ts` (lines 1–150, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.route.ts` (lines 1–24, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.controller.ts` (lines 1–16, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/stock/stock.utils.ts` (lines 1–20, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.route.ts` (lines 1–73, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.controller.ts` (lines 1–149, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 1–300, 550–678)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (lines 1–300)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/policy/policy.service.ts` (lines 1–94, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/rbac.route.ts` (lines 1–20, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/permission/permission.service.ts` (lines 1–97, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/role/role.service.ts` (lines 1–249, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/account/account.service.ts` (lines 1–93, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/division/division.service.ts` (lines 1–272, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/rbac/position/position.service.ts` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/lib/rbac/role-assignment.ts` (lines 1–134, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/fixtures/system-warehouse.ts` (lines 1–28, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/rbac/permission.route.test.ts` (lines 1–150)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/rbac/role.route.test.ts` (lines 150–250)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/stock/stock.routes.test.ts` (lines 1–116, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permissions.ts` (lines 1–259, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/packages/shared/src/rbac/permissions.test.ts` (lines 380–417)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/schema.prisma` (lines 1–300, 750–860)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/flow.md` (lines 85–161)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/api.md` (lines 30–70)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-20-warehouse-access-scope.md` (lines 1–300)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/backend-dev-flow/references/rules.md` (lines 1–150)

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun test`, `tsc`, `check:conventions`, `check:arch`, `check:parity`, `check:security`, or shell `grep`/`git`; verification of `warehouses` readers was performed by direct file reads of every service under `apps/api/src/modules/application/rbac` and `apps/api/src/modules/application/warehouse` (plus `apps/api/src/lib/rbac/role-assignment.ts`) enumerated from the routers and PR #391's plan.
