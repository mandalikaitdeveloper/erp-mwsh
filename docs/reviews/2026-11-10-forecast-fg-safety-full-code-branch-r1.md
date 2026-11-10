# Forecast FG safety stock — whole-feature CODE review r1 (six flow slices)

Date: 2026-11-10
Stage: CODE
Reviewed commit: cf838daa on `main` (feature base `362d4246`; PRs #227, #233, #234, #236 merged)
Author: Claude Code (`claude-fable-5-2`), inline build without a plan (user instruction 2026-11-10)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice 2026-11-10; AGY is out of quota)

Why this round: the earlier reviews ran per PR, after each merge. The user asked for one review
of the final code as one flow (settings → Forecast FG → BOM → RM → reports → web). Each slice got
the same six-step flow description and its own diff of `git diff 362d4246 cf838daa`.

| Slice | Paths | Files | Verdict |
|---|---|---|---|
| `be-fg` | shared forecast and settings schemas, RBAC registry, migrations, Forecast FG read, mapper, sort, reports, settings | 17 | REVISE, 1 medium |
| `be-rm` | BOM utilities, Recipe BOM, materials, RM planning and reads, their shared schemas | 9 | APPROVED |
| `fe-fg` | web Forecast FG, Others, Settings, display filter, horizon, route loader | 19 | APPROVED |
| `fe-rm` | web Forecast RM, Recommendation, Recipe BOM, materials, permission scopes | 12 | REVISE, 1 medium, 1 low |
| `tests-api` | API, migration, and shared tests | 19 | APPROVED, 1 low |
| `tests-web` | web logic and UI tests | 21 | APPROVED |

## Slice be-fg — reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Saya menemukan satu temuan medium pada kolom default laporan RM. Saya tidak menjalankan tes atau gate, sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: BR16
  path: apps/api/src/modules/application/forecast/rm/rm-forecast.service.ts:531
  evidence: [Certain] Jika klien memanggil laporan RM tanpa `columns`, respons menyertakan `safety_stock_outlet` dan `total_safety_stock`. Daftar default rekomendasi di `rm-planning.report.shared.ts:14-17` juga menyertakan keduanya. Hasilnya, laporan menampilkan kolom outlet bernilai 0 dan total yang mengulang Safety Stock, padahal implementation record menetapkan satu kolom Safety Stock untuk laporan RM.
  fix: Hapus kedua key dari daftar kolom default laporan RM dan rekomendasi. Pertahankan kontrak agar permintaan eksplisit dengan key lama tetap diterima.

Coverage: Berkas backend, shared, web, dan tes yang berubah pada commit `cf838daa`; alur 1–6, mapper FG, detail/list, sort, BOM, RM, laporan, migrasi, RBAC, serta batas kontrak. Checklist backend/shared dan frontend, autentikasi, keamanan, desain, dan kebijakan tes. Tes mencakup mode `fg_forecast_active` aktif/nonaktif, MODEL, PERCENTAGE, Others pada BOM, anchor members, 13 bulan, sort 50.000, dan 401/403 horizon. Saya tidak menemukan tes khusus Safety Stock Gudang untuk periode Januari, tes read FG Others dengan tambahan, atau tes default laporan RM yang memastikan kolom lama tidak muncul.

Limitations: Tes, gate, database migration, dan pemeriksaan browser tidak dijalankan sesuai instruksi. Semakan hanya memakai isi commit dan diff tersimpan.
```

## Slice be-rm — reply (verbatim)

```text
Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan kode high atau medium yang terbuka pada slice backend dan shared. Alur Safety Stock, proyeksi BOM, RM, laporan, serta kontrak yang ditelusuri sesuai implementation record.

Findings:
- Tidak ada.

Coverage: Membaca diff tersimpan dalam tiga bagian dan meninjau kode pada `cf838daa` untuk migration, Prisma, forecast mapper/read/service, Recipe BOM/materials, RM reads/planning/reports, settings, shared schemas, dan permission. Menelusuri integrasi schema ↔ service ↔ web serta memeriksa flow 1–6. Tes yang diperiksa mencakup settings/horizon, FG list/detail/sort/report, BOM mode aktif/nonaktif, MODEL, PERCENTAGE, Others, anchor member, RM planning/materials, 13 bulan, dan 401/403. Katalog backend/shared, frontend, `docs/DESIGN.md`, kebijakan tes, serta checklist review dan security yang diminta turut diperiksa. Belum ada tes khusus Safety Stock Gudang dengan anchor Januari; tes terkait lain mencakup rollover Sales History RM dan Safety Stock Toko. Tidak ditemukan tes fitur yang tetap lolos bila baris produksi yang diuji dihapus.

