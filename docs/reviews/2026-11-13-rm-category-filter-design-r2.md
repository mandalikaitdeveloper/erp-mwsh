# DESIGN review r2 — rm-category-filter

Reviewed commit: 9ea79798
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only` (fresh session, r1 record attached)
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Disposisi r1 F2 dan F3 sudah diterapkan. F1 belum lengkap: API docs masih melewatkan jalur ekspor dan salah menunjuk endpoint yang mengisi daftar material bulk; desain juga belum mencakup satu jalur SQL untuk Others RM.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/forecast/rm-category-filter/api.md:16
  evidence: Daftar endpoint hanya menyebut GET `/forecast/rm` dan dua POST report. Scope README juga mencakup ekspor dan planning. Kode memakai GET `/forecast/rm/export` dan GET `/forecast/rm/planning/report`; bulk material picker memanggil planning report, bukan GET daftar seperti klaim baris 20–21. Karena itu, cakupan filter dan verifikasi untuk jalur tersebut tidak dijelaskan.
  fix: Dokumentasikan kedua endpoint GET dan perilaku filternya. Catat bahwa bulk horizon/hide/show memakai `/planning/report`; tambahkan endpoint itu ke kriteria verifikasi.
- id: F2
  severity: medium
  rule: -
  path: docs/modules/forecast/rm-category-filter/README.md:27
  evidence: Temuan kode menyebut Others RM memiliki jalur SQL untuk report atau buffered sort, lalu jalur Prisma lainnya. Namun, saat periode issuance tersedia, jalur default Others juga memakai SQL langsung (`rm-forecast.read.shared.ts:436-467`). Rekomendasi hanya meminta kondisi kategori pada satu predicate SQL Others dan `buildRMSearchWhere`, sehingga jalur default dapat mengabaikan filter.
  fix: Catat predicate SQL default Others sebagai jalur terpisah. Perluas BR6, AC2, dan rekomendasi implementasi agar mencakup jalur itu beserta jalur buffered/report dan Prisma.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; dokumen desain baru dan baris forecast README; review r1 dan fix diff; backend dan frontend rule catalogs, docs/DESIGN.md, frontend-design skill dan referensi list/table; kontrak query/report, model Prisma, rute/service/read paths Forecast RM, lookup kategori, serialisasi frontend, pemilih bulk, report selection, dan komponen multi-select.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Plan tidak dinilai karena tahap ini DESIGN dan instruksi mengecualikannya.
## Dispositions

- F1 accepted. api.md lists `GET /export` and `GET /planning/report`; the bulk dialogs read `/planning/report` (`rm.queries.ts:47-58`, `planning.service.ts:42-47`), and `planningService.report` serializes the array. AC2 and AC5 cover both. All five endpoints read through `getForecastRm`.
- F2 accepted. Findings list the four Others paths, including the default issuance SQL (`rm-forecast.read.shared.ts:436-467`). BR6, AC2, and the recommendation cover all of them with one SQL fragment per raw SQL path and `buildRMSearchWhere` for the Prisma paths.
