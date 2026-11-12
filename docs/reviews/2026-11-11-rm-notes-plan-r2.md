# RM notes — PLAN review r2

- Reviewed commit: 68c84439
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: APPROVED (0 findings)

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] Rencana implementasi pada `docs/plans/2026-11-11-rm-notes.md` telah memperbaiki seluruh temuan dari round 1 dengan memasukkan `material-tab.tsx` ke dalam task T8, daftar kepemilikan track `fe`, dan catatan N8, serta memenuhi seluruh kriteria verifikasi, batasan arsitektur, dan kepatuhan OWASP. Seluruh aturan bisnis (BR1–BR9), kriteria penerimaan (AC1–AC10), dan kasus abuse (AB1–AB7) terpetakan lengkap ke langkah pengujian yang valid tanpa pelanggaran SOP.

Findings:
(Tidak ada temuan terbuka)

Coverage:
- Dokumen perencanaan dan modul:
  - `docs/plans/2026-11-11-rm-notes.md` (brief, task graph T1–T9, notes N1–N8, ownership, execution context, ledger)
  - `docs/modules/forecast/rm-notes/README.md` (BR1–BR9, AC1–AC10, AB1–AB7, actors, scope, koreksi Discontinue CSV only)
  - `docs/modules/forecast/rm-notes/data.md` (`RmPlanningNote`, `RmPlanningNoteRevision`, D11, CHECKs, unique keys)
  - `docs/modules/forecast/rm-notes/flow.md` (urutan save BR6 sebelum BR5, guard optimistic lock, batch reader)
  - `docs/modules/forecast/rm-notes/api.md` (PUT save, GET history, additive fields, error codes)
  - `docs/modules/forecast/rm-notes/ui.md` (layout kolom Master RM, Recommendation, Discontinue, dialogs, paged mode FD04)
  - Review sebelumnya: `docs/reviews/2026-11-11-rm-notes-plan-r1.md` (finding F1 verified fixed), `docs/reviews/2026-11-11-rm-notes-design-r1..r3.md`
- Kode sumber dan definisi kontrak yang diperiksa:
  - `apps/api/prisma/schema.prisma` (model per-month RM, foreign keys, delete order)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 50–75, 230–262, posisi mount `/buffers` vs dynamic `/:rm_slug`)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 500–580, batch loading `Promise.all`)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` (lines 1–202, `buildForecastRmResponse`)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 70–170, `HEADERS`, `singleValue`, `buildColumnPlan`)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 500–535, `reportColumnLabel`)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts` (lines 48–110, 310–340, `loadMaterialRows`, `REPORT_COLUMNS`)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.route.ts` (lines 1–27, konfirmasi tidak ada `/report/print`)
  - `apps/api/src/lib/validator.ts` (lines 1–31, default status code 422)
  - `apps/api/src/test/setup.ts` (lines 1–100, urutan penghapusan `resetDatabase` sebelum `rawMaterial`)
  - `apps/api/src/test/migration/prodev.test.ts` (lines 1–50, pola test migrasi)
  - `packages/shared/src/forecast/rm/index.ts`
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 110–230, `ResponseForecastRmSchema`)
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts` (lines 1–60, `RmPlanningColumnSchema`)
  - `packages/shared/src/forecast/discontinue/discontinue.schema.ts` (lines 110–213, `ResponseDiscontinueMaterialSchema`, `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`)
  - `apps/web/src/features/forecast/rm/planning-report.ts` (lines 1–60, `labels`, `valueFor`)
  - `apps/web/src/features/forecast/rm/master-columns.ts` (lines 1–4, `isMasterRmColumn`)
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 150–200, batas 392 baris, options diteruskan ke factory kolom)
  - `apps/web/src/features/forecast/rm/components/columns.tsx` (lines 1–70, `getForecastRmColumns`)
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (lines 1–60, `getRmRecommendationColumns`)
  - `apps/web/src/features/forecast/discontinue/components/material-columns.tsx` (lines 1–102, `getDiscontinueMaterialColumns`)
  - `apps/web/src/features/forecast/discontinue/components/material-tab.tsx` (lines 1–70, pemanggilan `getDiscontinueMaterialColumns` dengan `table.period`)
  - `apps/web/src/features/forecast/discontinue/discontinue-state.ts` (lines 1–26, `toReportColumnIds`)
  - `apps/web/src/features/forecast/discontinue/use.discontinue-material.ts` (lines 1–60)
  - `apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx` (lines 1–100)
  - `apps/web/src/test/forecast/discontinue/components/discontinue.fixtures.tsx` (lines 1–50, ketersediaan `period: PERIOD` pada `makeTable`)
