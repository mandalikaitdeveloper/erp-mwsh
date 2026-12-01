# DESIGN review r1 — forecast-model-switch-margin

- Reviewed commit: `bb0caecc0`
- Reviewer: codex (Orca 1.4.283 worker `ctx_a5bfaae9f237`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `bb0caecc0`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] Sumber model sebelumnya belum memenuhi BR3 pada periode yang dilewati, reset, atau rerun historis. Desain juga perlu memperjelas penyimpanan keputusan, perilaku margin nol, kesetaraan workbook, dan kompatibilitas pengaturan.

Findings:
- id: F1
  severity: high
  rule: BR3, D14
  path: docs/modules/forecast/model-switch-margin/flow.md:28
  evidence: BR3 mendefinisikan model dari run terakhir dengan start period lebih awal (README.md:118). D-2 menggantinya dengan baris forecast M−1 (README.md:176). Baris tersebut menyimpan hasil proyeksi, bukan identitas run. Writer mengisi seluruh horizon dengan model yang sama (rm-forecast.run.shared.ts:174–190), lalu menimpa baris yang belum final (:477–492). Contoh: September THETA dengan horizon 1; Oktober melewati RM X; November tidak menemukan baris Oktober, meskipun run September tersedia. Reset periode juga menghapus forecast (rm-forecast.reset.shared.ts:132–137), sementara keputusan sengaja dipertahankan (data.md:76). Selain itu, run Oktober setelah run November dapat mengganti baris Oktober. Rerun November kemudian memakai incumbent berbeda, bertentangan dengan janji BR3. Pembacaan sebelum chunk juga tidak dilindungi lock yang baru diambil setelah kalkulasi (:622–685, :711–728).
  fix: Simpan provenance run per RM, termasuk pilihan manual. Pilih run terdahulu sesuai urutan periode yang disepakati. Bekukan referensi incumbent untuk rerun periode yang sama. Definisikan fallback data lama, reset, skipped RM, dan finalisasi. Lindungi pembacaan/versi incumbent terhadap run paralel. Tambahkan AC untuk setiap skenario tersebut.

- id: F2
  severity: medium
  rule: BR9, D03, D12
  path: docs/modules/forecast/model-switch-margin/flow.md:49
  evidence: Flow memasangkan upsert forecast dan keputusan tanpa syarat hasil persistensi. Writer existing melewati FINALIZED dan mengembalikan hanya baris yang benar-benar ditulis (rm-forecast.run.shared.ts:492–498). Desain tidak menentukan perlakuan keputusan ketika anchor M final, tetapi bulan horizon lainnya masih berhasil ditulis. Contoh: November final memakai THETA; run ulang memilih ETS; forecast November tetap THETA, tetapi keputusan November dapat terganti menjadi ETS. Keputusan itu tidak lagi menjelaskan model tersimpan.
  fix: Kaitkan penyimpanan keputusan dengan keberhasilan write anchor M, menggunakan hasil RETURNING di transaksi yang sama. Tentukan hasil untuk anchor final atau RM yang dilewati. Tambahkan AC bahwa rerun tidak mengganti keputusan model periode final.

- id: F3
  severity: medium
  rule: BR8
  path: docs/modules/forecast/model-switch-margin/flow.md:20
  evidence: BR8 dan workbook menyatakan margin 0 mematikan aturan. Workbook memilih MIN MAPE langsung ketika F14=0 (/tmp/forecast-model-switch-margin/workbook-excerpt.md:15–17). Flow tetap mempertahankan incumbent ketika selisih sama dengan nol. Contoh: incumbent THETA=10, SMA=10, margin=0. Flow memilih THETA, sedangkan pemilihan tanpa margin memilih SMA menurut CONCRETE_MODELS (forecast.engine.ts:238–247, :366–370). AC8 hanya mencakup selisih positif.
  fix: Tambahkan cabang margin=0 yang menggunakan pemilihan existing, termasuk urutan tie. Definisikan reason untuk kasus ini. Tambahkan AC incumbent berbeda dari kandidat pertama dengan MAPE yang sama.

- id: F4
  severity: medium
  rule: BR2, module-documentation rule 10
  path: docs/modules/forecast/model-switch-margin/flow.md:27
  evidence: Desain menyebut scoring setiap bulan dari bulan pertama dan menyatakan mengikuti workbook. Workbook memberi APE 100% ketika forecast metode kosong (workbook-excerpt.md:23). rollingMetrics justru mulai pada index 1 (forecast.engine.ts:278–288). Contoh MA3 dengan dua bulan aktual [100,100]: workbook memasukkan APE bulan pertama 100 dan bulan kedua 0, sehingga MAPE 50. Engine mengabaikan bulan pertama dan menghasilkan MAPE 0. AC7 mempertahankan fallback engine untuk satu bulan, tetapi pengecualian terhadap workbook tidak dinyatakan. Batas training 14 bulan juga perlu dibedakan dari jendela evaluasi enam bulan.
  fix: Nyatakan kebijakan warm-up dan training secara eksplisit. Pilih apakah ERP mempertahankan pengecualian bulan pertama atau mengikuti penalti workbook. Selaraskan BR2, BR12, flow, dan AC. Tambahkan contoh numerik untuk riwayat pendek dan lebih dari 14 bulan.

