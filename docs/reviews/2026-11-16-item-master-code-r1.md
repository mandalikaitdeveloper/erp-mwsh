# Item master CODE review round 1

Reviewer: codex CLI, model gpt-6-luna, effort medium (roster in the plan Execution Context). Read-only, stage CODE (`.agents/prompt-review.md`).

Base 55864d165 (origin/main). Slices of at most 30 files (L002). Findings A–F were fixed in 3b831864b and 141ff1a94 (fix r2, r3); finding C of fix r2 was corrected in r3 (L176).

### be track round 1 (whole diff; coverage partial, superseded by the slices, L002)

Reviewed: `12cae70dd`

Verdict: CHANGES_REQUESTED

**[Certain]** Dua temuan perlu diperbaiki sebelum review disetujui.

Findings:

- **F1 — medium | D13, backfill preconditions**
  - Path: [migration.sql](apps/api/prisma/migrations/20261115030100_item_master_backfill/migration.sql:386)
  - `row_number()` menambahkan suffix berdasarkan slug duplikat, tetapi tidak memeriksa slug hasil terhadap slug lain. Contoh: slug `x` duplikat menghasilkan `x-2`, sementara kategori lain sudah memakai `x-2`. Insert lalu gagal pada unique index `item_categories_slug_key`, tanpa precondition yang menjelaskan konflik.
  - **Fix:** Buat alokasi slug unik secara global, atau tambahkan precondition yang melaporkan seluruh konflik sebelum insert. Tambahkan kasus migrasi untuk slug hasil yang bertabrakan.

- **F2 — low | D14, flow locks step 2–3**
  - Path: [incoming.service.ts](apps/api/src/modules/application/qc/incoming/incoming.service.ts:792)
  - Receive mengunci item sebelum warehouse di baris 813. Jalur `recordCounts` dan keputusan QC juga mengunci item sebelum warehouse. Ini membalik urutan dokumen → warehouse → item yang ditetapkan flow. Saat warehouse lock tertahan, transaksi menahan item lock dan menghambat semua writer item tersebut.
  - **Fix:** Ambil warehouse lock sebelum `lockLotItems` pada jalur QC yang memposting stok. Pertahankan urutan dokumen → warehouse → item → saldo.

**Coverage:** Migrations dan RC1–RC8 test; ledger dan lock helper; QC lock order; retention cascade dibanding `data.md`; frozen-table scan; route permissions dan activity log; PO picker dan seed permission. `item_issuances` cascade sesuai strategi arsip di `data.md`. `inventory:item:read` tidak dibutuhkan picker, tetapi dipakai endpoint daftar general item yang diizinkan untuk Purchase Staff.

**Limitations:** Tidak menjalankan test atau gate. Tidak memeriksa semua file dalam diff 65k baris secara baris demi baris. Security gate evidence dan OWASP coverage lengkap tidak tersedia pada bahan review ini.

### be track round 2 (fix F1 BF-P12, F2 QC lock order)

Reviewed: `ba04c2a90 + d4276ae3a`

**Verdict: APPROVED**

**[Certain]** F1 tertutup: BF-P12 memeriksa slug akhir setelah suffixing sebelum insert. Tes mencakup benturan `S-2` dan menyebut kedua kategori. F2 tertutup: jalur QC yang mem-posting stok mengunci warehouse sebelum item.

Registrasi tepat sekali di `worker.ts`: dua worker item master, dua bootstrap item master, tiga worker SSO, satu bootstrap cleanup SSO. `config/queue.ts` hanya mendefinisikan nama queue.

**Findings:** Tidak ada temuan baru. R1: F1 dan F2 tertutup.

**Coverage:** Diff fix, migration test, lock helper, queue definitions, worker registry, bootstrap item master dan SSO, `AGENTS.md`, `CLAUDE.md`, product context, backend rules, backend review/security checklist.

**Limitasi:** Test dan gate tidak dijalankan, sesuai instruksi review.

### fe track round 1 (whole diff; coverage partial)

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Ringkasan: [Certain] Kontrak `@erp/shared`, invalidasi query, dan kunci idempotensi tampak konsisten pada bagian yang diperiksa. Gate security frontend wajib untuk perubahan `apps/web/src/`, tetapi bukti gate untuk item master tidak tersedia.