- Integritas data dan aturan monorepo:
  - Idempotency (S11): not found: checked endpoint `PUT /api/app/forecast/rm/notes/:rm_slug`. Catatan adalah anotasi operasional teks bebas (bukan mutasi finansial/stok). Idempotensi PUT dijamin oleh semantik versi dan aturan BR6 (teks yang sama atau clear saat catatan kosong tidak melakukan mutasi dan mengembalikan status 200 tanpa revisi baru).
  - Race conditions (D12–D14): not found: checked pembaruan atomik berkondisi `WHERE version = v` dan constraint unik `@@unique([rm_id, month, year])`. Parallel save dengan versi yang sama menghasilkan satu status 200 dan satu status 409 (0 baris ter-update). Parallel first create menghasilkan satu status 200 dan satu status 409 (P2002 via `prisma-errors.ts`).
  - N+1 (D09): not found: checked pembacaan batch `rm_id IN (...)` di dalam satu `Promise.all` pada `rm-forecast.read.shared.ts` (1 query untuk 500 baris RM) dan pemanggilan batch reader sekali per halaman pada `material.service.ts`, diverifikasi via query spy pada T4.

### Coverage (owasp.md)
- Idempotency: not found: checked `PUT /api/app/forecast/rm/notes/:rm_slug`; catatan merupakan komentar anotasi operasional (S11 n/a untuk `idempotency_key` dokumen/stok). Idempotensi save terpenuhi via optimistic locking versi dan penanganan BR6 (no-op 200 bila teks identik).
- Race conditions: not found: checked update atomik `WHERE version = v` dan penanganan P2002 constraint `@@unique([rm_id, month, year])` di dalam transaksi (D12–D14, BR1, BR5, AB2, AB3, AC4).
- N+1: not found: checked pemanggilan reader batch per halaman pada `rm-forecast.read.shared.ts:528-567` dan `material.service.ts:48-107` tanpa query di dalam perulangan baris (D09, AC8, T09).
- A01 Access control / API1 / API5 / API7: not found: checked otorisasi route dengan `requirePerm("forecast:rm:adjust")` pada PUT dan `requirePerm("forecast:rm:read")` pada GET riwayat dan pembacaan list (S01, API5). Tenant isolation n/a (S09). SSRF n/a (tidak ada parameter URL eksternal; S21, API7). Scope data RM planning bersifat global operasional (S05, API1).
- A02 Misconfiguration / API8: not found: checked batas payload request `bodyLimit` 16 KiB dengan `PayloadTooLargeError` → 413 pada route PUT (N2, AB5, S06). Tidak ada endpoint debug atau rute terbuka tanpa pengamanan (API8).
- A03 Supply chain: not found: checked dependensi; tidak ada penambahan paket npm/bun baru pada `package.json`.
- A04 Cryptography: n/a: fitur ini tidak mengelola kredensial, token baru, atau operasi kriptografi (S04, S25, FS02 n/a).
- A05 Injection: not found: checked parameterized query Prisma (D04); formula injection pada CSV dicegah dengan prefix `'` (S18, AB6, AC9); output cetak web di-escape melalui helper print (FS03).
- A06 Insecure design / API6: not found: checked kasus abuse AB1–AB7 terpetakan lengkap ke rencana pengujian; validasi panjang teks 0–2000 karakter (BR2); invariant didukung constraint database; rate limit global tetap aktif.
- A07 Authentication / API2: not found: checked middleware autentikasi `authenticate` dan `requireActive` pada sub-router application; unauthenticated request mengembalikan 401 (S15, API2).
- A08 Data integrity: not found: checked tabel revisi `rm_planning_note_revisions` bersifat append-only tanpa endpoint update/delete (BR4, AB7, S17); mutasi note dan revisi berada dalam satu `prisma.$transaction` (BR4, D03); pencatatan audit log `logActivity("UPDATE")` pada controller PUT (S02).
- A09 Logging and alerting: not found: checked pemanggilan `logActivity` pada controller PUT; teks input masuk ke metadata log terstruktur tanpa string concatenation format string; tidak ada credential/secret dalam log (S02, S03, S26).
- A10 Exceptional conditions: not found: checked penanganan terpusat via subclass `AppError` (404, 409, 413, 422) yang dirender melalui `errorHandler` tanpa membocorkan stack trace internal (E01–E05, C03).
- API3 Object properties: not found: checked skema Zod request strictly typed menolak field terlarang (`created_by`, `updated_by`, `rm_id`) dengan 422 (S10, AB1); DTO response dimapping eksplisit tanpa kebocoran properti internal (H02, API3).
- API4 Resource consumption: not found: checked batas panjang teks catatan maksimal 2000 karakter (BR2), `bodyLimit` 16 KiB pada route PUT, batasan `take` maksimal 100 pada endpoint riwayat (D10, S22), dan cap ekspor laporan 50.000 baris.
- API9 Inventory: not found: checked penataan sub-route `/notes` sebelum dynamic route `/:rm_slug` dan pembaruan Postman collection pada T9 (S24, API9).
- API10 Third-party APIs: n/a: modul ini tidak mengonsumsi API pihak ketiga eksternal.

Limitations:
- Review dijalankan secara statis murni menggunakan tool pembacaan berkas (`read_file`) dengan mematuhi NO-SHELL RULE tanpa menjalankan terminal shell, compiler, gate, atau test runner.
- Validasi runtime bergantung pada analisis logika source code dan kelengkapan skenario test yang tercantum pada dokumen rencana.
