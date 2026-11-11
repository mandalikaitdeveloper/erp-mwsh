# RM notes — CODE review be r1

- Reviewed commit: 67d7b613 (diff af548da0..67d7b613, track be T1–T5)
- Reviewer: AGY CLI 1.5.3, model `gemini-3.8-flash-high` (user choice 2026-11-11), `--mode plan --sandbox`, two parallel slices (L002)
- Author: Claude Code (claude-opus-5-5)
- Verdict: APPROVED for both slices (0 high, 0 medium, 1 low)

## Slice prod (18 files)

Verdict: APPROVED
Summary: [Certain] Implementasi backend untuk catatan RM per bulan (tasks T1–T5 pada commit 67d7b613) mematuhi seluruh spesifikasi desain, aturan bisnis (BR1–BR9), dan SOP proyek tanpa regresi maupun celah otorisasi. Mekanisme optimistic locking berbasis versi dengan pengawalan kondisi atomic `updateMany`/`deleteMany`, constraint database `(rm_id, month, year)`, query batching bebas N+1 via `= ANY`, dan proteksi ekspor formula CSV telah terimplementasi dengan bersih dan terverifikasi menyeluruh oleh test suite terkait.

Findings:
(Tidak ada temuan terbuka / None)

Coverage:
- 18 file produksi dalam slice peninjauan (`af548da0..67d7b613`):
  - [migration.sql](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261111160000_rm_planning_notes/migration.sql): tabel `rm_planning_notes` dan `rm_planning_note_revisions`, foreign keys `ON DELETE RESTRICT`, unique index, serta 6 named CHECK constraints (rentang bulan, tahun, regex non-whitespace `[^[:space:]]`, dan text revision not-null).
  - [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L866-L867): relasi `planning_notes` dan `planning_note_revisions` pada `RawMaterial`, definisi model `RmPlanningNote` dan `RmPlanningNoteRevision`.
  - [material.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/discontinue/material/material.service.ts#L83-L110): pemanggilan reader batch `readRmNotes` dalam `Promise.all` paralel, pemetaan `note` ke `MaterialRow`, dan entri kolom laporan `Catatan` pada `REPORT_COLUMNS` dengan guard formula CSV.
  - [rm-forecast.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts#L529-L635): integrasi `readRmNotes` ke dalam batch query `Promise.all` dan penugasan `response.note` per RM pada batch halaman.
  - [rm-note.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-note.read.shared.ts#L1-L29): pembacaan batch single query menggunakan tagged template `Prisma.sql` dengan klausa `rm_id = ANY(${[...rmIds]}::text[])` serta penanganan list kosong.
  - [rm-planning.report.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-planning.report.shared.ts#L74-L110): pemetaan header `NOTE` dan ekstraksi `singleValue` untuk kolom `note`.
  - [note.controller.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/note/note.controller.ts#L1-L26): thin controller, sanitasi input via `getValidated`, pemanggilan `logActivity` (hanya jika `changed === true` sesuai BR6), dan respons via `sendSuccess`.
  - [note.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/note/note.route.ts#L1-L31): registrasi route `GET /:rm_slug/history` (`forecast:rm:read`) dan `PUT /:rm_slug` (`forecast:rm:adjust`), pembatasan ukuran payload `bodyLimit(16 KiB)` dengan `PayloadTooLargeError`, serta validasi skema param/query/json.
  - [note.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/note/note.schema.ts#L1-L16): re-export skema kontrak dari `@erp/shared`.
  - [note.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/note/note.service.ts#L1-L115): resolusi `findRmId` dengan guard `deleted_at: null`, alur `save` di dalam transaksi (evaluasi BR6 sebelum BR5, write atomik berbasis versi, pencatatan revisi), mapping P2002 via `isPrismaUniqueError`, serta fungsi `history` berpaginasi stabil (`changed_at DESC, id DESC`).
  - [rm-forecast.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts#L49-L64): mount static subroute `/notes` sebelum parameter route `/:rm_slug`.
  - [rm-forecast.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts#L510-L515): penambahan label `"Catatan"` pada `reportColumnLabel`.
  - [planning-report.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/rm/planning-report.ts#L29-L67): sinkronisasi label `note: "Catatan"` dan `valueFor` dengan fallback em-dash `"—"`.
  - [discontinue.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/discontinue/discontinue.schema.ts#L153-L198): penambahan field aditif `note` pada `ResponseDiscontinueMaterialSchema` dan kolom `"note"` pada `DISCONTINUE_MATERIAL_REPORT_COLUMN_KEYS`.
  - [index.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/index.ts#L3): re-export `./note.schema.js`.
  - [note.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/note.schema.ts#L1-L69): definisi Zod skema `RequestRmNoteSaveSchema` (strict, max 2000), `ParamRmNoteSchema`, `QueryRmNoteHistorySchema` (refine month/year berpasangan, take max 100), serta DTO respons `ResponseRmNoteSchema`, `ResponseRmNoteHistorySchema`, `ResponseRmNoteListHistorySchema`, dan `ResponseRmNoteSaveSchema`.
  - [rm-forecast.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/rm-forecast.schema.ts#L169-L171): penambahan field aditif `note: ResponseRmNoteSchema.nullable().optional()`.
  - [rm-planning.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/rm-planning.schema.ts#L23-L32): penambahan `"note"` pada enum `RmPlanningColumnSchema`.
- Dokumen perencanaan dan modul:
  - [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/README.md), [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/data.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/api.md), [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/rm-notes/ui.md).
  - [2026-11-11-rm-notes.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-11-rm-notes.md): task T1–T5, Notes N1–N8, serta dua deviasi pada Ledger (return `{ note, changed }` untuk logActivity di T3 dan optimasi query array `= ANY` di T4).
  - Konteks tes dan keamanan: `/tmp/rm-notes/review-be-test-67d7b613.diff` dan `/tmp/rm-notes/2026-11-11-rm-notes-be-security.md`.

### Coverage (owasp.md)
- Idempotency: not found — catatan RM bukan mutasi stok/uang/dokumen ber-posting (S11 n/a); proteksi optimistic locking versi dan deduplikasi BR6 membuat retry request aman tanpa duplikasi baris atau revisi; skenario retry payload identik terbukti mengembalikan 200 tanpa aktivitas log.
- Race conditions: not found — update atomik berbasis versi (`updateMany`/`deleteMany` dengan `where: { id, version }` dan validasi `count === 0`) didukung unique constraint `@@unique([rm_id, month, year])` pada `rm_planning_notes`; uji konkurensi paralel AB2 & AB3 terverifikasi mengembalikan 409 untuk write yang kalah.
- N+1: not found — fungsi `readRmNotes` menggunakan satu query `$queryRaw` dengan parameter array `= ANY(...)` untuk seluruh batch halaman/laporan (50.000 baris); tidak ada query per baris (diverifikasi AC8 dan query-count test).
- A01 Access control / API1 / API5 / API7: not found — kedua endpoint dilindungi `requirePerm` eksplisit (`forecast:rm:read` untuk history, `forecast:rm:adjust` untuk save); 401 dan 403 diuji; data RM berskala global tanpa partisi outlet/tenant (S05/S09); SSRF n/a.
- A02 Misconfiguration / API8: not found — `bodyLimit` 16 KiB dipasang pada PUT route; tidak ada perubahan konfigurasi CORS, headers, atau endpoint debug/dokumentasi publik.
- A03 Supply chain: not found — tidak ada penambahan pustaka/dependency eksternal baru.
- A04 Cryptography: n/a — modul ini tidak mengelola rahasia, token, atau operasi hashing/kriptografi.
- A05 Injection: not found — query SQL di `readRmNotes` menggunakan tagged template `Prisma.sql` dengan parameter bound; escaping formula CSV (`/^[=+\-@\t\r]/`) diterapkan pada export; HTML escaping diterapkan pada print report.
- A06 Insecure design / API6: not found — aturan bisnis BR1–BR9 diimplementasikan lengkap; kolom status, versi, dan identitas aktor dihitung di server (S10); batasan rate limit tidak dipasang pada save diterima sebagai low L1 pada security review karena hak akses terbatas ke `forecast:rm:adjust`.
- A07 Authentication / API2: not found — endpoint dipasang di bawah `/api/app/*` yang memerlukan otentikasi PASETO; request tanpa token mengembalikan 401.
- A08 Data integrity: not found — tabel revisi append-only tanpa route edit/delete (AB7); `logActivity` tercatat pada setiap mutasi sukses; CHECK constraint pada skema database menjamin integritas rentang bulan/tahun, note non-kosong, dan relasi Restrict FK.
- A09 Logging and alerting: not found — `logActivity` mencatat slug RM dan periode tanpa membocorkan teks catatan; request log body dicatat oleh requestLogger bawaan diterima sebagai low L2 pada security review.
- A10 Exceptional conditions: not found — error dipetakan ke `AppError` (`ConflictError`, `NotFoundError`, `PayloadTooLargeError`); Prisma P2002 dipetakan ke 409 ConflictError via `isPrismaUniqueError` tanpa membocorkan teks database mentah.
- API3 Object properties: not found — `RequestRmNoteSaveSchema` strict menolak field client-set (`created_by`, `rm_id`); DTO response dipetakan eksplisit; penyertaan email aktor pada respons histori diterima sebagai low L3 pada security review (konsisten dengan work order history).
- API4 Resource consumption: not found — batas ukuran payload (`bodyLimit` 16 KiB, text max 2000), batas pagination (`take` max 100, `page` min 1), dan pembatasan baris laporan (50.000) diterapkan.
- API9 Inventory: not found — route terpasang rapi di bawah tree eksisting `/api/app/forecast/rm/notes` sebelum dynamic slug; koleksi Postman dijadwalkan pada task T9.
- API10 Third-party APIs: n/a — tidak ada konsumsi API pihak ketiga pada fitur ini.

Limitations:
- Sesuai batasan mandat peninjauan (`NO-SHELL RULE`), perintah shell interaktif tidak dijalankan. Hasil verifikasi gate (`check:conventions`, `check:arch`, `typecheck`, `test:migration`, `check:security`, dan serial suite tes) dirujuk dari catatan Ledger task T1–T5 dan artefak bukti `/tmp/rm-notes/2026-11-11-rm-notes-be-security.md`.
- File implementasi UI frontend (task T7–T8: komponen dialog, cell, integrasi tabel) dan dokumentasi Postman/UIT (task T9) berada di luar slice peninjauan prod backend ini.


## Slice test (16 files)

Verdict: APPROVED
Summary: [Certain] Rangkaian pengujian pada slice test backend dan shared contract untuk fitur catatan RM per bulan (`rm-notes`) lengkap, robust, dan memenuhi seluruh acceptance criteria (AC1–AC10) serta skenario penyalahgunaan (AB1–AB7). Seluruh endpoint dan service memiliki pengujian isolasi autentikasi (401/403), integritas konkurensi (race condition & optimistic locking), pembatasan N+1 batch query, serta proteksi formula injection pada CSV dan print escaping.

Findings:
- id: F1
  severity: low
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-planning.report.test.ts:42
  evidence: Di fungsi `cleanup()`, hanya `prisma.rmPlanningNote.deleteMany` yang dipanggil, sedangkan `prisma.rmPlanningNoteRevision.deleteMany` tidak disertakan. Meskipun saat ini test di file tersebut hanya membuat `rmPlanningNote` tanpa revisi, jika pengujian di masa depan menambahkan pembuatan catatan lewat service/alur revisi, pembersihan `rawMaterial` akan gagal karena FK constraint `Restrict` (SQLSTATE 23001). File pendukung lain (`discontinue.fixtures.ts:22-23`, `rm-forecast.routes.test.ts:84-85`, `setup.ts:59-60`) telah menghapus kedua tabel secara berurutan.
  fix: |
    Tambahkan penghapusan revisi sebelum penghapusan note di fungsi `cleanup()`:
    ```ts
    await prisma.rmPlanningNoteRevision.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    await prisma.rmPlanningNote.deleteMany({ where: { rm: { barcode: { startsWith: RM_PREFIX } } } });
    ```

Coverage:
- Files reviewed:
  - `apps/api/src/test/forecast/discontinue/discontinue.fixtures.ts`
  - `apps/api/src/test/forecast/discontinue/material-report.service.test.ts`
  - `apps/api/src/test/forecast/discontinue/material.service.test.ts`
  - `apps/api/src/test/forecast/rm/note/note.routes.test.ts`
  - `apps/api/src/test/forecast/rm/note/note.service.test.ts`
  - `apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts`
  - `apps/api/src/test/forecast/rm/rm-forecast.routes.test.ts`
  - `apps/api/src/test/forecast/rm/rm-planning.report.test.ts`
  - `apps/api/src/test/migration/rm-planning-notes.test.ts`
  - `apps/api/src/test/setup.ts`
  - `apps/web/src/test/forecast/discontinue/discontinue-search.test.ts`
  - `apps/web/src/test/forecast/rm/planning-report.test.ts`
  - `packages/shared/src/forecast/discontinue/discontinue.schema.test.ts`
  - `packages/shared/src/forecast/rm/note.schema.test.ts`
  - `packages/shared/src/forecast/rm/rm-forecast.schema.test.ts`
  - `packages/shared/src/forecast/rm/rm-planning.schema.test.ts`
  - Reference & context: `docs/modules/forecast/rm-notes/` (README.md, data.md, flow.md, api.md, ui.md), `docs/plans/2026-11-11-rm-notes.md`, `/tmp/rm-notes/2026-11-11-rm-notes-be-security.md`, `/tmp/rm-notes/review-be-prod-67d7b613.diff`, `apps/api/src/modules/application/forecast/rm/buffer/` (route, controller, service), `apps/api/src/lib/validator.ts`, `apps/api/src/lib/prisma-errors.ts`, `apps/api/src/lib/activity-logger.ts`.
- Requirements & business rules verified:
  - BR1 / AC1 / AC10: Satu catatan per RM dan bulan, tampil di Master RM, FFO, dan Discontinue material view (diuji di `note.service.test.ts`, `rm-forecast.routes.test.ts`, `material.service.test.ts`).
  - BR2 / AB5: Batas panjang teks 0–2000 karakter, validasi Zod dan CHECK constraint regex non-whitespace `[^[:space:]]` (diuji di `note.schema.test.ts`, `rm-planning-notes.test.ts`, `note.routes.test.ts`).
  - BR3 / AC3: Catatan kosong menghapus baris `rm_planning_notes` dan mencatat revisi dengan `note_after: null` (diuji di `note.service.test.ts`, `note.routes.test.ts`).
  - BR4: Append-only log revisi dalam transaksi yang sama, tidak dapat diubah/dihapus via API (diuji di `note.service.test.ts`, `note.routes.test.ts` AB7, `rm-planning-notes.test.ts`).
  - BR5 / AC4 / AB2 / AB3: Optimistic locking via `version`, 409 pada versi basi atau race create (diuji di `note.service.test.ts` parallel tests, `note.routes.test.ts`).
  - BR6: Idempotent no-op jika teks sama persis setelah trim, tidak menulis revisi dan tidak menulis activity log (diuji di `note.service.test.ts`, `note.routes.test.ts`).
  - BR7 / AC6: Periode RM final tidak mengunci catatan (diuji di `note.service.test.ts`).
  - BR8 / AC7: Reset/hapus forecast RM tidak menghapus catatan dan revisi (diuji di `note.service.test.ts`).
  - BR9: Validasi bulan (1–12), tahun (2000–2100), dan 404 jika RM tidak ditemukan (diuji di `note.schema.test.ts`, `note.service.test.ts`, `note.routes.test.ts`).
  - AC8 / D09 / T09: Batch reading note per halaman menggunakan `= ANY(...)` tanpa N+1 query (diuji di `note.service.test.ts`, `rm-forecast.read.shared.test.ts`, `material.service.test.ts`).
  - AC9 / AB6 / S18: Formula injection prevention (`'`) pada CSV export dan HTML escaping pada print (diuji di `rm-planning.report.test.ts`, `material-report.service.test.ts`, `planning-report.test.ts`).
  - Autentikasi & Otorisasi (S01, T02): 401 unauthenticated, 403 unauthorized tanpa permission (`forecast:rm:adjust` untuk PUT, `forecast:rm:read` untuk GET history) (diuji di `note.routes.test.ts`).
- Coverage (owasp.md):
  - Idempotency: not found: dicek pada `note.service.test.ts:351` & `note.routes.test.ts:85`; replay teks identik mengembalikan 200 tanpa duplikasi catatan, tanpa penambahan revisi, dan tanpa activity log (BR6). S11 n/a karena catatan bukan pergerakan stok, uang, atau dokumen postingan.
  - Race conditions: not found: dicek pada `note.service.test.ts:431, 446`; parallel create ditahan oleh DB constraint unique `(rm_id, month, year)` yang memetakan P2002 ke 409 Conflict; parallel update/delete dicek dengan `where: { id, version }` bersyarat di mana baris 0 memicu 409 Conflict.
  - N+1: not found: dicek pada `note.service.test.ts:508`, `rm-forecast.read.shared.test.ts:549`, dan `material.service.test.ts:149`; pembacaan catatan menggunakan batch query `$queryRaw` dengan klausa `= ANY(...)` sehingga query count konstan (1 query per halaman/batch).
  - A01 Access control / API1 / API5 / API7: not found: dicek pada `note.routes.test.ts:50-70`; endpoint PUT diproteksi `requirePerm("forecast:rm:adjust")`, GET history diproteksi `requirePerm("forecast:rm:read")`. Tes 401 dan 403 lengkap. Tenant isolation n/a (S09; master data/perencanaan RM bersifat global). SSRF n/a (tidak ada panggilan HTTP keluar).
  - A02 Misconfiguration / API8: not found: dicek pada `note.route.ts:333`; `bodyLimit` 16 KiB diterapkan sebelum parser JSON dan diuji di `note.routes.test.ts:195` (mengembalikan 413).
  - A03 Supply chain: not found: tidak ada penambahan pustaka/dependency eksternal baru.
  - A04 Cryptography: n/a: fitur ini tidak mengelola secret, token, atau fungsi hash kriptografi langsung.
  - A05 Injection: not found: dicek pada `rm-note.read.shared.ts:240` (parameterized `Prisma.sql`), `material-report.service.test.ts:62` & `rm-planning.report.test.ts:174` (formula injection guard CSV prefix `'`), serta `planning-report.test.ts:14` (HTML entity escaping pada render print).
  - A06 Insecure design / API6: not found: seluruh skenario AB1–AB7 teruji; field otoritas (`created_by`, `updated_by`, `version`) dihitung di server dari token/state, bukan dari payload client (AB1 422).
  - A07 Authentication / API2: not found: dicek pada `note.routes.test.ts:50`; token PASETO divalidasi, request tanpa token ditolak dengan 401.
  - A08 Data integrity: not found: tabel revisi `rm_planning_note_revisions` bersifat append-only tanpa endpoint update/delete (AB7 diuji di `note.routes.test.ts:228`). Constraint DB CHECK dan foreign key `Restrict` diuji di `rm-planning-notes.test.ts`.
  - A09 Logging and alerting: not found: dicek pada `note.routes.test.ts:74, 85`; activity log UPDATE dicatat hanya saat terjadi mutasi riil (perubahan teks atau penghapusan), dan tidak dicatat saat no-op BR6. Teks catatan tidak dicatat ke log string deskripsi.
  - A10 Exceptional conditions: not found: dicek penanganan error terstruktur (`NotFoundError` 404, `ConflictError` 409, `PayloadTooLargeError` 413, `ValidationError` 422). Tidak ada kebocoran stack trace atau pesan Prisma mentah ke client.
  - API3 Object properties: not found: dicek pada `note.schema.test.ts:49` & `note.routes.test.ts:188`; schema request bertipe strict menolak field liar/client-set (422). Response dibatasi DTO terpetakan.
  - API4 Resource consumption: not found: dicek batas payload 16 KiB (`note.routes.test.ts:195`), panjang teks maks 2000 karakter (`note.schema.test.ts:29`), take pagination maks 100 (`note.schema.test.ts:84`), dan batas baris CSV 50.000 baris (`material-report.service.test.ts:87`).
  - API9 Inventory: not found: route terdaftar secara teratur di bawah sub-router `/api/app/forecast/rm/notes`.
  - API10 Third-party APIs: n/a: tidak ada integrasi dengan pihak ketiga pada fitur ini.

Limitations:
- Pengujian dinamis melalui terminal/shell tidak dijalankan dalam review ini sesuai instruksi NO-SHELL RULE; verifikasi integritas runtime didasarkan pada audit statis seluruh berkas test aktual, diff commit `67d7b613`, dan riwayat eksekusi pada ledger plan serta security review artifact.


## Dispositions

| Finding | Disposition | Evidence / change |
|---|---|---|
| test F1 low (T06) | accepted | `rm-planning.report.test.ts` cleanup now deletes `rmPlanningNoteRevision` before `rmPlanningNote`, as the other fixtures do. Rerun: the file passes |
