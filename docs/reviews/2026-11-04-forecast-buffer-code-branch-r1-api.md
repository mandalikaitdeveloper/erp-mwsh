# CODE review (whole branch, CRUD + apply) r1, slice api — forecast-buffer

- Reviewed commit: `e98a6003` (diff `b926b4b8..e98a6003` limited to apps/api/src; 19 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Builder: claude:sonnet workers; orchestrator claude-code:claude-opus-5-5
- New loop: the earlier approval of the CRUD part (`c12ae776`) was reset by the user decision of 2026-11-03 to build the apply step on this branch.

## Reviewer reply

Verdict: APPROVED
Summary: **[Certain]** Seluruh implementasi backend slice `api` (CRUD dan apply buffer ke forecast RM) pada commit `e98a6003` telah diverifikasi secara mendalam dan memenuhi standar arsitektur modular monolith, aturan otorisasi RBAC, serta perlindungan integritas data. Tidak ditemukan bug, regresi perhitungan forecast, double-apply, celah keamanan, race condition, maupun query N+1 pada pembacaan list, detail, sorting `need_produce`, pelaporan, dan mutasi finalize. Seluruh kriteria penerimaan ([AC1–AC8](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L61-L74), [AA1–AA13](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md#L41-L58)) dan penanganan abuse cases ([AB1–AB8](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md#L59-L66)) telah diuji secara komprehensif dengan batasan database dan pengujian konkurensi deterministik.

Findings:
(none)

Coverage:
- Dokumen produk, modul, & rencana implementasi:
  - [docs/product-context.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/product-context.md)
  - [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md)
  - [apply.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md)
  - [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md)
  - [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md)
  - [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md)
  - [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md)
  - [2026-11-03-forecast-buffer.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-forecast-buffer.md)
  - [2026-11-04-forecast-buffer-apply.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-04-forecast-buffer-apply.md)
- Bukti security review sebelumnya:
  - [docs/reviews/2026-11-03-forecast-buffer-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-forecast-buffer-be-security.md)
  - [docs/reviews/2026-11-04-forecast-buffer-apply-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-04-forecast-buffer-apply-be-security.md)
- Diff keseluruhan slice `api`:
  - [.design-board/forecast-buffer/review-e98a6003-api.diff](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.design-board/forecast-buffer/review-e98a6003-api.diff) (19 berkas, baris 1–2284)
- Berkas backend API (`apps/api`):
  - [buffer.controller.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.controller.ts)
  - [buffer.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.read.shared.ts)
  - [buffer.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.route.ts)
  - [buffer.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.schema.ts)
  - [buffer.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.service.ts)
  - [rm-forecast.db.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.db.shared.ts)
  - [rm-forecast.mapper.utils.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mapper.utils.ts)
  - [rm-forecast.mutation.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts)
  - [rm-forecast.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts)
  - [rm-planning.scope.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts)
  - [rm-forecast.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts)
- Kontrak bersama (`packages/shared`):
  - [buffer.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.ts) (fungsi `applyRmForecastBuffer` dan skema Zod)
  - [rm-forecast.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/rm-forecast.schema.ts) (`forecast_buffer`, `buffer_percentage`, `buffer_quantity`)
- Rangkaian pengujian:
  - [buffer.apply.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts)
  - [buffer.finalize.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.finalize.test.ts)
  - [buffer.routes.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.routes.test.ts)
  - [buffer.service.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.service.test.ts)
  - [buffer.sort.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.sort.test.ts)
  - [rm-forecast.mapper.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/rm-forecast.mapper.test.ts)
  - [rm-forecast-buffer.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/migration/rm-forecast-buffer.test.ts)
  - [setup.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/setup.ts)

### Pemeriksaan Khusus Bagian Apply
1. **Jalur baca buffer (tidak ada yang terlewat / terapkan ganda)**:
   - Fungsi murni `applyRmForecastBuffer` di `@erp/shared` dipanggil satu kali pada nilai tersimpan/preview di `buildForecastRmResponse` dan `sourceMonthly`.
   - `applyRmPlanning` tidak menimpa ulang `final_forecast` pada mode `RM_ENGINE`, melainkan menghitung kebutuhan perencanaan dari `sourceMonthly` yang telah dibuffer.
   - Panggilan `reportRows`, `reportCsv`, dan `exportCsv` memanggil `getForecastRm`, sehingga seluruh data laporan dan ekspor otomatis konsisten dengan tabel.
2. **FG Forecast aktif atau RM grup anchor tidak terkena buffer**:
   - Jika `fgForecastActive` aktif, `loadRmForecastBufferContext` mengembalikan `NO_RM_FORECAST_BUFFER` tanpa melakukan query database (BA1).
   - RM dalam grup anchor valid (`inValidGroup` / `sourceEntry?.anchor`) mendapatkan `NO_RM_FORECAST_BUFFER` melalui `bufferFor(rm)` pada list dan detail (BA2, teruji pada test `AA6`).
3. **Bulan final memakai snapshot**:
   - `resolveMonthBufferPercentage` memeriksa `status === 'FINALIZED'` dan membaca `buffer_percentage_snapshot`. Jika snapshot `null`, tidak ada buffer yang diterapkan (BA4, teruji pada `BA4` dan `AA4 read side`).
   - Ekspresi SQL pada `bufferedNeedProduceSql` mengevaluasi `CASE WHEN status = 'FINALIZED' THEN buffer_percentage_snapshot ELSE active.percentage END`.
4. **Urutan lock finalize versus aktivasi buffer**:
   - `finalizeForecastRmPeriod` mengambil `FOR UPDATE` pada baris `rm_forecasts`, kemudian mengambil `FOR SHARE` pada `rm_forecast_buffers WHERE is_active = true`.
   - Mutasi buffer (`create`, `update`, `remove`) hanya mengunci tabel `rm_forecast_buffers` tanpa pernah menyentuh `rm_forecasts`, sehingga tidak memungkinkan terjadinya siklus deadlock (D14).
   - Pengujian held-lock deterministik (`AB7 Pattern B`) membuktikan aktivasi baru tertahan atau terbaca konsisten saat finalize berlangsung.
5. **Kesesuaian SQL sort need_produce versus kalkulasi mapper**:
   - Rumus SQL `GREATEST(0, ROUND(final + base * pct / 100) - stock)` menggunakan `ROUND` pada `numeric` Postgres yang identik dengan `Math.round` pada JavaScript (teruji pada kasus pecahan `.5` di test `buffer.sort.test.ts`).
   - Filter stok operasional pada SQL (`period_month`, `stock_condition = 'GOOD'`, `NOT EXISTS` gudang `QC_INCOMING`) menggunakan `LEFT JOIN LATERAL` yang identik dengan `loadOperationalRmStock`.
6. **Total RM Others**:
   - Mode Others (`is_others = true`) menggunakan mapper langsung tanpa overlay planning; nilai `total_forecast`, `total_need`, `need_produce`, dan `forecast_buffer` telah terbuffer penuh (teruji pada `AA7`).
   - Pengurutan `need_produce` pada list Others memanfaatkan `bufferedNeedProduceSql` dengan escaping karakter LIKE (`escapeLike` untuk `%` dan `_`).

### Integritas Data & Konkurensi
- **Idempotency (S11, T08, FS10)**:
  - *Skenario CRUD*: Pengguna mengirim create ganda paralel dengan nama sama. Permintaan pertama berhasil (201), permintaan kedua gagal dengan 409 `ConflictError("Nama buffer sudah dipakai")` via unique index `name_key` (AB2).
  - *Skenario Aktivasi*: Pengguna mengirim PATCH aktivasi pada buffer yang sudah aktif. Operasi bersifat no-op idempoten (200) tanpa mengubah status record lain.
  - *Skenario Finalize*: Pemanggilan `finalizeForecastRmPeriod` berulang pada periode yang sama menghasilkan `count: 0` tanpa mengubah snapshot yang sudah tersimpan (D12).
- **Race conditions (D12–D14, T07)**:
  - *Skenario Aktivasi Bersamaan*: Dua request PATCH paralel mengaktifkan buffer berbeda. Partial unique index `rm_forecast_buffers_one_active` memastikan hanya satu transaksi yang berhasil commit (200), sedangkan transaksi kedua melempar pelanggaran unik yang dipetakan menjadi 409 "Buffer aktif berubah, muat ulang" (teruji deterministik via held-lock di `AC5` dan `F6`).
  - *Skenario Batas Kapasitas*: Dua request create paralel saat kapasitas mencapai 99. Keduanya memperebutkan `pg_advisory_xact_lock(hashtext('rm_forecast_buffers_cap'))`; satu request berhasil membuat buffer ke-100, request berikutnya membaca count = 100 dan melempar 409 batas kapasitas (AB5).
  - *Skenario Finalize vs Aktivasi*: Transaksi aktivasi tertahan saat finalize memegang `FOR SHARE` pada baris buffer aktif, memastikan snapshot yang dicatat adalah snapshot yang aktif pada saat periode difinalisasi (AB7).
- **N+1 (D09, T09, FD06, FQ07)**:
  - *Skenario Pembacaan List & Detail*: `loadRmForecastBufferContext` hanya menjalankan 1 query buffer per HTTP request (0 query jika `fgForecastActive` aktif). Terbukti via query counting proxy pada test `N2`.
  - *Skenario Pengurutan SQL*: Agregasi stok pada `bufferedNeedProduceSql` dioptimasi menggunakan `LEFT JOIN LATERAL` per baris kandidat dengan indeks `(period_month, rm_id)`, menghindari N+1 query terpisah ke tabel stok.

### Coverage (owasp.md)
- Idempotency: n/a: endpoint CRUD buffer mengelola data konfigurasi/referensi (bukan mutasi stok fisik, uang, atau dokumen transaksi); mutasi create tertahan unik `name_key` (409), aktivasi ulang idempoten (200), finalize terlindungi guard state machine (`status IN ('DRAFT', 'ADJUSTED')`).
- Race conditions: not found: seluruh invariant terlindungi oleh partial unique index `rm_forecast_buffers_one_active`, unique index `name_key`, advisory transaction lock untuk batas kapasitas, serta urutan lock `FOR UPDATE` dan `FOR SHARE` pada finalize; dibuktikan oleh pengujian held-lock `AB2`, `AB5`, `AC5`, `F6`, dan `AB7`.
- N+1: not found: buffer context di-load sekali per request (`loadRmForecastBufferContext`), resolving snapshot berada di memori, dan sorting SQL memanfaatkan agregasi lateral; diverifikasi lewat test proxy `N2`.
- A01 Access control / API1 / API5 / API7: not found: setiap endpoint buffer dan forecast RM dipasangi `requirePerm` atau `requireAnyPerm` secara eksplisit sebelum handler; pengujian 401 dan 403 lengkap; buffer adalah konfigurasi global tanpa IDOR; tidak ada URL pengguna / SSRF. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: rute statis `/buffers` didaftarkan sebelum `/:rm_slug`; subrute `/active` sebelum `/:id`; tidak ada debug handler yang terekspos.
- A03 Supply chain: n/a: tidak ada penambahan atau perubahan package eksternal pada `package.json`.
- A04 Cryptography: not found: autentikasi menggunakan PASETO v3.local bawaan platform; tidak ada kredensial atau secret baru.
- A05 Injection: not found: seluruh SQL raw menggunakan tagged template (`Prisma.sql`, `$queryRaw`, `$executeRaw`) dengan parameter binding; pencarian ILIKE meng-escape karakter wildcard (`escapeLike` dengan `ESCAPE '\\'`); kolom sort dibatasi whitelist enum.
- A06 Insecure design / API6: not found: abuse cases `AB1`–`AB8` tertangani dengan skema Zod `.strict()`, batas kapasitas 100 baris, serta CHECK constraints database pada persentase (0.01–999.99) dan snapshot.
- A07 Authentication / API2: not found: verifikasi token PASETO access token pada middleware auth Hono; penolakan 401 konsisten tanpa token valid.
- A08 Data integrity: not found: seluruh mutasi (`CREATE`, `UPDATE`, `DELETE`) mencatat `logActivity`; periode final mengunci snapshot secara permanen (AB6); migrasi menambahkan CHECK constraint pada skema database.
- A09 Logging and alerting: not found: `logActivity` mencatat detail aktivitas tanpa mengekspos rahasia; identitas aktor diambil dari sesi token yang terverifikasi.
- A10 Exceptional conditions: not found: error bisnis memetakan subclass `AppError` (`ConflictError`, `NotFoundError`); `conflictFor` membedakan `name_key` dan `is_active` secara spesifik dan melempar kembali error tak terduga tanpa membocorkan pesan mentah internal.
- API3 Object properties: not found: skema request menggunakan `.strict()`; query ORM menggunakan `BUFFER_SELECT` eksplisit untuk menyembunyikan kolom internal `name_key`.
- API4 Resource consumption: not found: paginasi `take` dibatasi maksimal 100; filter `search` maksimal 100 karakter; kapasitas tabel dibatasi maksimal 100 buffer via advisory lock; query export laporan dibatasi 50.000 baris.
- API9 Inventory: not found: seluruh rute tercatat di [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md); endpoint terbaca konsisten di route tree.
- API10 Third-party APIs: n/a: slice ini tidak melakukan integrasi atau pemanggilan ke API pihak ketiga.

Limitations:
- Review dilakukan secara statis menggunakan file-view tools tanpa eksekusi perintah shell, git, ataupun test runner secara langsung, sesuai aturan no-shell.
- Verifikasi hasil uji dinamis dan build didasarkan pada author evidence yang tercatat pada ledger plan (suite API 4462 pass, web logic 2121 pass, web ui 1344 pass, seluruh gates dan checks exit 0).


## Dispositions

No findings.
