# Item master CODE review round 2

Reviewer: codex CLI, model gpt-6-luna, effort medium (roster in the plan Execution Context). Read-only, stage CODE (`.agents/prompt-review.md`).

Slices of about 10 files for full coverage. Dispositions: G1, G3, G4, H1, H3, I1–I4, J1 fixed in 6b242938a; G2 batched in r4, residual rejected (main pattern); H2 rejected (D14 pattern of main); J2 rejected after a wrong fix, reverted in 7b139938e. See the plan ledger.

### slice 03r1

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

**[Certain]** `LATEST_DEMAND_JOIN` counts own FG-role sales without checking item status. Flow rules exclude `NEW_LAUNCHING` from FG Forecast; this can inflate an item’s default recommendation sort demand.

Findings:

- id: F1
  severity: medium
  rule: IM3
  path: `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:182`
  evidence: For an item with an active FG role, `NEW_LAUNCHING` status, and issuance in the latest FG month, this query includes its sales. Flow rules say `NEW_LAUNCHING` has no FG Forecast. The recipe demand branch filters by `BOM_ELIGIBLE_FG_STATUSES`; this own-sales branch does not.
  fix: Filter `oi.status` to forecast-eligible status in the own-sales branch.

Coverage: Read all 10 slice files in full: `rm-item-lock.shared.ts`, `rm-planning.line-multiplier.shared.ts`, `rm-planning.mutation.shared.ts`, `rm-planning.paired-stock.shared.ts` (deleted diff), `rm-planning.read.shared.ts`, `rm-planning.scope.shared.ts`, `rm-planning.source.shared.ts`, `note.service.ts`, `rm-forecast.service.ts`, `settings.service.ts`. Checked item-master IM3, forecast status rules, item-lock ordering, layer boundaries, stock queries, and recommendation demand SQL. Did not run tests or gates.

### slice 03r2

Reviewed: `02cf23dd0`

## Findings

1. **Medium — Builder runs database work per new material (D09)**  
   [builder.service.ts](apps/api/src/modules/application/inventory/fg/builder/builder.service.ts:154)  
   Loop awaits item creation and supplier writes for each NEW material. Request allows up to 50 materials, so one transaction can issue hundreds of queries and exceed its 15-second timeout. Batch item, role, and forecast-parameter writes; batch supplier resolution where possible.

2. **High — Clean Trash scales one transaction across all trashed items (D09, data.md “Delete strategy”)**  
   [fg.service.ts](apps/api/src/modules/application/inventory/fg/fg.service.ts:638)  
   `clean` locks every trashed item, then runs per-item savepoint and delete queries inside one transaction. This conflicts with the spec’s per-item transaction and holds an unbounded lock set; enough Trash rows can time out and roll back the whole clean. Process items in bounded transactions per spec, preserving each item’s tombstone and Restrict handling.

3. **Low — No-op bulk eligibility write changes audit actor without all role keys (IM5)**  
   [fg.service.ts](apps/api/src/modules/application/inventory/fg/fg.service.ts:520)  
   Permission checks cover only items whose `is_others` value changes, but `updateMany` writes `updated_by` for every selected item. A user with only FG write permission can change audit metadata on an unchanged dual-role item. Update only `changing` item IDs; return zero when none change.

**Coverage:** Read these 10 slice files in full: `builder.controller.ts`, `builder.service.ts`, `fg.controller.ts`, `fg.route.ts`, `fg.service.ts`, `import/bulk/bulk.upsert.ts`, `import/import.controller.ts`, `import/import.schema.ts`, `import/import.service.ts`, `import/queue/import.queue.ts`. Also reviewed named module docs, ADR, plan, and backend/frontend rule catalogs.

**Verdict: CHANGES_REQUESTED**

### slice 03r3

Reviewed: `02cf23dd0`

Verdict: **APPROVED**

Summary: [Certain] Slice 03r3 konsisten dengan kontrak item master dan rule yang diperiksa. Tidak ada temuan yang perlu diperbaiki.

Findings:
- Tidak ada.

