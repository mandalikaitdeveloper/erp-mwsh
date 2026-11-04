# CODE review (whole branch) r1, slice be — forecast-buffer

- Reviewed commit: `c12ae776` (diff `b926b4b8..c12ae776` limited to apps/api/prisma, apps/api/src, packages/shared; 20 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Builder: claude:sonnet workers; orchestrator claude-code:claude-opus-5-5

## Reviewer reply

Verdict: APPROVED
Summary: **[Certain]** Seluruh implementasi backend slice `be` pada commit `c12ae776` telah diverifikasi secara mendalam dan memenuhi standar arsitektur modular monolith, aturan otorisasi RBAC, serta perlindungan integritas data. Tidak ditemukan celah keamanan, race condition, query N+1, maupun regresi terhadap kalkulasi forecast yang ada. Seluruh kriteria penerimaan ([AC1–AC6, AC8](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L62-L74)) dan kasus penyalahgunaan ([AB1–AB5](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L75-L84)) terlindungi oleh batasan database dan pengujian konkurensi.

Findings:
(none)

Coverage:
- Dokumen produk & modul: [docs/product-context.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/product-context.md), [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md), [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md), dan [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md).
- Dokumen plan & security review: [docs/plans/2026-11-03-forecast-buffer.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-forecast-buffer.md) dan [docs/reviews/2026-11-03-forecast-buffer-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-forecast-buffer-be-security.md).
- Diff keseluruhan slice `be`: `/tmp/forecast-buffer/review-c12ae776-be.diff` (baris 1–1375).
- Migrasi database & schema Prisma:
  - [migration.sql (tabel & constraints)](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261103081732_rm_forecast_buffers/migration.sql#L1-L25)
  - [migration.sql (izin data-only)](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261103081755_rm_forecast_buffer_permission/migration.sql#L1-L7)
  - [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L528-L543)
- Modul backend API (`apps/api`):
  - [buffer.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.schema.ts#L1-L16)
  - [buffer.service.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.service.ts#L1-L135)
  - [buffer.controller.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.controller.ts#L1-L43)
  - [buffer.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.route.ts#L1-L29)
  - [rm-forecast.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts#L50-L63)
- Kontrak shared & RBAC (`packages/shared`):
  - [buffer.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.ts#L1-L72)
  - [index.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/index.ts#L1-L6)
  - [permissions.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.ts#L94-L98)
  - [permission-dependencies.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-dependencies.ts#L79-L81)
  - [permission-levels.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-levels.ts#L101-L103)
- Rangkaian pengujian (`apps/api/src/test` & `packages/shared/src`):
  - [rm-forecast-buffer.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/migration/rm-forecast-buffer.test.ts#L1-L113)
  - [setup.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/setup.ts#L78-L82)
  - [buffer.routes.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.routes.test.ts#L1-L235)
  - [buffer.service.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.service.test.ts#L1-L365)
  - [buffer.schema.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.test.ts#L1-L131)
  - [permission-dependencies.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-dependencies.test.ts#L36-L43)
  - [permissions.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.test.ts#L140-L161)

### Integritas Data & Konkurensi
- **Idempotency (S11, T08, FS10)**:
  - *Skenario*: Pengguna double-click tombol submit POST create dengan nama yang sama. Permintaan pertama berhasil (201), permintaan kedua gagal dengan 409 `ConflictError("Nama buffer sudah dipakai")` karena indeks unik `name_key` di Postgres. Tidak terjadi duplikasi data.
  - *Skenario*: Pengguna mengulang permintaan aktivasi PATCH buffer yang sudah aktif. Operasi bersifat no-op idempotent dan mengembalikan 200 dengan status aktif tetap terjaga.
  - *Skenario*: Pengguna mengulang permintaan DELETE. Panggilan pertama mengembalikan 200 dan menghapus baris, panggilan kedua mengembalikan 404 `NotFoundError("Buffer tidak ditemukan")`.
- **Race conditions (D12–D14, T07)**:
  - *Skenario*: Dua request paralel mencoba mengaktifkan dua buffer berbeda secara bersamaan. Parsial unique index Postgres `rm_forecast_buffers_one_active` (`WHERE is_active = true`) mengunci invariant bahwa hanya ada tepat satu buffer aktif pada saat commit; pemenang commit dengan 200, transaksi kedua gagal dengan pelanggaran unik `is_active` yang dipetakan oleh `conflictFor` menjadi 409 "Buffer aktif berubah, muat ulang" (diuji deterministik via held-lock race dan `pg_stat_activity` pada `AC5` dan `F6`).
  - *Skenario*: Dua request create paralel dengan nama yang sama ("Lebaran" dan " lebaran "). Unique index `name_key` memenangkan satu transaksi (201) dan menggagalkan transaksi lainnya dengan 409 (diuji pada `AB2`).
  - *Skenario*: Dua request create paralel saat kapasitas buffer berada pada 99 baris. Keduanya bersaing mengambil advisory lock `pg_advisory_xact_lock(hashtext('rm_forecast_buffers_cap'))`. Transaksi pertama mendapat baris ke-100, transaksi kedua tertahan hingga commit selesai lalu membaca count = 100 dan melempar 409 batas kapasitas (diuji pada `AB5`).
- **N+1 (D09, T09, FD06, FQ07)**:
  - *Skenario*: Pemanggilan `list` mengeksekusi tepat 2 query database secara paralel via `Promise.all` (`count` untuk total dan `findMany` dengan paginasi `skip`/`take`), tanpa query berulang per baris. Endpoint `active`, `create`, `update`, dan `remove` hanya mengeksekusi 1 hingga 2 query terisolasi.

### Coverage (owasp.md)
- Idempotency: n/a: modul CRUD master/pengaturan, tidak memposting pergerakan stok, mutasi uang, atau dokumen transaksi finansial; create berulang tertahan unik `name_key` (409), aktivasi ulang adalah no-op idempotent (200), delete berulang mengembalikan 404.
- Race conditions: not found: diperiksa dan dibuktikan lewat pengujian deterministik held-lock race (`AC5`, `F6`, `AB2`, `AB5`) yang memverifikasi partial unique index `rm_forecast_buffers_one_active`, unique index `name_key`, dan advisory transaction lock Postgres.
- N+1: not found: diperiksa via code review; `list` menjalankan tepat 2 query batch paralel via `Promise.all` dengan pembatasan `take`, endpoint lain menjalankan 1–2 query terikat tanpa iterasi per baris.
- A01 Access control / API1 / API5 / API7: not found: seluruh 5 endpoint dilindungi `requirePerm` atau `requireAnyPerm` sebelum validator; uji 401 dan 403 lengkap untuk setiap kombinasi token; data buffer adalah konfigurasi global tanpa scope outlet/warehouse/owner (IDOR n/a); tidak ada URL eksternal / SSRF. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: rute dimounting rapi pada `/api/app/forecast/rm/buffers` sebelum `/:rm_slug`; subrute `/active` didaftarkan sebelum `/:id`; tidak ada route debug yang terekspos.
- A03 Supply chain: n/a: tidak ada penambahan dependensi baru pada `package.json`.
- A04 Cryptography: n/a: tidak ada algoritma kriptografi baru; otentikasi menggunakan PASETO v3.local bawaan platform.
- A05 Injection: not found: seluruh query database memanfaatkan Prisma ORM dan tagged template SQL bertipe (`$executeRaw` dengan key konstan); tidak ada penggabungan string mentah; pengurutan bersifat statis (`is_active: desc`, `name: asc`, `id: asc`).
- A06 Insecure design / API6: not found: abuse cases AB1–AB5 tertangani dengan skema request ketat `.strict()`, batas kapasitas maksimal 100 baris, serta validasi Zod dan CHECK constraint database pada nilai persentase.
- A07 Authentication / API2: not found: autentikasi berbasis PASETO access token pada middleware Hono; penolakan 401 konsisten tanpa token valid.
- A08 Data integrity: not found: seluruh aksi mutasi (CREATE, UPDATE, DELETE) mencatat `logActivity`; mutasi multi-langkah dibungkus `prisma.$transaction`; invariant bisnis didukung constraint database Postgres.
- A09 Logging and alerting: not found: `logActivity` mencatat deskripsi operasional tanpa data kredensial/rahasia; identitas aktor diekstrak aman dari token sesi pengguna terotentikasi.
- A10 Exceptional conditions: not found: seluruh error bisnis dipetakan ke subclass `AppError` (`ConflictError`, `NotFoundError`); error P2002 dipetakan secara selektif oleh `conflictFor` dan error tak terduga dilempar kembali tanpa membocorkan pesan error mentah database.
- API3 Object properties: not found: skema request menggunakan `.strict()`; respons data disaring melalui `BUFFER_SELECT` eksplisit sehingga kolom internal `name_key` tidak bocor ke client.
- API4 Resource consumption: not found: query `take` dibatasi maksimal 100; filter pencarian dibatasi maksimal 100 karakter; jumlah buffer dibatasi maksimal 100 baris via advisory lock; batas timeout request global berlaku.
- API9 Inventory: not found: seluruh endpoint terdaftar di [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md) dan koleksi Postman; tidak ada endpoint tak terdata.
- API10 Third-party APIs: n/a: modul tidak melakukan pemanggilan API ke pihak ketiga.

Limitations:
- Sesuai instruksi no-shell rule yang ketat, review ini dilakukan sepenuhnya melalui inspeksi statis kode sumber, skema Prisma, berkas migrasi SQL, dan berkas pengujian menggunakan file-view tools tanpa menjalankan perintah shell, git, compiler, ataupun runner test secara langsung.
- Verifikasi hasil uji dinamis mengacu pada author evidence yang tercatat pada ledger plan (suite API 4431 pass, web logic 2121 pass, web ui 1339 pass, seluruh gates exit 0).


## Dispositions

No findings.
