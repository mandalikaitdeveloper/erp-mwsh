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

## Q01 — Model QC, lot, transaksi turunan, dan koreksi coverage

Status: selesai. Commit Q01: 1c700c1f `feat(qc): add incoming custody and handover models`. Migration SHA: 1c700c1f.

### Perubahan

- apps/api/prisma/schema.prisma:
  - Enum baru: QCIncomingStatus, QCIncomingCorrectionKind, QCIssueType, QCIssuePurpose, QCIssueStatus, QCIssueCorrectionKind, QCHandoverStatus, QCApprovalStage, QCApprovalDecision, QCAttachmentOwnerType, QCAuditEventType.
  - Model baru: QCIncoming, QCIncomingItem, QCLot, QCCount, QCDecision, QCIncomingCorrection, PurchaseReceiptQuantityCorrection, QCIssue, QCIssueItem, QCReturn, QCLoanSettlement, QCIssueCorrection, QCHandover, QCHandoverItem, QCApproval, QCAttachment, QCAuditEvent.
  - Model lama hanya menerima back-relation. PurchaseOrderItem menerima unique (id, po_id, rm_id). PurchaseReceiptItem menerima unique (id, po_item_id). Kedua unique memperluas primary key, sehingga row lama selalu valid.
- apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql: SQL dari `prisma migrate diff` ditambah CHECK constraint.
- apps/api/src/test/setup.ts: `resetDatabase()` menghapus tabel QC sebelum receipt, PO, dan warehouse (urutan FK RESTRICT).
- apps/api/src/test/migration/qc-incoming.migration.test.ts: test catalog dan constraint (13 test).
- packages/shared/src/enums.ts: array enum QC untuk enum parity. Wrapper z.enum dan DTO ditambahkan pada Q02.

### Keputusan desain

- Composite FK menjaga relasi silang: item Incoming → (PO item, PO, RM); lot → (Incoming item, Incoming, PO item, RM); lot → (Incoming, gudang QC, gudang tujuan); lot → (receipt item, PO item).
- Receipt awal terhubung unik: qc_incomings.receipt_id unique dan FK (receipt_id, po_id). qc_lots.receipt_item_id unique dan NOT NULL. Satu lot memakai satu receipt item, sehingga lot dengan batch supplier berbeda memakai receipt item berbeda.
- Urutan receipt: AWAITING_RECEIPT tanpa receipt; QUANTITY_CHECK, QUALITY_CHECK, dan INSPECTION_COMPLETED wajib punya receipt dan received_on. CANCELLED boleh menyimpan receipt sesudah koreksi RECEIVE.
- Saldo custody lot: GOOD + HOLD + REJECT + issued_permanent + loan_outstanding + handed_over = accepted_qty (CHECK). allocated_good_qty ≤ good_qty (CHECK). Semua saldo nonnegatif.
- allocated_qty pada item Incoming menyimpan alokasi aktif sisa PO. Receive mengonsumsi alokasi; cancel melepasnya (Q04/Q05).
- PurchaseReceiptQuantityCorrection immutable: delta ≠ 0, tepat satu sumber (count_id atau incoming_correction_id), reversal_of_id unik. Coverage supplier = net receipt + net koreksi (Q03).
- QCIncomingCorrection dan QCIssueCorrection membalik tepat satu source event satu kali (CHECK kind/sumber, unique per sumber, partial unique satu pembalik issue).
- Item handover memakai FK (handover, gudang QC, gudang tujuan) dan (lot, gudang QC, gudang tujuan). Lot dengan tujuan PO lain ditolak database (QC_DESTINATION_MISMATCH).
- Approval unik per (handover, revision, stage). Histori revision lama tetap ada.
- Attachment dan audit event mempunyai tepat satu pemilik (CHECK). Event utama mutation menyimpan idempotency scope/key/hash unik; event sekunder tanpa key.
- Nomor dokumen (incoming_number, issue_number, handover_number, lot_code) unik. Pembangkitan nomor mengikuti pola max+1 di bawah lock pada service (pola reject FG); tidak ada tabel sequence baru.
- Dua DROP INDEX dari `prisma migrate diff` tidak dimasukkan: supplier_materials_one_preferred_per_rm dan units_name_trgm_idx (drift baseline, sama dengan migration stok).
- Actor disimpan sebagai snapshot (id, email, nama) tanpa FK ke accounts, mengikuti pola created_by yang ada.

