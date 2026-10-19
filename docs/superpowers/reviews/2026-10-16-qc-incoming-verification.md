# Verification Report: QC Incoming

Plan: [QC incoming plan](../plans/2026-10-16-qc-incoming-plan.md).
Spec: [QC incoming design](../specs/2026-10-16-qc-incoming-design.md).
Kontrak: [QC stock contract](../contracts/2026-10-16-qc-stock-contract.md).

Report ini mencatat evidence eksekusi per task. Report ini tidak mengklaim status Ready for PR.

## Q00 — Preflight fondasi dan baseline Purchase

### Konteks eksekusi

| Item | Nilai |
| --- | --- |
| Owner | BE executor claude:claude-opus-5-5 (Orca worker term_7956d837-ad7e-4793-a19a-727208503730, task task_c7622a969751, dispatch ctx_e0ea9ae391f6) |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Worktree | /Users/mandalika/orca/workspaces/ERP-FLAMBOYAN/QC-Incoming (linked worktree, bukan submodule) |
| Branch | feature/qc-incoming-po |
| Target PR | main (005858f9 pada saat preflight) |
| Base commit task | 5f21b42b (plan approval dan readiness di atas main 005858f9) |
| Runtime | Bun 1.3.14; `bun run check:bun` → exit 0, sesuai packageManager bun@1.3.14 |
| git status awal | bersih; tidak ada perubahan pengguna yang perlu disimpan |

### Prerequisite stok dan RBAC (Langkah 1)

| Prerequisite | Bukti |
| --- | --- |
| Merge stok PR #145 | 53aa99a2 adalah ancestor HEAD (`git merge-base --is-ancestor 53aa99a2 HEAD` → 0) |
| Merge RBAC PR #138 | 005858f9 adalah ancestor HEAD; main dan origin/main = 005858f9 |
| Migration stok | apps/api/prisma/migrations/20261016043000_inventory_stock_condition dan 20261016050000_stock_condition_indexes ada |
| Migration terbaru base | 20261016130000_position_name_index (96 folder migration) |
| Ledger | apps/api/src/lib/stock-ledger.ts mengekspor postStockEntries, lockStockWarehouse, lockStockItem, dan stockRequestHash |
| Shared contract stok | packages/shared/src/enums.ts memuat StockCondition, WarehouseStockRole, ConditionDocumentStatus, dan ConditionDocumentOperation |
| Evidence stok | docs/superpowers/reviews/2026-10-16-stock-condition-verification.md (contract SHA cdbb4d5a; review cabang dan gate akhir S10) |

Source yang diperiksa sama dengan source pada evidence stok. Tidak ada source lain yang dipakai.

### Test slot (Langkah 3)

| Owner | PostgreSQL | Redis db | Scope | Released |
| --- | --- | --- | --- | --- |
| BE executor (Orca terminal term_7956d837-ad7e-4793-a19a-727208503730) | flamboyan_stock_test (localhost:5432) | 4 | baseline Q00, migration test Q01, Prisma CLI Q01, test Q02 | dilepas sesudah commit Q02 |

- apps/api/.env.test menunjuk database flamboyan_stock_test dan REDIS_DB 4. Credential tidak dicetak.
- `current_database()` mengembalikan flamboyan_stock_test.
- `_prisma_migrations` berisi 96 migration selesai. Migration terakhir 20261016130000_position_name_index. Tidak ada migration gagal atau rolled back.
- Redis db 4 kosong (`dbsize` 0) saat preflight.
- Target test tidak memiliki warehouse, purchase order, atau purchase receipt (pembacaan read-only).
- Worker tidak membaca dan tidak menulis database development atau production.
- Test migration Purchase yang dijaga memakai slot terpisah flamboyan_test / Redis 2. Coordinator menjalankan slot tersebut pada P4 (lihat "Baseline test").

