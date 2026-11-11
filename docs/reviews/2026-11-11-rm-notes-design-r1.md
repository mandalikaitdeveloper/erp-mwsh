# RM notes — DESIGN review r1

- Reviewed commit: dc98c003
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: REVISE (3 high, 3 medium, 2 low)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain memiliki fondasi data dan alur yang terstruktur, tetapi memiliki kontradiksi kritis pada validasi schema penghapusan catatan (BR2 vs BR3), serialisasi tipe `BigInt` pada tabel revisi, dan penghilangan caller terpengaruh pada bagian penemuan codebase yang akan memicu kegagalan build/ekspor. Selain itu, terdapat misrepresentasi teknis mengenai arsitektur join SQL pada query list.

Findings:
- id: F1
  severity: high
  rule: H01, D06
  path: docs/modules/forecast/rm-notes/data.md:25
  evidence: `data.md:25` dan `data.md:45` menetapkan `RM_PLANNING_NOTE_REVISION` menggunakan `bigint id PK`. Di Prisma 7, kolom `BigInt` dipetakan ke tipe native JavaScript `BigInt`. Ketika endpoint `GET /api/app/forecast/rm/notes/:rm_slug/history` (`api.md:11`) mengembalikan daftar revisi, serialisasi `sendSuccess` (`JSON.stringify`) akan melempar runtime error fatal: `TypeError: Do not know how to serialize a BigInt`. Semua model audit/perubahan riwayat di monorepo ini menggunakan `String @id @default(uuid())` (misalnya `RMWorkOrderChange` di `apps/api/prisma/schema.prisma:1128`, `PurchaseOrderChange` di `:1630`, dan `QCAuditEvent` di `:2802`).
  fix: Ubah PK pada model `RmPlanningNoteRevision` menjadi `String @id @default(uuid())` (atau `Int @id @default(autoincrement())`) agar aman diserialisasi ke JSON DTO dan konsisten dengan tabel event/change lainnya di monorepo.

- id: F2
  severity: high
  rule: H01, H02, S10
  path: docs/modules/forecast/rm-notes/README.md:56
  evidence: `BR2` (`README.md:56`) menyatakan bahwa catatan berukuran "1–2000 karakter setelah trim" dan ditegakkan di "shared schema + DB VarChar(2000)". Namun `BR3` (`README.md:57`) dan `ui.md:42` menyatakan: "An empty or whitespace-only note clears the note: the current row is deleted" dan "Empty text + Simpan clears the note". Jika shared schema Zod menegakkan `.min(1)`, pengiriman string kosong `""` oleh frontend untuk menghapus catatan akan langsung ditolak oleh middleware validasi route dengan HTTP 422 `VALIDATION_ERROR`, sehingga catatan tidak akan pernah bisa dihapus/dibersihkan.
  fix: Perjelas `BR2` bahwa Zod schema pada `packages/shared/src/forecast/rm/note.schema.ts` menerima `z.string().max(2000)` (rentang panjang 0–2000 karakter). Dokumentasikan bahwa string kosong atau spasi murni setelah trim diperlakukan secara semantik oleh service sebagai penghapusan catatan (BR3).

- id: F3
  severity: high
  rule: A02, H01, H06
  path: docs/modules/forecast/rm-notes/README.md:15
  evidence: Bagian `## Codebase findings` di `README.md` tidak mencantumkan poin `- Affected:` sesuai format standar `docs/conventions/discovery.md` §5 dan melewatkan caller yang langsung terpengaruh oleh penambahan kolom `"note"`:
  1) `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts:79-106`: fungsi `singleValue(id, row)` menggunakan switch-case ketat dengan `default: throw new BadRequestError("Kolom export tidak valid")`. Penambahan `"note"` ke `RmPlanningColumnSchema` tanpa `case "note":` akan memicu error 400 saat ekspor CSV laporan.
  2) `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:513`: pemetaan `reportColumnLabel` membutuhkan entri label Indonesian `note: "Catatan"`.
  3) `apps/web/src/features/forecast/rm/planning-report.ts:29`: objek `labels: Record<RmPlanningColumnDTO, string>` dan `valueFor` (line 45) akan langsung gagal compile pada typecheck frontend jika `"note"` ditambahkan ke enum tanpa penanganan di file tersebut.
  4) `packages/shared/src/forecast/discontinue/discontinue.schema.ts:183-209`: array `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` harus memuat `"note"` agar `RequestDiscontinueMaterialReportSchema` menerima kolom catatan pada laporan Discontinue.
  5) Domain Prodev Recommendation (`apps/api/src/modules/application/prodev/recommendation/`) dan Purchase PO Candidate (`apps/api/src/modules/application/purchase/po/candidates/`) yang juga mengonsumsi material/WO tidak diinventarisasi batas dampaknya di bagian temuan codebase.
  fix: Tambahkan bagian `- Affected:` pada `## Codebase findings` di `README.md` yang merinci seluruh berkas/simbol di atas, serta catat pembaruan pemetaan pada `rm-planning.report.shared.ts`, `rm-forecast.service.ts`, `planning-report.ts`, dan `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` di `api.md`.

