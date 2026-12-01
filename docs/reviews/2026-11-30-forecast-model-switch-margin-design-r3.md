# DESIGN review r3 — forecast-model-switch-margin

- Reviewed commit: `5ad9ca2db` (delta `091f48f73..5ad9ca2db`)
- Reviewer: codex (Orca 1.4.283 worker `ctx_ba3811ca8953`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `5ad9ca2db`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] F11 dan F12 sudah diperbaiki, tetapi F1 belum tuntas. Fallback legacy masih menerima run pascarilis yang terjadi pada hari rilis.

Findings:
- id: F1
  severity: medium
  rule: BR3, BR11, D-2
  path: docs/modules/forecast/model-switch-margin/data.md:47
  evidence: Kolom model_decisions_since ditetapkan sebagai "timestamp ... default the migration time". Baris 50–52 membandingkan generated_in dengan timestamp tersebut. Namun apps/api/prisma/schema.prisma:2496 mendefinisikan generated_in sebagai @db.Date. Writer juga membuang jam melalui setUTCHours(0, 0, 0, 0) dan slice(0, 10), pada rm-forecast.run.shared.ts:697–699. Skenario UTC: migrasi pada 1 Desember pukul 10.00; run November dengan FG Forecast aktif menulis THETA pukul 11.00. RM X belum memiliki decision. generated_in menjadi 1 Desember, sehingga nilai tengah malamnya lebih kecil daripada timestamp migrasi. Run Desember dalam RM mode mengambil THETA sebagai legacy, padahal run sumber terjadi sesudah rilis dan wajib diabaikan. Predicate yang sama tercantum pada README.md:202 dan flow.md:50.
  fix: Gunakan provenance legacy yang tidak kehilangan waktu, misalnya penanda saat migrasi yang dibatalkan ketika forecast ditulis ulang. Alternatifnya, tetapkan kebijakan tanggal UTC yang eksplisit dan konservatif untuk hari rilis. Selaraskan BR3, D-2, data.md, dan flow.md. Tambahkan AC untuk run FG aktif sesudah migrasi pada hari yang sama.

Coverage: SHA awal dan akhir cocok dengan 5ad9ca2db. Seluruh delta README.md, data.md, flow.md, dan ui.md diperiksa. Dispositions review r1 dan r2 dibaca; bagian target lain dibaca hanya sebagai konteks langsung. Tidak ada temuan di luar delta.
F1 putaran 2: not fixed sepenuhnya. BR3, D-2, data.md:47–52, dan flow.md:50–58 menyatakan batas legacy yang sama, tetapi presisi DATE tidak mencukupi. AC28 pada README.md:178 benar untuk 5 Desember dibandingkan rilis 1 Desember. AC28 belum mencakup kegagalan pada hari rilis.
F11 putaran 2: fixed. BR9 pada README.md:137 membatasi previous_mape pada Auto. data.md:67–69 menetapkan previous_mape null untuk MANUAL. flow.md:14 menyimpan previous_model beku tanpa MAPE. AC29 pada README.md:179 menguji THETA sebelumnya dan ETS manual. ui.md:96 memetakan AC29; baris 102–103 menampilkan null sebagai "–".
F12 putaran 2: fixed. BR8 pada README.md:136 hanya mengecualikan BR4–BR7 saat margin 0. BR3 tetap mencari dan membekukan previous_model. flow.md:24 menyatakan perilaku yang sama.
Rentang Coverage C4 dan C13 pada README.md:213,222 mencakup AC1–AC29. QA scope pada README.md:181 mencakup AC1–AC29 dan BR1–BR13.

Limitations: Pemeriksaan statis tahap DESIGN, terbatas pada delta dan bukti terkait. Implementasi perubahan serta migrasinya belum tersedia untuk diperiksa. Tes, gate, database, dan browser tidak dijalankan sesuai instruksi. api.md tidak berubah dalam delta dan tidak dibaca ulang. Tidak adanya plan pada tahap DESIGN bukan blocker.
## Dispositions (author, 2026-11-30)

- F1 (medium): accepted. Verified `generated_in` is `@db.Date` (`apps/api/prisma/schema.prisma:2496`) and every forecast upsert sets
  `updated_at = NOW()` (`rm-forecast.run.shared.ts:491`). Fix: the legacy fallback compares `rm_forecasts.updated_at` with
  `forecast_settings.model_decisions_since` (BR3, D-2, `data.md`, `flow.md`). AC28 now has the same-day case (10:00 migration,
  11:00 FG-active run → no previous model) and the legacy case (30 November → THETA). The ASSUMPTION row states that a legacy
  row changed after the release no longer counts.