Coverage: Membaca penuh diff dan seluruh file target:
`apps/api/src/modules/application/inventory/fg/import/queue/import.worker.ts`; `paired-rm/paired-rm.controller.ts`; `paired-rm/paired-rm.route.ts`; `paired-rm/paired-rm.schema.ts`; `paired-rm/paired-rm.service.ts`; `rm-role/rm-role.controller.ts`; `rm-role/rm-role.route.ts`; `rm-role/rm-role.schema.ts`; `rm-role/rm-role.service.ts`; `sheet/sheet.service.ts`. File `paired-rm/*` sudah dihapus pada commit; isi lengkap ditinjau dari diff. Memeriksa plan N1–N9, README IM1–IM27 dan AC/AB, `data.md`, `flow.md`, `api.md`, `ui.md`, ADR 0007, rule catalog backend/frontend, serta helper role, import, slug resolution, dan sheet sync. Fokus: lock item sebelum baca role, role permissions, frozen tables, contract `@erp/shared`, N+1, error behavior, dan sheet resync.

Limitations: Tidak menjalankan test, gate, Git, atau review UI karena slice tidak mengubah UI. OWASP gate terpisah; review ini bukan pengganti gate tersebut. Saya tidak memverifikasi status test, security gate, atau CI.

### slice 05r1

Reviewed: `02cf23dd0`

**[Certain]** Satu finding medium: `decideImportRow` checks permission keys against active roles *after* import. For RM imports, API docs require keys for the roles being edited. That can reject valid imports that add an RM role. The selected bulk import calls this check.

**Finding**

- **F1 — medium — IM6 / API permission matrix**  
  `apps/api/src/modules/application/inventory/shared/item-import.shared.ts:160`  
  RM import of an FG-only item requires both FG and RM write keys because `after` contains both roles. The API matrix says adding an RM role requires `rm:write`. Separate add-role authorization from shared-field edit authorization; require both keys only when the row edits shared fields.  
  **Scenario:** actor has `rm:write`; row adds RM role to FG-only item without changing shared fields → row is rejected.

**OWASP coverage**

- Idempotency: n/a; slice adds no stock, money, or document posting.
- Race conditions: checked SKU registry reservation, supplier locks, sorted item locks, and post-lock role reads; no defect found.
- N+1: checked import batching and RM list/report queries; no per-row query found.
- A01 / API1 / API5 / API7: checked route permissions and import ownership; no defect found. Tenant isolation n/a.
- A02 / API8: checked route body limits and middleware; no defect found.
- A03: n/a; no dependency changes.
- A04 / API2 / A07: n/a; no credential or authentication changes.
- A05: checked tagged SQL, CSV handling, and log inputs; no defect found.
- A06 / API6: F1 permission mismatch.
- A08: checked item and role writes, frozen-table use, and activity logging; no defect found.
- A09: checked activity logging and worker logs; no defect found.
- A10: checked transaction errors and worker failures; no defect found.
- API3: checked validated request schemas and mapped responses; no defect found.
- API4: checked upload limits, import row cap, and query bounds; no defect found.
- API9: checked route additions and Postman scope; n/a, no integration route change.
- API10: checked Google Sheets call paths; no defect found.

**Coverage:** Read all 10 slice files in full: `bulk.upsert.ts`, `import.controller.ts`, `import.schema.ts`, `import.service.ts`, `rm-import.queue.ts`, `rm-import.worker.ts`, `rm.controller.ts`, `rm.route.ts`, `rm.service.ts`, `sheet.service.ts`. Checked plan, item-master docs, ADR, backend and frontend rule catalogs, code-review/security/auth checklists, shared import/lock helpers, and OWASP catalog. No tests or gates run.

**Verdict: CHANGES_REQUESTED**

### slice 05r2

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Summary: [Certain] Satu finding medium. `applyRMStockImport` menjalankan transaksi dan query berulang untuk tiap baris, melanggar D09.

Findings:

- id: F1
  severity: medium
  rule: D09
  path: `apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:78-87`
  evidence: Loop membuka satu transaksi per baris. Tiap transaksi mengunci warehouse dan item, lalu membaca saldo. Batas impor 5.000 baris (`import.service.ts:30,113`), sehingga satu job dapat menjalankan ribuan transaksi serial beserta query berulang.
  fix: Proses baris dalam chunk terbatas. Kunci semua item chunk dalam urutan ID, baca saldo secara batch, lalu tulis hasil tanpa helper database per baris.