Temuan:

- id: F1
  severity: medium
  rule: frontend-code-review, security review gate
  path: `docs/reviews/` — bukti `*-fe-security.md` untuk item master tidak ditemukan
  evidence: Skill mensyaratkan `Status: PASS` untuk perubahan `apps/web/src/`. Daftar bukti yang tersedia tidak memuat review security item master.
  fix: Jalankan frontend security review untuk commit target dan simpan bukti `PASS`.

Coverage: Prompt review, skill frontend-code-review, katalog aturan frontend, plan, README modul, dokumen UI/API, testing policy, dan diff yang disediakan. Pemeriksaan diff mencakup picker PO, Barang Umum, penerimaan dan pembatalan penerimaan, permission, invalidasi, serta route tree.

Limitations: Tidak menjalankan test atau gate, sesuai instruksi. Diff berisi 271 file; tidak semua file diperiksa satu per satu. `docs/modules/inventory/item-master/README` yang disebut tanpa ekstensi tidak ada; saya membaca `README.md`. Route tree diubah manual; konsistensi hasil generator belum diverifikasi.

CHANGES_REQUESTED

### slice 01

Reviewed: `f5e961160`

Verdict: **APPROVED**

Summary: Tidak ada temuan high atau medium pada slice ini. Satu validasi SKU impor stok menerima nilai yang seharusnya ditolak.

Findings:

- id: F1
  severity: low
  rule: IM1, IM1b
  path: `packages/shared/src/inventory/fg/stock/import/import.schema.ts:16` dan `packages/shared/src/inventory/rm/stock/import/import.schema.ts:16`
  evidence: Kedua schema memakai `.min(1)` tanpa trim atau `ItemSkuSchema`. Nilai `" "` dan SKU berawalan `=` lolos validasi impor.
  fix: Gunakan `ItemSkuSchema` untuk kedua kolom SKU.

Coverage: Seluruh 30 berkas slice dibaca penuh: `packages/shared/src/enums.ts`; `packages/shared/src/forecast/recipe/import/import.schema.ts`; `packages/shared/src/forecast/rm/rm-forecast.schema.ts`; `packages/shared/src/forecast/rm/rm-planning.schema.ts`; `packages/shared/src/forecast/settings/fg-option.schema.ts`; `packages/shared/src/integration/catalog/fg/fg.schema.ts`; `packages/shared/src/inventory/fg/builder/builder.schema.ts`; `packages/shared/src/inventory/fg/fg.schema.ts`; `packages/shared/src/inventory/fg/import/import.schema.ts`; `packages/shared/src/inventory/fg/stock/import/import.schema.ts`; `packages/shared/src/inventory/fg/stock/reject/reject.schema.ts`; `packages/shared/src/inventory/fg/stock/stock.schema.ts`; `packages/shared/src/inventory/issuance/fg/import/import.schema.ts`; `packages/shared/src/inventory/issuance/fg/issuance.schema.ts`; `packages/shared/src/inventory/issuance/rm/import/import.schema.ts`; `packages/shared/src/inventory/issuance/rm/issuance.schema.ts`; `packages/shared/src/inventory/item/item.fields.ts`; `packages/shared/src/inventory/item/item.schema.ts`; `packages/shared/src/inventory/rm/import/import.schema.ts`; `packages/shared/src/inventory/rm/rm.schema.ts`; `packages/shared/src/inventory/rm/stock/import/import.schema.ts`; `packages/shared/src/inventory/rm/stock/stock.schema.ts`; `packages/shared/src/inventory/stock-condition/stock-condition.schema.ts`; `packages/shared/src/outlet/safety-stock/safety-stock.schema.ts`; `packages/shared/src/prodev/options.schema.ts`; `packages/shared/src/purchase/general-item/general-item.schema.ts`; `packages/shared/src/purchase/item/item-options.schema.ts`; `packages/shared/src/purchase/po/po.schema.ts`; `packages/shared/src/purchase/receipt/general-receipt.schema.ts`; `packages/shared/src/purchase/receipt/receipt.schema.ts`. Juga diperiksa prompt review, instruksi repo, plan, modul item master, ADR, dan katalog aturan BE/FE.