### Evidence

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| apps/api | `NODE_ENV=test bun test --serial src/test/migration/qc-incoming.migration.test.ts` (RED, sebelum schema) | 1 | 0 pass, 5 fail: migration tidak ada, tabel/enum/index tidak ada, `relation "qc_incomings" does not exist` | .superpowers/pipeline/qc/reports/logs/q01-red-migration.log |
| apps/api | `pg_dump -Fc` flamboyan_stock_test sebelum migration | 0 | backup scratchpad worker, sha256 prefix 098e3b6469581e6e | terminal |
| apps/api | `NODE_ENV=test DATABASE_URL=<flamboyan_stock_test> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script` | 0 | SQL dasar migration; dua DROP INDEX drift dibuang | terminal |
| apps/api | `NODE_ENV=test DATABASE_URL=<flamboyan_stock_test> bunx prisma migrate deploy` | 0 | 20261019090000_qc_incoming diterapkan; 97 migration | .superpowers/pipeline/qc/reports/logs/q01-migrate-deploy.log |
| apps/api | test migration QC (run pertama sesudah deploy) | 1 | 11 pass, 2 fail: cacat fixture test (unique terpicu sebelum FK; ON DELETE RESTRICT memberi 23001, bukan 23503) | .superpowers/pipeline/qc/reports/logs/q01-green-migration-1.log |
| apps/api | test migration QC sesudah perbaikan fixture (GREEN) | 0 | 13 pass, 0 fail | .superpowers/pipeline/qc/reports/logs/q01-green-migration.log |
| apps/api | `NODE_ENV=test DATABASE_URL=<flamboyan_stock_test> bunx prisma validate` | 0 | valid | .superpowers/pipeline/qc/reports/logs/q01-prisma-validate.log |
| apps/api | `NODE_ENV=test DATABASE_URL=<flamboyan_stock_test> bunx prisma generate` | 0 | Prisma Client v7.9.1 dibuat | .superpowers/pipeline/qc/reports/logs/q01-prisma-generate.log |
| apps/api | `prisma migrate diff` sesudah deploy | 0 | sisa hanya dua DROP INDEX drift baseline | terminal |
| apps/api | `NODE_ENV=test bun run test:migration` | 1 | 55 pass, 3 fail; ketiga fail adalah file guarded (#139 dua file, rbac-org-structure satu file) | .superpowers/pipeline/qc/reports/logs/q01-test-migration.log |
| apps/api | `bun run check:conventions` | 0 | 0 error, 0 warn | .superpowers/pipeline/qc/reports/logs/q01-api-conventions.log |
| apps/api | `bun run check:arch` | 0 | 21 pass | .superpowers/pipeline/qc/reports/logs/q01-api-arch.log |
| apps/api | `bun run typecheck` | 0 | tanpa error | .superpowers/pipeline/qc/reports/logs/q01-api-typecheck.log |
| apps/api | `NODE_ENV=test bun test --serial` tiga file baseline Q00 (smoke `resetDatabase()`) | 0 | 192 pass | .superpowers/pipeline/qc/reports/logs/q01-reset-smoke.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | enum-parity 0, module-parity 0 | .superpowers/pipeline/qc/reports/logs/q01-parity.log |

Pemetaan acceptance pada level database:

- QC-02: lot di gudang QC lain atau dengan tujuan lain ditolak (FK).
- QC-05: count menyimpan delta = actual − previous; koreksi receipt immutable, satu per count.
- QC-14: allocated_good_qty ≤ good_qty; issue item hanya dari lot di gudang QC dokumen.
- QC-17: item handover tidak dapat mencampur tujuan; approval unik per revision dan stage.
- QC-21: semua saldo lot nonnegatif dan rekonsiliasi accepted_qty dijaga CHECK.

### Risiko deploy

- Deploy migration QC memerlukan migration stok lebih dahulu (gate #131).
- CREATE UNIQUE INDEX pada purchase_order_items dan purchase_receipt_items mengunci write tabel tersebut selama index dibuat. Jalankan deploy pada jam sepi jika tabel besar.
- Backup target test pre-Q01 ada di scratchpad worker (sha256 prefix 098e3b6469581e6e). Pulihkan backup ini lebih dahulu jika migration Q01 berubah.

Hook pre-commit Q01 lulus normal: parity dan check-affected (4 task: @erp/api#build, @erp/api#check, @erp/shared#check, @erp/web#check). Log: .superpowers/pipeline/qc/reports/logs/q01-commit.log.

## Q02 — Shared DTO, enum, dan permission QC

Status: selesai. Commit kontrak: `feat(shared): define QC incoming issue and handover contracts`. Contract SHA dicatat pada laporan P1 dan pada plan oleh coordinator.

### Perubahan

- packages/shared/src/enums.ts: wrapper z.enum dan DTO untuk semua enum QC.
- packages/shared/src/qc/incoming/incoming.schema.ts: primitif QC bersama (QCVersion, QCIdempotencyKey, QCSignedQuantity, referensi gudang/RM/lot, timeline event), item input (item, count, decision), Request/Response/Query/Param Incoming, helper `validateQCIncomingRequest`.
- packages/shared/src/qc/issue/issue.schema.ts: item input (item, event item), Request/Response/Query/Param Goods Issue, helper `validateQCIssueRequest`.
- packages/shared/src/qc/handover/handover.schema.ts: item input, Request/Response/Query/Param penyerahan, QCActor, print-data response, konstanta posisi TTD dan watermark, helper `validateQCHandoverRequest`.
- packages/shared/src/qc/attachment/attachment.schema.ts: Request/Response/Download/Param lampiran QC; batas sama dengan term-document.
- packages/shared/src/purchase/po/po.schema.ts (additive): PurchaseOrderQCSummarySchema; field opsional `qc` pada header PO, item PO, dan line PO; `qc_incoming`, `qc_lot`, dan `count_adjustment_qty` opsional pada ringkasan receipt PO.
- packages/shared/src/purchase/receipt/receipt.schema.ts (additive): `qc_incoming`, `qc_lot`, dan `quantity_corrections` opsional. Receipt lama tetap dapat diparse.
- packages/shared/src/rbac/permissions.ts: grup `qc` dengan 21 key kontrak §5. seed-rbac.ts tidak berubah; Role (Jabatan) non-system tidak diberi key baru.
- apps/web/src/features/rbac/permission/permission-scopes.ts: scope qc-incoming, qc-issue, dan qc-handover (R1-F1).
- Test: empat file test schema QC baru; tambahan test pada po.schema.test.ts, receipt.schema.test.ts, rbac/permissions.test.ts, dan apps/web/src/test/rbac/permission-scopes.test.ts.

### Keputusan kontrak (klarifikasi dalam batas kontrak)

- Base Request tanpa refinement, karena Zod menolak .pick()/.partial() pada object yang memiliki refinement. Route memilih field per operasi lalu memanggil `.superRefine(validateQCIncomingRequest | validateQCIssueRequest | validateQCHandoverRequest)`.
- Item input diekspor sebagai schema dasar (pola PurchaseOrderChargeInputSchema). Route create Incoming memakai `QCIncomingItemInputSchema.pick({ po_item_slug, sj_qty })`, sehingga received_qty ditolak pada create.
- Request bersifat strict: status, actor (created_by, posted_by, approved_by, received_by), revision, dan owner_id ditolak.
- Item return dan settlement memakai field `event_items` (kontrak: "return/settlement items").
- `expected_revision` ditambahkan pada base request penyerahan untuk menolak approval/receive pada revision lama (Q10 "wrong revision").
- `surrendered_by_user_slug` berisi account id (guid). Tabel users tidak memiliki slug; identitas user pada wire adalah id.
- Item keputusan menerima `reason` opsional; helper mewajibkan reason jika reject_qty > 0 (kontrak §2: reason wajib pada reject).
- Response memiliki satu projection untuk list dan detail. Detail menambah items, timeline, approvals, corrections, dan attachments melalui field opsional yang terdefinisi.
- Response mutation dapat membawa `replayed` opsional untuk replay idempotent.

### Evidence

| Cwd | Command | Exit | Hasil | Log |
| --- | --- | --- | --- | --- |
| packages/shared | `bun test src/qc src/purchase/po/po.schema.test.ts src/purchase/receipt/receipt.schema.test.ts src/rbac/permissions.test.ts` (RED) | 1 | 33 pass, 7 fail, 5 error: empat modul QC tidak ditemukan, PurchaseOrderQCSummarySchema tidak ada, key qc tidak ada, link QC receipt hilang | .superpowers/pipeline/qc/reports/logs/q02-red-shared.log |
| apps/web | `bunx vitest run src/test/rbac/permission-scopes.test.ts` (RED) | 1 | 7 pass, 1 fail: key qc:* terklasifikasi unknown | .superpowers/pipeline/qc/reports/logs/q02-red-web.log |
| packages/shared | command RED yang sama (GREEN) | 0 | 159 pass, 0 fail, 7 file | .superpowers/pipeline/qc/reports/logs/q02-green-shared.log |
| apps/web | `bunx vitest run src/test/rbac/permission-scopes.test.ts` (GREEN) | 0 | 8 pass | .superpowers/pipeline/qc/reports/logs/q02-green-web.log |
| packages/shared | `bun run gate` | 0 | conventions 0 error, tsc lulus, 852 pass | .superpowers/pipeline/qc/reports/logs/q02-shared-gate.log |
| apps/api | `bun run check:conventions` / `bun run check:arch` / `bun run typecheck` | 0 / 0 / 0 | 0 error / 21 pass / tanpa error | .superpowers/pipeline/qc/reports/logs/q02-api-{conventions,arch,typecheck}.log |
| apps/api | `NODE_ENV=test bun test --serial src/test/rbac src/test/activity-log/permissions.test.ts src/test/me` (regresi registry) | 0 | 170 pass | .superpowers/pipeline/qc/reports/logs/q02-api-rbac.log |
| apps/web | `bun run check` | 0 | conventions, arch, typecheck lulus | .superpowers/pipeline/qc/reports/logs/q02-web-check.log |
| apps/web | `bunx vitest run src/test/rbac` (regresi registry) | 0 | 19 file, 103 pass | .superpowers/pipeline/qc/reports/logs/q02-web-rbac.log |
| root | `bun scripts/check-parity.ts --strict` | 0 | 0 error | .superpowers/pipeline/qc/reports/logs/q02-parity.log |

### Handoff BE/FE (export shared)

- `@erp/shared/qc/incoming/incoming.schema`: RequestQCIncomingSchema/DTO, ResponseQCIncomingSchema/DTO, QueryQCIncomingSchema/DTO, ParamQCIncomingSchema/DTO, QCIncomingItemInputSchema/DTO, QCIncomingCountItemInputSchema/DTO, QCIncomingDecisionItemInputSchema/DTO, validateQCIncomingRequest, QC_INCOMING_SORT_KEYS, QCVersionSchema/DTO, QCIdempotencyKeySchema/DTO, QCSignedQuantitySchema/DTO, QCWarehouseReferenceSchema/DTO, QCRawMaterialReferenceSchema/DTO, QCLotReferenceSchema/DTO, QCTimelineEventSchema/DTO.
- `@erp/shared/qc/issue/issue.schema`: RequestQCIssueSchema/DTO, ResponseQCIssueSchema/DTO, QueryQCIssueSchema/DTO, ParamQCIssueSchema/DTO, QCIssueItemInputSchema/DTO, QCIssueEventItemInputSchema/DTO, validateQCIssueRequest, QC_ISSUE_SORT_KEYS.
- `@erp/shared/qc/handover/handover.schema`: RequestQCHandoverSchema/DTO, ResponseQCHandoverSchema/DTO, ResponseQCHandoverPrintDataSchema/DTO, QueryQCHandoverSchema/DTO, ParamQCHandoverSchema/DTO, QCHandoverItemInputSchema/DTO, QCActorSchema/DTO, validateQCHandoverRequest, QC_HANDOVER_SORT_KEYS, QC_HANDOVER_SIGNATURE_POSITIONS, QC_HANDOVER_WATERMARKS.
- `@erp/shared/qc/attachment/attachment.schema`: RequestQCAttachmentSchema/DTO, ResponseQCAttachmentSchema/DTO, ResponseQCAttachmentDownloadSchema/DTO, ParamQCAttachmentSchema/DTO, QC_ATTACHMENT_MAX_BYTES, QC_ATTACHMENT_MAX_ACTIVE, QC_ATTACHMENT_MIME_TYPES.
- `@erp/shared/purchase/po/po.schema`: PurchaseOrderQCSummarySchema/DTO; field opsional `qc`, `qc_incoming`, `qc_lot`, `count_adjustment_qty`.
- `@erp/shared/purchase/receipt/receipt.schema`: field opsional `qc_incoming`, `qc_lot`, `quantity_corrections`.
- `@erp/shared/enums` (juga `@erp/shared`): array QC, `QC*EnumSchema`, dan `QC*DTO`.
- `@erp/shared/rbac/permissions`: `PERMISSIONS.qc.*` (21 key).
- Export map package (`"./*": "./src/*.ts"`) sudah mencakup subpath qc; package.json dan index.ts tidak berubah.

## Test slot (P1)

- Slot flamboyan_stock_test / Redis 4 dilepas sesudah commit Q02. Tidak ada runner aktif.
- Database berisi 97 migration, termasuk 20261019090000_qc_incoming.
- Jika migration Q01 berubah, pulihkan backup pre-Q01 lebih dahulu (scratchpad worker, sha256 prefix 098e3b6469581e6e).

## Q17 documentation and Postman

Integration A (Q17 Langkah 1–3 dan bagian dokumentasi Langkah 4). Worker: claude:claude-opus-5-5, Orca dispatch ctx_73a25604e2a6. Base 1bb76e39. Tidak ada perubahan source aplikasi.

### Commit

| SHA | Item |
| --- | --- |
| f9850f1c | API docs per scope: `apps/api/docs/application/qc/{incoming,issue,handover,attachment}/{README.md,frontend-integration.md}` |
| aa53853b | Docs perilaku yang berubah: PO README dan FE, warehouse README dan FE, `DATABASE.md`, `docs/App/purchase/PRD.md` §17, `business-flow.md` §17, `docs/product-context.md` |
| ee2f2017 | Folder Postman `QC` (32 request, 22 variabel `qc_*`) |
| 3d3ae4fe | `docs/testing/qc-incoming-fe-uit.md` (semua kasus `Not run`) |

### Perintah dan hasil

| Cwd | Perintah | Exit | Hasil |
| --- | --- | --- | --- |
| apps/api | `bun run postman:validate` | 0 | JSON valid (501.5 KB) |
| root | `bun run check:workflow` | 0 | 0 error |
| root | `git diff --check 1bb76e39..HEAD` | 0 | Tidak ada masalah whitespace |
| root | `sh .superpowers/pipeline/qc/int-a/run-live-check.sh` | 0 | 59 request, 0 mismatch |
| root | hook pre-commit (parity, turbo check @erp/api dan @erp/web) pada setiap commit | 0 | Lulus; tanpa `--no-verify` |

### Live check

- Target: PostgreSQL `flamboyan_stock_test` (localhost) dan Redis db 4 dari `apps/api/.env.test`. Nama database dan Redis db divalidasi oleh skrip sebelum start. Tidak ada `apps/api/.env` di worktree.
- API: `bun src/server.ts` sebagai child process (PID 8536), port 3999, `NODE_ENV=test`, env eksplisit dari `.env.test`.
- Storage: stub S3 lokal di 127.0.0.1:3998 (menerima PUT dan DELETE). Tidak ada storage nyata yang dipakai.
- Fixture: helper test `seedQcContext` (prefix receipt fixture) dan empat akun `live-qc-*@test.local` dengan token `is_system` untuk maker, Kepala QC, Kepala Gudang RM, dan penerima RM. Untuk kasus `WAREHOUSE_ARCHIVED`, skrip mengisi `deleted_at` gudang QC lalu mengosongkannya lagi.
- Urutan: Incoming (create, replay, conflict, detail, edit, stale, receive dengan dua batch), receipt Purchase legacy, count error, count, koreksi COUNT, hitung ulang, decision, koreksi DECISION, Goods Issue LOAN (return, reverse return, settlement, reverse settlement, reverse), CONSUMPTION dan reverse ke gudang diarsipkan, handover (create, revise, submit, approve, reject, receive, print-data, reverse, cancel), attachment (upload, replay, download, delete), Incoming kedua (cancel), Incoming ketiga (receive, koreksi RECEIVE), dan detail PO.
- Setiap response 2xx lolos `safeParse` schema shared (`ResponseQCIncomingSchema`, `ResponseQCIncomingListSchema`, `ResponseQCIssueSchema`, `ResponseQCIssueListSchema`, `ResponseQCHandoverSchema`, `ResponseQCHandoverListSchema`, `ResponseQCHandoverPrintDataSchema`, `ResponseQCAttachmentSchema`, `ResponseQCAttachmentDownloadSchema`, `ResponsePurchaseOrderSchema`). Replay memeriksa `replayed`.
- Kode error yang terbukti: `IDEMPOTENCY_CONFLICT` 409, `STALE_VERSION` 409, `QC_RECEIPT_REQUIRED` 400 (route receipt legacy), `QC_QUANTITY_MISMATCH` 400 (matches_sj pada item multi-lot, count NO_REMAINING, count OVER_TOLERANCE), `WAREHOUSE_ARCHIVED` 409, `QC_APPROVAL_ACTOR_INVALID` 400 (maker dan actor QC pada tahap RM).
- Hasil: 59 request, 0 mismatch. Tabel lengkap: `.superpowers/pipeline/qc/reports/int-a-live-check.md` (gitignored).

### Proses dan test slot

- API dihentikan dengan SIGTERM; exit code 0. Sesudahnya `ps -p 8536` tidak menemukan proses, `lsof` tidak menemukan listener di port 3998 dan 3999, dan tidak ada proses `src/server.ts`.
- Cleanup: `cleanupQcIncoming`, activity log, dan akun `live-qc-*` dihapus. Hitungan sesudahnya: akun `live-qc-*` 0, `qc_incomings` 0, `qc_lots` 0, `qc_audit_events` 0.
- Slot flamboyan_stock_test / Redis 4 dilepas sesudah live check. Tidak ada runner aktif.

### Catatan

- Soft delete gudang dengan dokumen QC aktif mengembalikan 400 `WAREHOUSE_QC_DOCUMENT_ACTIVE`. Hanya `DELETE /warehouse/clean` dengan referensi QC yang mengembalikan 409. Dokumen warehouse mencatat perilaku aktual ini.
- Browser UIT belum dijalankan; Integration B menjalankannya.

## Q17 browser UIT dan Q18

Integration B (Q17 Langkah 5, Q18 Langkah 1–4). Worker: claude:claude-opus-5-5, Orca task `task_9ad3b185f33e`, dispatch `ctx_4a005f24f3a2`. Base `3a0908f9`. Tidak ada perubahan source aplikasi.

### Commit

| SHA | Item |
| --- | --- |
| cebbf0bf | Hasil browser UIT di `docs/testing/qc-incoming-fe-uit.md` dan screenshot di `docs/superpowers/reviews/assets/qc-incoming-uit/` |
| 14115ac3 | `docs/superpowers/reviews/2026-10-16-qc-incoming-cutover.md` |

### Test slot

- Owner: worker Integration B. Target: PostgreSQL `flamboyan_stock_test` (localhost) dan Redis db 4. `env.sh` memvalidasi nama database dan menolak run jika `apps/api/.env` ada. Credential tidak dicetak.
- Backup baseline sebelum seed: `.superpowers/pipeline/qc/int-b/slot-baseline.dump` (`pg_dump -Fc`).
- Urutan runner: seed project, fixture UIT, API/web/stub S3, harness Playwright, skenario Q18, `bun run test`, `bun run test:migration`. Tidak ada runner yang tumpang tindih.
- Sesudah runner terakhir: reset schema `public` dengan guard nama database, lalu `pg_restore --exit-on-error --single-transaction` dari baseline, exit 0. Hasil: 98 migration, 2 akun, 0 `qc_incomings`, 0 `purchase_orders`. Redis db 4 `dbsize` 0.
- Slot `flamboyan_stock_test` / Redis 4 dilepas. Tidak ada runner aktif.

### Browser UIT (Q17 Langkah 5)

- 35 kasus: 32 Pass, 3 Fail (UQC-10, UQC-11, UQC-14), 0 Not run. Dua pemeriksaan tambahan (state loading/error/empty, kontrol read-only) Pass. Tabel lengkap: UIT §Results (19 October 2026).
- D1: `qc_lots.counted_at` ditulis dengan `NOW()` pada kolom `timestamp without time zone`. Pada database dengan time zone `Asia/Jakarta`, UI menampilkan waktu hitung 7 jam terlambat.
- D2: `Keluarkan Barang` pada detail Incoming membuka dialog Goods Issue tanpa baris lot. Workaround run: `/qc/issue` → `Catat Pengeluaran` → `Pilih Incoming`.
- Koordinator memutuskan run dilanjutkan dan mendispatch perbaikan D1 dan D2. UQC-10, UQC-11, UQC-14 wajib dijalankan lagi sesudah perbaikan.
- Proses: stub S3 (PID 29850), API (29852), web `bun run dev` (29854) dan child Vite (29856) dihentikan dengan SIGTERM. Sesudahnya `ps -p` tidak menemukan keempat PID, dan `lsof` tidak menemukan listener di port 3000, 3001, dan 9555.

### Skenario end-to-end dan rekonsiliasi (Q18 Langkah 1–2)

API berjalan pada test slot dengan actor non-system A1 (maker), A3 (Kepala QC), A4 (Kepala Gudang RM), dan A5 (penerima RM). PO `UIT-QC-PO-Q18`, RM baru, order 100.

1. Incoming 1: SJ 100, terima 100, hitung 98 (delta -2). Sesudah hitung: `supplier_open_qty` 2, `count_adjustment_qty` -2.
2. Incoming 2 (susulan supplier): SJ 2, terima 2, hitung sesuai SJ.
3. Keputusan: lot 1 GOOD 93, REJECT 5; lot 2 GOOD 2.
4. Sampling: CONSUMPTION 3 GOOD. Pinjaman 6 GOOD: kembali 2 (lalu GOOD 2), penyelesaian 1, outstanding 3.
5. Handover lot 1 50 + lot 2 2: submit, approve-qc (A3), approve-rm (A4), terima (A5). Approval tidak mengubah stok RM.

| Kuantitas | Nilai |
| --- | ---: |
| Accepted actual (jumlah lot) | 100 |
| Saldo QC (HOLD 0 + GOOD 36 + REJECT 5) | 41 |
| Pemakaian permanen (sampling 3 + penyelesaian 1) | 4 |
| Pinjaman outstanding | 3 |
| Handover RM diterima | 52 |
| Ledger gudang QC (HOLD + GOOD + REJECT) | 41 |
| Ledger gudang RM GOOD | 52 |

100 = 41 + 4 + 3 + 52. Coverage supplier (terpisah): order 100, `supplier_received_qty` 100 (receipt 102, koreksi hitung -2), `legacy_settled_missing_qty` 0, `supplier_open_qty` 0, PO `RECEIVED`. Goods Issue dan pinjaman tidak mengubah coverage supplier. 8 pemeriksaan skrip PASS. Skrip dan output: `.superpowers/pipeline/qc/int-b/q18.ts`, `reports-q18-reconciliation.md` (gitignored).

### Cutover (Q18 Langkah 3)

Prosedur: [QC incoming cutover](2026-10-16-qc-incoming-cutover.md). Recovery migration QC pada target disposable belum diuji; prosedurnya sama dengan bukti cutover kondisi stok §4.4.

### Gate akhir (Q18 Langkah 4)

Code SHA yang diuji: `14115ac3` (source aplikasi sama dengan `3a0908f9`). Log: `.superpowers/pipeline/qc/int-b/logs/gates/`.

| Cwd | Perintah | Exit | Hasil |
| --- | --- | --- | --- |
| packages/shared | `bun run gate` | 0 | 858 pass, 0 fail |
| apps/api | `bun run gate` | 0 | conventions, arch (22 pass), typecheck lulus |
| apps/api | `bun run test` (test slot) | 1 | 3731 pass, 2 fail. Kedua fail: `monthly Growth seed` (#113, pre-existing). Tidak ada regresi. |
| apps/api | `bun run test:migration` (test slot) | 1 | 55 pass, 3 fail. Ketiga fail: guard nama database pada `purchase-database-contract`, `purchase-index-plans` (#139) dan `rbac-org-structure` (guard RBAC). Koordinator menjalankan ketiga file ini terpisah. `qc-incoming.migration.test.ts` lulus. |
| apps/web | `bun run gate` | 0 | 237 file, 1676 test pass |
| apps/web | `bun run test:ui` | 0 | 152 file, 1077 test pass |
| apps/web | `bun run build` | 0 | Build lulus |
| root | `bun run check:workflow` | 0 | 0 error |
| root | `bun run check:parity` | 0 | 0 error, 0 warn |
| root | `bun run check:security` | 0 | PASS (282 file berubah, 2 scope security) |
| root | `git diff --check 005858f9..HEAD` | 2 | Trailing whitespace pada `2026-10-19-qc-incoming-code-fe-review-r2.md:9` dan `-r3.md:9` (baris `Verdict:`; commit `99761a7d`, `5347b3f0`). Pre-existing pada branch, di luar ownership Integration B; belum ada issue. |

Hook pre-commit (parity, check-affected) lulus pada kedua commit; tanpa `--no-verify` dan tanpa `git stash`.

### Status

- Belum Ready for PR: D1 dan D2 terbuka, dan `git diff --check` memerlukan keputusan koordinator.
- CI pada commit PR belum ada. Otorisasi deploy pengguna belum ada.

## Integration C — perbaikan D1 dan D2

Worker: claude:claude-opus-5-5, Orca task `task_349e3b38d361`, dispatch `ctx_8210d46d47a7`. Mode 1 (FULL). Base `fe86c447`. Sesi Integration B yang sudah dilepas membuat `c1a40400` dan `cc0b90ea` sebelum dispatch ini. Koordinator menghentikan sesi itu. Integration C memeriksa kedua commit dan melengkapinya.

### Commit

| SHA | Item |
| --- | --- |
| c1a40400 | D1 (Integration B): `qc_lots.counted_at` ditulis `NOW() AT TIME ZONE 'UTC'`. |
| cc0b90ea | D2 (Integration B): reset dialog Goods Issue memakai baris lot dari Incoming yang ada di cache. |
| e5c04936 | D1: pola yang sama untuk semua raw write QC (`updated_at` pada receive, count, decision, Goods Issue, return, settlement, alokasi/receive/reverse handover, owner attachment). Test `qc.session-time-zone.test.ts`. |
| dcdbb84c | D2: `Posting Pengeluaran` nonaktif selama form tidak punya baris lot. Dua test komponen tambahan. |
| 805146a9 | Hasil re-run UIT UQC-10, UQC-11, UQC-14 dan screenshot `int-c/`. |

### Bukti RED → GREEN

- D1: `src/test/qc/qc.session-time-zone.test.ts` menjalankan setiap transaksi service dengan `SET LOCAL TIME ZONE 'Asia/Jakarta'` dan membaca timestamp lewat Prisma. Versi awal test (2 kasus) pada `fe86c447`: 2 fail (+7 jam). Pada `cc0b90ea` (hanya `counted_at` diperbaiki): 0 pass, 8 fail. Sesudah `e5c04936`: 8 pass, 0 fail. Test `incoming.count.test.ts` dari `c1a40400` hanya membuktikan kasus ini jika time zone server bukan UTC.
- D2: `apps/web/src/test/qc/issue/issue-dialog.test.tsx` me-render `IssueDialog` asli. Terhadap komponen `fe86c447`: 2 fail (baris lot dengan cache, tombol nonaktif tanpa baris), 1 pass (Incoming dimuat sesudah dialog terbuka, regression guard). Sesudah `dcdbb84c`: 3 pass.
- Log: `.superpowers/pipeline/qc/int-c/logs/` (`d1-red*.log`, `d1-green*.log`, `d2-red*.log`, `d2-green.log`).

### Browser UIT (re-run)

- Lingkungan sama dengan Integration B: seed project, fixture F1–F6, actor A1–A11, stub S3, Chromium 1440 × 900, time zone `Asia/Jakarta`. Code `dcdbb84c`.
- Harness membuka dialog Goods Issue hanya lewat `Keluarkan Barang` pada `/qc/incoming/$slug`, tanpa workaround.
- Kasus setup UQC-P1, UQC-01–09, UQC-20: Pass lagi. Kasus target UQC-10, UQC-11, UQC-14: Pass.
- D1 di UI: `counted_at` `2026-10-19T08:21:43.083Z`, `created_at` hitung `08:21:43.089Z` (6 ms). Baris lot menampilkan `Dihitung 19 Okt 2026, 15.21 WIB`, sama dengan jam dinding.
- Total UIT: 35 Pass, 0 Fail, 0 Not run.
- Proses: stub S3, API, dan web dihentikan dengan SIGTERM. Tidak ada proses yang tersisa, dan tidak ada listener di port 3000, 3001, 9555 (`.superpowers/pipeline/qc/int-c/logs/shutdown-proof.txt`).

### Test slot

- Owner: Integration C. Target `flamboyan_stock_test` dan Redis db 4, divalidasi sebelum setiap runner, seed, dan server. Baseline `pg_dump -Fc` sebelum seed: `.superpowers/pipeline/qc/int-c/slot-baseline.dump`.
- Sesudah runner DB terakhir: reset schema `public` dengan guard nama database, `pg_restore --exit-on-error --single-transaction` exit 0. Hasil: 98 migration, 2 akun, 0 `qc_incomings`, 0 `purchase_orders`. Redis db 4 `dbsize` 0. Slot dilepas.

### Gate

Code SHA yang diuji: `805146a9` (source aplikasi sama dengan `dcdbb84c`). Log: `.superpowers/pipeline/qc/int-c/logs/gates/`.

| Cwd | Perintah | Exit | Hasil |
| --- | --- | --- | --- |
| apps/api | `bun run gate` | 0 | conventions, arch (22 pass), typecheck lulus |
| apps/api | `bun test --serial src/test/qc src/test/purchase src/test/warehouse` (test slot) | 0 | 660 pass, 0 fail, 50 file |
| apps/web | `bun run gate` | 0 | 237 file, 1676 test pass |
| apps/web | `bun run test:ui` | 0 | 153 file, 1080 test pass |
| apps/web | `bun run build` | 0 | Build lulus |
| root | `bun run check:parity` | 0 | 0 error, 0 warn |
| root | `bun run check:security` | 0 | PASS (293 file berubah, 2 scope security) |
| root | `git diff --check 005858f9..HEAD` | 0 | Tidak ada temuan |

Hook pre-commit (parity, check-affected) lulus pada setiap commit; tanpa `--no-verify` dan tanpa `git stash`.

### Status

- D1 dan D2 tertutup. UIT 35 Pass, 0 Fail.
- Belum ada CI pada commit PR dan belum ada otorisasi deploy pengguna.
