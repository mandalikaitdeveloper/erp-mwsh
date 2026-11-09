# Prodev FG from reference — CODE review whole branch r1

Date: 2026-11-09
Stage: CODE, whole branch (Full)
Reviewed commit: f173efde (branch `feature/prodev-fg-from-reference`, base `7c809e71`; 78 files in 4 slices, review records excluded)
Reviewer: AGY 1.5.2, `gemini-3.8-flash-high`, `--mode plan --sandbox` (user choice)

## Slice S1 reply (verbatim)

```text
Verdict: APPROVED
Summary: Kode produksi API dan kontrak pada slice S1 memenuhi seluruh aturan arsitektur backend, RBAC, dan integritas data. Protokol penguncian, pemetaan P2002, batch slug, soft delete, dan sanitasi formula SEC-01 terimplementasi secara tepat. Tidak ada masalah integrasi antara kontrak shared dan frontend, serta tidak ditemukan temuan berbobot high atau medium.
Findings:
- id: F1
  severity: low
  rule: -
  path: apps/api/src/modules/application/prodev/options/options.controller.ts:24
  evidence: "export const referenceGroupsHandler =async (c: ProdevContext) =>"
  fix: Tambahkan spasi antara tanda sama dengan dan kata kunci async: `export const referenceGroupsHandler = async (c: ProdevContext) =>`
- id: F2
  severity: low
  rule: -
  path: apps/api/src/modules/application/prodev/projection/projection.controller.ts:30
  evidence: "export const listHandler =async (c: ProdevContext) =>"
  fix: Tambahkan spasi antara tanda sama dengan dan kata kunci async: `export const listHandler = async (c: ProdevContext) =>`
Coverage:
- File produksi slice S1:
  - apps/api/src/lib/fg-slug.ts
  - apps/api/src/modules/application/inventory/fg/builder/builder.service.ts
  - apps/api/src/modules/application/inventory/fg/fg.service.ts
  - apps/api/src/modules/application/inventory/fg/import/bulk/bulk.upsert.ts
  - apps/api/src/modules/application/inventory/fg/sheet/sheet.queue.ts
  - apps/api/src/modules/application/inventory/fg/sheet/sheet.schema.ts
  - apps/api/src/modules/application/inventory/fg/sheet/sheet.service.ts
  - apps/api/src/modules/application/inventory/fg/sheet/sheet.utils.ts
  - apps/api/src/modules/application/prodev/internal/prodev.code.utils.ts
  - apps/api/src/modules/application/prodev/internal/prodev.fg.shared.ts
  - apps/api/src/modules/application/prodev/internal/prodev.lock.shared.ts
  - apps/api/src/modules/application/prodev/options/options.controller.ts
  - apps/api/src/modules/application/prodev/options/options.route.ts
  - apps/api/src/modules/application/prodev/options/options.schema.ts
  - apps/api/src/modules/application/prodev/options/options.service.ts
  - apps/api/src/modules/application/prodev/projection/projection.controller.ts
  - apps/api/src/modules/application/prodev/projection/projection.service.ts
  - apps/api/src/queues/fg-sheet.queue.ts
  - packages/shared/src/prodev/options.schema.ts
  - packages/shared/src/prodev/prodev.fields.ts
  - packages/shared/src/prodev/projection.schema.ts
  - apps/api/src/modules/application/inventory/fg/fg.utils.ts (terverifikasi telah dihapus dan seluruh import dialihkan ke src/lib/fg-slug.ts)
- Aturan backend & fokus evaluasi:
  - S01: Seluruh route options dan projection terlindungi `requirePerm` (`prodev:manage`, `prodev:read`, `prodev:finish`).
  - S02: Seluruh handler mutasi (create, update, delete) memanggil `logActivity` dengan audit ringkas kode FG terkait.
  - E03: Penanganan duplikasi P2002 code dipetakan ke 400 `ValidationError` beserta detail path baris form; slug collision diulang hingga 3 kali; name_key dipetakan ke 409.
  - N1, D12, D14, BR19: Urutan penguncian global terpenuhi konsisten (Projection -> ForecastGroup -> FinishGood -> RawMaterial) dengan urutan id menaik.
  - N3, D09: Pengambilan slug unik massal dalam satu query tanpa N+1.
  - N4: Batch insert FG dan forecast param via `createManyAndReturn` dan `createMany`.
  - N5, BR27, J02: Enqueue sinkronisasi Google Sheets setelah transaksi commit dengan penanganan error tanpa menggagalkan mutasi data.
  - N6, BR26: Soft delete hanya berlaku bagi FG buatan Prodev; FG grup adopsi tetap dipertahankan.
  - SEC-01, S18: Escape karakter pemicu formula Google Sheets (`=`, `+`, `-`, `@`, tab, CR) pada `fgToDataRow`.
  - A02, A08: Batasan arsitektur modular monolith terjaga (`src/lib` tidak mengimpor modul, modul Prodev tidak mengimpor modul Inventory).
  - H01, H02, H03, H05: Single source of truth pada `@erp/shared`, tanpa `z.coerce`, validasi Zod ketat (`.strict()`), dan respons envelope `sendSuccess`.
  - Kesesuaian aturan bisnis & kriteria penerimaan: BR1, BR2, BR15, BR17, BR19, BR23–BR27, AC1, AC2, AC22–AC32, AB1, AB15–AB19.
  - Integrasi track FE-BE: Keselarasan skema wire DTO dengan konverter form `projection-form.schema.ts`.
Limitations:
- Reviewer beroperasi dalam mode read-only statis tanpa eksekusi perintah shell/git maupun eksekusi runtime suite test; status kelulusan pengujian mengacu pada catatan ledger baseline O7.
- Lingkup peninjauan dibatasi pada kode produksi slice S1 (API dan kontrak); kode UI web (slice S2) dan file pengujian (slice S3) berada di luar irisan ini.
```