Coverage: Baca penuh sepuluh file slice: `sheet.utils.ts`, `bulk.upsert.ts`, `import.service.ts`, `rm-stock-import.worker.ts`, `stock.service.ts`, `fg-group.shared.ts`, `item-access.shared.ts`, `item-import.shared.ts`, `item-resolve.shared.ts`, `item-role.shared.ts`.

Limitations: Tidak menjalankan test atau gate sesuai instruksi review. Review dibatasi pada slice dan bukti kode statis.

### slice 05r3

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Summary: [Certain] Sinkronisasi sheet berjalan setelah mutasi, tetapi enqueue yang gagal menghasilkan Promise rejection tanpa penanganan.

Findings:

- id: F1
  severity: medium
  rule: G06, J02
  path: `apps/api/src/modules/application/inventory/shared/item-sheet.shared.ts:15`
  evidence: `void enqueueFGSheetSync(...)` dan pemanggilan RM di baris 17 melepas Promise. Fungsi queue dapat gagal saat `queue.add`; jalur ini tidak menangkap atau mencatat kegagalan.
  fix: Tangkap dan catat kegagalan enqueue di pemanggil atau fungsi queue. Pertahankan jalur pemulihan resync.

Coverage: Membaca penuh `item-sheet.shared.ts`, `item-tombstone.shared.ts`, `pair-invariant.shared.ts` (terhapus; isi dari diff), `pair-rm.shared.ts` (terhapus; isi dari diff), `rm-trash.shared.ts`, `rm-write.shared.ts` (baris 1–150 dan 151–159), `sheet-rekey.queue.ts`, `sheet-rekey.schema.ts`, `sheet-rekey.service.ts`, `sheet-rekey.worker.ts`. Memeriksa aturan backend terkait lock, SQL, Promise, dan job; konteks item-master, rencana, serta antrean sheet yang dipanggil. Tidak menjalankan tes atau gate.

### slice 06r1

Reviewed: `02cf23dd0`

**[Certain]** Tidak ada finding pada slice ini. Diff konsisten dengan IM16, IM18, IM20, IM23, IM27, aturan layer, dan kontrak `@erp/shared` yang berlaku.

**Findings:** Tidak ada.

**Coverage:** Baca penuh 10 file slice: `stock-condition.service.ts`, `fg-category.service.ts`, `rm-category.service.ts`, `unit.service.ts`, `safety-stock.service.ts`, `stock.service.ts`, `upload.service.ts`, `view.service.ts`, `forecast.service.ts`, `prodev.fg.shared.ts`. Baca diff, plan, seluruh dokumen modul, ADR, katalog aturan backend/frontend, OWASP, `docs/DESIGN.md`, dan testing policy. Periksa idempotensi, race condition, N+1, serta pemetaan SKU, role, dan status.

**Batasan:** Tidak menjalankan test atau gate. Security gate terpisah; review ini tidak menggantikan buktinya.

**Verdict: APPROVED**

### slice 06r2

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Summary: **[Certain]** Satu temuan medium: Recommendation masih menampilkan item setelah peran RM dinonaktifkan. Pembacaan itu melanggar IM2 dan IM15.

Findings:

- id: F1
  severity: medium
  rule: IM2, IM15
  path: `apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts:61-67`
  evidence: Query halaman dan total hanya memeriksa apakah ID item muncul di BOM, koreksi, atau Work Order. Query tidak memeriksa `raw_material_details.removed_at IS NULL`. Menghapus peran RM pada item yang masih punya koreksi Prodev dapat membuat item tanpa peran aktif tetap muncul di Recommendation.
  fix: Batasi query halaman dan total ke item dengan peran RM aktif. Tambahkan skenario uji untuk item yang peran RM-nya dihapus tetapi koreksi Prodev masih tersimpan.

Coverage: Baca penuh semua file slice: `apps/api/src/modules/application/prodev/internal/prodev.lock.shared.ts`, `apps/api/src/modules/application/prodev/internal/prodev.role.utils.ts`, `apps/api/src/modules/application/prodev/options/options.service.ts`, `apps/api/src/modules/application/prodev/projection/finish.service.ts`, `apps/api/src/modules/application/prodev/projection/projection.service.ts`, `apps/api/src/modules/application/prodev/recommendation/recommendation.service.ts`, `apps/api/src/modules/application/prodev/work-order/work-order.service.ts`, `apps/api/src/modules/application/purchase/general-item/general-item.controller.ts`, `apps/api/src/modules/application/purchase/general-item/general-item.route.ts`, `apps/api/src/modules/application/purchase/general-item/general-item.schema.ts`. Cocokkan diff, plan, docs modul, ADR, AGENTS, katalog aturan backend dan frontend, lock, lapisan layanan, kontrak shared, kode error, dan skenario N+1 serta race.