Limitations: Tidak menjalankan Git, test, atau gate sesuai instruksi. Review hanya mencakup berkas slice ini; perilaku parser dan service di slice lain tidak diverifikasi.

### slice 02

Reviewed: `f5e961160`

Verdict: BLOCKED

Summary: [Certain] Tidak ada high/medium defect terkonfirmasi dari potongan yang diperiksa. Namun saya belum membaca penuh semua 29 file sesuai instruksi slice, jadi belum bisa memberi persetujuan review.

Findings: Tidak ada temuan terkonfirmasi.

Coverage: Membaca penuh `item-lock.ts`, `rm-item-lock.shared.ts`, `item-resolve.shared.ts`, `rm-forecast.types.shared.ts`, dan `recipe-read.shared.ts`. Membaca sebagian diff dan source forecast, recipe, serta anchor-group; belum memenuhi cakupan penuh semua file slice.

Limitations: 29 file slice; batas output mencegah pemeriksaan penuh setiap file dalam bagian 150 baris. Tidak menjalankan Git, tes, atau gate.

### slice 03

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Summary: [Certain] Import guard makes one database query per FG role addition. An import chunk can contain 500 rows, so this creates avoidable query growth.

Findings:

- id: F1
  severity: medium
  rule: D09
  path: `apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts:129`
  evidence: `guardUpdates` awaits `hasFractionalObligation(tx, plan.target.id)` inside the per-row loop. Each FG role addition can issue a separate query.
  fix: Add a batched helper that checks fractional obligations for all candidate item IDs in one query, then decide rows from its result.

Coverage: Reviewed supplied diff and relevant item master docs and rule catalogs. Read prompt-review, AGENTS.md, CLAUDE.md, product context, plan, module docs, ADR, and relevant changed code. Full source-by-source coverage of all 30 slice files remains incomplete.

Limitations: Did not run tests or gates, per review instructions.

### slice 04

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Summary: Satu finding medium. Import stok dapat melewati baris QTY 0 sebelum transaksi dan lock item. Akibatnya, stok opname nol tidak selalu mencatat periode yang dikonfirmasi.

Findings:

- **F1 — Medium · IM8, D14**
  - **Path:** `apps/api/src/modules/application/inventory/fg/stock/import/bulk/bulk.upsert.ts:58-75,100-104`
  - **Evidence:** `findNoOpZeroKeys` menganggap QTY 0 tidak berubah bila saldo terakhir nol, lalu loop melewati baris itu tanpa transaksi. Jika belum ada baris untuk periode target, komentar di baris 132–134 menyatakan impor tetap harus membuat baris periode tersebut. Jalur cepat melewati pembuatan itu. Tanpa lock, saldo juga bisa berubah setelah pemeriksaan dan sebelum impor melewati baris.
  - **Scenario:** Saldo periode lalu 0, baris periode ini belum ada, file mengirim QTY 0 → impor melaporkan unchanged dan tidak membuat baris periode ini.
  - **Fix:** Hanya lewati baris nol bila baris periode target sudah ada dan nilainya nol. Periksa kondisi itu di transaksi setelah lock item; tangani pembaruan saldo bersamaan di bawah lock yang sama.

Coverage: README aturan IM1–IM27 dan AC/AB; `data.md`, `flow.md`, `api.md`, `ui.md`; plan; ADR 0007; backend dan frontend rule catalogs; backend code review dan security review checklists; ketiga kelas integritas; seluruh 30 file slice dibaca penuh; diff slice dibaca. Antrean, controller, route, schema, service, dan worker yang ditinjau tercantum di `/tmp/item-master/slice-04.txt`.