- id: F5
  severity: medium
  rule: H06
  path: docs/modules/forecast/model-switch-margin/api.md:39
  evidence: Default request 2 disebut kompatibel, tetapi membuat field yang dihilangkan menjadi perintah menulis 2. Klien lama membentuk payload dengan daftar field eksplisit (global-settings-panel.tsx:32–43). Service mem-parse request sebelum menyimpan pengaturan (settings.service.ts:191–213). Contoh: admin baru menyimpan margin 7; tab klien lama menyimpan perubahan lead time tanpa auto_switch_margin; default request mengganti margin menjadi 2. Optional history snapshot sudah kompatibel dengan pola existing history.schema.ts:20–33; masalahnya adalah semantik request.
  fix: Bedakan field absent dari nilai eksplisit. Pertahankan margin tersimpan ketika request lama tidak membawa field tersebut. Terapkan default 2 pada pembuatan singleton/migrasi. Tambahkan AC kompatibilitas klien lama setelah margin diubah.

- id: F6
  severity: medium
  rule: BR9, DS-T02
  path: docs/modules/forecast/model-switch-margin/ui.md:89
  evidence: Flow membandingkan empat desimal agar nilai tersimpan menjelaskan keputusan (flow.md:30), tetapi dialog hanya menampilkan dua desimal. Contoh: incumbent 18.0049, best 16.0000, margin 2 menghasilkan reason MARGIN. Dialog menampilkan 18,00%, 16,00%, dan margin 2, sehingga tampak bertentangan dengan AC3. Kasus threshold 15 dan incumbent 15.0001 juga tampak sama dengan ambang setelah pembulatan tampilan.
  fix: Sediakan presisi pembanding melalui tampilan, detail, atau tooltip yang dapat diakses keyboard. Nyatakan aturan pembulatan dan perbandingan selisih. Tambahkan AC untuk nilai tepat di sekitar batas empat desimal.

- id: F7
  severity: medium
  rule: J01, H05
  path: docs/modules/forecast/model-switch-margin/flow.md:57
  evidence: Klaim targeted run berjalan dalam request tidak sesuai kode. POST selalu memanggil enqueueHandler (run.route.ts:12–21), lalu runService.enqueue dan mengembalikan 202 (run.controller.ts:9–16). run.service.ts:93–95 juga mengantre request dengan rm_slug. Queue membuat jobId UUID untuk targeted run (run.queue.ts:40–45). Targeted run hanya tidak memakai global lock; ia tetap berjalan di worker.
  fix: Gambar kedua jenis run melalui queue dan worker. Jelaskan perbedaan global lock dan jobId. Pertahankan response 202 serta polling status untuk keduanya.

- id: F8
  severity: medium
  rule: docs/conventions/discovery.md §1.4, module-documentation rule 2
  path: docs/modules/forecast/model-switch-margin/README.md:68
  evidence: Desain menambah auto_switch_margin ke snapshot audit, tetapi tidak mencatat consumer snapshot yang terdampak. history-snapshot-diff.tsx:49–62 memakai daftar field SETTINGS eksplisit, bukan renderer generik. Penambahan schema dan snapshot saja membuat perubahan margin tersimpan dalam audit, tetapi tidak terlihat pada before/after Riwayat Pengaturan. ui.md hanya mencakup Auto card dan dialog keputusan RM.
  fix: Tambahkan history-snapshot-diff.tsx sebagai affected caller. Tentukan tampilan margin sebelum/sesudah serta nilai absent pada snapshot lama. Cantumkan elemen UI dan AC untuk perubahan margin saja.

- id: F9
  severity: low
  rule: module-documentation rule 10
  path: docs/modules/forecast/model-switch-margin/README.md:52
  evidence: Klaim RM_ENGINE dipakai untuk RM non-Others ketika FG Forecast nonaktif melewatkan pengecualian grup anchor. Kode yang dikutip menggunakan !rm.is_others && (fgForecastActive || sourceEntry?.anchor) untuk memilih FG_BOM (rm-forecast.read.shared.ts:658–660). Dengan FG Forecast nonaktif dan anchor valid, Recommendation tetap memakai FG_BOM.
  fix: Sebutkan pengecualian anchor dalam Codebase findings dan batas dampak. Jelaskan bahwa keputusan engine RM tersebut tidak mengubah kebutuhan Recommendation yang bersumber dari anchor.

