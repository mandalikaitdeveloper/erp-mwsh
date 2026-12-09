# CODE review whole branch r2 — back-merge forecast fg tmp

Reviewed commit: f89fde832 (base staging c7d64cd8d). s1: full re-read; s2: delta 825b0ce1e..f89fde832; s3: rerun of the BLOCKED r1 slice.
Reviewer: Codex gpt-6-luna, effort medium, cli row `codex exec -s read-only`, review worktree in the session scratchpad.
Author error: the r1 record was committed after the reviewed commit, so the checkout did not hold it (s1 and s2 BLOCKED on that). r3 uses a checkout that holds both records; the code is unchanged since f89fde832.

## Slice s1

Verdict: BLOCKED  
Summary: Review CODE menemukan satu perubahan pada proyeksi BOM RM yang bertentangan dengan keputusan scope di brief. File temuan round 1 yang diwajibkan untuk memeriksa disposisi tidak tersedia di checkout, jadi pemeriksaan round 2 belum dapat dituntaskan.

Findings:
- id: F1
  severity: medium
  rule: -
  path: apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:243
  evidence: Brief menetapkan file ini hanya menerima plumbing `temporary_view` dan menugaskan perubahan proyeksi BOM ke S3b. Perubahan ini menambahkan boost Safety Stock pada baris 243–248 dan mengambil `avg_forecast` pada baris 156; jalurnya membaca baris FG lama dengan `item_id: null` pada baris 155. Ini mengubah perilaku rekomendasi RM dalam slice ini.
  fix: Hapus perubahan perhitungan boost dan pembacaan `avg_forecast` dari file ini. Pertahankan hanya plumbing `temporaryView` yang diperlukan.

Coverage: AGENTS.md; docs/product-context.md (skim); BR19–BR21 dan AC23–AC25 di README modul; plan mini dan BRIEF.md; ADR 0029; katalog backend, frontend, dan testing; seluruh 10 file API pada `s1.files`; diff aa, ab, dan ac.  
Limitations: `docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r1.md` tidak ditemukan di checkout. Karena itu saya tidak dapat memeriksa disposisi temuan round 1. Tidak menjalankan tes atau gate sesuai instruksi.
## Slice s2

Verdict: BLOCKED  
Summary: **[Certain]** Catatan temuan ronde pertama yang diperlukan tidak tersedia di checkout. Tanpa catatan itu, saya tidak bisa memastikan F1 dan F2 sudah diperbaiki; saya juga belum dapat mencocokkan delta dengan seluruh file terkini.

Findings:
- id: F1
  severity: high
  rule: -
  path: docs/reviews/2026-12-09-back-merge-forecast-fg-tmp-code-branch-r1.md
  evidence: File tidak ditemukan di checkout, sehingga isi dan disposisi temuan s2 F1 dan s2 F2 tidak dapat diperiksa.
  fix: Sediakan catatan ronde pertama pada path tersebut atau berikan path yang benar.

Coverage: AGENTS.md (baris 1–150), docs/product-context.md (baris 1–150), docs/modules/forecast/fg-items/README.md (termasuk BR19–BR21; AC23–AC25 tidak seluruhnya terbaca), plan (baris 1–150), backend dan frontend rule catalog (bagian awal), testing policy (baris 1–150), daftar file slice, serta chunk delta aa (baris 1–150; sisa chunk kosong). File terkini slice belum diperiksa.

Limitations: Catatan ronde pertama tidak tersedia. Karena itu, saya tidak dapat memeriksa perbaikan F1/F2. Batas satu file per perintah dan 150 baris ditaati; tes dan gate tidak dijalankan.
## Slice s3

Verdict: REVISE  
Summary: [Certain] Tiga masalah terbuka pada tampilan Forecast Sementara: beberapa sel masih dapat menampilkan Safety Stock Toko/Gudang, dan daftar menghilangkan filter horizon serta ringkasan MAPE dari layar asal. Flag sementara diteruskan ke daftar, ekspor, dan laporan; urutan Main Bottle serta identitas item juga tampak sesuai.