### Coverage (owasp.md)
- Idempotency: **not found** — import stok memakai `import_id` sebagai kunci job; diperiksa jalur cache dan worker.
- Race conditions: **found** — F1; jalur nol melewati lock dan pencatatan periode.
- N+1: **not found** — hand review: pencarian batch, query per chunk, dan operasi per item yang dibatasi.
- A01 Access control / API1 / API5 / API7: **not found** — route pemasok dan peran FG memakai permission eksplisit; import memakai kepemilikan cache; tidak ada fetch URL dari input.
- A02 Misconfiguration / API8: **not found** — body limit ada pada route upload pemasok dan peran; tidak ada perubahan konfigurasi keamanan.
- A03 Supply chain: **n/a** — tidak ada perubahan dependency.
- A04 Cryptography: **n/a** — tidak ada perubahan autentikasi, rahasia, atau kriptografi.
- A05 Injection: **not found** — SQL memakai tagged template; sheet dan CSV meng-escape formula; log membersihkan kontrol.
- A06 Insecure design / API6: **found** — F1; jalur stok opname nol melewati transaksi.
- A07 Authentication / API2: **n/a** — tidak ada perubahan autentikasi atau refresh token.
- A08 Data integrity: **found** — F1 dapat menghilangkan catatan periode yang dikonfirmasi.
- A09 Logging and alerting: **not found** — mutation yang ditinjau mencatat activity; nilai log dibersihkan.
- A10 Exceptional conditions: **not found** — error domain memakai `AppError`; worker memvalidasi payload.
- API3 Object properties: **not found** — validasi memakai schema shared; hasil dipetakan ke DTO.
- API4 Resource consumption: **not found** — ukuran body, baris, chunk, dan batch dibatasi pada jalur yang ditinjau.
- API9 Inventory: **n/a** — tidak ada endpoint atau integrasi baru di slice.
- API10 Third-party APIs: **n/a** — tidak ada konsumsi API pihak ketiga baru.

Limitations: Tidak menjalankan Git, test, atau gate sesuai instruksi. Verifikasi route tests, race tests, security evidence, dan bukti gate tetap di luar review ini. **[Certain]**

### slice 05

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Summary: Stock import can skip zero-quantity rows using stale balances. Concurrent posting can leave a nonzero balance after import.

Findings:
- id: F1
  severity: medium
  rule: D14
  path: [bulk.upsert.ts](apps/api/src/modules/application/inventory/rm/stock/import/bulk/bulk.upsert.ts:60)
  evidence: `findNoOpZeroKeys` reads balances without locks and marks zero rows unchanged at lines 100–104. Scenario: balance reads as zero → concurrent stock post adds quantity → import skips row → nonzero balance remains, despite CSV setting it to zero.
  fix: Recheck zero rows under warehouse and item locks before skipping. Keep balance validation and write in same transaction.

Coverage: Read fully: `rm/stock/import/bulk/bulk.upsert.ts`, `shared/item-resolve.shared.ts`, `shared/item-sheet.shared.ts`, `shared/rm-trash.shared.ts`, `rm/sheet/sheet.utils.ts`. Reviewed slice diff and supplied docs/catalogs; remaining listed files were not fully verified because output was truncated. No tests or Git commands run.

Limitations: Review coverage incomplete. Findings reflect confirmed evidence only.

### slice 06

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED  
Summary: [Certain] Forecast run reads `forecast_param` before acquiring item locks, contrary to N3/IM4. Several long file outputs were truncated, so slice coverage remains incomplete.

Findings:
- id: F1
  severity: medium
  rule: N3, IM4
  path: apps/api/src/modules/application/prodev/forecast/forecast.service.ts:85
  evidence: `findMany` reads each member’s `forecast_param` at lines 85–89; `lockItems` runs afterward at line 91.
  fix: Read member IDs first, lock those items, then load forecast parameters.

Coverage: Read assigned files: `inventory/stock-condition/stock-condition.service.ts`; `master/fg-category/fg-category.service.ts`, `master/rm-category/rm-category.service.ts`, `master/unit/unit.service.ts`; `outlet/safety-stock/safety-stock.service.ts`, `outlet/stock/stock.service.ts`, `outlet/upload/upload.service.ts`, `outlet/view/view.service.ts`; `prodev/forecast/forecast.service.ts`, `prodev/internal/prodev.fg.shared.ts`, `prodev/internal/prodev.lock.shared.ts`, `prodev/internal/prodev.role.utils.ts`, `prodev/options/options.service.ts`, `prodev/projection/finish.service.ts`, `prodev/projection/projection.service.ts`, `prodev/recommendation/recommendation.service.ts`, `prodev/work-order/work-order.service.ts`; `purchase/general-item/general-item.controller.ts`, `general-item.route.ts`, `general-item.schema.ts`, `general-item.service.ts`; `purchase/internal/prodev-projection.shared.ts`, `purchase-order.mapper.shared.ts`; `purchase/items/items.controller.ts`, `items.route.ts`, `items.schema.ts`, `items.service.ts`; `purchase/po/amend/amend.service.ts`, `approval/approval.service.ts`, `candidates/candidates.service.ts`. Checked item-lock helper and backfill handling for unresolved legacy stock rows. Long file output truncation prevented full review of every assigned file.

