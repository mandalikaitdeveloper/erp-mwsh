# CODE review (whole branch, CRUD + apply) r1, slice data — forecast-buffer

- Reviewed commit: `e98a6003` (diff `b926b4b8..e98a6003` limited to apps/api/prisma and packages/shared; 14 files)
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Builder: claude:sonnet workers; orchestrator claude-code:claude-opus-5-5
- New loop: the earlier approval of the CRUD part (`c12ae776`) was reset by the user decision of 2026-11-03 to build the apply step on this branch.

## Reviewer reply

Verdict: APPROVED
Summary: **[Certain]** Implementasi slice data (commit `e98a6003`) pada `apps/api/prisma` dan `packages/shared` solid dan memenuhi seluruh aturan arsitektur data, integritas database, dan kontrak wire monolith. Tidak ditemukan celah keamanan, race condition, data loss, maupun regresi kalkulasi; seluruh invariant bisnis ([BR1–BR6](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md#L47-L55) dan [BA1–BA10](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md#L28-L40)) terkunci di tingkat schema/migration dan teruji dengan baik.

Findings:
(none)

Coverage:
- Dokumen produk, modul, & rencana implementasi:
  - [docs/product-context.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/product-context.md)
  - Modul docs: [README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md), [apply.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/apply.md), [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md), [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md)
  - Plan docs: [docs/plans/2026-11-03-forecast-buffer.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-03-forecast-buffer.md) dan [docs/plans/2026-11-04-forecast-buffer-apply.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/plans/2026-11-04-forecast-buffer-apply.md)
  - Security review evidence: [2026-11-03-forecast-buffer-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-03-forecast-buffer-be-security.md) dan [2026-11-04-forecast-buffer-apply-be-security.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/reviews/2026-11-04-forecast-buffer-apply-be-security.md)
- Diff slice data:
  - [.design-board/forecast-buffer/review-e98a6003-data.diff](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/.design-board/forecast-buffer/review-e98a6003-data.diff) (14 file, baris 1–485)
- File database & migrasi (`apps/api/prisma`):
  - [20261103081732_rm_forecast_buffers/migration.sql](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261103081732_rm_forecast_buffers/migration.sql#L1-L25): DDL `rm_forecast_buffers`, PK, unique `name_key`, partial unique `rm_forecast_buffers_one_active`, dan `CHECK rm_forecast_buffers_percentage_check` (0.01–999.99).
  - [20261103081755_rm_forecast_buffer_permission/migration.sql](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261103081755_rm_forecast_buffer_permission/migration.sql#L1-L7): SQL data-only idempotent penambahan `forecast:rm:buffer` ke role dengan `forecast:rm:adjust`.
  - [20261104034921_rm_forecast_buffer_snapshot/migration.sql](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/migrations/20261104034921_rm_forecast_buffer_snapshot/migration.sql#L1-L7): DDL penambahan kolom `buffer_percentage_snapshot DECIMAL(5,2)` pada `rm_forecasts` dengan `CHECK rm_forecasts_buffer_percentage_snapshot_check`.
  - [schema.prisma](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L528-L543): model [`RmForecastBuffer`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L530-L543) dan kolom snapshot di [`RMForecast`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L1676).
  - [setup.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/setup.ts#L81): pembersihan `rmForecastBuffer` pada `resetDatabase()`.
- Kontrak shared & RBAC (`packages/shared`):
  - [buffer.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.ts#L1-L89): fungsi murni [`applyRmForecastBuffer`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.ts#L15-L24), skema DTO create, update, param, query, response (strict pada input, no `z.coerce.*`, `name_key` internal tidak terekspos).
  - [buffer.schema.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/buffer.schema.test.ts#L1-L149): pengujian parsing, boundary (0.01, 999.99), penolakan 0, 1000, 3 desimal, string, unknown fields (S10), serta tabel kalkulasi pembulatan setengah ke atas.
  - [index.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/index.ts#L2): export canonical `buffer.schema.js`.
  - [rm-forecast.schema.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/rm-forecast.schema.ts#L79-L82): field aditif non-strict `buffer_percentage`, `buffer_quantity`, dan `forecast_buffer` (H06, L034).
  - [rm-forecast.schema.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/forecast/rm/rm-forecast.schema.test.ts#L247-L275): pengujian backward-compatibility response lama dan parsing field baru.
  - [permissions.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.ts#L97): registrasi leaf `forecastRm.buffer`.
  - [permissions.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.test.ts#L147-L160): verifikasi `isValidPermissionKey`.
  - [permission-dependencies.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-dependencies.ts#L80) & [permission-dependencies.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-dependencies.test.ts#L41): dependensi prerequisit kosong (`[]`).
  - [permission-levels.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permission-levels.ts#L102): level `full`.
- Verifikasi silang integrasi data backend (`apps/api`):
  - [rm-forecast-buffer.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/migration/rm-forecast-buffer.test.ts#L1-L161): pengujian migrasi nyata (L021) memeriksa `pg_indexes`, `pg_constraint`, CHECK constraint bounds, overflow, dan idempotensi SQL role permission.
  - [buffer.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/buffer/buffer.read.shared.ts#L1-L64): `loadRmForecastBufferContext` (1 query, bypass saat FG aktif), `resolveMonthBufferPercentage`, dan `bufferedStoredFinal`.
  - [rm-forecast.read.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts#L293-L300): buffer context dimuat 1x per request (D09); RM anchor group dikecualikan (`bufferFor`); kalkulasi `sourceMonthly` dan mapper menerapkan buffer tepat 1x dari raw row; sorting Others buffered SQL dengan `escapeLike` (F1).
  - [rm-forecast.mutation.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.mutation.shared.ts#L424-L447): lock order finalize (`rm_forecasts FOR UPDATE` kemudian `rm_forecast_buffers FOR SHARE`) tidak deadlock dengan buffer activation yang hanya mengunci `rm_forecast_buffers`.
  - [rm-planning.scope.shared.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts#L32-L58): `bufferedNeedProduceSql` dengan `LEFT JOIN LATERAL` (F2) menghitung `GREATEST(0, ROUND(...) - COALESCE(bstk.qty, 0))` yang presisi terhadap pembulatan `Math.round` dan filter stok `loadOperationalRmStock`.
  - [buffer.apply.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.apply.test.ts#L1-L347), [buffer.finalize.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.finalize.test.ts#L1-L184), [buffer.sort.test.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/test/forecast/rm/buffer/buffer.sort.test.ts#L1-L171).

### Integritas Data & Konkurensi
- **Idempotency (S11, T08, FS10)**:
  - *Skenario*: Pemanggilan migrasi data izin `20261103081755_rm_forecast_buffer_permission` dijalankan berulang kali. Kondisi `WHERE ... AND NOT ('forecast:rm:buffer' = ANY("permissions"))` memastikan izin tidak terduplikasi dalam array `roles.permissions`.
  - *Skenario*: Pengguna memanggil endpoint `finalize` pada periode yang sudah berstatus `FINALIZED`. Klausa `WHERE status IN ('DRAFT', 'ADJUSTED')` menghasilkan update 0 baris dan mempertahankan `buffer_percentage_snapshot` awal tanpa menimpanya (diuji pada `buffer.finalize.test.ts`).
  - *Skenario*: Pengguna memanggil `unfinalize` berulang kali. Klausa `WHERE status = 'FINALIZED'` mengembalikan status ke DRAFT/ADJUSTED dan mereset snapshot ke NULL secara idempoten.
- **Race conditions (D12–D14, T07)**:
  - *Skenario*: Dua transaksi paralel mencoba mengaktifkan dua buffer berbeda secara bersamaan. Constraint database `rm_forecast_buffers_one_active` (`WHERE is_active = true`) menjamin hanya 1 baris yang dapat berstatus aktif di Postgres; transaksi kedua gagal dengan error P2002 pada `is_active` dan dipetakan menjadi HTTP 409 tanpa deadlock.
  - *Skenario*: Buffer diaktifkan atau diubah persentasenya tepat saat proses `finalizeForecastRmPeriod` sedang berjalan. Finalize mengambil lock `rm_forecasts ... FOR UPDATE` terlebih dahulu kemudian membaca `rm_forecast_buffers ... FOR SHARE`, sedangkan aktivasi buffer di `buffer.service.ts` hanya memodifikasi tabel `rm_forecast_buffers`. Tidak ada siklus penguncian (deadlock). Diuji deterministik via Pattern B held-lock race (`AB7`) di mana aktivasi buffer menunggu atau dibaca konsisten sesuai urutan transaksi.
- **N+1 (D09, T09, FD06, FQ07)**:
  - *Skenario*: Pemanggilan pembacaan list forecast RM dengan buffer aktif. Fungsi `loadRmForecastBufferContext` hanya mengeksekusi 1 query `findFirst` ke tabel `rm_forecast_buffers` di awal request (atau 0 query jika FG Forecast aktif), lalu menginjeksi context ke mapper dan `sourceMonthly` dalam memori. Terbukti via proxy spy query count pada pengujian `N2`.

### Coverage (owasp.md)
- Idempotency: n/a: perubahan slice ini adalah migrasi DDL/DML izin, deklarasi Prisma model, dan fungsi schema Zod; tidak ada posting transaksi finansial/stok baru.
- Race conditions: not found: invariant satu buffer aktif diproteksi oleh partial unique index PostgreSQL `rm_forecast_buffers_one_active`, dan lock order finalize terbukti bebas siklus deadlock melalui uji held-lock race (`AB7`).
- N+1: not found: pembacaan active buffer di-cache dalam request context sekali per pemanggilan HTTP, tanpa query loop per raw material.
- A01 Access control / API1 / API5 / API7: not found: izin `forecast:rm:buffer` terdaftar di RBAC catalog dan terikat pada dependensi modul forecast; konfigurasi buffer bersifat global tanpa isolasi IDOR per-tenant (S09).
- A02 Misconfiguration / API8: not found: skema migrasi terisolasi rapi, tidak ada konfigurasi database yang tidak aman atau index drop tidak disengaja (L014 diperiksa).
- A03 Supply chain: n/a: tidak ada penambahan dependensi baru pada monorepo.
- A04 Cryptography: n/a: slice ini tidak menangani operasi kriptografi.
- A05 Injection: not found: seluruh migrasi dan DDL menggunakan SQL terverifikasi, dan fungsi Zod menerapkan sanitasi string (`trim()`).
- A06 Insecure design / API6: not found: skema request DTO menerapkan `.strict()` dan boundary numeric ketat (0.01 hingga 999.99 dengan 2 desimal) yang didukung oleh CHECK constraint Postgres.
- A07 Authentication / API2: n/a: autentikasi ditangani middleware platform yang sudah ada.
- A08 Data integrity: not found: snapshot buffer pada `rm_forecasts` dikunci saat periode di-finalize dan dihapus saat unfinalize; invariant angka divalidasi ganda di Zod dan CHECK constraint database.
- A09 Logging and alerting: not found: tidak ada data sensitif pada schema buffer atau permission registry.
- A10 Exceptional conditions: not found: parsing Zod melempar error validasi terstruktur dan constraint P2002 dipetakan presisi.
- API3 Object properties: not found: kolom internal `name_key` tidak diekspos di `ResponseRmForecastBufferSchema`; field aditif `ResponseForecastRmSchema` tidak menggunakan `.strict()` (L034).
- API4 Resource consumption: not found: nilai string nama buffer dibatasi `max(100)`, pagination query dibatasi `take` maksimal 100, persentase dibatasi `max(999.99)`.
- API9 Inventory: not found: kontrak shared diekspor melalui index canonical `@erp/shared/forecast/rm`.
- API10 Third-party APIs: n/a: tidak ada konsumsi API pihak ketiga.

Limitations:
- Sesuai no-shell rule yang ketat, inspeksi dilakukan sepenuhnya secara statis dengan membaca file sumber dan berkas diff tanpa menjalankan command git, shell runner, ataupun suite test dinamis.
- Verifikasi eksekusi dinamis mengacu pada bukti author ledger commit `e98a6003` (API suite 4462 pass, web logic 2121 pass, web ui 1344 pass, gates, build, check:security, dan strict parity semuanya exit code 0).


## Dispositions

No findings.