- id: F10
  severity: low
  rule: BR1, BR2
  path: docs/modules/forecast/model-switch-margin/README.md:175
  evidence: BR1 membatasi BR2–BR7 pada model Auto (README.md:116). D-1 dan flow.md:32 kemudian menerapkan jendela enam bulan kepada model manual “in the BR1 mode”. Mode yang didefinisikan flow.md:8 secara eksplisit mensyaratkan Auto, sehingga kasus manual tidak termasuk di dalamnya. Tidak ada AC yang mengunci perubahan window manual.
  fix: Pisahkan applicability jendela scoring dari applicability pemilihan Auto. Nyatakan pengecualian manual di BR2 atau aturan tersendiri. Tambahkan AC bahwa model manual tetap dipakai dengan MAPE enam bulan.

Coverage: Commit bb0caecc0 dikonfirmasi sebelum dan sesudah pembacaan. Dibaca: AGENTS.md, CLAUDE.md, docs/product-context.md, prompt review, start-feature, dan bagian desain module-documentation. Kelima dokumen target diperiksa seluruhnya, termasuk BR1–BR12, AC1–AC17, abuse cases, SOP decisions, status, consumer endpoint, sumber data UI, permission matrix, dan QA scope. Tidak ada plan yang diwajibkan pada tahap ini.

Kode diperiksa: forecast.engine.ts; prepareRmRunCandidates, getRunSetting, runRmForecast, processRmRunChunk; pembacaan FG_BOM/RM_ENGINE; caller FG dan Prodev; service/controller/route settings; route RM; service/controller/route dan queue/worker run; reset RM; seluruh schema settings dan history; bagian relevan schema RM; enum dan permission forecast; model ForecastSetting, RMForecast, RawMaterial, ForecastModel; migrasi period check; EngineSettingsSection, columns, RowActions; global-settings-panel dan history-snapshot-diff. Seluruh caller produksi runForecastEngine ditemukan melalui rg. Tidak ditemukan engine alternatif yang perlu dibangun ulang.

Katalog backend dan frontend diterapkan pada desain, termasuk aturan kontrak, transaksi, lock, constraint, permission, data layer, dan presentasi. DS-F/G/O/B/M/W/T diperiksa pada bagian UI yang berubah. Constraint periode existing benar: bulan 1–12 dan tahun 2000–2100. Unique key dan indeks yang direncanakan mendukung pembacaan satu RM. Snapshot optional dan response settings yang tidak strict tidak menunjukkan masalah parsing klien lama. BR12 diperiksa sebelum BR4 dalam flow; pada aktual dan prediksi finite, kandidat berbagi ketersediaan MAPE karena memakai aktual yang sama.