Limitations: Tidak menjalankan test atau gate, sesuai instruksi review. Tidak menilai OWASP gate terpisah.

### slice 06r3

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Temuan:

- F1 — **medium**; rule **IM2, IM15**; `apps/api/src/modules/application/purchase/items/items.service.ts:79`. Item dengan role row yang sudah dihapus mendapat `roles: []`, lalu diklasifikasikan sebagai `GENERAL`. IM2 mendefinisikan general item sebagai item yang tidak pernah memiliki role row. Picker jadi memberi label kind yang salah. Bedakan “tidak ada role aktif” dari “tidak ada role row”; klasifikasikan sebagai `GENERAL` hanya saat kedua detail row tidak ada.

Coverage: Baca utuh 10 file slice: `general-item.service.ts`, `prodev-projection.shared.ts`, `purchase-order.mapper.shared.ts`, `items.controller.ts`, `items.route.ts`, `items.schema.ts`, `items.service.ts`, `amend.service.ts`, `approval.service.ts`, `candidates.service.ts`. Cek aturan dan kontrak item master yang relevan. **Tidak menjalankan git, tes, atau gate.**

### slice 07r1

Reviewed: `02cf23dd0`

- **[medium]** `apps/api/prisma/seed.ts:227–230` — **IM1**. Seed creates new item ID when SKU exists in permanent registry but item was cleaned up. Registry keeps old ID because upsert uses `update: {}`; new item then reuses reserved SKU with a different identity. Check registry before creating; refuse reseed when SKU is reserved without a live item, or restore original item identity under an approved rule.

Coverage: full read of `20261115030000_item_master_tables/migration.sql`, `20261115030100_item_master_backfill/migration.sql`, `20261115030200_item_master_fk_retarget/migration.sql`, `seed.ts`, `backfill-paired-rm.ts`, `repair-forecast-percentage-data.ts`, `queue.ts`, `fg-slug.ts`, and `get-or-create.ts`; `schema.prisma` reviewed at changed sections and item models. Context reviewed: plan, item-master module docs, ADR, backend and frontend rule catalogs.

**CHANGES_REQUESTED**

### slice 07r2

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Summary: Ada satu temuan medium. Pemeriksaan hak akses supplier memakai klasifikasi yang bisa berubah setelah dibaca.

Findings:

- id: F1
  severity: medium
  rule: IM19, D14
  path: `apps/api/src/lib/item-supplier-rows.ts:46-62`
  evidence: Skenario: pembacaan awal melihat supplier biasa; impor mengubahnya menjadi fragrance sebelum lock. `FOR KEY SHARE` tidak menahan perubahan kolom non-key. Guard memakai `resolved.hasFragrance` dari nilai lama, lalu dapat menyimpan link fragrance tanpa akses.
  fix: Ambil lock `FOR SHARE` pada supplier sebelum memeriksa klasifikasi dan status hapus. Baca ulang nilai setelah lock, lalu validasi akses memakai nilai terkunci.

Coverage: Dibaca penuh: `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/lib/item-lock.ts`, `apps/api/src/lib/item-supplier-rows.ts`, `apps/api/src/lib/stock-ledger.ts`, `apps/api/src/worker.ts`, `packages/shared/src/qc/incoming/incoming.schema.ts`, `packages/shared/src/rbac/permission-dependencies.ts`, `packages/shared/src/rbac/permission-levels.ts`, `packages/shared/src/rbac/permissions.ts`. Dicocokkan dengan prompt review, plan, README item master, data, flow, API, UI, ADR, serta katalog aturan backend/frontend. Tes dan gate tidak dijalankan sesuai instruksi review.

### slice 09q1

Reviewed: `02cf23dd0`

Verdict: **APPROVED**

Summary: [Certain] Tidak ada defect baru pada slice ini. Lock item mendahului pembacaan role, dan kuantitas FG diperiksa pada penerimaan, hitung, dan keputusan QC.