Limitations: Tes, gate, migration, dan pemeriksaan browser tidak dijalankan sesuai instruksi.
```

## Slice fe-fg — reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium yang terbuka pada slice ini. Alur tampilan, horizon, laporan, kontrak, dan pembacaan lintas modul sesuai implementation record.

Findings:
- none

Coverage: Membaca semua berkas web yang berubah pada `cf838daa`, termasuk route Forecast FG, komponen FG/Others/RM, Recipe BOM dan materials, laporan, preferensi Sales History, serta pengaturan Forecast. Menelusuri pembaca API dan kontrak `@erp/shared` terkait, termasuk sort `need_produce`, batas 50.000 baris, dan pemanggil proyeksi BOM. Memeriksa langkah 1–6 melalui tes settings, forecast mapper/read, BOM, RM, laporan, Sales History, serta otorisasi 401/403. Cakupan cabang mencakup `fg_forecast_active` aktif/nonaktif, MODEL, PERCENTAGE, Others, fallback 25%, dan anggota anchor. Katalog dan checklist yang diperiksa: backend/shared, frontend, `docs/DESIGN.md`, testing policy, backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, dan frontend-auth. Belum ditemukan tes khusus yang menguji Safety Stock Gudang pada M1 Januari terhadap Sales Desember tahun sebelumnya, atau MoM yang melintasi Desember–Januari; tes rollover yang ada tidak menguji kedua perilaku baru itu. Tidak ada tes yang tampak tetap lulus setelah baris produksi yang diuji dihapus.

Limitations: Tes, gates, dan pemeriksaan browser tidak dijalankan sesuai instruksi.
```

## Slice fe-rm — reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Saya menemukan satu temuan medium: Forecast FG masih memakai `horizon` dari URL saat pengaturan bersama belum tersedia. Tes saat ini mengunci fallback tersebut, bertentangan dengan target bahwa horizon tidak pernah membaca URL.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/web/src/features/forecast/use.forecast.ts:78
  evidence: Jika URL berisi `?horizon=9` dan `sharedHorizon` belum tersedia, query Forecast meminta 9 bulan; jika pengaturan gagal dimuat, nilai itu tetap dipakai. Tes di `apps/web/src/test/forecast/use.forecast.test.tsx:323-328` secara eksplisit mengharapkan fallback URL ini.
  fix: Abaikan `search.horizon` untuk Forecast FG. Gunakan nilai bersama, atau default 4 saat pengaturan belum tersedia. Ubah tes agar memastikan URL tidak memengaruhi horizon.

- id: F2
  severity: low
  rule: -
  path: apps/web/src/features/forecast/sales-history-view.ts:3-4
  evidence: Komentar menyatakan preferensi tidak mengubah request. Namun, saat membuat laporan atau ekspor, UI mengirim `sales_history_view` untuk menentukan kolom Sales History.
  fix: Perjelas komentar: preferensi tidak mengubah perhitungan atau data forecast, tetapi mengatur kolom Sales History pada laporan dan ekspor.

Coverage: Membaca diff tersimpan 361 baris dan file berubah pada `cf838daa`, termasuk layanan Forecast/Settings/RM/BOM, skema `@erp/shared`, layar Forecast FG/Others/RM/Recommendation, Recipe BOM/materials, laporan, ekspor, serta tes terkait. Memeriksa langkah 1–6 terhadap Implementation record; aturan backend/shared, frontend, desain, kebijakan tes, backend-auth/security, dan frontend-auth/security. Tes mencakup Settings, akses 401/403, daftar/detail FG, sort dan batas 50.000, BOM aktif/nonaktif, MODEL/PERCENTAGE, Others, anggota anchor, RM, laporan, serta tampilan Sales History. Cakupan yang belum tampak: tes integrasi Safety Stock Gudang untuk periode M1 Januari dan tes khusus laporan backend Others. Tes horizon web mengharapkan perilaku yang bertentangan dengan target; tidak ditemukan asersi lain yang jelas tetap lulus jika baris produksi terkait dihapus melalui pembacaan statis.

Limitations: Tes, gate, dan browser tidak dijalankan sesuai instruksi. Pemeriksaan ini memakai commit `cf838daa` dan diff tersimpan; perilaku runtime tidak diverifikasi.
```

## Slice tests-api — reply (verbatim)

```text
Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan high atau medium pada slice ini. Ada satu temuan low: tes izin menyebut prasyarat baca, tetapi tidak mengujinya.

Findings:
- id: F1
  severity: low
  rule: -
  path: packages/shared/src/rbac/permissions.test.ts:168
  evidence: Tes hanya memeriksa nama key dan `isValidPermissionKey`. Jika prasyarat `forecast:read` dihapus dari registri, tes ini tetap lulus.
  fix: Periksa `permissionPrerequisites("forecast:horizon-settings")` dan pastikan hasilnya `["forecast:read"]`.

