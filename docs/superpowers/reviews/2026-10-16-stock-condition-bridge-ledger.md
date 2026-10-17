# Bridge Ledger: Kondisi Stok (S02B)

Plan: [stock condition plan](../plans/2026-10-16-inventory-stock-condition-plan.md), Amendment A1 dan TASK S02B.
Owner: BE executor claude:claude-opus-5-5, dispatch ctx_47efbd8561a6.

Bridge membuat apps/api dan apps/web compile pada commit kontrak. Bridge mempertahankan perilaku baseline. Setiap baris di bawah memiliki task pengganti. Review track memeriksa bahwa tidak ada bridge yang tersisa.

Semua row saldo pada commit kontrak adalah GOOD (migration S01 default GOOD). Belum ada writer HOLD/REJECT dan belum ada gudang QC_INCOMING. Karena itu nilai sementara di bawah sama dengan perilaku baseline.

## Source api dan web

| # | File:baris | Nilai sementara | Task pengganti |
| --- | --- | --- | --- |
| 1 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:21 | helper `baselineBalances(qty)`: good = qty, hold = 0, reject = 0, physical = qty, available = qty | S04 |
| 2 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:127 | saldo kondisi per lokasi dari `baselineBalances(s.qty)` | S04 |
| 3 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:136 | saldo kondisi per item dari `baselineBalances(physical)` | S04 |
| 4 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:338 | saldo kondisi per bulan summary dari `baselineBalances(qty)` | S04 |
| 5 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:21 | helper `baselineBalances(qty)`: good = qty, reject = 0, physical = qty, available = qty | S04 |
| 6 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:126 | saldo kondisi per lokasi | S04 |
| 7 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:135 | saldo kondisi per item | S04 |
| 8 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:349 | saldo kondisi per bulan summary | S04 |
| 9 | apps/api/src/modules/application/outlet/stock/stock.service.ts:18 | helper `baselineBalances(qty)` untuk outlet | S04 |
| 10 | apps/api/src/modules/application/outlet/stock/stock.service.ts:96 | saldo kondisi summary outlet dari total_qty | S04 |
| 11 | apps/api/src/modules/application/outlet/stock/stock.service.ts:180 | saldo kondisi summary detail dari total_qty | S04 |
| 12 | apps/api/src/modules/application/outlet/stock/stock.service.ts:181 | saldo kondisi 0 untuk outlet tanpa stok | S04 |
| 13 | apps/api/src/modules/application/outlet/stock/stock.service.ts:182 | saldo kondisi item detail dari qty | S04 |
| 14 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:82 | raw SQL exact month `stock_condition = 'GOOD'` (FOR UPDATE) | S05 |
| 15 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:89 | raw SQL carry-forward `stock_condition = 'GOOD'` | S05 |
| 16 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:398 | upsert where `stock_condition: "GOOD"` | S05 |
| 17 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:405 | upsert create `stock_condition: "GOOD"` | S05 |
| 18 | apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:425 | `replayed: false`; idempotency_key diterima tanpa replay | S05 Step 2c |
| 19 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:81 | raw SQL exact month `stock_condition = 'GOOD'` | S05 |
| 20 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:88 | raw SQL carry-forward `stock_condition = 'GOOD'` | S05 |
| 21 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:416 | upsert where `stock_condition: "GOOD"` | S05 |
| 22 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:423 | upsert create `stock_condition: "GOOD"` | S05 |
| 23 | apps/api/src/modules/application/inventory/fg/stock/stock.service.ts:443 | `replayed: false` | S05 Step 2c |
| 24 | apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:30 | raw SQL exact month GOOD | S05 |
| 25 | apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:37 | raw SQL carry-forward GOOD | S05 |
| 26 | apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:58 | zero-row no-op lookup GOOD | S05 |
| 27 | apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:129 | upsert where GOOD (BulkRMStockRow tanpa stock_condition) | S05 Step 2b |
| 28 | apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:136 | upsert create GOOD | S05 Step 2b |
| 29 | apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:30 | raw SQL exact month GOOD | S05 |
| 30 | apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:37 | raw SQL carry-forward GOOD | S05 |
| 31 | apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:58 | zero-row no-op lookup GOOD | S05 |
| 32 | apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:129 | upsert where GOOD (BulkFGStockRow tanpa stock_condition) | S05 Step 2b |
| 33 | apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:136 | upsert create GOOD | S05 Step 2b |
| 34 | apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts:34 | `BRIDGE_DEFAULT_CONDITION = "GOOD"` untuk file tanpa CONDITION | S05 Step 2 (tolak format lama) |
| 35 | apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts:46 | long format: CONDITION dari kolom, atau GOOD bila header tidak ada | S05 Step 2 |
| 36 | apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts:78 | wide format: GOOD | S05 Step 2 |
| 37 | apps/api/src/modules/application/inventory/rm/stock/import/import.service.ts:142 | error preview `CONDITION <nilai> belum didukung` untuk HOLD/REJECT | S05 Step 2b |
| 38 | apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts:34 | `BRIDGE_DEFAULT_CONDITION = "GOOD"` | S05 Step 2 |
| 39 | apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts:46 | long format: CONDITION dari kolom, atau GOOD | S05 Step 2 |
| 40 | apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts:79 | wide format: GOOD | S05 Step 2 |
| 41 | apps/api/src/modules/application/inventory/fg/stock/import/import.service.ts:162 | error preview `CONDITION REJECT belum didukung` | S05 Step 2b |
| 42 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:427 | lock saldo receipt GOOD | S05 Step 3 |
| 43 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:441 | saldo prior receipt GOOD | S05 Step 3 |
| 44 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:485 | propagasi periode berikutnya GOOD | S05 Step 3 |
| 45 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:494 | INSERT kondisi `'GOOD'::"StockCondition"` | S05 Step 3 |
| 46 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:507 | `ON CONFLICT (rm_id, location_id, stock_condition, period_month)` | S05 Step 3 |
| 47 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:842 | lock saldo reversal GOOD | S05 Step 3 |
| 48 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:852 | saldo prior reversal GOOD | S05 Step 3 |
| 49 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:942 | upsert reversal where GOOD | S05 Step 3 |
| 50 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:948 | upsert reversal create GOOD | S05 Step 3 |
| 51 | apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts:969 | propagasi reversal periode berikutnya GOOD | S05 Step 3 |
| 52 | apps/api/src/modules/application/warehouse/warehouse.service.ts:18 | `stock_role` dibaca dari database; write dan filter stock_role diabaikan | S05 Step 4 |
| 53 | apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx:26 | defaultValues `idempotency_key: crypto.randomUUID()` | S07 Step 6 / S08 Step 5b |
| 54 | apps/web/src/features/inventory/rm/stock/components/adjust-dialog.tsx:36 | key baru setiap dialog dibuka; retry dalam satu open memakai key yang sama | S07 Step 6 / S08 Step 5b |
| 55 | apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx:26 | defaultValues `idempotency_key: crypto.randomUUID()` | S07 Step 6 / S08 Step 5b |
| 56 | apps/web/src/features/inventory/fg/stock/components/adjust-dialog.tsx:36 | key baru setiap dialog dibuka | S07 Step 6 / S08 Step 5b |

