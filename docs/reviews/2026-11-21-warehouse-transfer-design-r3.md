# DESIGN review r3 — warehouse-transfer

- Reviewed commit: `689ea0026` (delta `8f01ce3be..689ea0026`, branch `feature/warehouse-transfer`)
- Author: `claude:claude-fable-5-2`
- Reviewer: `agy:gemini-4-neon-high` (AGY 1.5.12, `--mode plan --sandbox`), effort high (roster of this run).
- Round: 3 of 5. Verdict: REVISE. Findings: 1 medium, 1 low. Both accepted. The round 2 findings F1–F5 are confirmed fixed.
- The reviewer confirmed from the source files that no `inventory` or cross-module writer can reach
  the system Warehouse with the empty `type`.
- Fix commit: the commit that adds this file.
- Lessons: none new. Both findings are stale text after a late decision; L178 covers the grep.

## Reply with dispositions

Verdict: REVISE
Summary: [Certain] All five round 2 findings (F1–F5) are resolved—the BR27 month-carry lock order matches `stock-ledger.ts:53-65,160-230`, BR6 `"Draft actors"` closes the reject-resubmit self-approval bypass without blocking rejecting approvers, `ui.md`/AB4 align with `api.md`, and source inspection confirms no existing `inventory` or cross-module writer can reach the empty-`type` system Warehouse—but the 2026-11-21 no-change decision for `inventory` left stale contradictions across `data.md`, `README.md`, and `flow.md` that still describe `inventory` code changes.

Findings:
- id: F1
  severity: medium
  rule: module-documentation
  path: /tmp/warehouse-transfer/design-r3/data.md:109; /tmp/warehouse-transfer/design-r3/README.md:189,295; /tmp/warehouse-transfer/design-r3/flow.md:149
  evidence: Three places outside the delta still describe `inventory` code changes or contradict the 2026-11-21 user decision (`README.md:79,274,390-396`; `adr-0009.md:42-44`; `flow.md:135,149`): (1) `data.md:109` (`Reference check` → `StockDocumentSequence`) still states `"the issuer moves to apps/api/src/lib/ at its second use (AGENTS.md → Coding guidelines 3)"`, contradicting `flow.md:135` (`"The transfer has its own issuer in its service. The FG reject service keeps its private issuer"`) and `README.md:274,395`; (2) `README.md:295` (`Coverage` → `C11`) still states `"BR19 touches the stock reads of inventory"`, and `README.md:189` (`BR19` → `Enforced in`) still lists `"service (stock reads)"`, contradicting `README.md:79,391-392` and `flow.md:149` (`"none"`); (3) `flow.md:149` (`Affected readers and writers` → `Stok RM and Stok FG` Effect column) still states `` "`qcWarehouseIds()` marks only `QC_INCOMING` as not operational, so the stock in transit would count as available (against BR19)" ``, contradicting the revised `BR19` in `README.md:189` which explicitly states that it counts in the item total.
  fix: Update `data.md:109` to state that the transfer keeps its own issuer in its service because `inventory` does not change in release 1 (matching `flow.md:135` and `README.md:274`); update `README.md:295` (`C11`) to note that `inventory` code does not change and `README.md:189` (`BR19` `Enforced in`) to `system Warehouse, postStockEntries` (matching `BR24`/`BR25`); remove `"(against BR19)"` from `flow.md:149` so the Effect column matches the revised `BR19` and its Change column.

  disposition: accepted — fixed. `data.md` → Reference check, README BR19 (`Enforced in`) and C11, and `flow.md` → Affected now state that `inventory` does not change.

- id: F2
  severity: low
  rule: module-documentation
  path: /tmp/warehouse-transfer/design-r3/README.md:395; /tmp/warehouse-transfer/design-r3/ui.md:188
  evidence: Two minor wording leftovers from the round 3 edits: (1) `README.md:395` writes `"This reverses two fixes of review r1 (F3a, the defense-in-depth part of F4, and the issuer move of F10a)"`, counting two while listing three; (2) `ui.md:188` in the `Selisih dialog` wireframe still writes `"Barang (selisih terbuka)"` while the Elements table at `ui.md:142,179,196` was updated to `free difference` (round 2 F5).
  fix: Change `"two"` to `"three"` at `README.md:395` and update `ui.md:188` to `"Barang (sisa selisih)"` or `"Barang (selisih bebas)"` to match `ui.md:196`.

  disposition: accepted — fixed (low). "three fixes"; the Selisih dialog wireframe says "Barang (sisa selisih)".

Coverage: Read `/tmp/warehouse-transfer/design-r3/review-r2.md` (lines 1–66), `/tmp/warehouse-transfer/design-r3/delta.diff` (lines 1–267), and all six target docs at commit `689ea0026`: `/tmp/warehouse-transfer/design-r3/{adr-0009,api,data,flow,README,ui}.md`. Verified BR27 month carry against `apps/api/src/lib/stock-ledger.ts:1-300` and `apps/api/prisma/schema.prisma:1235-1315`; verified BR6 `"Draft actors"` across reject/edit/resubmit sequences; verified all `ui.md` routes and Elements against `api.md` and `README.md:256` (`AB4`); verified every warehouse-targeting stock reader/writer against the empty-`type` `IN_TRANSIT` system row in `apps/api/src/modules/application/inventory/{inventory.route.ts,rm/stock/stock.service.ts,rm/stock/stock.route.ts,rm/stock/import/import.service.ts,rm/stock/import/queue/rm-stock-import.worker.ts,rm/stock/import/bulk/bulk.upsert.ts,fg/stock/stock.service.ts,fg/stock/stock.route.ts,fg/stock/reject/reject.service.ts,fg/stock/reject/reject.route.ts,fg/stock/import/import.service.ts,fg/stock/import/queue/fg-stock-import.worker.ts,fg/stock/import/bulk/bulk.upsert.ts,stock-condition/stock-condition.service.ts,issuance/issuance.route.ts,issuance/{fg,rm}/issuance.service.ts}`, `apps/api/src/modules/application/{warehouse/warehouse.service.ts,warehouse/warehouse.route.ts,outlet/outlet.service.ts,qc/incoming/incoming.service.ts,qc/handover/handover.service.ts,forecast/internal/forecast.stock.shared.ts,forecast/rm/internal/rm-planning.scope.shared.ts}`, `apps/api/src/lib/warehouse-destination.ts`, `apps/api/src/modules/integration/{integration.routes.ts,warehouse/warehouse.service.ts,stock-document/stock-document.service.ts}`, and `packages/shared/src/{warehouse/warehouse.schema.ts,integration/warehouse/warehouse.schema.ts}`; checked rule IDs in `.agents/skills/backend-dev-flow/references/rules.md`.
Limitations: Under the NO-SHELL RULE, no repo-wide `grep` was run for every `warehouses` query (e.g. seeds, test fixtures, or `apps/web/src/features/inventory/` components); only directly read service and route files were verified.

