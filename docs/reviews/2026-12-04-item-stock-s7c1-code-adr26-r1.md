# CODE review r1 — ADR 0026 on item stock (T34) and item transfer across types (T35, T36)

be: commit b96ae807f, Codex CLI via Orca gpt-6-luna high, 2 slices, both APPROVED, no findings.
fe: commit f643a358d, Claude Code opus medium, REVISE: AF-F1 medium (source list filtered by item type, transfer-form.tsx:76) ACCEPTED; AF-F2 low (source excluded from destinations untested) ACCEPTED. Fix dispatched to the fe owner (terra); the next round reviews that delta.
Detached worktrees item-stock-s7c-v2-review-be and -review-fe; git status clean after.

## Reply b1

Verdict: APPROVED
Summary: [Certain] Perubahan memakai zListTake untuk Daftar dan Ringkasan, memperbarui batas schema respons, serta mempertahankan Kartu Stok pada 100. Tidak ditemukan temuan medium atau high pada diff yang ditinjau.
Findings:
- none
Coverage: Memeriksa schema item stock dan boundary, test schema dan route, test summary, pola zListTake sibling, konsistensi batas response, default 25, rentang 1–500, penolakan 501, dan batas window 10.000.
Limitations: Tidak menjalankan test atau gate sesuai instruksi; ADR dan EXPLAIN diterima sebagai konteks review.
## Reply b2

Verdict: APPROVED
Summary: [Certain] The reviewed schemas follow ADR 0026 by using the shared 1–500 take field with default 25 and retaining list-window validation. I found no open high or medium findings.
Findings:
- none
Coverage: Checked the specified shared schemas, schema and route tests, ADR 0026, boundary primitives, sibling zListTake usage, and whitespace diff for the reviewed files.
Limitations: Did not run tests or gates, as instructed; did not inspect runtime query plans beyond the supplied review context.
## Reply f

Verdict: REVISE
Summary: T36 removes the type filter on the destination list and T35 route tests match the shared schema (zListTake 1-500 default 25, tab sortBy default "group"). The source list of the same form still filters the Warehouses by item type (transfer-form.tsx:76), which contradicts BR12 the same way decision (o) did for the destination. A small test gap stays for the source exclusion.
Findings:
- id: AF-F1
  severity: medium
  rule: BR12 (item-stock README:409), decision (o); FU04
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:76
  evidence: sourceOptions = sourceWarehouses.data.filter((warehouse) => warehouse.type.includes(entity === "FG" ? "FINISH_GOODS" : "RAW_MATERIAL")). BR12 says "The Warehouse type does not have to match the item type". The API does not check the source type for an ITEM document (transfer.service.ts:148-170 source options = every STANDARD Warehouse in scope; itemOptions comment at :179 "BR12: the Warehouse type does not have to match the item type"; transfer-item.shared.ts:27-30 checks only archive and STANDARD). After AC14 (RM items moved grm-prd -> gfg-sby, an FG-type Warehouse), the user cannot start an RM transfer from gfg-sby onward along its supply route: the UI hides gfg-sby as a source for RM. The sourceWarehouse prop from Detail Gudang is also hidden in the source select when its type does not match. This is the same UI-stricter-than-server defect that decision (o) fixed for the destination.
  fix: Drop the type filter on sourceOptions (keep the entity gate: show sources only after the item type is chosen); the item picker already lists only items with GOOD Tersedia at the source. Add a UI test: choose Raw Material, the source list offers an FG-type Warehouse. If the source restriction is intended, record it as a decision in the plan and in item-stock README BR12, because BR12 currently says the opposite.
- id: AF-F2
  severity: low
  rule: docs/conventions/testing-policy.md (tests prove the changed behavior)
  path: apps/web/src/features/warehouse/transfer/components/transfer-form.tsx:93
  evidence: The new filter w.slug !== source is not covered by a test; no case puts the source slug in mocks.destinationOptions and asserts it is absent. The server should not return it (warehouse.service.ts:392 refuses a self supply link), so the line is defensive, and the form schema also refuses source = destination (transfer-form.schema.ts:15-16).
  fix: Add one case to the new test: destinationOptions includes { slug: "wh-a" } plus the FG Warehouse; assert option "Gudang A" is absent and "Pusat SBY" is present.
Coverage: f.diff (0c23fd3bf..f643a358d -- apps/web) fully read; transfer-form.tsx at f643a358d (ItemTransferForm, LEGACY branch lines 39-42 unchanged: a LEGACY document never reaches the destination code); use.transfer.ts useTransferWarehouses -> transfer.service.ts warehouseOptions -> GET /warehouse/transfer/warehouse-options; API transfer.service.ts warehouseOptions destination branch (supplied STANDARD, non-archived, source in scope, take 500) and source branch; transfer-item.shared.ts assertItemWarehouseUsable and assertSupplyRoute; savedDestinationOption for an edit whose saved destination is no longer supplied still works; new UI test (RM chosen, FG-type destination offered, destination query asked with source wh-a); afterEach resets destinationOptions; route tests vs packages/shared boundary.ts (LIST_TAKE_MAX 500, default 25) and tab.schema.ts (sort keys incl. name, default group); plan decisions k, l, n, o and BR12, AC14.
Limitations: No tests or gates run (per task). I did not open the item-stock route files to confirm their per-key fallback, and I relied on the diff for the stock and card route test lines. DataTable default page sizes (T35 Verification text) were not part of this delta and were not checked.