Catatan:
- Baris 53–56: ownership diperluas oleh coordinator (dispatch ctx_47efbd8561a6). Tanpa key, form adjust gagal validasi client secara diam sesudah S02.
- Baris 52: stock_role pada request PATCH/POST tidak ditulis karena service memetakan field secara eksplisit. Query stock_role belum memfilter.
- Adjust OUT yang membuat saldo negatif sekarang ditolak oleh CHECK database (error 500 dari driver). S05 mengganti dengan guard STOCK_INSUFFICIENT 400.

## Test: perilaku yang dilarang spec

| File:baris | Perubahan | Task pengganti |
| --- | --- | --- |
| apps/api/src/test/inventory/rm/stock/stock.service.test.ts:267 | "reduces RMStock on OUT (allows negative)" menjadi "rejects an OUT that makes RMStock negative and keeps the balance" | S05 (guard STOCK_INSUFFICIENT) |
| apps/api/src/test/inventory/fg/stock/stock.service.test.ts:279 | sama untuk FG | S05 |
| apps/api/src/test/outlet/stock/stock.service.test.ts:34 | fixture FG4 qty -3 menjadi 0 | S04 |
| apps/api/src/test/outlet/stock/stock.service.test.ts:117 | "include_zero shows zero and negative rows" menjadi "include_zero shows zero rows"; urutan [FG2 0, FG4 0, FG1 7] | S04 |
| apps/api/src/test/forecast/recipe/materials.service.test.ts:287 | fixture exact month -2 menjadi 0; nama test disesuaikan; assertion lain tetap (ownership diperluas coordinator) | S04 |