Limitations: No tests or gates run, per instruction. No Git commands run. Review coverage incomplete; verdict does not approve slice.

### slice 07

Reviewed: `f5e961160`

# CODE review — slice 7/13 — `f5e961160`

## 🟡 Medium

`packages/shared/src/rbac/permission-dependencies.ts:106,118,130` — **BR3**

PO write permissions do not require `inventory:item:read`. A role can pass permission validation, open a PO draft, then get `403` when its item picker loads general items. Add `inventory:item:read` to fragrance, import, and local PO write prerequisites. Seed grants this permission to purchasing staff, but prerequisites do not enforce it for other roles.

**Coverage (read in full):** migrations `20261115030000_item_master_tables/migration.sql`, `20261115030100_item_master_backfill/migration.sql`; `apps/api/scripts/backfill-paired-rm.ts`, `apps/api/scripts/repair-forecast-percentage-data.ts`; `apps/api/src/config/queue.ts`, `apps/api/src/lib/fg-slug.ts`, `apps/api/src/lib/get-or-create.ts`, `apps/api/src/lib/integration-catalog.ts`, `apps/api/src/lib/item-lock.ts`, `apps/api/src/lib/item-supplier-rows.ts`.

Other slice files were read only in relevant sections; full-slice coverage remains incomplete. No Git commands, tests, or gates run.

**CHANGES_REQUESTED**

### slice 08

Reviewed: `f5e961160`

Verdict: **APPROVED**

Summary: [Certain] Tidak ada temuan high atau medium pada slice UI FG. Perubahan SKU, status, role, form, dan aksi cocok dengan kontrak serta aturan item master.

Findings: None.

Coverage: Dibaca penuh: `builder.schema.ts`, `builder.utils.ts`, `builder/components/index.tsx`, `recipe-item-row.tsx`, `step-forecast.tsx`, `step-materials.tsx`, `step-product.tsx`, `step-recipe.tsx`, `step-review.tsx`, `supplier-form-section.tsx`, `use.fg-builder.ts`, `fg-add-rm-role-dialog.tsx`, `fg-bulk-status-dialog.tsx`, `fg-filters.tsx`, `fg-print.ts`, `form/create.tsx`, `form/edit.tsx`, `form/fg-form-fields.tsx`, `form/forecast-group-fields.tsx`, `components/index.tsx`, `table/columns.tsx`, `table/role-badge.tsx`, `table/row-actions.tsx`, `fg-trash-text.ts`, `fg.labels.ts`, `fg.schema.ts`, `fg.service.ts`. File terhapus `create-paired-rm-fields.tsx`, `paired-rm-section.tsx`, dan `rm-recommendation-fields.tsx` diperiksa lewat diff. Cek aturan UI, AC/AB, IM1–IM27, N7, kontrak `@erp/shared`, serta alur role dan cache IM20.

Limitations: Test, gate, dan Git tidak dijalankan sesuai instruksi.

### slice 09

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Summary: Belum bisa menutup review. Saya membaca diff slice dan beberapa file penuh, tetapi belum membaca semua file sesuai instruksi L002.

Findings:
- id: F1
  severity: medium
  rule: L002
  path: slice 9 file set
  evidence: Review belum mencakup seluruh isi 18 file dalam potongan maksimal 150 baris. `paired-fg-stock.labels.ts` tercatat sebagai file terhapus; diff menunjukkan penghapusannya.
  fix: Ulangi review slice 9 dengan semua file tersedia dan dibaca penuh dalam bagian 150 baris.

Coverage: Diff slice 9 dibaca penuh. File penuh yang dibaca: `general-receipt.service.ts`, `receipt.shared.ts`, `stock-line.labels.ts`. File lain hanya dibaca sebagian atau melalui diff. Konteks aturan backend, frontend, flow, API, UI, dan testing policy dibaca. Tes dan gate tidak dijalankan.