Coverage: Membaca file tes pada diff `/tmp/fg-safety/full-tests-api.diff` dan implementasi terkait pada `cf838daa`: Forecast FG list/detail/sort/report, BOM, RM planning, Recipe BOM, materials, settings, migrasi horizon, kontrak bersama, izin, dan ekspor Outlet Safety Stock. Memeriksa aturan backend/shared dan frontend, `docs/DESIGN.md`, kebijakan tes, serta checklist backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, dan frontend-auth. Tes mencakup kedua mode `fg_forecast_active`, MODEL dan PERCENTAGE, Others pada BOM, anchor member, Sales History 13 bulan, report, serta 401/403 horizon. Belum ada tes khusus Safety Stock Toko/Gudang pada pembacaan Forecast Others atau pembulatan Gudang dengan anchor Januari.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pembacaan runtime dan hasil migrasi pada database `_test` tidak diverifikasi.
```

## Slice tests-web — reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Tidak ada temuan kode atau tes high maupun medium yang terbuka. Asersi yang diperiksa cocok dengan implementasi pada `cf838daa`.

Findings:
- Tidak ada.

Coverage: `apps/web/src/test/forecast/**`, `apps/web/src/test/reports/forecast-reports.test.tsx`, serta tes API dan shared yang terkait. Langkah 1: tes route memeriksa batas persentase, snapshot history, dan horizon bersama; tes web memeriksa pilihan pengaturan, mutation, cache, dan izin. Langkah 2: mapper serta tes read memeriksa M1, alokasi stok, detail, 13 bulan, laporan, sort, dan batas 50.000 baris. Langkah 3: tes BOM memeriksa mode aktif dan nonaktif, MODEL, PERCENTAGE, Others, serta anggota anchor. Langkah 4: tes RM, Recipe BOM, dan materials memeriksa kolom Safety Stock serta laporan. Langkah 5: tes API, shared, dan web memeriksa filter Sales History pada report dan export. Langkah 6: tes helper dan komponen memeriksa preferensi, MoM, label, dan horizon. Tes 401/403 tersedia untuk route forecast, settings, dan RM. Tidak ditemukan tes khusus untuk Safety Stock Gudang pada read Forecast Others atau rollover M1 Januari yang mengambil Sales Desember tahun sebelumnya. Tidak ada asersi yang tampak jelas akan tetap lolos bila baris produksi yang diuji dihapus. Checklist dan aturan yang diperiksa: backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, frontend-auth; katalog BE/FE, `docs/DESIGN.md`, dan kebijakan tes.

Limitations: Tes, gate, browser, dan mutation testing tidak dijalankan sesuai instruksi. Review memakai snapshot commit `cf838daa`; perubahan dokumentasi di working tree tidak digunakan.
```

## Dispositions

All fixes are in `9ffb7942` on `bugfix/forecast-fg-safety-review-fixes`.

- `be-fg` F1 (medium, BR16, `rm-forecast.service.ts:531`): **accepted**. Checked:
  `DEFAULT_RM_PLANNING_COLUMNS` (`rm/internal/rm-planning.report.shared.ts:14-17`) and the master
  default list in `reportRows` both named `safety_stock_outlet` and `total_safety_stock`. The web
  always sends `columns`, so the screens were correct; a request without `columns` (Postman, the
  legacy table export) showed an outlet column of 0 and a total equal to Safety Stock. Fix: both
  keys leave the two default lists; they stay valid for an explicit request. Test first:
  "a report without `columns` shows one Safety Stock column: no outlet and no total column by
  default" (`apps/api/src/test/forecast/rm/rm-planning.read.test.ts`) failed with
  `Expected to not contain: "safety_stock_outlet"`, then passed.
- `fe-rm` F1 (medium, `apps/web/src/features/forecast/use.forecast.ts:78`): **accepted**. Checked:
  `sharedHorizon ?? search.horizon ?? 4` let `?horizon=9` decide the months while the shared setting
  was loading or after a failed settings read, against the rule "never the URL". The route loader
  reads the settings first, so the window is short, but a failed read kept the URL value. Fix:
  `sharedHorizon ?? 4`. Test first: the hook test that locked the fallback now expects 4 and failed
  with `expected 9 to be 4`, then passed.
- `fe-rm` F2 (low, `sales-history-view.ts:3-4`): **accepted**. The comment now says the preference
  sets the Sales History columns of reports and exports and never changes a calculation.
- `tests-api` F1 (low, `packages/shared/src/rbac/permissions.test.ts:168`): **accepted**. The test
  now asserts `permissionPrerequisites("forecast:horizon-settings")` equals `["forecast:read"]`.
- Test gaps named in Coverage by `be-fg`, `tests-api`, and `tests-web` (no finding id): **accepted**.
  Added "a January period reads Sales of December of the previous year for Gudang" and "Forecast
  Others gets the same M1 addition" (`forecast.safety-addition.test.ts`). Both passed on the first
  run: they cover behavior that was correct and untested.

Verdict of the round: REVISE (0 high, 2 medium, 2 low; all accepted and fixed). Round 2 covers the fix diff.
