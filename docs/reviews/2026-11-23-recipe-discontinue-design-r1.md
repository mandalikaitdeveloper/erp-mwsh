# DESIGN review r1 — recipe-discontinue

Reviewed SHA: 8eb7407c7fa64a6d7a55d1b8116e2c48273e677c · Reviewer: codex 0.171.0, gpt-6-luna, effort high, `codex exec -s read-only` · Author: claude-opus-5-5

## Reply

Verdict: REVISE  
Summary: [Certain] Ada beberapa celah desain yang dapat membuat filter laporan dan cakupan layar tidak jelas. Keputusan bahwa Recipes harus menampilkan FG `DISCONTINUE` tetap saya pertahankan.

Findings:
- id: F1
  severity: medium
  rule: H01
  path: `docs/modules/forecast/recipe-discontinue/README.md:91`
  evidence: AC12 mensyaratkan hasil report mengikuti filter, tetapi cakupan tes hanya mencantumkan “service test + export test”. Skema report memakai objek query ketat tersendiri dan belum memiliki `fg_status` (`packages/shared/src/forecast/recipe/recipe.schema.ts:160-170`).
  fix: Tambahkan tes report yang membuktikan filter `fg_status` menghasilkan baris yang sama dengan list dan export. Tegaskan bahwa skema query report menerima `fg_status`.

- id: F2
  severity: medium
  rule: -
  path: `docs/modules/forecast/recipe-discontinue/api.md:10`
  evidence: API mencakup `GET /export/print`, tetapi UI hanya menghubungkan aksi cetak ke `POST /report/print` (`ui.md:53`). Layanan frontend masih memanggil `/export/print` melalui `exportRows` (`apps/web/src/features/forecast/recipe/recipe.service.ts:80-92`).
  fix: Cantumkan aksi layar yang memakai `/export/print`, atau hapus endpoint itu dari delta jika tidak lagi menjadi bagian scope.

- id: F3
  severity: medium
  rule: -
  path: `docs/modules/forecast/recipe-discontinue/README.md:68-73`
  evidence: Tes list yang ada masih mengharapkan semua FG `DISCONTINUE` tersembunyi (`apps/api/src/test/forecast/recipe/recipe.service.test.ts:67-96`). Tes detail juga menetapkan detail `DISCONTINUE` menghasilkan 404 (`recipe.service.test.ts:206-211`; `recipe.routes.test.ts:123-135`). Perilaku tersebut bertentangan dengan BR1 dan BR2.
  fix: Nyatakan bahwa tes lama tersebut harus diubah untuk memenuhi BR1 dan BR2, sambil mempertahankan eksklusi `NEW_LAUNCHING`.

- id: F4
  severity: low
  rule: S09
  path: `docs/modules/forecast/recipe-discontinue/README.md:102,112`
  evidence: SOP decisions dan AB1 memakai S09 untuk mengecualikan `NEW_LAUNCHING`. Katalog backend mendefinisikan S09 sebagai aturan isolasi tenant, bukan validasi status.
  fix: Ganti rujukan dengan aturan katalog yang sesuai untuk validasi query, atau hilangkan ID aturan dan rujuk BR6.

- id: F5
  severity: low
  rule: -
  path: `docs/modules/forecast/recipe-discontinue/README.md:85-86,89,92`
  evidence: Kolom `Screen` berisi `-` untuk AC6, AC7, AC10, dan AC13.
  fix: Isi tiap sel dengan layar terkait atau nilai eksplisit seperti `API only` jika kriteria memang tidak memiliki layar.

- id: F6
  severity: low
  rule: FA03
  path: `docs/modules/forecast/recipe-discontinue/ui.md:49`
  evidence: UI menyebut `STATUS_META` dari kolom Inventory FG sebagai sumber badge. Konstanta itu tidak diekspor (`apps/web/src/features/inventory/fg/components/table/columns.tsx:90`), sedangkan keputusan SOP hanya menyatakan penggunaan ulang `FG_STATUS_LABEL` (`README.md:113`).
  fix: Rujuk `StatusPill` dan `FG_STATUS_LABEL` saja, atau tentukan kelas badge yang akan dipakai tanpa mengandalkan `STATUS_META` lintas fitur.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, ketiga dokumen desain, katalog aturan backend/frontend, dan `docs/DESIGN.md`. Memeriksa klaim kode yang diminta, skema kontrak, route, pemanggil `recipeWhereSql`, pemanggil detail dan respons, serta tes forecast recipe terkait.  
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa database pengembangan maupun produksi; angka database di README tetap belum diverifikasi dalam review ini.

## Dispositions

- F1 accepted: AC12 now names a report test (`POST /report/csv` with `query.fg_status`); plan T4 adds `fg_status` to `recipeTableReportQuery` (N1), T8 tests the report filter.
- F2 accepted: no screen calls `GET /export/csv` or `/export/print`; `RecipeExportActions` and `useActionRecipeExport` (`use.recipe.ts:174`) have no caller. ui.md lists only the table report actions and records the dead code; api.md marks both GET exports as without a screen consumer; AC5 covers report and export tests.
- F3 accepted: README Codebase findings lists the `c2f50e0c3` tests to invert (`recipe.service.test.ts:67-96,206-211`, `recipe.export.test.ts:54-75`, `recipe.routes.test.ts:123-135`); plan N3 keeps the `NEW_LAUNCHING` exclusion.
- F4 accepted: S09 is tenant isolation. SOP row and AB1 now cite H02, H03 and BR6.
- F5 accepted: AC6, AC7, AC10, AC13 Screen = `API only`.
- F6 accepted: ui.md names `StatusPill`, `FG_STATUS_LABEL.DISCONTINUE`, and the tone tokens; no `STATUS_META` reference.
- Extra (author): tier wording changed from Standard to Full (L143); ui.md route path is `forecast/recipe/index.tsx`.

Candidate lessons: none new (F4 is a one-step slip; F2 is covered by the Consumer rule).
