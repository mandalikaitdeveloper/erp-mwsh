# Integration outlet stock — backend security evidence

Scope: apps/api — `src/modules/integration/outlet-stock/outlet-stock.{schema,service,controller,route}.ts`, `src/modules/integration/integration.routes.ts`, `src/lib/integration-openapi.ts`, `src/test/integration/outlet-stock.routes.test.ts`, `src/test/integration/openapi.test.ts`; packages/shared — `src/integration/scope.ts`, `src/integration/catalog/catalog.schema.ts`, `src/integration/outlet-stock/outlet-stock.schema.ts` dan test-nya.

Skill: backend-security-review (checklist §1–§6), rbac-permissions (Checklist C), branch `feature/outlet-stock-integration`, diff `git diff 787097ed..bfa92825 -- packages/shared/src/integration apps/api/src`.

Reviewer: BE executor `claude:opus` (Orca task `task_580e01863bbc`, dispatch `ctx_f9db566cf918`). Disposisi temuan: menunggu coordinator.

## Review

| Area | Check | Bukti | Result |
|---|---|---|---|
| §1 Authorization | Route `GET /outlets/:code/stock` memakai `requireScope("integration:outlet-stock:read")` secara eksplisit. Integration API memakai scope client, bukan `requirePerm` user. | `outlet-stock.route.ts:11-17`; `middleware/integration-scope.ts` memeriksa `scopes.includes(scope)` → 403 `INTEGRATION_FORBIDDEN_SCOPE` | Pass |
| §1 Urutan guard | Scope diperiksa sebelum `validate("param")`, `validate("query")`, lookup outlet, dan lookup FG. Client tanpa scope mendapat 403 sebelum 404/422. | Urutan middleware di `outlet-stock.route.ts`; test "catalog-only client is 403" | Pass |
| §1 Auth induk | `authenticateIntegration` dan rate limit per client dipasang dengan `.use()` di router induk sebelum `.route("/outlets", …)`. | `integration.routes.ts:22-28`; test "missing key is 401" membuktikan chain induk jalan untuk `/outlets` | Pass |
| §1 Scope terpisah | Client katalog-saja ditolak di stok (403). Client stok-saja ditolak di katalog (403). | Test `access` (2 test) | Pass |
| Checklist C (rbac) | Test 401 tanpa key. Test 403 memakai client tanpa scope stok (setara dengan fixture tanpa permission; Integration API tidak punya bypass `is_system`). | `outlet-stock.routes.test.ts` describe `access` | Pass |
| §2 Raw SQL | Semua `$queryRaw` memakai tagged template `Prisma.sql`. Daftar id memakai `Prisma.join`. Tidak ada `$queryRawUnsafe` dan tidak ada identifier dinamis. Nilai `cursor.slug` masuk sebagai parameter. | `outlet-stock.service.ts:29-61`, `:78-87` | Pass |
| §2 `IN ()` kosong | `fgIds` tidak dapat kosong: schema mewajibkan 1–100 code, dan code yang tidak ditemukan → 422 sebelum query. | `integrationCodeList` (`min(1)`); `resolveFgIds` | Pass |
| §3 Input validation | Param dan query divalidasi Zod `.strict()` sebelum handler. Controller membaca nilai hanya lewat `getValidated`. `take` 1–500, `fg_codes` ≤ 100 item / ≤ 1900 karakter, `cursor` ≤ 512 karakter dan hanya mode `full`. | `outlet-stock.schema.ts` (shared); `outlet-stock.controller.ts` | Pass |
| §4 Data exposure | Respons hanya berisi field kontrak. `outlet.id` dipakai untuk query, tetapi tidak dikirim. Raw SQL hanya memilih `fg_slug`, `fg_code`, `fg_name`, `qty`, `updated_at`. | `outlet-stock.service.ts:97-103`; test memeriksa tidak ada `period_month`, `location_id`, `"id"`, `fg_id`, dan respons lolos parse schema `.strict()` | Pass |
| §4 Pesan error | 404 memakai teks tetap "Outlet tidak ditemukan". 422 hanya mengulang code FG yang client kirim. FG terhapus dan FG yang tidak ada mendapat pesan yang sama, jadi FG terhapus tidak terlihat. Error tak tertangani → 500 generik tanpa stack di production. | `resolveFgIds`; `middleware/error.handler.ts:49-63` | Pass |
| §4 Logger | Request logger mencatat path dan query (`code`, `fg_codes`, `cursor`). Logger tidak mencatat header `Authorization`. Nilai ini bukan rahasia. | `middleware/request.logger.ts:15-30` | Pass |
| §5 File upload | Tidak ada upload atau import. | — | N/A |
| §6 Queue / worker | Tidak ada job BullMQ. Redis hanya dipakai oleh middleware auth/rate limit yang sudah ada. | — | N/A |
| Rate limit | Endpoint memakai limiter per client yang sama dengan katalog (chain induk). Lihat temuan S3 untuk batas verifikasi. | `integration.routes.ts:12-24` | Pass (struktural) |
| Read transaction | Transaction `RepeatableRead` hanya membaca. Error 404/422 di dalamnya hanya mengakhiri transaction baca. | `outlet-stock.service.ts:70-89` | Pass |

