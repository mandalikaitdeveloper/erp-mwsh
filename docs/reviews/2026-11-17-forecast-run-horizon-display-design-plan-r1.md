# Review: forecast run horizon display — DESIGN+PLAN round 1

- Stage: DESIGN+PLAN (Standard, combined)
- Reviewer: codex:gpt-6.1-sol, effort high, `codex exec -s read-only` (roster answer 2026-11-17)
- Reviewed commit: `150feda30207e7cec24630a8433f21c92b493e89`
- Author: claude:opus-5.5
- Verdict: REVISE (6 medium, 2 low)

## Reviewer reply

```text
Summary: [Certain] Desain dan plan masih memiliki celah pada lifecycle job, penerapan FT05, fallback settings, dan verifikasi perubahan URL. Tidak ditemukan penambahan batas otorisasi yang bergantung pada URL.

Findings:

- id: F1
  severity: medium
  rule: FT05, FQ01
  path: docs/plans/2026-11-17-forecast-run-horizon-display.md:67
  evidence: N2 menempatkan pelaporan completion pada dialog, tetapi tidak menentukan perilaku setelah navigasi atau penutupan akibat polling gagal. `use.forecast.ts:171` menyimpan jobId secara lokal; navigasi yang melepas dialog menghilangkan pelacakan tersebut. Sebaliknya, dialog tertutup yang masih terpasang tetap melakukan polling (`run-dialog.tsx:49-50`). BR21 tidak membatasi kapan completion boleh mengubah URL.
  fix: Tentukan perilaku untuk dialog tertutup, polling gagal lalu pulih, navigasi keluar, dan kembali. Tambahkan AC serta tes transisi tersebut. Pastikan completion lama tidak mengubah halaman yang sudah ditinggalkan.

- id: F2
  severity: medium
  rule: FT05
  path: docs/modules/forecast/fg-safety-stock/README.md:139
  evidence: SOP menyatakan completion memakai terminal-state handling tanpa menyalin state melalui effect. Handling aktual berada dalam `useEffect` pada `use.forecast.ts:196-200`. Menghubungkannya langsung dengan callback yang menulis URL tetap menyalin nilai run ke state router melalui effect. Callback tidak mengubah mekanisme tersebut.
  fix: Jelaskan mekanisme completion yang digunakan dan kesesuaiannya dengan FT05. Jika diperlukan pengecualian sinkronisasi eksternal, dokumentasikan secara eksplisit beserta batas lifecycle dan deduplikasinya.

- id: F3
  severity: medium
  rule: FD03, FU04
  path: docs/modules/forecast/fg-safety-stock/ui.md:151
  evidence: States menjanjikan horizon URL, atau fallback 4, ketika settings gagal. Namun loader menunggu settings sebelum merender halaman (`apps/web/src/app/(application)/forecast/index.tsx:15-16`). Pada pembukaan langsung `/forecast?horizon=3`, kegagalan settings melempar error sebelum fallback komponen dapat berjalan. T7 tidak menjelaskan perubahan jalur kegagalan ini.
  fix: Selaraskan desain dan T7 mengenai kegagalan settings pada pembukaan langsung serta refetch. Tambahkan verifikasi perilaku tersebut. Jangan menelan error autentikasi atau otorisasi melalui fallback umum.

- id: F4
  severity: medium
  rule: FD04
  path: docs/plans/2026-11-17-forecast-run-horizon-display.md:50
  evidence: T6 mengharuskan `clearHorizon` “removes only horizon”; N1 hanya menetapkan `horizon: undefined`. Contoh: pengguna berada pada page 5, `sortBy=need_produce`, horizon URL 3, lalu menyimpan shared horizon 6. Rentang perhitungan dan urutan hasil berubah, tetapi halaman tetap 5. FD04 mengharuskan perubahan filter mereset page.
  fix: Tetapkan `clearHorizon()` sebagai patch `horizon: undefined, page: 1`. Pertahankan parameter lain dan verifikasi updater memakai search `prev` terbaru.

- id: F5
  severity: medium
  rule: FQ01, FD04, FD07
  path: docs/plans/2026-11-17-forecast-run-horizon-display.md:51
  evidence: Verifikasi T7 hanya mencakup typecheck dan pengamatan browser. Salah memilih horizon shared tetap lolos typecheck karena kedua nilai bertipe number. Jika browser tidak diizinkan, pengecualian pada T13 tidak menyediakan bukti pengganti untuk kesamaan query loader dan tabel.
  fix: Tambahkan tes logic yang menjalankan konfigurasi route atau fungsi pembentuk query aktual. Verifikasi horizon URL, horizon tanpa URL, serta kesamaan queryKey loader dan tabel. Masukkan path tes dan perintahnya ke T7.

- id: F6
  severity: medium
  rule: FD04, FQ01
  path: docs/modules/forecast/fg-safety-stock/README.md:103
  evidence: AC15 tetap menyatakan “every reader gets 6”, sedangkan BR18 mengharuskan pembaca dengan horizon URL tetap memakai nilai URL. Contoh: URL `horizon=4`, shared awal 4, kemudian pengguna lain menyimpan 6. BR18 menghasilkan 4, tetapi AC15 menghasilkan 6. T6 juga belum memverifikasi transisi ini.
  fix: Batasi AC15 pada pembaca tanpa horizon URL. Tambahkan contoh dan tes untuk horizon URL yang sama dengan shared awal, lalu shared berubah. Pastikan URL eksplisit tetap tersimpan dan horizon tampil tidak berubah.

- id: F7
  severity: low
  rule: -
  path: docs/plans/2026-11-17-forecast-run-horizon-display.md:50
  evidence: BR18 mencakup tabel, CSV, dan print. Verifikasi T6–T8 hanya menyebut tabel, dialog, serta Horizon select. Jalur report memang meneruskan `query.horizon` (`use.forecast-report.ts:12`), tetapi plan belum meminta bukti bahwa nilai hasil resolusi URL sampai ke CSV dan print.
  fix: Tambahkan verifikasi request CSV dan print menggunakan horizon serta start period dari view URL. Sebutkan tes yang sudah ada jika cakupannya mencukupi.

- id: F8
  severity: low
  rule: -
  path: docs/plans/2026-11-17-forecast-run-horizon-display.md:77
  evidence: T9 mewajibkan security evidence file sebelum hand-off FE. Namun ownership FE hanya mengizinkan path aplikasi dan tes. Ownership `docs/reviews/` berada pada QA setelah T12, sehingga tidak ada pemilik yang diizinkan menulis evidence saat T9.
  fix: Tambahkan path security evidence yang spesifik pada ownership FE. Pertahankan kepemilikan review QA untuk tahap berikutnya.

Coverage: Diff dibaca terlebih dahulu, kemudian seluruh plan pada commit `150feda30207e7cec24630a8433f21c92b493e89`. Diperiksa AGENTS.md, CLAUDE.md, product context, katalog frontend, testing policy, serta aturan desain terkait. Delta README, ui.md, dan flow.md diperiksa terhadap seluruh source yang diminta. Pemeriksaan mencakup BR18, BR21–BR23, AC16, AC18–AC21, AB7, permission matrix, status, SOP, dependency, ownership, skip details, deduplikasi jobId, polling, URL tampering, reports, dan queryKey. Path tes T6 dan T8 sesuai konfigurasi Vitest logic dan UI.

Limitations: Review bersifat statis. Tidak ada file diubah, tes atau gate dijalankan, maupun browser digunakan. Perilaku runtime dan hasil implementasi belum diverifikasi karena tahap ini DESIGN+PLAN.```

## Dispositions

| ID | Severity | Disposition | Fix |
|---|---|---|---|
| F1 | medium | accepted | BR21 names the page-open window, once per run, closed dialog and recovered polling; new AC22; N2 explains mount and unmount |
| F2 | medium | accepted | SOP FT05 row is now an explicit exception: one effect, deduplicated per `jobId`, same shape as `use.forecast.ts:196-200` |
| F3 | medium | accepted | ui.md States: a settings failure on the first load still shows the route error; the fallback applies to a later refetch only. T7 tests the rejection |
| F4 | medium | accepted | `clearHorizon` sets page 1 (N1, T6) |
| F5 | medium | accepted | T7 adds `forecast-route-loader.test.ts` (logic), pattern from the exchange rate loader test |
| F6 | medium | accepted | AC15 limited to readers without a URL horizon; AC16 adds the URL 4 / shared 6 case; T6 tests it. Lesson L174 |
| F7 | low | accepted | T6 asserts `queryParams` (read by CSV and print) carry the URL horizon and start period |
| F8 | low | accepted | FE ownership and T9 name `docs/reviews/2026-11-17-forecast-run-horizon-display-fe-security.md` |

Candidate lessons: F6 → L174 (written). F4 is covered by FD04; no new lesson.