Findings: Tidak ada.

Coverage: File dibaca penuh per bagian 150 baris: `apps/api/src/modules/application/qc/incoming/incoming.service.ts`. Diff dibaca penuh: `/tmp/item-master/slice-09q1.diff`. Memeriksa aturan IM4, IM9, IM10, alur locks, helper lock item, dan perubahan kontrak QC.

Limitations: Tidak menjalankan test atau gate, sesuai instruksi review. Tidak menjalankan Git.

### slice 09q2

Reviewed: `02cf23dd0`

**Verdict: APPROVED**

**[Certain]** Tidak ada finding terbuka pada diff slice ini. Lock item mengikuti urutan QC, validasi peran membaca hasil lock, dan lot reference memakai kontrak bersama.

**Findings:** Tidak ada.

**Coverage:** `apps/api/src/modules/application/qc/internal/qc.shared.ts` dibaca penuh (431 baris), termasuk diff. Saya cek pemanggil helper, `item-lock.ts`, skema QC bersama, aturan IM4/IM9/IM25, dan katalog backend terkait.

**Limitations:** Tes, gate, dan security review tidak dijalankan; security gate terpisah.

### slice 09q3

Reviewed: `02cf23dd0`

Verdict: **APPROVED**

Summary: [Certain] Perubahan mengunci item sebelum membaca role dan memeriksa kuantitas FG pada Goods Issue, return, dan settlement. Tidak ada defect yang ditemukan pada slice ini.

Findings:
- Tidak ada.

Coverage: `apps/api/src/modules/application/qc/issue/issue.service.ts` — dibaca utuh dalam bagian 150 baris; diff slice; aturan IM4, IM9, D14 dan N3; helper `lockLotItems` dan `assertWholeForFgRole`; konteks Goods Issue pada plan dan dokumen modul.

Limitations: Review hanya mencakup slice 09q3 di commit `02cf23dd0`. Tes dan gate tidak dijalankan sesuai instruksi.

### slice 09w

Reviewed: `02cf23dd0`

Verdict: APPROVED

Summary: [Certain] Slice 09w konsisten dengan IM8, IM13, dan IM16. Perubahan label forecast menunjukkan satu saldo item; warehouse role lock membaca `item_stocks` dan tetap memeriksa referensi historis. Tidak ada finding.

Findings:
- Tidak ada.

Coverage: `apps/api/src/modules/application/warehouse/warehouse.service.ts`, `apps/web/src/features/forecast/rm/components/planning-columns.tsx`, `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx`, `apps/web/src/features/forecast/rm/components/work-order-dialog.tsx`, `apps/web/src/features/forecast/rm/paired-fg-stock.labels.ts` (deleted), `apps/web/src/features/forecast/rm/stock-line.labels.ts` dibaca penuh. Juga diperiksa `docs/modules/inventory/item-master/{README.md,data.md,flow.md,api.md,ui.md}`, `docs/plans/2026-11-15-item-master.md`, ADR 0007, backend/frontend rule catalogs, dan OWASP coverage.

### Coverage (owasp.md)
- Idempotency: n/a — slice tidak mengubah endpoint mutasi.
- Race conditions: not found — warehouse update mengunci warehouse sebelum cek riwayat dan ubah role.
- N+1: not found — tidak ada query atau API call per baris/loop pada perubahan.
- A01 Access control / API1 / API5 / API7: n/a — slice tidak mengubah route atau akses objek.
- A02 Misconfiguration / API8: n/a — tidak mengubah konfigurasi keamanan.
- A03 Supply chain: n/a — tidak mengubah dependensi.
- A04 Cryptography: n/a — tidak mengubah autentikasi atau kriptografi.
- A05 Injection: not found — query lock memakai tagged template; tidak ada perubahan input SQL.
- A06 Insecure design / API6: not found — warehouse role tetap terkunci saat ada saldo atau referensi.
- A07 Authentication / API2: n/a — tidak mengubah autentikasi.
- A08 Data integrity: not found — saldo memakai `item_stocks`; tabel lama tidak ditulis.
- A09 Logging and alerting: n/a — tidak mengubah logging atau alerting.
- A10 Exceptional conditions: not found — error `WAREHOUSE_STOCK_ROLE_LOCKED` tetap dipertahankan.
- API3 Object properties: n/a — tidak mengubah kontrak request/response.
- API4 Resource consumption: n/a — tidak menambah operasi mahal.
- API9 Inventory: n/a — tidak menambah atau mengubah route.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga.