Findings:
- S1 — Low (availability). Setiap request membuka interactive transaction (`prisma.$transaction(async (tx) => …)`) dengan 4 round-trip. Request memegang satu koneksi pool selama transaction. Bila pool penuh, Prisma menunggu `maxWait` default (2 detik) lalu melempar P2028. Client mendapat 500 generik tanpa data internal. Rate limit per client (default 600/menit) membatasi beban per client, tetapi tidak membatasi jumlah client. Usulan fix: tidak ada perubahan kode sekarang; terima sebagai risiko rendah dan pantau metrik pool. Bila kontensi terlihat, ukur dulu, lalu pertimbangkan opsi `{ maxWait, timeout }` eksplisit atau mapping P2028 → 503 dengan `Retry-After`.
- S2 — Info (sesuai desain). Client dengan scope stok dapat menguji code outlet (404 vs 200) dan code FG (422 vs 200). Spec §4 menulis bahwa batas akses per outlet adalah non-goal, dan katalog sudah memberi daftar ini ke client katalog. Usulan fix: tidak ada; allowlist per client butuh spec tersendiri.
- S3 — Info (batas verifikasi). Limiter tidak jalan saat `NODE_ENV=test` (`middleware/rate.limit.ts:111`). Cek langsung dengan batas 2/menit di slot test memberi `[404, 404, 404]`, bukan 429. Jadi, penerapan rate limit pada endpoint stok terbukti secara struktural saja (chain `.use()` induk yang sama, dan test 401 membuktikan chain itu jalan). Usulan fix: tidak ada perubahan kode. Coordinator dapat menambah bukti runtime dengan `bun run integration:smoke` pada server non-test (Task 12), bila perlu.

Remediation: Tidak ada fix kode di launch ini (instruksi checkpoint). S1 diusulkan diterima sebagai risiko rendah. S2 dan S3 tidak butuh fix. Disposisi akhir menunggu coordinator lewat `receiving-code-review`.

Re-review: Gate track BE pada `bfa92825` lulus sebelum review: `cd packages/shared && bun run gate` exit 0 (conventions 0 error, 723 test lulus); `cd apps/api && bun run gate` exit 0 (conventions 0 error, arch 21 test lulus, typecheck exit 0); `cd apps/api && DATABASE_URL=<flamboyan_test> NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/` exit 0 (50 test lulus, 4 file). Re-review sesudah disposisi coordinator: belum dijalankan (Task 8 Step 3).

Status: PASS

## Disposisi coordinator

- S1 (Low): diterima sebagai risiko. Tidak ada perubahan kode.
- S2 (Info): sesuai desain. Tidak ada perubahan.
- S3 (Info): diterima sebagai batas verifikasi. Tidak ada perubahan.
- Catatan EXPLAIN (tidak ada index `fg_stocks` yang diawali `location_id`): item terbuka untuk user. Tidak ada perubahan index.

Coordinator juga menerima fix tipe `StockBody` di test (hanya test). Tidak ada temuan security yang harus diperbaiki.

