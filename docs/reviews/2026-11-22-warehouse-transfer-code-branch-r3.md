# CODE review r3 — warehouse-transfer, whole branch

- Reviewed commit: `a51004ad2` (delta `f2791bd1e..a51004ad2` without main's own content; includes the merge of origin/main PO tracking and the migration renames). Verdict: APPROVED. 1 low accepted as a risk (B3-F1: the rounding test could be stricter; the production rounding is correct).
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`).

## Reply

Verdict: APPROVED
Summary: [Certain] Round 2 findings B2-F1, B2-F2, and B2-F3 are fixed at commit `a51004ad2`: `transfer-print.ts` rounds derived quantities and splits pending receipts from free differences without double-counting `PENDING` resolutions, the QA report cites exact `path:line` locations and print tests, and the module docs refresh `warehouse.service.ts` lines, replace future-tense planning notes, and cover missing-lookup 404s. The `origin/main` merge resolutions (`forbid-act-as.routes.test.ts`, `routeTree.gen.ts`, `docs/lessons/README.md` with `L218`–`L221`) and the five renamed transfer migrations (`20261122150000`–`20261122150400`) are consistent, with one low test-assertion weakness noted below.

Findings:
- id: B3-F1
  severity: low
  rule: FQ01, FD08
  path: apps/web/src/test/warehouse/transfer/transfer-print.test.ts:108-120
  evidence: |
    The production rounding in `apps/web/src/features/warehouse/transfer/transfer-print.ts:6,50,54-63` is correct, but the new test at `transfer-print.test.ts:108-120` does not fail if `roundQty` is removed from `difference` or `pendingReceiptQty`:
    1. In the `open` case (`:115-119`), `item.free_qty` is already `0.2`, so `transfer-print.ts:63` emits `<td class="num">0.2</td>` for the `qty` column even if `difference` (`0.3 - 0.1`) printed `0.19999999999999998`; `toContain('<td class="num">0.2</td>')` still passes.
    2. In the `closed` case (`:109-113`), both `pending_qty` and `free_qty` are `0`, so `transfer-print.ts:59,62` skip both rows without exercising `roundQty` on `difference` or `pendingReceiptQty`.
  fix: Assert `expect(html).not.toContain("0.1999")` (or two `<td class="num">0.2</td>` cells) on the `open` case, and add a fractional `pending_qty` case (e.g., `pending_qty: 1.3` with `PENDING` resolutions `0.1`, `0.2`, `1.0`) asserting `"Menunggu persetujuan penerimaan"` is not rendered.

Coverage:
- `/private/tmp/warehouse-transfer/code-branch-r3/prev.md` (lines 1-73, full)
- `/private/tmp/warehouse-transfer/code-branch-r3/a/delta.diff` (lines 1-788, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/transfer-print.ts` (lines 1-79, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/transfer/transfer-print.test.ts` (lines 1-121, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/test/warehouse/transfer/components/transfer-detail.test.tsx` (lines 1-250)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/transfer/components/warehouse-transfer-section.tsx` (lines 1-50)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/features/warehouse/components/detail.tsx` (lines 180-220)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/components/layout/sidebar.config.ts` (lines 100-140)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/app/(application)/warehouse/transfer/index.tsx` (lines 1-16, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/web/src/routeTree.gen.ts` (lines 1-150, 2020-2176)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/middleware/forbid-act-as.routes.test.ts` (lines 1-225, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.checks.migration.test.ts` (lines 1-123, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.print.service.test.ts` (lines 1-107, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.posting.service.test.ts` (lines 1-100)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.draft.service.test.ts` (lines 1-100)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/test/warehouse/transfer/transfer.routes.test.ts` (lines 1-100)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/warehouse.service.ts` (lines 160-380)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/transfer.service.ts` (lines 1-100, 645-678)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/warehouse/transfer/internal/transfer.shared.ts` (lines 250-400)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts` (lines 1-70)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/inventory/rm/stock/stock.service.ts` (lines 45-80)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/src/modules/application/inventory/fg/stock/stock.service.ts` (lines 45-80)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/schema.prisma` (lines 1475-1775)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/migration_lock.toml` (lines 1-3, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/apps/api/prisma/migrations/20261122020000_prqc_reject_replace_source/migration.sql` (lines 1-7, full); verified absence of the five old migration folders (`20261121130000`–`20261122040000`) and the four old lesson files (`L207`–`L210` transfer slugs)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/modules/warehouse/transfer/{README.md (1-453, full), api.md (1-92, full), data.md (1-149, full), flow.md (1-158, full), ui.md (1-276, full)}`
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/architecture/0009-in-transit-warehouse.md` (lines 1-77, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/plans/2026-11-21-warehouse-transfer.md` (lines 1-243, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/qa/2026-11-22-warehouse-transfer.md` (lines 1-121, full)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/docs/lessons/README.md` (lines 215-251)
- `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction/.agents/skills/{frontend-dev-flow/references/rules.md (1-142, full), backend-dev-flow/references/rules.md (1-150), module-documentation/SKILL.md (1-150)}`

Limitations:
- Read-only review under the NO-SHELL RULE: could not run `bun test`, Vitest, `prisma migrate status`, `tsc`, `git`, or a repository-wide grep; verification is by static inspection of `delta.diff` and the inspected files at commit `a51004ad2` in `/Users/mikaeladityan/orca/workspaces/erp-flamboyan/transaction`.
- Without shell grep, could not exhaustively scan every unread file in the repository for stray references to the old migration folder names or renumbered lesson IDs beyond all module docs, ADR 0009, the plan, the QA report, `schema.prisma`, and the inspected transfer source/test files.