### Baseline test (Langkah 3)

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| root | `bun run check:bun` | 0 | Bun 1.3.14 sesuai packageManager | terminal |
| apps/api | `NODE_ENV=test bun test --serial src/test/purchase/receipt/receipt.service.test.ts src/test/purchase/po/po.service.test.ts src/test/inventory/stock-condition/stock-ledger.test.ts` | 0 | 192 pass, 0 fail, 3 file | .superpowers/pipeline/qc/reports/logs/q00-baseline-api.log |
| packages/shared | `bun test src/purchase/receipt/receipt.schema.test.ts src/purchase/po/po.schema.test.ts` | 0 | 84 pass, 0 fail, 2 file | .superpowers/pipeline/qc/reports/logs/q00-baseline-shared.log |
| packages/shared | `bun run gate` | 0 | conventions 0 error, tsc lulus, 802 pass | .superpowers/pipeline/qc/reports/logs/q00-baseline-shared-gate.log |
| apps/api | `bun run typecheck` | 0 | tanpa error | .superpowers/pipeline/qc/reports/logs/q00-baseline-api-typecheck.log |
| apps/web | `bun run typecheck` | 0 | tanpa error | .superpowers/pipeline/qc/reports/logs/q00-baseline-web-typecheck.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | enum-parity dan module-parity 0 error | .superpowers/pipeline/qc/reports/logs/q00-baseline-parity.log |
| apps/api | `NODE_ENV=test bun test --serial src/test/migration/` | 1 | 42 pass, 3 fail (guard nama database) | .superpowers/pipeline/qc/reports/logs/q00-baseline-migration.log |

Test ledger stok "rejects a backdated OUT that makes a later period negative" termasuk dalam run stock-ledger.test.ts di atas. Test ini menjadi baseline guard snapshot untuk Q06.

Kegagalan baseline yang tercatat (bukan regresi QC):