## Code review (Task 8 Step 3)

Skill: backend-code-review (Mandatory SOP Gate, references `architecture-rule.md`, `repositories-rule.md`, `sqlalchemy-rule.md`), backend-type-safety. Reviewer: BE executor `claude:opus` (Orca task `task_a7c9608028c6`, dispatch `ctx_3fa47dfcc3ce`).

Scope: `git diff 787097ed..af5fa431 -- packages/shared/src/integration apps/api/src docs/integration` (16 file).

Gate track BE sebelum review, pada `af5fa431`:

| Command | Exit | Hasil |
|---|---|---|
| `cd packages/shared && bun run gate` | 0 | conventions 0 error, typecheck 0, 723 test lulus |
| `cd apps/api && bun run gate` | 0 | conventions 0 error, arch 21 test lulus, typecheck 0 |
| `cd apps/api && DATABASE_URL=<flamboyan_test> NODE_ENV=test bun test --serial --timeout 60000 src/test/integration/` | 0 | 50 test lulus, 0 gagal, 4 file |

SOP gate:

| Rule | Bukti | Result |
|---|---|---|
| Schema single-source (R005/CS1) | `outlet-stock.schema.ts` BE hanya `export *` dari `@erp/shared`. Shared mengekspor pasangan `Param`/`Query`/`Response` dengan DTO. | Pass |
| R009 | Tidak ada `z.coerce.*`. `take` memakai `zQueryNumber`; tanggal memakai `zDate`. | Pass |
| R001 | Tidak ada `any`, `as any`, `Record<string, any>`, atau bare `Function`. Baris raw SQL bertipe eksplisit (`ItemRow`, `LastUpdatedRow`). `tx` bertipe `Prisma.TransactionClient`. | Pass |
| R002 / R003 / R007 | Endpoint hanya GET. Transaction hanya membaca. | N/A |
| R004 | Controller memakai `sendSuccess(c, …, 200)`. | Pass |
| R006 | `outlet-stock.route.ts` memakai `export default`. | Pass |
| Validate middleware | `validate("param")` dan `validate("query")` sebelum handler. Controller membaca nilai hanya lewat `getValidated`. | Pass |
| D1 / L1–L3 / S1 / B1 | Hanya service mengimpor `config/prisma`. Modul tidak mengimpor service stok aplikasi. `integration-openapi.ts` hanya mengimpor `@erp/shared`. Arch 21 test lulus. | Pass |
| Gate sebelumnya | backend-security-review dan rbac Checklist C ada di section di atas. Test route integrasi mencakup 401, 403, 404, 422, dan aturan data spec §6.3. | Pass |
| Raw SQL | Tagged template, `Prisma.join` untuk daftar id, tanpa `$queryRawUnsafe`. `DISTINCT ON (fg_id) ORDER BY fg_id, period_month DESC` deterministik karena unique `(fg_id, location_id, period_month)`. | Pass |

Findings:

- Critical: tidak ada.
- CR1 — Suggestion (performance, sama dengan catatan EXPLAIN). Tanpa `fg_codes`, query `items` dan query `last_updated_at` membaca semua baris `fg_stocks` outlet untuk semua bulan `<= P`. Biaya naik dengan jumlah bulan. Usulan: tidak ada perubahan sekarang (spec §7.3). User memutuskan index lewat item terbuka EXPLAIN.
- CR2 — Nit (test). Test "an adjust between two pages" dan test koreksi bulan lama mengembalikan data fixture di akhir test, tanpa `try/finally`. Bila assertion gagal, test berikutnya dapat ikut gagal. Kasus lulus tidak terpengaruh. Usulan: tidak ada perubahan; ini bukan defect perilaku.
- CR3 — Nit (testing SOP). Tidak ada unit test service terpisah. Route test memakai DB nyata dan mencakup semua cabang service. Modul katalog tetangga memakai pola yang sama, dan plan hanya meminta route test. Usulan: tidak ada perubahan.

Fix: tidak ada. Review tidak menemukan defect nyata. Jadi, tidak ada siklus RED → GREEN di launch ini.

Re-review: tidak perlu, karena kode tidak berubah sesudah gate di atas.
