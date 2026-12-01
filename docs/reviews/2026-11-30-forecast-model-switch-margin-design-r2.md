# DESIGN review r2 — forecast-model-switch-margin

- Reviewed commit: `091f48f73` (delta `bb0caecc0..091f48f73`)
- Reviewer: codex (Orca 1.4.283 worker `ctx_b70f38d5f487`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `091f48f73`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] Delta memperbaiki sebagian besar temuan putaran pertama, tetapi F1 belum tuntas pada fallback tanpa decision. Masih ada ketidakjelasan sumber MAPE dalam keputusan manual dan pengecualian BR3 saat margin nol. Tidak ada file yang diubah; perbaikan desain masih diperlukan.

Findings:
- id: F1
  severity: medium
  rule: BR3, BR11, module-documentation rule 10
  path: docs/modules/forecast/model-switch-margin/flow.md:50
  evidence: Cabang fallback hanya memeriksa "rm_forecasts ... at M−1 with a concrete model", lalu memakai model_used. README.md:131 melarang run dengan FG Forecast aktif menjadi sumber incumbent. data.md:49–51 menyamakan ketiadaan decision dengan data legacy. Skenario setelah rilis: RM X belum memiliki decision; Oktober berjalan dengan FG Forecast aktif dan menyimpan THETA; November berjalan dalam RM mode. Cabang tersebut mengambil THETA dari Oktober, walaupun Oktober wajib diabaikan. Writer existing menulis forecast dalam kedua mode (rm-forecast.run.shared.ts:470–498), sedangkan RMForecast tidak menyimpan mode FG aktif (schema.prisma:2477–2507). AC21 hanya menguji RM yang sudah memiliki decision September, sehingga tidak mencakup jalur ini.
  fix: Tetapkan bukti kelayakan fallback legacy dan gunakan bukti itu dalam flow serta aturan data. Ketiadaan decision saja tidak cukup. Tambahkan AC untuk run FG aktif tanpa decision terdahulu. Pertahankan keputusan pengguna tentang sumber decisions dan incumbent yang dibekukan.
- id: F11
  severity: medium
  rule: BR2, BR9
  path: docs/modules/forecast/model-switch-margin/flow.md:14
  evidence: Tabel manual menentukan scoring "the chosen model" saja; README.md:130 menyatakan aturan yang sama. Namun BR9 (README.md:137) mewajibkan frozen previous model beserta "its MAPE now" pada setiap run, termasuk manual. Skenario: decision September memilih THETA; Oktober memilih ETS secara manual. Scoring ETS menghasilkan chosen_mape, tetapi tidak menghasilkan previous_mape THETA untuk Oktober. Tidak ada pengecualian manual bagi previous_mape di data.md:65–67; API dan dialog tetap mengeksposnya.
  fix: Tentukan apakah run manual juga menghitung MAPE incumbent, atau menyimpan previous_mape null secara eksplisit. Selaraskan BR2, BR9, flow, aturan data, dan tampilan. Tambahkan AC manual dengan model sebelumnya berbeda dari model yang dipilih.
- id: F12
  severity: low
  rule: BR3, BR8, BR9
  path: docs/modules/forecast/model-switch-margin/README.md:136
  evidence: BR8 menyatakan margin 0 membuat "BR3–BR7 do not apply". BR3 mencakup pembekuan incumbent, sedangkan BR9 tetap mewajibkan incumbent beku pada setiap run. Contoh: Oktober THETA; run pertama November memakai margin 0; Oktober kemudian berubah menjadi SMA; November diulang dengan margin 2. BR3 dan BR9 memerlukan incumbent THETA, tetapi pengecualian BR8 dapat dibaca sebagai izin melewati pembekuan pada run pertama.
  fix: Batasi pengecualian margin 0 pada aturan pemilihan BR4–BR7. Tegaskan bahwa sumber dan pembekuan BR3 tetap berlaku untuk pencatatan keputusan.

Coverage: SHA awal dan akhir adalah 091f48f73; working tree bersih. Delta kelima dokumen diperiksa terhadap review r1 dan bagian Dispositions. Bagian di luar delta dibaca hanya sebagai konteks langsung bagi pemeriksaan yang diminta; tidak ada temuan baru di luar delta.

Angka AC1–AC27 diperiksa terhadap BR2, BR13, dan urutan kandidat forecast.engine.ts:238–247. Selisih AC1–AC5, tie AC8, rerun AC9–AC10, rata-rata AC11, pengecualian nol AC12, presisi AC16/AC24, serta hitungan AC27 sesuai aturan tertulis. AC11 menghasilkan 10.00 untuk enam titik terakhir dan 23.33 untuk sembilan titik. AC27 menghasilkan tiga titik dari empat bulan, serta enam titik evaluasi dari histori empat belas bulan. AC23 masih memiliki celah pencatatan manual pada F11.