Findings:
- id: F1
  severity: medium
  rule: -
  path: [apps/web/src/features/forecast/components/forecast-tmp-list.tsx:136]
  evidence: Salinan hanya mengganti header `forecast-values`, sedangkan kolom tetap memakai `ForecastMonthCell` dari `columns.tsx`. Sel tersebut menampilkan `safety_addition`, label Toko/Gudang, dan detailnya bila nilai respons lebih dari nol (`forecast-month-cell.tsx:49–57, 134–138`). Ini bertentangan dengan BR19 yang mensyaratkan halaman tanpa nilai Toko dan Gudang.
  fix: Sediakan tampilan sel khusus sementara yang tidak merender rincian Toko/Gudang, termasuk pada tooltip.
- id: F2
  severity: low
  rule: -
  path: [apps/web/src/features/forecast/components/forecast-tmp-list.tsx:248]
  evidence: Salinan layar asal menampilkan kontrol Horizon, tetapi kontrol ini hanya ditampilkan ketika `fgForecastActive`. Sementara itu, `ForecastList` selalu menampilkan kontrol tersebut; BR19 hanya menghapus Finalize dan Unfinalize dari delta Sementara.
  fix: Pertahankan kontrol Horizon seperti di daftar Forecast FG asal saat Forecast nonaktif.
- id: F3
  severity: low
  rule: -
  path: [apps/web/src/features/forecast/components/forecast-tmp-list.tsx:144]
  evidence: Salinan tidak meneruskan `onMape` ke `getForecastColumns`, berbeda dari daftar asal. Akibatnya, kolom MAPE yang menjadi bagian daftar asal tidak hadir pada layar Sementara.
  fix: Pertahankan aksi dan tampilan kolom MAPE dari daftar asal.

Coverage: `AGENTS.md` dan `docs/product-context.md` dibaca; README bagian BR19–BR21 dan AC23–AC25, plan mini, BRIEF, katalog rule backend/frontend, dan testing policy diperiksa. Saya membaca lima chunk diff secara berurutan, seluruh file slice yang tercantum dalam `s3.files`, file pembanding daftar Forecast FG/RM, serta pembacaan forecast dan BOM yang relevan. File yang pengguna minta tidak dibuka dikecualikan.

Limitations: Saya tidak menjalankan Git, tes, atau gate sesuai instruksi. Saya hanya meninjau diff dan file; saya tidak memverifikasi perilaku runtime atau tampilan browser.
## Dispositions

- s1 F1 (BOM boost in `recipe-bom.shared.ts`): rejected. The BRIEF tells this branch to bring the #843 RM part in on the current staging RM code; the boost and the Toko and Gudang removal of Recommendation Sementara are that part (main PR #843 Summary). "Keep only the temporary_view plumbing" excludes a move of the BOM to the item recipe, which S3b owns. Removing the boost here would drop #843 behavior from `main` at the next `staging` → `main` release. The code reads old FG rows (`item_id: null`), as the rest of the legacy BOM does; S3b moves it (`item/slices-todo.md` §S3b).
- s2 F1: BLOCKED on the missing r1 record (author error) → r3.
- s3 F1 (month cell can show Toko/Gudang): rejected. With `temporary_view` the API returns `NO_SAFETY_ADDITION`, so `safety_addition` is 0 and `ForecastMonthCell` renders no Toko/Gudang line (`forecast-month-cell.tsx` shows it only when the value is above 0). `forecast.safety-addition.test.ts` asserts Toko 0 with the flag after 7a521dcf3. Main's Sementara list uses the same cell.
- s3 F2 (Horizon only when FG Forecast is active): rejected. The staging list `components/index.tsx:261` has the same `fgForecastActive &&` guard; the copy matches it.
- s3 F3 (no `onMape`): rejected. `onMape` does not exist in `apps/web/src` on this branch (`git grep onMape` is empty); the staging list has no MAPE action either.