- id: F4
  severity: medium
  rule: D09, A04, D02
  path: docs/modules/forecast/rm-notes/README.md:19
  evidence: `README.md` (baris 19, 26, 98) dan `flow.md` (baris 32-35) menyatakan: "The planning scope query joins them by rm_id and the anchor month in one SQL statement" dan "the page query joins rm_planning_notes on rm_id and the read month". Ini bertentangan dengan arsitektur kode aktual:
  1) `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (`fetchRmPlanningScope`) hanya mengembalikan `rmIds` untuk keperluan filter dan paginasi; penambahan join catatan di sana tidak akan mengembalikan data teks catatan ke pemanggil.
  2) `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:528-567` mengambil data per-bulan untuk 500 RM melalui query batch `Promise.all` (`db.rMRecommendationCorrection.findMany`, `db.rMPlanningVisibility.findMany`, dll.) berdasarkan array `rmIds`.
  3) `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts:48-107` tidak memiliki query SQL join untuk material; data diagregasi di memori dari resep dan anchor.
  Selain itu, indeks `@@index([year, month])` pada `data.md:44` tidak mencakup `rm_id`, padahal query pembacaan batch menyaring dengan `WHERE rm_id IN (...) AND month = M AND year = Y`.
  fix: Perbaiki deskripsi arsitektur pembacaan di `README.md`, `flow.md`, dan `data.md` agar menyatakan bahwa catatan dibaca secara batch (`rm_id IN rmIds, month, year`) via helper pembaca bersama (`fetchRmNotesMap`) yang dipanggil dalam `Promise.all` pada service pembaca, bukan join SQL pada CTE paginasi scope. Ubah indeks di `data.md:44` menjadi `@@index([year, month, rm_id])` mengikuti pola `RMRecommendationCorrection` (`schema.prisma:940`).

- id: F5
  severity: medium
  rule: D12, D14, BR5, BR6
  path: docs/modules/forecast/rm-notes/flow.md:15
  evidence: Diagram sequence di `flow.md:15-28` tidak memodelkan percabangan BR6 ("teks sama dengan saat ini menghasilkan 200 tanpa menulis revisi") dan tidak mendefinisikan urutan evaluasinya terhadap BR5 (optimistic locking). Jika BR5 dicek sebelum BR6, network retry atau double-submit dengan `version` awal yang sama akan gagal dengan 409 Conflict dan memicu pesan salah "Catatan sudah diubah pengguna lain". Selain itu, `updateMany` Prisma dengan klausa `where: { version }` tidak mengembalikan data baris lama (`note_before`). Untuk mengisi kolom `note_before` pada `rm_planning_note_revisions`, pembacaan data eksisting harus dilakukan secara atomik di dalam transaksi dengan row lock (`SELECT ... FOR UPDATE` sesuai D14) sebelum mutasi dilakukan.
  fix: Perjelas alur transaksi di `flow.md`: di dalam `prisma.$transaction`, service membaca catatan saat ini dengan `FOR UPDATE`, mengevaluasi BR6 terlebih dahulu (jika teks sama persis, langsung return 200 tanpa menulis data), mengecek versi BR5 (jika versi berbeda, lempar 409 Conflict), lalu mengeksekusi update/delete dan mencatat revisi dengan `note_before` yang valid.

- id: F6
  severity: medium
  rule: H01, FD04, FU01
  path: docs/modules/forecast/rm-notes/api.md:30
  evidence: `api.md:30` menyatakan bahwa parameter query `month` dan `year` pada `GET /api/app/forecast/rm/notes/:rm_slug/history` adalah "both or none", dan `api.md:41` menyatakan bahwa mengirim salah satu tanpa yang lain menghasilkan `422 VALIDATION_ERROR`. Namun pada wireframe dialog riwayat di `ui.md:49`, filter yang disediakan adalah "Filter Periode: Semua | Bulan | Tahun", yang mengindikasikan opsi penyaringan tahun saja. Jika frontend mengirimkan `year` tanpa `month`, API akan menolak request tersebut dengan status 422.
  fix: Sesuaikan kontrak query di `api.md` agar mengizinkan `year` tanpa `month` (untuk melihat seluruh riwayat revisi pada tahun tertentu), atau perbaiki wireframe di `ui.md:49` agar kontrol filter selalu memilih pasangan bulan dan tahun secara bersamaan.

- id: F7
  severity: low
  rule: -
  path: docs/modules/forecast/rm-notes/README.md:70
  evidence: Kriteria penerimaan `AC2` ("Given a note in November. When the planner changes it in December. Then November keeps its text, and the history shows both months") memiliki frasa yang ambigu; dapat dibaca sebagai mengubah catatan periode November pada bulan kalender Desember, atau menyimpan catatan untuk periode bulan Desember.
  fix: Ubah kalimat `AC2` menjadi lebih presisi: "Given RM X with a note for period November 2026. When a planner saves a note for period December 2026. Then November 2026 retains its note text, December 2026 displays its note, and the history endpoint returns revisions for both periods."

- id: F8
  severity: low
  rule: H01, H04
  path: docs/modules/forecast/rm-notes/api.md:17
  evidence: `api.md:17` mendeskripsikan objek catatan pada baris RM sebagai "text, version, updated_by, updated_at", sementara di `data.md:17` kolom tabel database bernama `note`, di payload PUT (`api.md:23`) bernama `note`, dan di `ui.md:74` form field bernama `note`.
  fix: Standarkan penamaan field teks di dalam DTO response Zod schema (`packages/shared/src/forecast/rm/note.schema.ts`) secara konsisten, misalnya `note: z.object({ note: z.string(), version: z.number(), updated_by: z.string().nullable(), updated_at: zDate.nullable() }).nullable().optional()`.

Coverage:
- Dokumen desain yang diperiksa:
  - `docs/modules/forecast/rm-notes/README.md`
  - `docs/modules/forecast/rm-notes/data.md`
  - `docs/modules/forecast/rm-notes/flow.md`
  - `docs/modules/forecast/rm-notes/api.md`
  - `docs/modules/forecast/rm-notes/ui.md`
- Berkas kode & referensi monorepo yang diperiksa:
  - `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`
  - `apps/api/prisma/schema.prisma` (lines 920-945, 1120-1145, 1945-1965)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts` (lines 200-260, 270-350)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 1-120, 300-450, 500-580)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 1-120)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 1-100, 210-262)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 1-100, 500-567)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.controller.ts` (lines 1-120, 200-264)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts` (lines 1-120, 310-340)
  - `apps/api/src/modules/application/prodev/prodev.route.ts`, `recommendation.route.ts`, `recommendation.service.ts`
  - `apps/api/src/modules/application/purchase/po/candidates/candidates.route.ts`, `candidates.service.ts`
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts` (lines 1-111)
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 1-200)
  - `packages/shared/src/forecast/discontinue/discontinue.schema.ts` (lines 110-210)
  - `packages/shared/src/forecast/rm/work-order.schema.ts` (lines 30-75)
  - `packages/shared/src/rbac/permissions.ts` (lines 85-100)
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 1-50, 160-280)
  - `apps/web/src/features/forecast/rm/components/columns.tsx` (lines 1-100)
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (lines 220-250)
  - `apps/web/src/features/forecast/rm/components/column-cells.tsx` (lines 1-101)
  - `apps/web/src/features/forecast/rm/planning-report.ts` (lines 1-60, 100-165)
  - `apps/web/src/features/forecast/rm/use.planning-report.ts` (lines 1-28)
  - `apps/web/src/features/forecast/rm/master-columns.ts` (lines 1-4)
  - `apps/web/src/features/forecast/components/forecast-print.ts` (lines 1-60, 100-250)
  - `apps/web/src/lib/utils/print-report.ts` (lines 1-60)
  - Katalog aturan: `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `docs/DESIGN.md`, `docs/conventions/testing-policy.md`.

