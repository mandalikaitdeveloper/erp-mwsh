# Forecast Spec Synchronization Plan

**Goal:** Menjadikan `docs/superpowers/specs/2026-07-24-fg-forecasting-design.md` sumber kebenaran tunggal untuk perubahan ETS/THETA dan FE Reference-Alignment sebelum Task 2b dijalankan.

**Scope:** Dokumentasi design spec saja. Tidak mengubah implementation plan, shared contract, Prisma schema/migration, backend, frontend, atau test.

## Keputusan Terkunci

- Engine memiliki tujuh model statistik: `SIMPLE_MOVING_AVERAGE`, `WEIGHTED_MOVING_AVERAGE`, `EXPONENTIAL_SMOOTHING`, `HOLT_WINTERS`, `LINEAR_REGRESSION`, `ETS`, dan `THETA`.
- `AUTO` adalah dispatcher, bukan model statistik kedelapan.
- AUTO memilih `LINEAR_REGRESSION` untuk kurang dari 3 data non-zero, `WEIGHTED_MOVING_AVERAGE` untuk 3-5, `THETA` untuk 6-11, dan `ETS` untuk 12 atau lebih.
- Frontend mengimpor schema langsung dari `@erp/shared/forecast/forecast.schema`; local `features/forecast/forecast.schema.ts` tidak menjadi bagian arsitektur akhir.
- Addendum FE menggantikan desain lama untuk list-page UX: period grid, period/horizon controls, safety-ratio edit, per-FG run, model selection, dan reset confirmation dialog.
- `sales_history` adalah tiga periode issuance aktual tepat sebelum `start_month/start_year`, urut paling lama ke paling baru.
- `add_ss_ratio` berasal dari `FGSafetyStock.additional_ratio` pada anchor forecast period.

## Task 0: Sinkronkan Forecast Design Spec

**File:**
- Modify: `docs/superpowers/specs/2026-07-24-fg-forecasting-design.md`

1. Ubah Status/Goal agar menyebut addendum ETS/THETA dan tujuh model statistik plus AUTO dispatcher.
2. Perbarui diagram Data Flow agar daftar engine mencakup `ETS` dan `THETA`, serta menjelaskan `AUTO` sebagai dispatcher.
3. Perbarui Database Design `ForecastModel` dengan nilai `ETS` dan `THETA` sebelum `AUTO`.
4. Perbarui Shared Contracts agar canonical `FORECAST_MODEL` mencakup `ETS` dan `THETA`.
5. Perbarui Business Rules/Formula dengan AUTO thresholds baru:
   - `< 3`: `LINEAR_REGRESSION`
   - `3-5`: `WEIGHTED_MOVING_AVERAGE`
   - `6-11`: `THETA`
   - `>= 12`: `ETS`
6. Perbarui Testing agar mencakup tujuh algoritma, explicit ETS/THETA behavior, dan AUTO boundary tests pada 2/3/5/6/11/12 non-zero points.
7. Perbarui Frontend Boundary dengan menghapus local FE schema file dari struktur akhir dan menetapkan direct shared imports.
8. Pada Frontend section lama, tandai ketentuan berikut sebagai superseded oleh addendum, bukan requirement aktif:
   - single actionable forecast column;
   - safety-ratio editing deferred;
   - run dialog tanpa model selector/per-FG target;
   - reset berbasis `window.confirm()` atau kontrol lama.
9. Pada Addendum Shared Contract, tegaskan:
   - `add_ss_ratio` berasal dari anchor-period `FGSafetyStock.additional_ratio`;
   - `sales_history` berisi tiga periode tepat sebelum `start_month/start_year`, oldest-first;
   - `monthly_data` tetap forward-looking dan tidak dicampur dengan actual history.
10. Hapus Task 2b/4b dari daftar out-of-scope addendum karena keduanya kini merupakan requirement aktif pada spec/plan terbaru. Exogenous regressors promo/harga/hari-libur tetap out of scope.
11. Perbarui SOP Compliance Frontend F005/FL1-FL3 agar tidak menyebut local schema re-export.
12. Lakukan consistency scan pada spec untuk istilah lama berikut dan pastikan setiap kemunculan telah diperbarui atau eksplisit ditandai superseded:
   - `5 models`, `5 algorithms`, `5-model`;
   - `>=12 -> HOLT_WINTERS`;
   - `6-11 -> EXPONENTIAL_SMOOTHING`;
   - `features/forecast/forecast.schema.ts`;
   - `safety-ratio ... deferred`;
   - `Task 2b/4b ... out of scope`.
13. Jalankan pemeriksaan Markdown/diff:
   - `git diff --check -- docs/superpowers/specs/2026-07-24-fg-forecasting-design.md`
   - review `git diff -- docs/superpowers/specs/2026-07-24-fg-forecasting-design.md` untuk memastikan hanya perubahan spec yang masuk.

## Acceptance Criteria

- Spec tidak memiliki dua definisi aktif untuk jumlah model atau AUTO dispatcher.
- Prisma enum, shared enum narrative, engine rules, dan testing section menyebut model yang sama.
- Arsitektur FE akhir tidak menyebut local schema mirror/re-export.
- Requirement FE lama yang diganti addendum ditandai superseded atau ditulis ulang; tidak tersisa instruksi aktif yang berlawanan.
- Definisi `sales_history` tidak memakai istilah anchor yang ambigu.
- ETS/THETA aktif dalam scope, sementara exogenous regressors tetap eksplisit out of scope.
- Tidak ada source code, migration, implementation plan, atau test yang berubah pada task ini.

## Setelah Task 0

Task berikutnya adalah Task 2b: shared `FORECAST_MODEL`, schema tests, Prisma enum, additive migration, Prisma generate, verifikasi, lalu commit terpisah.
