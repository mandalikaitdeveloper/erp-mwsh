# RM notes — PLAN review r1

- Reviewed commit: b38fdbcf
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice), `--mode plan --sandbox`
- Author: Claude Code (claude-opus-5-5)
- Verdict: REVISE (1 medium)

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Rencana implementasi pada `docs/plans/2026-11-11-rm-notes.md` sudah sangat matang dan memetakan seluruh BR, AC, serta AB dengan presisi, tetapi membutuhkan satu revisi: pemanggil langsung kolom material Discontinue (`material-tab.tsx`) belum dimasukkan ke dalam daftar berkas task T8 maupun daftar kepemilikan (`May write`) track `fe`. Tanpa kepemilikan berkas tersebut, periode (bulan dan tahun) tidak dapat diteruskan ke `getDiscontinueMaterialColumns` tanpa melanggar batasan penulisan worker atau merusak pengujian komponen yang berjalan tanpa Router context.

Findings:
- id: F1
  severity: medium
  rule: L055
  path: docs/plans/2026-11-11-rm-notes.md:31
  evidence: Task T8 ([docs/plans/2026-11-11-rm-notes.md:31](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-11-rm-notes.md#L31)) memverifikasi bahwa kolom "Catatan" me-render `RmNoteCell` dengan bulan dan tahun dari tampilan Discontinue material. Pada kode aktual [apps/web/src/features/forecast/discontinue/components/material-tab.tsx:62-65](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/discontinue/components/material-tab.tsx#L62-L65), `getDiscontinueMaterialColumns` dipanggil hanya dengan `{ sortBy: table.sortBy, order: table.order, onSort: table.onSort }` tanpa menyertakan `table.period`. Karena `ResponseDiscontinueMaterialDTO` tidak memiliki field periode dan data baris baru memiliki `note: null`, sel catatan membutuhkan periode dari caller agar tombol tambah `[+]` membuka dialog untuk bulan/tahun yang tepat. Mengambil periode via `useSearch` di dalam `material-columns.tsx` akan memicu kegagalan pada [apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx) karena pengujian tersebut me-render `<MaterialTab>` tanpa Router context. Namun, `apps/web/src/features/forecast/discontinue/components/material-tab.tsx` tidak tercantum di kolom `Files` task T8 maupun di daftar `May write` track `fe` pada tabel `## Ownership` ([docs/plans/2026-11-11-rm-notes.md:54](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-11-rm-notes.md#L54)), sehingga worker `fe` tidak memiliki izin menulis untuk memperbarui caller tersebut.
  fix: Tambahkan `apps/web/src/features/forecast/discontinue/components/material-tab.tsx` ke dalam daftar `Files` task T8 dan ke dalam kolom `May write` track `fe` pada tabel `## Ownership` di `docs/plans/2026-11-11-rm-notes.md:54`. Catat bahwa `MaterialTab` perlu meneruskan `table.period` (atau `month: period.month, year: period.year`) ke `getDiscontinueMaterialColumns`.

Coverage:
- Dokumen perancangan dan modul:
  - `docs/plans/2026-11-11-rm-notes.md` (brief, task graph T1–T9, notes N1–N7, ownership, execution context, ledger)
  - `docs/modules/forecast/rm-notes/README.md` (BR1–BR9, AC1–AC10, AB1–AB7, actors, scope)
  - `docs/modules/forecast/rm-notes/data.md` (`RmPlanningNote`, `RmPlanningNoteRevision`, D11, CHECKs, unique keys)
  - `docs/modules/forecast/rm-notes/flow.md` (sequence save, guard optimistic lock, order BR6 lalu BR5, batch reader)
  - `docs/modules/forecast/rm-notes/api.md` (PUT save, GET history, additive fields, error codes)
  - `docs/modules/forecast/rm-notes/ui.md` (layout kolom Master RM, Recommendation, Discontinue, dialogs, mode paged FD04)
  - Review sebelumnya: `docs/reviews/2026-11-11-rm-notes-design-r1.md`, `-r2.md`, `-r3.md`
- Kode sumber dan definisi kontrak yang diperiksa:
  - `apps/api/prisma/schema.prisma` (model `RMRecommendationCorrection`, `RMPlanningVisibility`, `RMWorkOrderChange`, `RawMaterial`)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts` (lines 50–70, 230–262, posisi mount `/buffers` vs dynamic `/:rm_slug`)
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–50)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts` (lines 500–580, batch loading `Promise.all`)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts` (lines 1–202, `buildForecastRmResponse`)
  - `apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts` (lines 70–170, `HEADERS`, `singleValue`, `buildColumnPlan`)
  - `apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts` (lines 500–535, `reportColumnLabel`)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.service.ts` (lines 48–110, 310–340, `loadMaterialRows`, `REPORT_COLUMNS`)
  - `apps/api/src/modules/application/forecast/discontinue/material/material.route.ts` (lines 20–27, konfirmasi tidak ada `/report/print`)
  - `apps/api/src/lib/validator.ts` (lines 1–31, default status code 422)
  - `apps/api/src/test/setup.ts` (lines 1–100, urutan penghapusan `resetDatabase`)
  - `packages/shared/src/forecast/rm/index.ts`
  - `packages/shared/src/forecast/rm/rm-forecast.schema.ts` (lines 110–230, `ResponseForecastRmSchema`)
  - `packages/shared/src/forecast/rm/rm-planning.schema.ts` (lines 1–60, `RmPlanningColumnSchema`)
  - `packages/shared/src/forecast/discontinue/discontinue.schema.ts` (lines 110–213, `ResponseDiscontinueMaterialSchema`, `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`)
  - `apps/web/src/features/forecast/rm/planning-report.ts` (lines 1–60, `labels`, `valueFor`)
  - `apps/web/src/features/forecast/rm/master-columns.ts` (lines 1–4, `isMasterRmColumn`)
  - `apps/web/src/features/forecast/rm/components/index.tsx` (lines 100–280, memoize columns, toolbar buttons, line count)
  - `apps/web/src/features/forecast/rm/components/columns.tsx` (lines 1–70, `getForecastRmColumns`)
  - `apps/web/src/features/forecast/rm/components/recommendation-columns.tsx` (lines 1–60, 150–245, `getRmRecommendationColumns`)
  - `apps/web/src/features/forecast/rm/components/planning-columns.tsx` (lines 1–60)
  - `apps/web/src/features/forecast/discontinue/components/material-columns.tsx` (lines 1–102, `getDiscontinueMaterialColumns`)
  - `apps/web/src/features/forecast/discontinue/components/material-tab.tsx` (lines 1–70, `MaterialTab`)
  - `apps/web/src/features/forecast/discontinue/discontinue-state.ts` (lines 1–26, `toReportColumnIds`)
  - `apps/web/src/features/forecast/discontinue/use.discontinue.ts` (lines 1–111, `useDiscontinueTableState`)
  - `apps/web/src/app/(application)/forecast/discontinue.tsx` (lines 1–24)
  - `apps/web/vitest.ui.config.ts` dan `apps/web/vitest.logic.config.ts` (pola pemilahan test:ui vs test:logic)
  - Berkas test eksisting: `apps/api/src/test/forecast/discontinue/material.service.test.ts`, `material-report.service.test.ts`, `apps/api/src/test/forecast/rm/rm-planning.report.test.ts`, `rm-forecast.read.shared.test.ts`, `rm-forecast.routes.test.ts`, `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`, `packages/shared/src/forecast/discontinue/discontinue.schema.test.ts`, `apps/web/src/test/forecast/discontinue/components/material-tab.test.tsx`, `apps/web/src/test/forecast/rm/components/columns.test.tsx`, `recommendation-columns.test.tsx`, `apps/web/src/test/forecast/rm/planning-report.test.ts`
- Integritas dan aturan monorepo:
  - Idempotency (S11): not found: checked endpoint `PUT /api/app/forecast/rm/notes/:rm_slug`. Catatan adalah anotasi bebas (bukan transaksi finansial/mutasi stok). Idempotensi penyimpanan dijamin secara deterministik oleh semantik PUT dan aturan BR6 (teks yang sama atau penyimpanan kosong tanpa catatan eksisting mengembalikan status 200 tanpa menulis revisi baru).
  - Race conditions (D12–D14): not found: checked pembaruan kondisional dengan `version = v` dan constraint unik `@@unique([rm_id, month, year])`. Skenario parallel update dengan versi yang sama dan parallel first create menghasilkan satu status 200 dan satu status 409 (P2002 dimapping via `prisma-errors.ts`).
  - N+1 (D09): not found: checked pembacaan batch `rm_id IN (...)` di dalam satu `Promise.all` pada `rm-forecast.read.shared.ts` (1 query untuk 500 baris RM) dan pemanggilan batch reader sekali per halaman pada `material.service.ts`, diverifikasi via query spy pada T4.

### Coverage (owasp.md)
- Idempotency: not found: checked `PUT /api/app/forecast/rm/notes/:rm_slug`; catatan merupakan komentar anotasi operasional (S11 n/a untuk `idempotency_key` dokumen/stok). Idempotensi save terpenuhi via optimistik locking versi dan penanganan BR6 (no-op 200 bila teks identik).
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

## Dispositions

| Finding | Disposition | Evidence / change |
|---|---|---|
| F1 medium | accepted | `material-tab.tsx:63` calls `getDiscontinueMaterialColumns` without the period. T8 and the `fe` ownership row now list `material-tab.tsx`; new N8 says it passes `table.period`. Same check on the RM screens: the column options already carry `periods` (`index.tsx:174`), so the cell uses `periods[0]` and `index.tsx` gets no new option |