### Coverage (owasp.md)
- Idempotency: not found: checked PUT /forecast/rm/notes/:rm_slug; notes bukan mutasi stok, uang, atau posting dokumen (S11 n/a untuk idempotency_key), mutasi dilindungi optimistic locking version (D12/BR5).
- Race conditions: found: F5 (missing explicit row lock `SELECT ... FOR UPDATE` sebelum insert revisi, dan urutan evaluasi BR5 vs BR6 pada skenario retry).
- N+1: found: F4 (klaim join SQL pada query scope paginasi tidak akurat; pemanggilan batch harus menggunakan `findMany` dengan `rm_id IN rmIds`).
- A01 Access control / API1 / API5 / API7: not found: checked otorisasi route dengan `requirePerm("forecast:rm:adjust")` untuk PUT dan `requirePerm("forecast:rm:read")` untuk GET riwayat dan list. Isolasi tenant n/a (S09). SSRF n/a (tidak ada fetch URL eksternal).
- A02 Misconfiguration / API8: not found: checked deklarasi route dan batas payload `bodyLimit` pada `api.md:40` serta penanganan 413 pada `AB5`.
- A03 Supply chain: not found: checked dependensi; tidak ada penambahan dependensi pihak ketiga baru.
- A04 Cryptography: n/a: fitur ini tidak mengelola secret, hashing password, atau token baru.
- A05 Injection: not found: checked tagged templates SQL (D04), formula injection escaping dengan prefix `'` pada ekspor CSV (S18/AB6/AC9), dan sanitasi escaping HTML pada cetak laporan web (FS03/AC9).
- A06 Insecure design / API6: found: F2 (konflik validasi schema karakter BR2 vs penghapusan catatan string kosong BR3), F6 (inkonsistensi filter periode antara UI wireframe dan schema query API).
- A07 Authentication / API2: not found: checked middleware `authenticate` dan `requireActive`; penanganan 401 unauthenticated tercakup.
- A08 Data integrity: found: F1 (penggunaan BigInt PK yang merusak serialisasi JSON tabel riwayat revisi), F5 (mekanisme pembacaan atomik `note_before`).
- A09 Logging and alerting: not found: checked pencatatan `logActivity("UPDATE")` pada controller PUT dan tidak ada secret/kredensial yang dicatat di log.
- A10 Exceptional conditions: not found: checked pemetaan error melalui subclass `AppError` (404 NOT_FOUND, 409 CONFLICT, 413 PAYLOAD_TOO_LARGE, 422 VALIDATION_ERROR) yang dirender terpusat via `errorHandler`.
- API3 Object properties: found: F8 (ambiguitas penamaan properti teks catatan antara `text` dan `note` pada DTO response).
- API4 Resource consumption: not found: checked batas ukuran body limit (413), panjang string catatan maksimal 2000 karakter (BR2/AB5), dan pembatasan `take` maksimal 100 pada endpoint riwayat (D10).
- API9 Inventory: not found: checked routing sub-router modular Hono di `/api/app/forecast/rm/notes`.
- API10 Third-party APIs: n/a: modul ini tidak mengonsumsi API pihak ketiga.