Sumber praktik diperiksa: [SAP Automatic Model Selection](https://help.sap.com/saphelp_SCM700_ehp01/helpdata/en/a1/2dc95360267614e10000000a174cb4/content.htm?no_cache=true) mendukung trigger kualitas dan periode stabilitas. [MLDAS](https://arxiv.org/pdf/2604.14957) mendukung penggunaan dwell time dan minimum improvement untuk mencegah osilasi.

### Coverage (owasp.md)
- Idempotency: n/a: perubahan tidak memposting stok, uang, atau dokumen; rerun forecast memakai upsert per RM/periode.
- Race conditions: found: F1 dan F2; unique key menghindari duplikasi, tetapi tidak menyelesaikan validitas incumbent dan keputusan periode final.
- N+1: not found: input run dibaca secara batch dan writer forecast existing memakai bulk SQL. Endpoint history dibatasi satu RM. Desain belum menentukan implementasi writer keputusan; batch wajib dipertahankan.
- A01 Access control / API1 / API5 / API7: not found: permission settings/run/history cocok dengan registry; scope global dinyatakan; unknown/deleted RM menghasilkan 404; tidak ada URL input. Isolasi tenant n/a menurut S09.
- A02 Misconfiguration / API8: n/a: desain tidak mengubah CORS, header, cookie, konfigurasi runtime, atau route debug.
- A03 Supply chain: n/a: tidak ada dependensi baru atau perubahan manifest.
- A04 Cryptography: n/a: tidak ada perubahan secret, password, key, token, atau TLS.
- A05 Injection: not found: schema membatasi slug dan angka; query existing memakai parameter terikat. Tidak ada sort dinamis, HTML mentah, ekspor, atau header baru dalam desain.
- A06 Insecure design / API6: found: F1–F5 memuat skenario integritas dan kompatibilitas. AB1–AB5 diperiksa; nilai keputusan dihitung server.
- A07 Authentication / API2: n/a: desain memakai route application existing dan tidak mengubah jenis credential, login, atau refresh.
- A08 Data integrity: found: F1 dan F2; snapshot settings dan keputusan direncanakan dalam transaksi. Keputusan didefinisikan sebagai hasil periode yang dapat diganti, bukan audit append-only. Tidak ada callback atau enqueue setelah mutasi DB baru; gap outbox existing tidak diubah.
- A09 Logging and alerting: not found: log settings existing dan log worker tetap digunakan; payload baru tidak memuat secret atau data pribadi. Alerting operasional tidak termasuk desain.
- A10 Exceptional conditions: not found: UI menetapkan loading, empty, error, dan 404; API menetapkan 401/403/404/422. Tidak ada usulan mengekspos stack trace. Penyimpanan keputusan saat write ditolak perlu F2.
- API3 Object properties: not found: keputusan, MAPE, incumbent, dan chosen model dihitung server; client hanya mengirim pengaturan dan input run existing.
- API4 Resource consumption: not found: history maksimal 36 baris, slug maksimal 150 karakter, horizon existing maksimal 12, kandidat engine tetap delapan, dan evaluasi dibatasi enam bulan. Jalur worker targeted perlu koreksi F7. Gap statement_timeout/pool timeout existing tidak diklaim selesai.
- API9 Inventory: not found: endpoint baru tercatat di api.md dan memiliki consumer dialog; endpoint settings/run memiliki consumer screen/job. Tidak ada route publik atau integration baru. Pembaruan Postman belum dapat diverifikasi karena implementasi belum dimulai.
- API10 Third-party APIs: n/a: desain tidak menambah konsumsi API eksternal; workbook adalah sumber requirement, bukan input runtime.

Limitations: Review bersifat statis pada tahap DESIGN. Tidak ada file yang dibuat, diubah, atau dihapus. Tes, gate, database, browser, dan CodeGraph init/sync tidak dijalankan. Implementasi schema, migration, endpoint history, dan UI baru belum tersedia. Workbook asli tidak diperiksa; bukti workbook berasal dari excerpt yang diberikan. PDF paten USPTO dan salinan Google Patents tidak dapat diakses; kutipan paten tidak dipakai untuk menentukan temuan.
## Dispositions (author, 2026-11-30)

Each finding was checked against the code before the fix. BR changes (F1, F4) went to the user
first (L022); the user answered in README → Clarifications → Session 2026-11-30 (design review r1).

- F1 (high): accepted. Verified `rm-forecast.reset.shared.ts:125-137` (reset deletes `rm_forecasts`) and the
  horizon or skip gap. Fix: BR3 now reads the decisions table (Auto and manual runs in the RM mode), falls back to
  `rm_forecasts` M−1 only for data before this change, ignores runs with FG Forecast active, and freezes the previous
  model at the first run of M (user). Concurrency: the chunk re-reads the previous model under the RM row lock and
  skips a changed RM (D14, AB5). New AC9 (rewritten), AC18–AC21. `flow.md` → Previous model, Write and concurrency.
- F2 (medium): accepted. Verified `rm-forecast.run.shared.ts:492-498` (`FINALIZED` skipped, `RETURNING`). Fix: BR9 and
  D-4, a decision only for an RM whose month-M row was returned; AC22.
- F3 (medium): accepted. Fix: BR8, margin 0 is the current pick with candidate-order ties, reason `MARGIN_OFF`; AC8
  rewritten as the tie case.
- F4 (medium): accepted. User chose the ERP way (no warm-up penalty). Fix: BR2 states the points, the 14-month
  history, and the short-history rule; AC11 arithmetic corrected (23.33); AC27.
- F5 (medium): accepted. Verified `global-settings-panel.tsx:32-43`. Fix: request field optional without a default,
  absent keeps the stored value (BR8, H06); `FORECAST_AUTO_SWITCH_MARGIN_DEFAULT` in `@erp/shared`; AC25.
- F6 (medium): accepted. Fix: BR13, comparison at 2 decimals; the decision stores and the dialog shows those values;
  AC24.
- F7 (medium): accepted. Verified `run.service.ts:93`. Fix: `flow.md` shows both runs queued with their locks; `api.md`
  run row 202.
- F8 (medium): accepted. Verified `history-snapshot-diff.tsx:49-62`. Fix: Codebase findings, `ui.md` Riwayat
  Pengaturan element, AC26.
- F9 (low): accepted. Fix: anchor exception in Codebase findings.
- F10 (low): accepted. Fix: BR1 and BR2 state the manual case; AC23.

Candidate lessons: F1 (a forecast row is not a run record) is recorded in the fix commit as a lesson.