### slice 10

Reviewed: `f5e961160`

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan baru pada perubahan slice 10. Pemakaian `sku` dan dialog supplier cocok dengan kontrak item master.

Findings:
- Tidak ada.

Coverage: Baca penuh 25 file slice 10, termasuk `preview-section.tsx`, `import.schema.ts`, `use.import.ts`, file stok FG, file supplier FG, `use.fg.ts`, dan seluruh file issuance FG/RM yang tercantum di `/tmp/item-master/slice-10.txt`. Cocokkan dengan plan, README aturan IM1b/IM20/IM26, `ui.md`, ADR, serta katalog frontend/backend. Tidak menjalankan Git, tes, atau gate.

Limitations: Review statis; perilaku browser dan runtime tidak diverifikasi.

### slice 11

Reviewed: `f5e961160`

Verdict: APPROVED

Summary: Slice 11 punya temuan high/medium: nihil. SKU dan status memakai kontrak bersama; mutasi RM menyegarkan kedua menu.

Findings: Tidak ada.

Coverage: Dibaca penuh: `apps/web/src/features/inventory/rm/components/form/create.tsx`, `edit.tsx`, `item-error.ts`, `rm-form-fields.tsx`; `components/index.tsx`, `rm-add-fg-role-dialog.tsx`, `rm-picker.tsx`, `rm-print.ts`, `rm-trash-text.ts`; `components/table/columns.tsx`, `row-actions.tsx`; `import/components/index.tsx`; `import/import.schema.ts`, `import/use.import.ts`; `rm.queries.ts`, `rm.schema.ts`, `rm.service.ts`; `stock/components/index.tsx`, `stock/components/summary-table/columns.tsx`, `stock/components/table/columns.tsx`; `stock/import/components/steps/preview.tsx`; `use.rm.ts`; `stock-condition/condition-columns.tsx`; `outlet/safety-stock/components/columns.tsx`, `scope-panel.tsx`, `format.ts`, `safety-stock-preferences.ts`. Dicocokkan dengan plan, module README, UI/API docs, frontend rules, dan checklist code review.

Limitations: Tes, gate, dan Git tidak dijalankan sesuai instruksi review.

### slice 12

Reviewed: `f5e961160`

**CHANGES_REQUESTED**

**Summary:** PO picker mengambil satu halaman hasil dengan batas 50. Spesifikasi meminta daftar berhalaman, jadi picker tidak bisa menelusuri semua barang tanpa pencarian.

**Findings:**

- **F1 — medium**
  - **Rule:** IM15, FU06; kontrak `docs/modules/inventory/item-master/api.md`
  - **Lokasi:** [po.service.ts](apps/web/src/features/purchase/po/po.service.ts:53)
  - **Bukti:** Service selalu mengirim `take: 50`, tanpa `page`; kontrak meminta `page`, `take` maksimal 100, dan respons berhalaman. Hook juga menyimpan satu hasil array saja di [use.po.ts](apps/web/src/features/purchase/po/use.po.ts:229). Barang supplier di luar hasil awal tidak muncul saat pengguna menelusuri opsi.
  - **Perbaikan:** Pakai kontrak respons berhalaman dan muat halaman berikutnya di picker, atau selaraskan kontrak dengan keputusan eksplisit bahwa pencarian server menggantikan pagination.

**Coverage:** 29 berkas slice dibaca penuh: `apps/web/src/features/purchase/general-item/components/general-item-form-dialog.tsx`, `general-item-suppliers-dialog.tsx`, `components/index.tsx`, `components/table/columns.tsx`, `components/table/row-actions.tsx`, `general-item-form.schema.ts`, `general-item.labels.ts`, `general-item.queries.ts`, `general-item.service.ts`, `use.general-item.ts`; `apps/web/src/features/purchase/po/components/form/po-destination.ts`, `po-editor-defaults.ts`, `po-editor.tsx`, `po-line-editor.tsx`, `po.form.schema.ts`, `components/po-detail.tsx`, `po-lines-table.tsx`, `po-receipt-history.tsx`, `po-general-lines.ts`, `po.queries.ts`, `po.service.ts`, `receipt/components/general-receive-dialog.tsx`, `general-reversal-dialog.tsx`, `reversal-dialog.tsx`, `receipt/general-receipt-form.schema.ts`, `receipt.service.ts`, `use.general-receipt.ts`, `use.po.ts`; `apps/web/src/features/qc/handover/components/handover-editor.tsx`; `apps/web/src/features/rbac/permission/permission-scopes.ts`. Dokumen modul, plan, ADR, aturan frontend, konteks produk, dan kontrak opsi item bersama juga diperiksa.