## Test: bentuk kontrak baru (Step 6)

| File | Perubahan |
| --- | --- |
| apps/api/src/test/inventory/rm/stock/stock.service.test.ts | idempotency_key pada 11 payload adjust; stock_condition GOOD pada 2 compound where |
| apps/api/src/test/inventory/fg/stock/stock.service.test.ts | sama (11 payload, 2 where) |
| apps/api/src/test/inventory/rm/stock/import/bulk.test.ts | stock_condition GOOD pada 7 where; idempotency_key pada 1 payload adjust |
| apps/api/src/test/inventory/fg/stock/import/bulk.test.ts | sama |
| apps/api/src/test/inventory/rm/stock/import/service.test.ts | condition "GOOD" pada 3 preview row |
| apps/api/src/test/inventory/fg/stock/import/service.test.ts | condition "GOOD" pada 4 preview row |
| apps/api/src/test/inventory/rm/stock/stock.routes.test.ts | idempotency_key pada payload sukses dan payload 403 |
| apps/api/src/test/inventory/fg/stock/stock.routes.test.ts | sama |
| apps/api/src/test/outlet/stock/stock.service.test.ts | field kondisi pada summary kosong |
| apps/api/src/test/purchase/receipt/receipt.service.test.ts | stock_condition GOOD pada 4 compound where |
| apps/api/src/test/warehouse/warehouse.schema.test.ts | stock_role pada 2 fixture response; test response tanpa stock_role ditolak (ownership diperluas coordinator) |
| apps/web/src/features/inventory/rm/stock/__tests__/components/stock-summary.test.tsx | field kondisi pada 2 sel bulan |
| apps/web/src/features/inventory/fg/stock/__tests__/components/stock-summary.test.tsx | field kondisi pada 2 sel bulan |
| apps/web/src/test/inventory/rm/stock/use.stock.test.tsx | idempotency_key pada payload adjust |
| apps/web/src/test/inventory/fg/stock/use.stock.test.tsx | idempotency_key pada payload adjust |
| apps/web/src/test/warehouse/components/detail.test.tsx | stock_role pada fixture |
| apps/web/src/test/warehouse/components/warehouse-card-grid.test.tsx | stock_role pada fixture |
| apps/web/src/test/warehouse/warehouse.schema.test.ts | stock_role pada fixture full row (ownership diperluas coordinator; tidak menambah test schema FE sesuai testing policy) |

## Ringkasan per task pengganti

| Task pengganti | Site source | Test |
| --- | --- | --- |
| S04 | 13 | 3 (outlet fixture, outlet include_zero, materials fixture) |
| S05 | 39 | 2 (adjust negatif RM/FG) |
| S07 Step 6 / S08 Step 5b | 4 | 0 |
| Total | 56 | 5 |