Status temuan putaran pertama:
- F1: not fixed sepenuhnya. Sumber decisions, pembekuan, reset, skip periode, dan pemeriksaan ulang di bawah lock sudah dinyatakan (README.md:131, :168–171, :196; flow.md:42–59, :79–91). Fallback masih memiliki celah yang dilaporkan pada F1.
- F2: fixed. BR9, D-4, dan AC22 membatasi keputusan pada anchor M yang dikembalikan RETURNING (README.md:137, :172, :202; flow.md:80–89). Cocok dengan writer rm-forecast.run.shared.ts:470–498.
- F3: fixed untuk pemilihan. BR8, AC8, cabang MARGIN_OFF, enum, dan label konsisten (README.md:136, :158; flow.md:23–24; data.md:57–63; ui.md:108). Ambiguitas pembekuan tersisa dicatat terpisah pada F12.
- F4: fixed. Warm-up ERP, tanpa penalti 100%, histori empat belas bulan, enam titik terakhir, dan histori pendek dinyatakan (README.md:130, :161, :177, Clarifications sesi review r1; flow.md:36–37). Cocok dengan rollingMetrics yang mulai pada indeks 1 dan konstanta FORECAST_HISTORY_MONTHS.
- F5: fixed. Request optional tanpa default mempertahankan nilai tersimpan; default bersama bernilai 2; AC25 menguji klien lama (README.md:136, :175, :197; api.md:39–41; ui.md:52, :62–63). Diperiksa terhadap schema settings, updateGlobalSettings:186–215, serta field list dan submit GlobalSettingsPanel.
- F6: fixed. BR13, AC24, API, penyimpanan, dan dialog memakai dua desimal yang sama (README.md:141, :174; api.md:25; data.md:67, :95; ui.md:102–104). Perbandingan 18.004 → 18.00 terhadap 16.00 menghasilkan keputusan mempertahankan model.
- F7: fixed. Run global dan targeted sama-sama queue → worker → polling, dengan response 202 (api.md:13; flow.md:71–75, :97–99). Diperiksa terhadap route, controller, service, queue, dan worker run. Lock global dan UUID targeted sesuai kode.
- F8: fixed. Affected caller history-snapshot-diff.tsx tercatat. Elemen Riwayat Pengaturan, before/after margin, nilai absent, dan AC26 tersedia (README Codebase findings; README.md:176; ui.md:65–72).
- F9: fixed. Pengecualian valid anchor group tercatat dalam Codebase findings. Cocok dengan ekspresi !rm.is_others && (fgForecastActive || sourceEntry?.anchor) pada rm-forecast.read.shared.ts:660.
- F10: fixed untuk applicability window. BR1/BR2, tabel RM mode, dan AC23 kini memasukkan model manual (README.md:129–130, :173; flow.md:8–14). Perluasan pencatatan keputusan manual menimbulkan F11.

Pemeriksaan tambahan mencakup prepareRmRunCandidates, processRmRunChunk, concurrent-skip, bulk upsert RETURNING, reset periode, constraint dan enum data, alasan keputusan dan label UI, istilah RM mode, serta cakupan QA AC1–AC27/BR1–BR13. Katalog backend, frontend, aturan DS-T02, dan bagian screen/messages/wording diterapkan pada delta.

Coverage (owasp.md):
- Idempotency: n/a: delta tidak menambah posting stok, uang, atau dokumen; keputusan memakai unique key per RM/periode.
- Race conditions: not found: desain menambah pembacaan ulang incumbent di bawah RM row lock dan pembatasan write berdasarkan RETURNING; pemeriksaan ini statis.
- N+1: not found: flow mensyaratkan query incumbent secara batch dan pemeriksaan ulang per chunk.
- A01 Access control / API1 / API5 / API7: not found: delta mempertahankan permission settings/run/history dan tidak menambah URL input; tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: delta tidak mengubah konfigurasi runtime, CORS, cookie, atau route debug.
- A03 Supply chain: n/a: tidak ada perubahan dependensi.
- A04 Cryptography: n/a: tidak ada perubahan credential atau kriptografi.
- A05 Injection: n/a: delta desain tidak menambah SQL dinamis, HTML mentah, ekspor, atau header.
- A06 Insecure design / API6: found: F1 dan F11 menunjukkan celah aturan provenance dan kelengkapan keputusan.
- A07 Authentication / API2: n/a: autentikasi tidak berubah.
- A08 Data integrity: found: F1 dan F11; guard anchor FINALIZED pada F2 sudah diperbaiki.
- A09 Logging and alerting: n/a: delta mempertahankan log run/settings existing dan tidak menambah payload sensitif.
- A10 Exceptional conditions: not found: state UI dan perilaku FINALIZED/reset diperiksa; tidak ada jalur error baru pada delta.
- API3 Object properties: not found: keputusan tetap dihitung server; request run tidak menerima incumbent atau MAPE.
- API4 Resource consumption: not found: histori dibatasi 36 periode, scoring enam titik dari histori empat belas bulan, dan run tetap dalam worker.
- API9 Inventory: not found: endpoint run, response 202, dan consumer history/settings konsisten pada delta.
- API10 Third-party APIs: n/a: tidak ada API eksternal baru; workbook hanya menjadi bukti requirement.

Limitations: Review statis tahap DESIGN; implementasi baru belum tersedia. Tes, gate, database, browser, dan pembuatan indeks CodeGraph tidak dijalankan. Workbook asli tidak tersedia; pemeriksaan memakai excerpt yang diberikan. Tidak ada plan pada tahap ini, dan itu bukan blocker.
## Dispositions (author, 2026-11-30)

- F1 (medium): accepted. Verified: the RM run writes `rm_forecasts` in both FG Forecast modes (`rm-forecast.run.shared.ts:470-498`) and
  `RMForecast` stores no mode (`apps/api/prisma/schema.prisma`). Fix: the fallback reads only a row whose `generated_in` is before
  `forecast_settings.model_decisions_since`, which the migration sets (BR3, D-2, `data.md`, `flow.md`); AC28. This implements the
  user's answer "data sebelum fitur ini". New ASSUMPTION: a legacy row counts whatever mode produced it (the mode is not stored).
- F11 (medium): accepted. Fix: a manual decision stores the frozen previous model without its MAPE (BR9, `data.md`, `flow.md`); AC29.
- F12 (low): accepted. Fix: BR8 limits the margin-0 exception to BR4–BR7; BR3 still finds and freezes the previous model.
