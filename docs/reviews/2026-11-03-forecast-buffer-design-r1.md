# DESIGN review r1 — forecast-buffer

- Reviewed commit: `0531177a`
- Reviewer: agy 1.4.12, model `gemini-3.8-flash-high`, effort high, `--mode plan` (read-only)
- Author: claude-code:claude-opus-5-5
- Fix commit: `8e7ef59c`

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Desain modul Forecast RM Buffer pada commit `0531177a` sudah memetakan arsitektur dan invariant konkurensi database dengan baik, namun masih memiliki inkonsistensi teknis pada deklarasi partial index Prisma, kontrak state URL frontend, dan otorisasi navigasi dialog. Diperlukan perbaikan minor pada `data.md`, `ui.md`, dan `README.md` sebelum desain disetujui untuk fase perencanaan.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/modules/forecast/buffer/data.md:48
  evidence: `data.md:48` menyatakan: `"Partial unique index rm_forecast_buffers_one_active on (is_active) WHERE is_active (BR3). Prisma cannot declare it: the migration adds it by SQL (--create-only)."`. Di codebase aktual, Prisma 7 pada repositori ini mendukung deklarasi parsial langsung pada `schema.prisma`, seperti pada `apps/api/prisma/schema.prisma:1834` (`@@unique([group_id], where: raw("role = 'ANCHOR'"), map: "rm_anchor_group_items_one_anchor")`) dan `schema.prisma:2430` (`@@unique([issue_id], where: raw("kind = 'ISSUE'"), map: "qc_issue_corrections_one_issue_reversal")`. Aturan D13 mewajibkan `"partial unique (where: raw(...))"`. Mengabaikan deklarasi di `schema.prisma` berisiko menyebabkan perintah `prisma migrate dev` berikutnya mendeteksi schema drift dan menghasilkan `DROP INDEX` yang tidak disengaja (pelanggaran D01).
  fix: Deklarasikan partial unique index langsung pada model `RmForecastBuffer` di `schema.prisma` menggunakan `@@unique([is_active], where: raw("is_active = true"), map: "rm_forecast_buffers_one_active")` dan perbarui catatan di `data.md:48`.

- id: F2
  severity: medium
  rule: FD04
  path: docs/modules/forecast/buffer/ui.md:54-62
  evidence: Tabel state URL di `ui.md:54-62` memperkenalkan parameter ad-hoc `buffer_search`, `buffer_status` (Semua, Aktif, Non-aktif), dan `buffer_page`. Hal ini bertentangan dengan: (1) Kontrak query `@erp/shared` di `api.md:20-26` yang menetapkan field `search`, `page`, `take`, dan `is_active` (`zQueryBool`); (2) Aturan FD04 yang mewajibkan URL search params divalidasi langsung menggunakan skema query `@erp/shared` (`validateSearch: (search) => QueryXSchema.parse(search)`) serta mewajibkan `take` disimpan di URL pada Mode 1 (`paged`); (3) Struktur `ForecastSettingsSearchSchema` di `apps/web/src/features/forecast/settings/use.settings.ts:70-103` di mana panel sejenis (`anchor`, `groups`, `history`) berbagi parameter standar `page`, `take`, dan `search`.
  fix: Selaraskan parameter URL pada `ui.md` dengan skema query `@erp/shared` (`search`, `page`, `take`, `is_active`), atau dokumentasikan skema ekstensi `ForecastSettingsSearchSchema` secara presisi termasuk penanganan `take` dan mapping boolean `is_active`.

- id: F3
  severity: medium
  rule: FS01
  path: docs/modules/forecast/buffer/ui.md:42
  evidence: Wireframe dialog chip di halaman Forecast RM (`/forecast/rm`) menyertakan `Link "Kelola buffer" → /forecast/settings?section=buffer`. Halaman `/forecast/rm` hanya memerlukan permission `forecast:rm:read` (dan hak mutasi `forecast:rm:buffer` diberikan ke posisi pemegang `forecast:rm:adjust`, `README.md:31`). Namun, rute `/forecast/settings` dilindungi oleh `beforeLoad` dengan `requirePermission(context.store, PERMISSIONS.forecast.read)` (`apps/web/src/app/(application)/forecast/settings.tsx:11`). Pengguna yang memiliki akses RM tetapi tidak memiliki `forecast:read` akan mendapati error 403 / "Akses Ditolak" saat mengklik tautan tersebut.
  fix: Tambahkan spesifikasi pada `ui.md` bahwa tautan "Kelola buffer" dibungkus dengan komponen `<Can perm={PERMISSIONS.forecast.read}>` sehingga hanya tampil bagi pengguna yang memiliki hak akses ke Forecast Settings.

- id: F4
  severity: low
  rule: BR3, D13
  path: docs/modules/forecast/buffer/README.md:81
  evidence: Pada baris AB3 tertulis: `"One active row; the loser retries inside the transaction or gets 409"`. Klausul "the loser retries inside the transaction" menimbulkan ambiguitas implementasi. Jika service melakukan retry otomatis untuk menonaktifkan dan mengaktifkan ulang, perubahan aktivasi dari pengguna lain yang baru saja menang race akan tertimpa diam-diam. Di sisi lain, `flow.md:42`, `api.md:35`, dan `ui.md:67` telah menetapkan bahwa kegagalan akibat P2002 langsung dipetakan ke HTTP 409 Conflict `"Buffer aktif berubah, muat ulang"`.
  fix: Hapus opsi retry pada AB3 di `README.md:81`; tegaskan bahwa transaksi yang kalah race selalu mengembalikan 409 Conflict.

- id: F5
  severity: low
  rule: FD06, D10
  path: docs/modules/forecast/buffer/ui.md:40-44
  evidence: Dialog chip pada halaman Forecast RM menampilkan daftar radio seluruh buffer (`ui.md:41`). `api.md:24` menetapkan default `take: 20` untuk `GET /api/app/forecast/rm/buffers`, sedangkan batas total buffer adalah 100 (`README.md:55` BR6). `ui.md` tidak mendokumentasikan parameter `take` saat dialog chip memanggil query list. Jika query dijalankan dengan nilai default tanpa `take: 100`, buffer urutan ke-21 hingga 100 tidak akan muncul dalam opsi radio.
  fix: Nyatakan secara eksplisit di `ui.md` bahwa dialog chip memanggil query `GET /api/app/forecast/rm/buffers` dengan `take: 100` (atau batas `MAX_BUFFERS`).

- id: F6
  severity: low
  rule: D07
  path: docs/modules/forecast/buffer/data.md:14, 29
  evidence: `data.md:14` dan `data.md:29` hanya mencantumkan `decimal percentage` dan CHECK `percentage > 0 AND percentage <= 999.99`. Di Prisma, field `Decimal` tanpa `@db.Decimal(p, s)` akan menghasilkan tipe `numeric(65, 30)` di PostgreSQL. Sesuai rule D07, kolom desimal wajib mendeklarasikan presisi dan skala secara eksplisit.
  fix: Tetapkan spesifikasi kolom `percentage Decimal @db.Decimal(5, 2)` pada model di `data.md`.

- id: F7
  severity: low
  rule: D02
  path: docs/modules/forecast/buffer/data.md:29
  evidence: `data.md:29` menyertakan `@@index([updated_at])`, sedangkan `api.md:28` menetapkan bahwa query list diurutkan berdasarkan `is_active desc, name asc, id asc` tanpa ada filter maupun sorting pada `updated_at`. Indeks ini merupakan dead index yang tersalin dari modul `anchor-group`.
  fix: Hapus deklarasi `@@index([updated_at])` dari model `RmForecastBuffer` di `data.md`.

- id: F8
  severity: low
  rule: -
  path: docs/modules/forecast/buffer/README.md:38
  evidence: `README.md:38` menyatakan: `"opens a dialog to pick the active buffer or edit it"`, dan `ui.md:11` menyatakan: `"pick the active buffer, edit it"`. Namun pada wireframe `ui.md:40-44` dan tabel form `ui.md:69`, dialog chip di Forecast RM hanya menyediakan pilihan radio untuk memilih buffer aktif (atau "Tanpa buffer"), sementara aksi edit nama/persentase diarahkan via link ke halaman Settings. Frasa "or edit it" dapat disalahartikan bahwa dialog chip menyediakan inline form CRUD.
  fix: Perjelas deskripsi di `README.md:38` dan `ui.md:11` menjadi pemilihan buffer aktif atau penonaktifan buffer, dengan tautan ke halaman Settings untuk manajemen CRUD lengkap.

Coverage:
- Dokumen modul target diperiksa menyeluruh: `docs/modules/forecast/buffer/` ([README.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/README.md), [data.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/data.md), [flow.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/flow.md), [api.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/api.md), [ui.md](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/docs/modules/forecast/buffer/ui.md)).
- Sampel `## Codebase findings` di `README.md` diverifikasi langsung pada source code:
  - `apps/api/prisma/schema.prisma:518` ([`RmRecommendationSetting`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L518)), `schema.prisma:528-541` ([`ForecastGroup`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/prisma/schema.prisma#L528-L541)).
  - `packages/shared/src/rbac/permissions.ts:95-96` ([`horizonSettings`, `anchorGroups`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/packages/shared/src/rbac/permissions.ts#L95-L96)).
  - `apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts:57-79` ([`effectiveRatio`, `resolveFinalForecast`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/internal/forecast.formula.utils.ts#L57-L79)).
  - `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:536-546` ([Mode `RM_ENGINE` dan `FG_BOM`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts#L536-L546)).
  - `apps/web/src/features/forecast/settings/use.settings.ts:60` ([`FORECAST_SETTINGS_SECTION_VALUES`](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/web/src/features/forecast/settings/use.settings.ts#L60)).
  - `apps/web/src/features/forecast/rm/components/index.tsx:214-312` (Header controls dan filters Forecast RM).
  - Modul pembanding [anchor-group](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.route.ts) dan routing parent di [rm-forecast.route.ts](file:///Users/mikaeladityan/Documents/projects/mandalika/erp-flamboyan/apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts#L57-L61).
- Pengecekan aturan arsitektur & konvensi:
  - Routing: Static route order `/buffers` sebelum parameterized `/:rm_slug` di `rm-forecast.route.ts` dan `/active` sebelum `/:id` terverifikasi aman.
  - Race condition & Concurrency: Mekanisme transaksi serial dan guard partial unique index pada `is_active` telah diverifikasi perilakunya di PostgreSQL Read Committed (F1, F4).
  - RBAC: Pemeriksaan S01, S05, FS01 pada endpoint API dan komponen navigasi frontend (F3).
  - URL State: Kesesuaian FD04 terhadap query schema dan workspace settings search (F2).

Limitations:
- Review dibatasi pada tahap DESIGN dokumen modul; tidak ada kode implementasi atau file plan yang ditinjau.
- Tidak ada perintah shell, eksekusi test, database query, atau verifikasi browser yang dijalankan (sesuai aturan no-shell dan pembacaan read-only).
- Tidak ada file yang dibuat, diubah, atau dihapus selama proses review.


## Dispositions

| ID | Severity | Disposition | Evidence / fix |
|---|---|---|---|
| F1 | medium | accepted | `schema.prisma:4` enables `partialIndexes`; precedent `:259`, `:1834`. data.md now declares the partial unique in Prisma; only the CHECK stays SQL |
| F2 | medium | accepted | FD04 (`frontend-dev-flow/references/rules.md:75`). ui.md uses shared `search`, `is_active`, `page`, `take`; names the `ForecastSettingsSearchSchema` extension |
| F3 | medium | accepted | `settings.tsx:11` guard is `forecast:read`. "Kelola buffer" link wrapped in `<Can perm={PERMISSIONS.forecast.read}>` |
| F4 | low | accepted | AB3 now says the loser always gets 409, no retry; matches flow.md |
| F5 | low | accepted | ui.md: chip dialog reads `GET /buffers` with `take: 100` |
| F6 | low | accepted | data.md: `percentage @db.Decimal(5, 2)` (D07) |
| F7 | low | accepted | `@@index([updated_at])` removed; no query filters or sorts by it |
| F8 | low | accepted | README and ui.md: the chip dialog only picks the active buffer or "Tanpa buffer" |

Business rules touched: none changed (BR1–BR7 unchanged; AB3 wording only).