- #139: apps/api/src/test/migration/purchase-database-contract.test.ts dan purchase-index-plans.test.ts menolak flamboyan_stock_test. Pesan: `Refusing migration test: require the approved local flamboyan_test or CI purchase_hardening_test database`. Status: guarded, coordinator menjalankan pada P4.
- apps/api/src/test/migration/rbac-org-structure.migration.test.ts (PR #138) menolak flamboyan_stock_test. Pesan: `Refusing migration test: require a local flamboyan_test or flamboyan_rbac_test database`. Coordinator menyetujui file ini sebagai file guarded ketiga pada 19 Oktober 2026. Status: guarded, coordinator menjalankan pada P4.
- #113: dua test seed forecast gagal di main. Test tersebut berada di luar scope baseline Q00 dan tidak dijalankan pada Q00.

Gate Q01 untuk `bun run test:migration`: lulus kecuali tiga file guarded di atas. Test migration QC baru wajib berjalan dan lulus pada flamboyan_stock_test.

### Inventarisasi pembaca receipt, missing_qty, dan status PO (Langkah 4)

Command (cwd root):

    rg -n 'derivePurchaseOrderStatus' apps/api packages/shared apps/web
    rg -n 'missing_qty|received_qty|purchase_receipt_items|purchaseReceiptItem' apps/api/src/modules -g '!**/test/**'

#### Pemanggil derivePurchaseOrderStatus

| Path:line | Fungsi | Pemakaian | Pemilik task |
| --- | --- | --- | --- |
| apps/api/src/modules/application/purchase/po/po.service.ts:202 | derivePurchaseOrderStatus | definisi rumus status dari ordered/cancelled/netReceived/missing | Q03 |
| apps/api/src/modules/application/purchase/po/po.service.ts:243-280 | derivePurchaseOrderStatusFromDb | raw SQL sum RECEIPT/REVERSAL qty dan missing_qty, lalu memanggil rumus | Q03 |
| apps/api/src/modules/application/purchase/po/po.service.ts:3443 | cancelPurchaseOrder | status akhir sesudah cancel sisa | Q03 |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:659 | postReceiptTransaction | status sesudah receipt | Q03 (rumus), Q05 (receive QC) |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:1067 | postReversalTransaction | status sesudah reversal | Q03 (rumus), Q05 (guard cutover) |
| apps/api/src/test/purchase/po/po.service.test.ts:15,231-235 | test unit | lima kasus rumus status, termasuk missing yang menutup PO | Q03 |

#### Pembaca sum receipt dan missing_qty (source production)

| Path:line | Fungsi | Pembacaan | Pemilik task |
| --- | --- | --- | --- |
| apps/api/src/modules/application/purchase/po/po.service.ts:1354,1411-1433 | resolveDetail | include receipts, reduce qty dan missing_qty per item, open_qty | Q03; tampilan kekurangan Q06 |
| apps/api/src/modules/application/purchase/po/po.service.ts:1700-1735 | list | raw SQL sum net_received_qty dan missing_qty per PO | Q03 |
| apps/api/src/modules/application/purchase/po/po.service.ts:1868-1893 | listLines (open lines) | raw SQL sum per item, open_qty | Q03; tampilan kekurangan Q06 |
| apps/api/src/modules/application/purchase/po/po.service.ts:2018-2056 | listApprovals | include receipts, reduce qty dan missing_qty | Q03 |
| apps/api/src/modules/application/purchase/po/po.service.ts:3156-3176 | loadCoverageByItem | raw SQL net dan missing per item | Q03 |
| apps/api/src/modules/application/purchase/po/po.service.ts:3353-3357 | cancelPurchaseOrder | sisa = effective − netReceived − missing | Q03 |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:349-387,400 | postReceiptTransaction | sisa item untuk guard over-receipt, input missing_qty | Q03 (rumus); Q05 (receipt QC dan guard cutover) |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:873,1058 | postReversalTransaction | membalik missing_qty item asal | Q03 (reversal dalam rumus); Q05 (guard lot QC) |
| apps/api/src/modules/application/purchase/discrepancy/discrepancy.service.ts:100-149 | listPurchaseOrderDiscrepancies | raw SQL net_received_qty; missing_qty = sisa | Q03; kekurangan baru Q06 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:48-66 | RECEIPT_NET_TOTALS | fragment SQL net qty dan net missing | Q03 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:70-88 | fetchOpenPoQuantityMap | open-PO agregat | Q03 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:117-150 | fetchOpenPoMonthlyMap | open-PO bulanan | Q03 |
| apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:808-921 | getForecastRmOpenPo | received_qty dan open line | Q03 |

Pembaca lain yang bukan rumus coverage:

| Path:line | Fungsi | Catatan | Pemilik task |
| --- | --- | --- | --- |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:197-203 | resolveExistingReceipt | replay idempotency; tidak menjumlah qty | tidak berubah |
| apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:1102-1108 | reverseReceiptWithReplayInfo | mencari target reversal; tidak menjumlah qty | Q05 (guard cutover dan lot) |
| apps/api/src/modules/application/warehouse/warehouse.service.ts:59-72 | assertStockRoleChangeable | cek keberadaan receipt untuk kunci peran gudang | Q04 (guard Incoming/loan/handover aktif) |

#### Shared dan frontend

| Path | Pemakaian | Pemilik task |
| --- | --- | --- |
| packages/shared/src/purchase/po/po.schema.ts (4 hit) | field response missing_qty | Q02 (tambahan additive saja) |
| packages/shared/src/purchase/receipt/receipt.schema.ts (2 hit) | request/response missing_qty legacy | Q02 (tambahan additive saja) |
| packages/shared/src/purchase/discrepancy/discrepancy.schema.ts (1 hit) | response missing_qty | tidak berubah pada Q02; arti dipertahankan oleh Q03/Q06 |
| packages/shared/src/forecast/rm/rm-forecast.schema.ts (1 hit) | response open PO | tidak berubah pada Q02 |
| apps/web/src/features/purchase/po/components/{po-detail,po-receipt-history,po-item-view-table,po-lines-table}.tsx | tampilan | Q14 |
| apps/web/src/features/purchase/po/receipt/components/receipt-dialog.tsx | form receipt langsung | Q14 (diganti Catat Kedatangan) |
| apps/web/src/features/purchase/discrepancy/components/discrepancy-table.tsx | tampilan | tidak ada di plan; arti response tetap |

Test yang membaca missing_qty berada di apps/api/src/test/purchase, apps/api/src/test/forecast/rm, apps/web/src/test/purchase, dan packages/shared/src/purchase. Task pemilik source di atas memperbarui test terkait.

### Scope, gudang QC, dan serah terima (Langkah 5)

- Scope cutover: penerimaan baru pada semua kategori PO yang masih receivable (ORDERED atau PARTIALLY_RECEIVED). Kategori fragrance, import, dan local tetap memakai permission Purchase masing-masing (kontrak §5 dan §11).
- Akses QC yang mengungkap referensi PO memerlukan `purchase:po:<category>:read`. Create Incoming, receive, dan count memerlukan `purchase:po:<category>:receive`. Koreksi penerimaan memerlukan `purchase:po:<category>:reverse`.
- Gudang QC: warehouse dengan stock_role QC_INCOMING dan type RAW_MATERIAL (CHECK warehouses_qc_incoming_type_check dari migration stok). Request Incoming membawa qc_warehouse_slug; server memvalidasi peran tersebut.
- Gudang tujuan operasional PO tetap warehouse STANDARD dengan type RAW_MATERIAL. Server tidak mengganti tujuan PO menjadi gudang QC.
- Target test belum memiliki warehouse. Gudang QC production dipilih saat cutover Q18 oleh pemilik stok. Q00 tidak menetapkan warehouse production.
- Serah terima: langsung (spec A10). Tidak ada kondisi atau lokasi IN_TRANSIT. Handover RECEIVED memposting debit QC GOOD dan credit RM GOOD dalam satu transaksi.
