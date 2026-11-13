# DESIGN review r1 — rm-category-filter

Reviewed commit: 1f2e357a
Reviewer: Codex CLI 0.167.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Desain belum mencakup jalur serialisasi filter untuk daftar dan laporan cetak/CSV. Batas pemuatan opsi kategori juga belum jelas.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: docs/modules/forecast/rm-category-filter/api.md:16
  evidence: Dokumen mencantumkan jalur laporan sebagai GET, tetapi laporan CSV dan cetak memakai POST `/report/csv` dan `/report/print` (`rm-forecast.route.ts:56-57`). Kontrak `RequestForecastRmReportSchema` memakai `rmReportQuery` yang ketat dan belum memuat `category_slugs` (`rm-forecast.schema.ts:303-329`); pembuat request frontend juga menyusun daftar field secara eksplisit tanpa kategori (`use.planning-report.ts:13-17`). GET daftar juga memakai `toParams` yang belum meneruskan `category_slugs` (`rm.service.ts:45-64`). Ini membuat AC4–AC5 belum tercakup oleh desain.
  fix: Sebutkan jalur POST laporan dan GET ekspor secara tepat. Catat pembaruan kontrak laporan, pembuat request cetak/CSV, dan serialisasi query daftar, lalu tambahkan kriteria verifikasi untuk tiap jalur.
- id: F2
  severity: medium
  rule: FU06
  path: docs/modules/forecast/rm-category-filter/ui.md:6-8
  evidence: UI menjanjikan opsi dari seluruh master kategori. Hook lookup yang dirujuk memakai `take: 100` sebagai default (`use.rm-category.ts:7`), sedangkan endpoint mendukung pagination dan tidak menetapkan batas jumlah kategori (`packages/shared/src/master/rm-category/rm-category.schema.ts:4-7`). Kategori setelah 100 tidak akan tersedia dalam selector.
  fix: Tetapkan cara memuat seluruh opsi, atau gunakan pencarian kategori yang mendukung pagination. Jelaskan perilaku saat hasil lookup belum lengkap.
- id: F3
  severity: low
  rule: D04
  path: docs/modules/forecast/rm-category-filter/README.md:91
  evidence: AB1 mengaitkan keamanan SQL bertag dengan S04. Katalog backend menetapkan raw SQL bertag pada D04; S04 mengatur pembacaan secret dari konfigurasi (`backend-dev-flow/references/rules.md`, bagian D dan S).
  fix: Ganti rujukan S04 dengan D04 pada AB1 dan tabel SOP decisions baris S04 di README:99.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md; seluruh dokumen target dan baris forecast README; backend/frontend rule catalogs, docs/DESIGN.md, frontend-design skill dan referensi list/table; kontrak query dan laporan, schema Prisma kategori/RM, rute/service/read path Forecast RM, rute/master kategori RM, hook/service/komponen Forecast RM, selector kategori, multi-select, pemilihan laporan, serta pemanggil query terkait.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review memakai commit `1f2e357a` dan diff yang diberikan; tidak ada penghalang bukti untuk keputusan review.
## Dispositions

- F1 accepted. api.md names `POST /report/csv` and `/report/print` with the JSON array form. README findings cite `rmReportQuery`, `toParams`, and the report request builder; BR4, AC3, and AC5 cover both forms and both web copies. Bulk dialogs read the list GET.
- F2 accepted. The selector loads `take` 500 (endpoint maximum) and shows "Hanya 500 kategori pertama yang tampil" above it (ui.md, AC6). The development database has 36 categories.
- F3 accepted. AB1 and the SOP decision row cite D04.