Limitations: Review statis saja. Tes, gate, security gate, dan perilaku browser tidak dijalankan.

### slice fix

Reviewed: `02cf23dd0`

Verdict: CHANGES_REQUESTED

Summary: Dua defect medium tersisa: lock item Discontinue bertahap bisa deadlock; PO editor tidak menampilkan item terpilih di luar halaman pertama. Test dan gate tidak dijalankan, sesuai prompt.

Findings:

- id: F1
  severity: medium
  rule: IM4, D14
  path: `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:203`
  evidence: `lockSaveItems` mengunci `fresh` di tiap pass. Jika pass berikutnya menemukan ID lebih kecil daripada item yang sudah dikunci, transaksi lain yang memegang ID kecil dan menunggu ID besar dapat deadlock saat save meminta ID kecil.
  fix: Jangan tambah lock setelah pass pertama. Jika pembacaan ulang menemukan item baru, batalkan dan ulangi transaksi dengan seluruh ID dalam satu pemanggilan `lockItems`, sehingga urutan ID tetap global.
- id: F2
  severity: medium
  rule: FD04, FU04
  path: `apps/web/src/features/purchase/po/components/form/po-line-editor.tsx:139`
  evidence: Endpoint mengembalikan halaman pertama saja sampai pengguna memuat halaman berikutnya. Saat supplier berubah, item valid yang berada di halaman lain gagal ditemukan dalam `rms`, lalu baris PO dikosongkan di baris 146. Saat edit awal, item tersebut juga tidak tampil karena `hideUnresolvedValue` di baris 228.
  fix: Muat dan pertahankan opsi item terpilih secara terpisah dari halaman picker, atau pastikan endpoint menyertakan item terpilih. Jangan hapus nilai form hanya karena item tidak ada di halaman yang sudah dimuat.

Coverage: File yang dibaca penuh: `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts`, `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts`, `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts`, `apps/api/src/modules/application/prodev/forecast/forecast.service.ts`, `apps/api/src/modules/application/purchase/items/items.route.ts`, `apps/api/src/modules/application/purchase/items/items.service.ts`, `packages/shared/src/purchase/item/item-options.schema.ts`. File slice lain ditinjau pada bagian relevan; termasuk PO editor, query dan service, PO service, RM import, item-role helper, forecast mutation, serta diff perubahan.

Limitations: Tidak menjalankan Git, test, atau gate. Beberapa file besar tidak tertelaah penuh; temuan di atas terikat pada bukti yang dibaca.

### fix delta round 2 (r4 and the J2 revert)

Reviewed: `30eeff6ad`

Verdict: CHANGES_REQUESTED

Summary: Perbaikan G1, G3, G4, H1, H3, I1–I4, dan J1 sesuai dengan perilaku yang diminta. G2 masih menjalankan operasi database berulang untuk tiap material baru; risiko batas waktu transaksi tetap ada.

Findings:

- id: F1
  severity: medium
  rule: D09
  path: [builder.service.ts](apps/api/src/modules/application/inventory/fg/builder/builder.service.ts:76)
  evidence: Input mengizinkan 50 material baru. `createMaterialItem` masih menjalankan lookup slug, unit, kategori, dan `item.create` per baris; loop supplier juga menjalankan resolusi dan sinkronisasi per material. Ini menyisakan ratusan query dalam transaksi dengan timeout 15 detik.
  fix: Batch lookup unit, kategori, dan slug; batch pembuatan item serta penyelesaian supplier bila memungkinkan.

Coverage: File dibaca penuh: `builder.service.ts`, `item-supplier-rows.ts`, `item-import.shared.ts`, `item-sheet.shared.ts`, `items.service.ts`. Hunk diff dan tes terkait diperiksa untuk 11 file lain; tidak ada file tes dalam diff, jadi tidak ada ekspektasi tes yang diubah.

Limitations: Koleksi Postman 17.442 baris dan seluruh isi beberapa file di luar daftar penuh belum dibaca; pemeriksaan file tersebut terbatas pada hunk diff dan bagian relevan. Tes dan gate tidak dijalankan.