Limitations:
- Review dijalankan tanpa eksekusi shell command (mengikuti NO-SHELL RULE secara ketat).
- Penilaian dilakukan berbasis inspeksi statis berkas rancangan dan kode sumber tanpa menjalankan server lokal atau mengeksekusi suite `bun test`.

## Dispositions

| Finding | Disposition | Evidence / change |
|---|---|---|
| F1 high | accepted | Change logs use `String @id @default(uuid())` (`schema.prisma:1127-1128`). `data.md`: revision `id` is a uuid string |
| F2 high | accepted | `README.md` BR2: request text 0–2000, service trims; stored note 1–2000 with CHECK |
| F3 high | accepted | `singleValue` throws on unknown column (`rm-planning.report.shared.ts:105`); web `labels: Record<RmPlanningColumnDTO, string>` (`planning-report.ts:29`); `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS` (`discontinue.schema.ts:183`). Added `Affected` and `Not affected` (Prodev Recommendation, PO Candidate) to Codebase findings; `api.md` names the readers |
| F4 medium | accepted in part | Read path fixed: batch `findMany` in the RM reader `Promise.all` (`rm-forecast.read.shared.ts:528-567`) and one reader call in the in-memory material service. Index change rejected: the unique `(rm_id, month, year)` already serves `rm_id IN (...) AND month AND year`; the extra `(year, month)` index is removed instead |
| F5 medium | accepted in part | `flow.md`: read inside the transaction, BR6 before BR5, writes keep the `version` guard. `FOR UPDATE` rejected: a change committed between the read and the guarded write gives 0 rows → 409, so `note_before` stays consistent (D12) |
| F6 medium | accepted | UI filter picks one period (month + year) or all; matches `api.md` "both or none" |
| F7 low | accepted | AC2 reworded with explicit periods |
| F8 low | accepted | Wire name `text` in request, response object, and history (`text_before`, `text_after`); DB column stays `note` |