## Slice S2 reply (verbatim)

```text
Verdict: APPROVED
Summary: **[Certain]** Slice S2 memenuhi seluruh aturan pengujian backend dan integrasi kontrak lintas track tanpa temuan high atau medium. Pengujian membuktikan perilaku nyata pada database Postgres dan Redis, mencakup matriks 401/403 untuk seluruh 21 endpoint, skenario race condition (AB16, AB18, N3), serta seluruh kriteria AC1, AC2, AC22–AC32 dan AB15–AB19. Integrasi antara skema shared, API controller, dan form frontend selaras tanpa drift atau field yang diabaikan.

Findings:
none

Coverage:
- Files:
  - [`apps/api/src/test/inventory/fg/fg.service.sheet-hook.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/fg/fg.service.sheet-hook.test.ts)
  - [`apps/api/src/test/inventory/fg/prodev-guard.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/fg/prodev-guard.test.ts)
  - [`apps/api/src/test/inventory/fg/sheet/sheet.service.resync.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/fg/sheet/sheet.service.resync.test.ts)
  - [`apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/inventory/fg/sheet/sheet.utils.test.ts)
  - [`apps/api/src/test/lib/fg-slug.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/lib/fg-slug.test.ts)
  - [`apps/api/src/test/prodev/forecast/forecast.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/forecast/forecast.service.test.ts)
  - [`apps/api/src/test/prodev/options/options.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/options/options.service.test.ts)
  - [`apps/api/src/test/prodev/prodev.routes.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/prodev.routes.test.ts)
  - [`apps/api/src/test/prodev/prodev.seed.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/prodev.seed.ts)
  - [`apps/api/src/test/prodev/projection/finish.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/projection/finish.service.test.ts)
  - [`apps/api/src/test/prodev/projection/projection.service.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/test/prodev/projection/projection.service.test.ts)
  - [`packages/shared/src/prodev/options.schema.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/packages/shared/src/prodev/options.schema.test.ts)
  - [`packages/shared/src/prodev/projection.schema.test.ts`](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/packages/shared/src/prodev/projection.schema.test.ts)
  - Deleted file: `apps/api/src/modules/application/inventory/fg/fg.utils.ts` (diverifikasi terhapus pada diff S1 dan fungsinya pindah ke `apps/api/src/lib/fg-slug.ts`)
- Rules & Scenarios:
  - T01–T08: Pengujian perilaku nyata tanpa mock pada unit under test, penggunaan Postgres & Redis nyata, determinisme pengujian.
  - S01, S05, T02: Pengujian izin akses 401 (unauthenticated) dan 403 (unauthorized token non-system & cross-permission) pada seluruh 21 rute.
  - Race conditions: AB16 (parallel create dengan kode FG sama), AB18 (parallel adoption vs status change dan held-lock serialization via `SELECT ... FOR UPDATE`), N3 (slug retry collision hingga 3 kali), AB9, AB2, AB10.
  - Bisnis & Acceptance Criteria: BR1, BR2, BR15, BR17, BR19, BR23–BR27, AC1, AC2, AC22–AC32, AB1, AB15–AB19.
  - Cross-track integration: Sinkronisasi skema shared (`RequestProdevProjectionSchema`, `RequestUpdateProdevProjectionSchema`, response DTOs) dengan konverter frontend (`toProjectionRequest`, `toProjectionUpdateRequest`) dan implementasi backend API.

Limitations:
Pengujian runtime tidak dieksekusi ulang langsung karena aturan ketat read-only; validasi mengandalkan verifikasi kode statis dan baseline ledger O7 pada plan yang menyatakan seluruh rangkaian test serial lulus (green).
```

## Slice S3 reply (verbatim)

```text
Verdict: APPROVED
Summary: Implementasi web app (Slice S3) pada commit `f173efde` branch `feature/prodev-fg-from-reference` telah memenuhi seluruh rencana kerja (Tasks T7–T10, Notes N8–N10), dokumentasi modul (`docs/modules/prodev/README.md` BR1, BR2, BR15, BR17, BR19, BR23–BR27, AC1, AC2, AC22–AC32, AB1, AB15–AB19, `ui.md`, `api.md`), dan katalog aturan frontend (`FA`, `FT`, `FD`, `FF`, `FU`, `FS`, `FQ`, `DS-xxx`). Kontrak `@erp/shared` dipatuhi secara langsung tanpa duplikasi skema lokal, serialisasi payload create/update selaras sempurna dengan controller dan service backend, batas 20 FG (`MAX_PRODEV_MEMBERS`) terisolasi ketat di schema dan UI, penanganan error server terpetakan presisi via `mapServerPath`, dan pengujian logic/UI memverifikasi seluruh skenario batas tanpa regresi.
Findings: none
Coverage:
- Files (26):
  - [summary-tab.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/detail/summary-tab.tsx)
  - [add-fg-row.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/add-fg-row.tsx)
  - [form-dialog.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/form-dialog.tsx)
  - [reference-label.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/reference-label.ts)
  - [row-fields.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/row-fields.tsx)
  - [step-bom.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/step-bom.tsx)
  - [step-group.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/step-group.tsx)
  - [step-members.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/step-members.tsx)
  - [step-period.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/components/projection-modal/step-period.tsx)
  - [option.queries.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/option.queries.ts)
  - [option.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/option.service.ts)
  - [prodev.labels.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/prodev.labels.ts)
  - [projection-form.schema.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/projection-form.schema.ts)
  - [use.bom-copy.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/use.bom-copy.ts)
  - [use.option.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/use.option.ts)
  - [projection-form.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/projection-form.test.ts)
  - [projection.queries.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/projection.queries.test.ts)
  - [projection.service.test.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/projection.service.test.ts)
  - [use.bom-copy.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/use.bom-copy.test.tsx)
  - [use.option.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/use.option.test.tsx)
  - [use.projection.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/logic/use.projection.test.tsx)
  - [detail.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/ui/detail.test.tsx)
  - [list.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/ui/list.test.tsx)
  - [projection-modal.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/ui/projection-modal.test.tsx)
  - [recommendation.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/ui/recommendation.test.tsx)
  - [step-bom.test.tsx](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/test/prodev/ui/step-bom.test.tsx)
- Rules & Integrations:
  - FA (FA01–FA09, F003, FS1, FL1–FL3, FN1): batas impor per layer, ketiadaan impor silang fitur, arsitektur modul.
  - FT (FT01–FT09, F001, F004, F006): larangan `any`/`as any`/`@ts-ignore`, pemisahan murni state hooks, tiada `useEffect` untuk fetching/sync.
  - FD (FD01–FD10, F005): pemanfaatan `@erp/shared` tanpa mirror lokal, isolasi TanStack Query factory, skema form `.extend()` valid.
  - FF (FF01–FF08, F004, F007): validasi form Zod, pemetaan 400 error backend via `mapServerPath`, konversi payload DTO (`toProjectionRequest`, `toProjectionUpdateRequest`).
  - FU (FU01–FU08, DS-N01–DS-N05, DS-C01–DS-C07, DS-A01–DS-A05): komponen UI berbasis Radix/shadcn, tidak ada kontrol native terlarang, token warna semantik Tailwind 4.
  - FS (FS01–FS11): keselarasan RBAC, validasi `default_abbreviation` tanpa celah client trust (resolusi FS09 pada commit `4fd1fb34`), mitigasi N+1 via query caching `staleTime: 30_000`.
  - FQ (FQ01–FQ07): penegasan panggilan eksak `apiFetch` (URL, method, params, body) pada suite service test, testing UI fungsional tanpa mock komponen internal.
  - Paritas Integrasi Antar-Track: penanganan grup `NEW` vs `ADOPT`, pengiriman `fg_slug` untuk member eksisting dan `code` untuk member baru saat update, serta pemenuhan batas 20 FG (`BR25`, `AC31`).
Limitations: Peninjauan dilakukan murni melalui inspeksi kode statis, pembacaan berkas diff `/tmp/prodev-fg-from-reference/wb-s3.diff`, verifikasi kontrak `@erp/shared`, dan telaah dokumen modul/rencana/keamanan tanpa eksekusi langsung perintah shell, test runner (`vitest`), linter/archunit script (`check:conventions`, `check:arch`), atau compiler TypeScript (`tsc`) sesuai batasan strict read-only tool sandbox. Baseline pengujian hijau telah diverifikasi dari ledger rencana kerja pada commit baseline `2d366c88`.
```

## Slice S4 reply (verbatim)

```text
Verdict: APPROVED
Summary: Seluruh artefak pada Slice S4 (`feature/prodev-fg-from-reference`, commit `f173efde`) telah diverifikasi dan memenuhi standar proyek tanpa ada temuan berderajat *high* maupun *medium*. Migrasi SQL aman (hanya dua `ADD COLUMN ... DEFAULT false NOT NULL`, tanpa `DROP`), dokumentasi modul (`README.md`, `api.md`, `data.md`, `flow.md`, `ui.md`), PRD, dan dokumen FE UIT selaras dengan implementasi kode dan kontrak `@erp/shared`, ledger rencana kerja lengkap dari perancangan hingga *baseline verify*, serta tiga *lessons* baru (L092–L094) mematuhi aturan penulisan *lessons-learned* (satu kalimat perintah, maksimal 20 kata, memiliki *guard*). Integrasi antar-jalur (*track*) konsisten dan tidak ditemukan *payload mismatch* antara frontend dan backend.

Findings:
- id: F1
  severity: low
  rule: -
  path: [apps/api/docs/postman/erp-flamboyan.postman_collection.json:12612](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/docs/postman/erp-flamboyan.postman_collection.json#L12612-L12695)
  evidence: Pada [erp-flamboyan.postman_collection.json](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/docs/postman/erp-flamboyan.postman_collection.json#L12612-L12695), deskripsi untuk tiga endpoint opsi (`FG Options - Step 2 Rows (new group)` di baris 12612, `FG Options - Step 2 Rows (adoption)` di baris 12653, dan `Adoptable Groups` di baris 12694) menggunakan string *copy-paste* usang yang sama: `"prodev:manage. NEW_LAUNCHING FG without a Projection. Add group_name and reference_group_id together for the step-2 rows (BR1)."`. Parameter `group_name` sudah tidak digunakan pada `/fg-options` (digantikan oleh `abbreviation` dan `reference_group_id`), serta endpoint `/adoptable-groups` berfungsi mengambil daftar grup yang dapat diadopsi (BR25), bukan baris step-2 atau opsi FG bebas.
  fix: Perbarui teks `description` pada ketiga item koleksi Postman tersebut agar mencerminkan parameter dan tujuan masing-masing endpoint: jelaskan `abbreviation` + `reference_group_id` (dan opsional `adopt_group_id`) untuk `/fg-options`, serta daftar grup New Launching yang memenuhi syarat adopsi (BR25) untuk `/adoptable-groups`.

Coverage:
- Files:
  - [.agents/skills/orchestrator/SKILL.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/.agents/skills/orchestrator/SKILL.md#L206-L210) (aturan L094 penyalinan ringkasan laporan ke ledger)
  - [.agents/skills/orchestrator/references/roster.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/.agents/skills/orchestrator/references/roster.md#L71-L75) (rekomendasi model fe executor L093)
  - [.agents/skills/orchestrator/references/transports.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/.agents/skills/orchestrator/references/transports.md#L157-L160) (catatan kegagalan/kelulusan probe Codex worktree L092 dan isolasi reviewer)
  - [apps/api/docs/postman/erp-flamboyan.postman_collection.json](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/docs/postman/erp-flamboyan.postman_collection.json#L12570-L13050) (hunk diff Postman: variabel `adopt_group_id`, endpoint `fg-options`, `adoptable-groups`, request body `POST /projections` NEW/ADOPT, dan `PUT /projections/:id`)
  - [apps/api/prisma/migrations/20261106210000_prodev_fg_from_reference/migration.sql](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/migrations/20261106210000_prodev_fg_from_reference/migration.sql#L1-L6) (dua `ADD COLUMN ... NOT NULL DEFAULT false`, tanpa `DROP`)
  - [apps/api/prisma/schema.prisma](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/prisma/schema.prisma#L941-L974) (`ProdevProjection.group_adopted`, `ProdevProjectionMember.fg_created`)
  - [docs/lessons/L092-codex-worker-git-sandbox.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/lessons/L092-codex-worker-git-sandbox.md#L1-L32) (16 kata, kalimat perintah, guard pada transports.md)
  - [docs/lessons/L093-luna-fe-worker-stopped.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/lessons/L093-luna-fe-worker-stopped.md#L1-L29) (16 kata, kalimat perintah, guard pada roster.md)
  - [docs/lessons/L094-tmp-scratch-lost-on-restart.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/lessons/L094-tmp-scratch-lost-on-restart.md#L1-L29) (18 kata, kalimat perintah, guard pada orchestrator/SKILL.md)
  - [docs/lessons/README.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/lessons/README.md#L122-L124) (indeks entri L092, L093, L094)
  - [docs/modules/prodev/README.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/README.md#L408-L602) (status implemented, temuan perubahan 2026-11-06, BR1, BR2, BR15, BR17, BR19, BR23–BR27, AC1, AC2, AC22–AC32, AB1, AB15–AB19, tabel SOP decisions)
  - [docs/modules/prodev/api.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/api.md#L612-L653) (detail endpoint, error 400 validation error / 409 conflict, breaking changes table H06)
  - [docs/modules/prodev/data.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/data.md#L27-L32) (ERD `group_adopted`, `fg_created`, strategi *soft delete* untuk FG yang dibuat Prodev)
  - [docs/modules/prodev/flow.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/flow.md#L711-L741) (diagram state transisi, sequence diagram adopsi/pembuatan FG/sheet sync, tabel boundary)
  - [docs/modules/prodev/ui.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/modules/prodev/ui.md#L751-L806) (wireframe step 1 group mode, step 2 row kind & batas 20 FG, pemetaan error server, status badge)
  - [docs/plans/2026-11-06-prodev-fg-from-reference.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/plans/2026-11-06-prodev-fg-from-reference.md#L812-L985) (Tasks T1–T11, Notes N1–N10, Ownership, Execution Context, kelengkapan 35 baris ledger)
  - [docs/prd/README.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/prd/README.md#L50-L52) (baris PRD modul prodev 2026-11-06 implemented)
  - [docs/testing/prodev-fe-uit.md](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/docs/testing/prodev-fe-uit.md#L1005-L1055) (status 36 Not run / 4 Superseded, commit sumber `fa1492d2`, skenario baru U-33 s.d. U-40, bukti *network*)
  - Integrasi kontrak dan kode silang modul:
    - [packages/shared/src/prodev/projection.schema.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/packages/shared/src/prodev/projection.schema.ts#L25-L135)
    - [packages/shared/src/prodev/options.schema.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/packages/shared/src/prodev/options.schema.ts#L8-L75)
    - [apps/api/src/modules/application/prodev/projection/projection.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/prodev/projection/projection.service.ts#L500-L761)
    - [apps/api/src/modules/application/prodev/options/options.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/modules/application/prodev/options/options.service.ts#L64-L245)
    - [apps/web/src/features/prodev/projection-form.schema.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/projection-form.schema.ts#L75-L380)
    - [apps/web/src/features/prodev/projection.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/projection.service.ts#L34-L50)
    - [apps/web/src/features/prodev/option.service.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/web/src/features/prodev/option.service.ts#L18-L30)
    - [apps/api/src/lib/fg-slug.ts](file:///Users/mandalika/Documents/Mandalika/ERP-FLAMBOYAN/apps/api/src/lib/fg-slug.ts#L1-L54) (relokasi `generateUniqueFGSlug` dari `fg.utils.ts` yang dihapus)
- Rules:
  - D01, D11 (Prisma migration tanpa drop, soft delete FG created)
  - H01, H06 (integritas kontrak wire shared, skema request/response)
  - S01, S02, S10, S18, S22 (RBAC `prodev:manage`, logging aktivitas kode FG, server-computed attributes, sanitasi formula sheet sink)
  - BR1, BR2, BR15, BR17, BR19, BR23–BR27
  - AC1, AC2, AC22–AC32
  - AB1, AB15–AB19
  - Standar penulisan *lessons-learned* (`lessons-learned/SKILL.md`) & ASD-STE100

Limitations:
- Pengujian otomatis tidak dijalankan ulang secara langsung pada sesi *read-only* ini, mengandalkan bukti eksekusi *baseline* O7 pada ledger commit `2d366c88` (seluruh uji API, migrasi, arsitektur, tipe data, dan suite Vitest web berstatus hijau).
- File koleksi Postman hanya diperiksa melalui *diff hunks* dan potongan baris relevan tanpa membaca seluruh 588 KB file sesuai batasan tugas.
```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| S1 F1, F2 (low) | accepted, fixed by the owner | `=async` without a space is new in this branch (`git show 7c809e71` has none). Fix dispatch to claude:sonnet (be owner, L087). |
| S4 F1 (low) | accepted, fixed | Stale copied descriptions on three Postman requests; the orchestrator owns T11. Fixed in `41d7942b`. |

All slices APPROVED. A scope-limited verification of the fix diff follows (r2, scope fix-only).