**Batasan:** Tidak menjalankan Git, tes, atau gate sesuai instruksi.

### slice 13

Reviewed: `f5e961160`

Verdict: APPROVED

Summary: Tidak ada temuan blocker, high, atau medium pada slice 13. Satu temuan low: path route berbeda dari plan T28.

Findings:

- id: F1
  severity: low
  rule: IM24
  path: [index.tsx](apps/web/src/app/(application)/purchase/general-item/index.tsx:10)
  evidence: Route dan sidebar memakai `/purchase/general-item`, sedangkan T28 menetapkan route `/purchase/general-items/index.tsx`.
  fix: Samakan route dan sidebar dengan plan, atau perbarui plan agar mencatat path yang dipakai.

Coverage: Baca penuh 8 file slice: `apps/api/src/modules/integration/catalog/fg/fg.service.ts`, `apps/api/src/modules/integration/outlet-stock/outlet-stock.service.ts`, `apps/api/src/modules/integration/purchase-order/purchase-order.service.ts`, `apps/api/src/modules/integration/stock-document/stock-document.service.ts`, `apps/web/src/app/(application)/purchase/general-item/index.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/lib/rm-cache.ts`, `apps/web/src/lib/utils/error.ts`. Periksa diff, plan T28, aturan modul, kontrak integration, role lookup, lock order, dan invalidasi cache. Tidak menjalankan git, tes, atau gate.

Limitations: Review statis saja; runtime dan verifikasi browser tidak diperiksa.

### slice 02a (re-split)

Reviewed: `f5e961160`

Verdict: CHANGES_REQUESTED

Summary: Tiga race terbuka melanggar IM4/N3. Kunci item belum selalu melindungi pembacaan peran atau daftar item yang dipakai dalam transaksi.

Findings:

- id: F1
  severity: medium
  rule: IM4
  path: `apps/api/src/modules/application/forecast/internal/forecast.reset.shared.ts:96-104,151-158,200-206`
  evidence: Reset membaca relasi `fg_detail` sebelum `lockItems`; `bulkResetOthersForecast` juga membaca `is_others` sebelum lock. Jika role berubah sebelum lock didapat, operasi tetap menghapus forecast memakai hasil seleksi lama.
  fix: Ambil ID berdasarkan slug saja. Kunci semua item, lalu periksa role dan klasifikasi dari state terkunci sebelum menghapus forecast.

- id: F2
  severity: medium
  rule: IM4
  path: `apps/api/src/modules/application/forecast/internal/forecast.mutation.shared.ts:745-759,761-775`
  evidence: `finalizeOthersForecastPeriod` membaca status item dan `fd.removed_at`, lalu mengubah forecast tanpa mengunci item. Role removal dapat berjalan bersamaan dan membuat keputusan finalisasi memakai state yang berubah.
  fix: Kunci kandidat item setelah advisory lock, sebelum membaca role/status atau mengunci baris forecast. Gunakan hasil terkunci untuk seleksi dan update.

- id: F3
  severity: medium
  rule: N3, IM4, D14
  path: `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:195-204,308-310`
  evidence: `lockSaveItems` membaca ID FG/RM dari anchor dan resep, lalu baru mengunci ID tersebut. Jika perubahan resep commit saat proses menunggu lock FG, `loadMaterialRows` dapat membaca RM resep baru yang tidak ikut dikunci.
  fix: Kunci FG dan seluruh RM resep dalam satu query terkunci yang membaca relasi saat lock diperoleh. Pastikan perubahan resep tidak dapat menyisipkan RM baru di antara penemuan ID dan pembacaan resep.

