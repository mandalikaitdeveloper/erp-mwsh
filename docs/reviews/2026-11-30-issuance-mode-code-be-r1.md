# CODE review be r1 — issuance-mode

- Reviewed commit: be19ea695 (diff 093f0e29b..be19ea695, apps/api), 12 parallel slices of at most 5 files
- Reviewer: Codex CLI 0.172.0 `codex exec -s read-only`, `gpt-6-luna`, effort `medium`
- Builder: Claude Code (`claude-haiku-5-5`)
- Review worktree `git status --short` before and after: empty

| Slice | Verdict |
|---|---|
| iss-service | APPROVED |
| iss-tests | REVISE |
| import-src | APPROVED |
| import-tests | APPROVED |
| usage-run | REVISE |
| read | APPROVED |
| scope | APPROVED |
| usage-tests | REVISE |
| read-tests | REVISE |
| order-tests | APPROVED |
| auth-role | REVISE |
| role-tests | APPROVED |

Verdict: REVISE (5 slices)

## Findings and dispositions

### Slice iss-tests

- id: BE-ISSTES-1
  severity: medium
  rule: T06
  path: apps/api/src/test/inventory/issuance/rm/issuance.routes.test.ts:103
  evidence: `beforeAll` mengatur `fg_forecast_active` ke `false`; `afterEach` juga mengaturnya ke `false` (baris 188), sedangkan `afterAll` hanya menjalankan `cleanup` (baris 106). Database tes dipakai bersama antarfile dan reset hanya sebelum serta sesudah seluruh run. File tes yang berjalan setelahnya dapat menerima mode yang berubah.
  fix: Pulihkan nilai awal `forecastSetting` di `afterAll` atau gunakan pemulihan yang konsisten di `finally`.

  - Disposition BE-ISSTES-1: **accepted** — the preload resets the settings singleton once per run (`apps/api/src/test/preload.ts:39-49`, `setup.ts:117-122`); in a serial multi-file run a leftover mode leaks into later files. Save the row before and restore it after (or delete when absent).

### Slice usage-run

- id: BE-USAGER-1
  severity: medium
  rule: G09
  path: apps/api/src/modules/application/forecast/rm/internal/rm-usage.shared.ts:22
  evidence: Parameter `fgForecastActive: boolean` mengubah perilaku fungsi; nilainya menentukan apakah `fetchDirectIssuanceMap` dipanggil pada baris 26.
  fix: Ganti parameter boolean dengan union literal seperti `"active" | "inactive"`, atau gunakan objek opsi yang menyatakan mode secara eksplisit.

  - Disposition BE-USAGER-1: **accepted** — G09 (`rules.md:63`): replace `fgForecastActive: boolean` with a string-literal union (for example `"BOM_ONLY" | "RM_ISSUANCE_AND_BOM"`) at `rm-usage.shared.ts:22` and its callers.

### Slice scope

- id: BE-SCOPE-1
  severity: low
  rule: G09
  path: apps/api/src/modules/application/forecast/rm/internal/rm-planning.scope.shared.ts:156
  evidence: `rmDemandSql` memakai parameter boolean `activeMode` sebagai sakelar perilaku: mode aktif menghilangkan bagian `rm_issuances`, sedangkan mode nonaktif menambahkannya.
  fix: Gunakan union string, misalnya `"BOM_ONLY" | "RM_PLUS_BOM"`, agar perilaku pilihan jelas pada pemanggil.

  - Disposition BE-SCOPE-1: **accepted (low, cheap)** — same G09 union for `rmDemandSql` (`rm-planning.scope.shared.ts:156`).

### Slice usage-tests

- id: BE-USAGET-1
  severity: medium
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-forecast.run.shared.test.ts:598-599
  evidence: `afterEach` selalu memanggil `setRunMode(false)`. Tes di berkas ini juga mengubah mode, sedangkan `rm-forecast.run.service.test.ts:91-98` selalu memulihkannya ke `true`. Kedua pola ini tidak mengembalikan nilai singleton sebelumnya, sehingga tes berikutnya dapat menerima mode yang berbeda dari kondisi awal.
  fix: Simpan keberadaan dan nilai `forecastSetting` sebelum tes, lalu pulihkan nilai tersebut setelah tes; hapus row bila sebelumnya tidak ada.

  - Disposition BE-USAGET-1: **accepted** — restore the prior singleton values instead of forcing `false` / `true` (`rm-forecast.run.shared.test.ts:598-599`, `rm-forecast.run.service.test.ts:91-98`).

### Slice read-tests

- id: BE-READTE-1
  severity: medium
  rule: T06
  path: apps/api/src/test/forecast/rm/rm-forecast.read.shared.test.ts:1151
  evidence: Tes menyimpan `forecast_method`, `use_lead_time`, `sales_history_months`, dan `safety_window_months` melalui `updateGlobalSettings`, tetapi cleanup sesudahnya hanya menghapus fixture RM/FG dan mengatur ulang `fg_forecast_active`. Nilai global lainnya tetap berubah setelah tes.
  fix: Simpan nilai `forecast_settings` sebelum tes dan pulihkan seluruh nilai yang diubah di `finally` atau hook cleanup.

  - Disposition BE-READTE-1: **accepted** — same restore pattern for every settings field the test changes.

### Slice auth-role

- id: BE-AUTHRO-1
  severity: medium
  rule: T01, T07, T11
  path: apps/api/src/modules/application/rbac/role/role.service.ts:222-230
  evidence: Cabang baru mempertahankan key `inventory:rm-issuance:*` milik role ketika `fg_forecast_active` aktif. Diff slice ini tidak memuat tes untuk cabang tersebut, meski T11 dan N5 mensyaratkan tes role; skenario AC30/AC38 dan pergantian mode bersamaan dengan penyimpanan role belum terbukti.
  fix: Tambahkan tes service atau route untuk mempertahankan grant saat mode aktif, menyimpan grant saat mode nonaktif, dan hasil ketika penyimpanan role bersamaan dengan perubahan mode.

  - Disposition BE-AUTHRO-1: **partly accepted** — the keep/save cases exist (`apps/api/src/test/rbac/role.service.test.ts`, `role.route.test.ts`, slice role-tests APPROVED: AC30 both orders, AC38). Accepted part: add a held-lock race test, role save against a settings save (lock order RBAC_GRANT → role row → settings row; the settings save waits or the role save reads the new mode).