Coverage: 15 file dibaca penuh: `discontinue.read.shared.ts`, `discontinue.service.ts`, `material/material.service.ts`, `internal/forecast.db.shared.ts`, `internal/forecast.mutation.shared.ts`, `internal/forecast.read.shared.ts`, `internal/forecast.reset.shared.ts`, `internal/forecast.run.shared.ts`, `internal/forecast.stock.shared.ts`, `internal/forecast.types.shared.ts`, `recipe/import/bulk/bulk.upsert.ts`, `recipe/import/import-messages.shared.ts`, `recipe/import/import-parse.shared.ts`, `recipe/import/import.service.ts`, `recipe/materials/materials.service.ts`. Diff slice, N3, IM3, IM4, IM14, IM16, dan katalog backend diperiksa.

Limitations: Tidak menjalankan Git, test, atau gate sesuai instruksi.

### slice 02b (re-split)

Reviewed: `f5e961160`

**[Certain] APPROVED** — Slice 02b review, commit `f5e961160`. No findings in reviewed files. Checked item eligibility, role guards, item-ID migration, lock order on mutation paths, frozen-table use, layer boundaries, raw SQL, and batched reads against IM2/IM3/IM14/IM16/IM21, N3, D09, and N7.

**Coverage — read in full:**

- `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`
- `apps/api/src/modules/application/forecast/recipe/recipe-export.service.ts`
- `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts`
- `apps/api/src/modules/application/forecast/recipe/recipe.service.ts`
- `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.read.shared.ts`
- `apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.service.ts`
- `apps/api/src/modules/application/forecast/rm/history/history.service.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.bom.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.issuance.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.run.shared.ts`
- `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.types.shared.ts`

Git, tests, and gates not run, per instruction. Review verdict covers this slice only.

### slice 09a (re-split)

Reviewed: `f5e961160`

Verdict: APPROVED

Summary: [Certain] Item locks precede role reads in reviewed write paths. Found one low-severity PO detail classification mismatch; receipt service still rejects role items from general receipt.

Findings:
- id: F1
  severity: low
  rule: IM15, IM25
  path: `apps/api/src/modules/application/purchase/po/po.service.ts:30-33`
  evidence: When both role rows exist with `removed_at` set, `lineItemKind` returns `item_kind: "GENERAL"`. Spec defines general items as items without a role; PO detail can therefore label a formerly role-bearing item as general.
  fix: Determine general status from whether role rows ever existed. Keep `fg_role` based on active FG role.

Coverage: Read all listed files in full, in chunks of at most 150 lines: `apps/api/src/modules/application/purchase/po/po.service.ts`, `apps/api/src/modules/application/purchase/po/receipt/general-receipt.service.ts`, `apps/api/src/modules/application/purchase/po/receipt/receipt.controller.ts`, `apps/api/src/modules/application/purchase/po/receipt/receipt.route.ts`, `apps/api/src/modules/application/purchase/po/receipt/receipt.service.ts`, `apps/api/src/modules/application/purchase/po/receipt/receipt.shared.ts`, `apps/api/src/modules/application/purchase/po/suppliers/suppliers.service.ts`, `apps/api/src/modules/application/purchase/purchase.route.ts`, `apps/api/src/modules/application/qc/handover/handover.service.ts`. Compared `/tmp/item-master/slice-09a.diff` and checked item-master docs and backend/frontend rule catalogs.

Limitations: Did not run Git, tests, or gates, per instruction.

### slice 09b (re-split)

Reviewed: `f5e961160`

Verdict: BLOCKED

Summary: Diff review found no confirmed defect. I could not verify full-file coverage for every listed file, as required.

Findings: None confirmed.

Coverage: Fully read `/tmp/item-master/slice-09b.diff`, `qc.shared.ts` lines 1–150 and 250–330, `item-lock.ts`, `planning-columns.tsx` lines 1–250, and changed sections of `incoming.service.ts` and `issue.service.ts`. Reviewed `warehouse.service.ts`, `recommendation-columns.tsx`, `work-order-dialog.tsx`, and `stock-line.labels.ts` only partially. `paired-fg-stock.labels.ts` is deleted. Checked relevant backend and frontend rule catalogs and item-master requirements.

Limitations: Remaining portions of listed files were not read in full. No tests, gates, or Git commands run.
