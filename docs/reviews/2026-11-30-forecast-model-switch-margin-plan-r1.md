# PLAN review r1 — forecast-model-switch-margin

- Reviewed commit: `0bc326627`
- Reviewer: codex (Orca 1.4.283 worker `ctx_8e7b5092b640`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `0bc326627`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] Review PLAN pada 0bc326627 menemukan empat temuan medium dan satu low. Dependensi track, roster, serta perintah tes terarah sudah sesuai, tetapi kompatibilitas lock dan bukti verifikasi perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: H04, H06, L212
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:78
  evidence: N1 menganggap response optional cukup menjaga kompatibilitas lock; konversi server menunggu T9. Namun settings.service.ts:95–98 menyebarkan seluruh Prisma row melalui "...row". Kolom Decimal baru ikut keluar, walaupun tipe parameter tidak mencantumkannya. Skenario: T4 selesai, T9 belum berjalan → GET settings mengirim auto_switch_margin sebagai string "2". Parser ResponseForecastSettingSchema yang baru menolak string pada field number optional. Parser dipanggil oleh apps/web/src/features/forecast/settings/settings.service.ts:100–115 untuk GET, PUT global, dan PUT horizon. Optional hanya menerima field yang absen; sifat non-strict tidak mengabaikan tipe salah pada field yang dikenal. Typecheck T4 tidak mendeteksi kegagalan runtime ini.
  fix: Rencanakan kompatibilitas serialisasi sebelum fork SHA dilepas. Gunakan mapper eksplisit pada tahap prasyarat yang memiliki owner, atau kontrak transisi yang menormalisasi bentuk wire lama. Tambahkan Verification yang mem-parse JSON response nyata dari commit lock, sebelum T9.

- id: F2
  severity: medium
  rule: D06, H07
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:47
  evidence: T4 memakai check:parity untuk enum baru sesuai data.md. Namun docs/modules/forecast/model-switch-margin/data.md:60 memasangkan ForecastModelDecisionReason dengan FORECAST_MODEL_DECISION_REASONS. scripts/parity/enum-parity.ts:12 hanya menghapus underscore dan mengubah huruf menjadi kapital. Akhiran REASON dan REASONS tetap berbeda. Baris 42–45 dan 56–57 memasukkan keduanya ke skipped, bukan mismatches. scripts/check-parity.ts:40 menghitung mismatches saja. Skenario: shared kehilangan MANUAL atau memiliki nilai tambahan → check:parity tetap hijau untuk pasangan ini.
  fix: Rencanakan export kanonis dengan nama yang cocok, misalnya FORECAST_MODEL_DECISION_REASON. Alias plural dapat dipertahankan bila diperlukan. Sesuaikan referensi docs dan Verification T4 agar pasangan tersebut terbukti diperiksa.

- id: F3
  severity: medium
  rule: D13, backend-database Migration workflow, testing-policy Prisma migrations
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:47
  evidence: T4 menjalankan test:migration, tetapi tidak mencantumkan file tes migrasi baru atau perubahan tes migrasi. Tidak ada task lain yang menulisnya. Ownership contract pada :120 melarang apps/api/src; ownership BE pada :121 hanya mengizinkan src/test/forecast untuk tes. Karena itu, tidak ada owner untuk src/test/migration. Migrasi menambah CHECK, unique key, cascade, default margin, dan timestamp pembatas legacy. Skenario: SQL melupakan CHECK model konkret → deploy, shared tests, dan suite migrasi lama dapat tetap lulus. Prisma tidak mendeklarasikan CHECK tersebut, sehingga generate tidak membuktikannya.
  fix: Tambahkan task dan ownership untuk tes migrasi perubahan ini. Tetapkan owner BE bila contract lock tetap melarang src. Verifikasi default, timestamp, unique key, cascade, serta penolakan nilai ilegal pada tabel nyata. Cantumkan path tes dan perintahnya secara eksplisit.

- id: F4
  severity: medium
  rule: T13, docs/conventions/testing-policy.md Golden fixtures
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:50
  evidence: T7 mengubah kalkulasi MAPE, pembulatan, dan keputusan model yang memengaruhi rekomendasi pembelian. AC1–AC8, AC11–AC12, dan AC24 memberi contoh bisnis beserta batas numeriknya. Namun T7 hanya mencantumkan forecast.engine.test.ts; seluruh plan tidak mencantumkan golden fixture atau runner. Ownership BE pada :121 juga tidak mencakup src/test/golden. testing-policy.md:78 mewajibkan golden fixture untuk kalkulasi kritis dengan contoh bisnis yang disetujui. Skenario: batas 18.004 dibulatkan atau dibandingkan secara keliru → tidak ada fixture bisnis dengan approval dan langkah perhitungan yang diwajibkan T13.
  fix: Tambahkan set JSON dan runner golden untuk kalkulasi ini, beserta owner dan Verification. Catat expected values dari aturan bisnis, intermediate rounding, approver, tanggal, dan alasan. Sertakan boundary, missing_data, rounding, serta large_value sesuai T13.

- id: F5
  severity: low
  rule: D09, T09
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:53
  evidence: T10 menambah list riwayat; N3–N4 menambah pembacaan previous model. T09 pada .agents/skills/backend-dev-flow/references/rules/testing.md:144–146 meminta review loop query, EXPLAIN ANALYZE, dan catatan "T09 helper missing". Plan tidak mencantumkan ketiganya sebagai Verification atau keterbatasan. Batas response 36 tidak membuktikan biaya query pada RM dengan riwayat panjang. Tidak ditemukan N+1 baru yang sudah terbukti; temuan ini adalah kekurangan rencana pemeriksaannya.
  fix: Tambahkan catatan T09 dan review bentuk batch untuk 1 serta banyak RM. Rencanakan EXPLAIN ANALYZE untuk query previous model dan model-history pada data representatif.

Coverage: Seluruh plan T1–T23, N1–N5, Ownership, Execution Context, serta Ledger diperiksa. README, api.md, data.md, flow.md, dan ui.md dibaca sebagai input desain. Pemetaan AC1–AC29, AB1–AB5, dan BR1–BR13 diperiksa terhadap Verification dan QA. Pemeriksaan mencakup AGENTS.md, CLAUDE.md, flow §5–§7, feature-plan Task rules/Ownership/Checklist, orchestrator O4/O5, dan roster §1–§6. PENDING untuk mode, environment, base, contract, serta fork masih sesuai tahap sebelum start bundle. Keluarga reviewer berbeda dari penulis dan executor.

Kode yang diperiksa mencakup forecast.engine.ts; rm-forecast.run.shared.ts; rm-forecast.route.ts; rm/history/*; bagian settings.service.ts yang membaca, menyimpan, memetakan, dan mengaudit global settings; shared settings.schema.ts, history.schema.ts, dan enums.ts. Frontend mencakup rm.service.ts, rm.queries.ts, use.rm.ts, columns.tsx, column-cells.tsx, index.tsx, engine-settings-section.tsx, global-settings-panel.tsx, dan history-snapshot-diff.tsx. Referensi tambahan mencakup rm-forecast.db.shared.ts, settings service frontend, mapper response, parity scripts, testing policy, T-rules, backend-database, dan ADR 0019.

Package scripts API/web/shared, test-parallel.ts path handling, serta glob Vitest logic/UI diperiksa. Perintah scoped API menerima beberapa path. use.rm.test.tsx masuk test:logic; component .test.tsx masuk test:ui. Penelusuran fixture ResponseForecastSettingDTO dan auto_mape_threshold pada apps/web/src/test dan apps/api/src/test dilakukan. Field optional tidak memaksa perubahan fixture literal; F1 menyangkut serialisasi Prisma nyata. setup.ts:121–129 diperiksa: reset membuat ulang settings dan penghapusan rawMaterial akan cascade. N3 sudah mengatur cutoff eksplisit untuk AC20/AC28.

### Coverage (owasp.md)
- Idempotency: not found: AC17/AC19 dan N4 merencanakan satu row per RM/periode, upsert, serta previous_model yang tetap. Tidak ada mutasi stok, uang, atau dokumen baru yang membutuhkan idempotency_key S11.
- Race conditions: not found: N4 dan AB5 mencakup lock RM, pembacaan ulang previous model, concurrent skip, unique key, dan held-lock test. AC22 mengaitkan keputusan dengan RETURNING bulan M.
- N+1: found: kekurangan Verification T09 pada F5. N3/N4 merencanakan batch read dan satu statement upsert; T13 merencanakan exact apiFetch call.
- A01 Access control / API1 / API5 / API7: not found: key settings/read/run, 401/403, serta 404 RM hilang atau soft-deleted tercakup. Tidak ada URL masukan pengguna. Isolasi tenant n/a: S09.
- A02 Misconfiguration / API8: n/a: plan tidak mengubah CORS, header, autentikasi transport, atau konfigurasi server. Gap CSP frontend yang ada berada di luar perubahan.
- A03 Supply chain: n/a: tidak ada perubahan dependency, package script, atau lockfile.
- A04 Cryptography: n/a: tidak ada perubahan secret, password, token, cookie, atau terminasi TLS.
- A05 Injection: not found: N4 memakai tagged SQL/unnest; endpoint baru tidak menerima sort atau SQL pengguna. Dialog memakai rendering React. Tidak ada export, print, atau sheet baru.
- A06 Insecure design / API6: not found: AB1–AB5, margin bounds, keputusan yang dihitung server, dan pembatasan mode direncanakan. F3/F4 mencatat kekurangan bukti invariannya.
- A07 Authentication / API2: n/a: tidak ada perubahan login, refresh, credential type, atau session.
- A08 Data integrity: found: verifikasi constraint/default/cascade belum memiliki task pada F3; enum parity tidak menguji pasangan baru pada F2. Upsert keputusan mengikuti desain BR9. Tidak ada handoff job baru yang memerlukan outbox.
- A09 Logging and alerting: not found: PUT settings mempertahankan logActivity dan snapshot dalam transaksi. Tidak ada data pribadi atau secret baru. Alerting tidak ditambah dan tidak diklaim diperiksa secara operasional.
- A10 Exceptional conditions: not found: T10 merencanakan 401/403/404/422; T14/T15 mencakup error field dan dialog. Tidak ada pekerjaan wajib baru yang direncanakan fire-and-forget.
- API3 Object properties: not found: request run tidak berubah; seluruh keputusan dihitung server. Margin memakai shared validation; F1 mencatat ketidakcocokan tipe response saat lock.
- API4 Resource consumption: not found: history dibatasi satu RM dan 36 row; scoring tetap dalam worker dengan histori 14 bulan dan chunk 500. F5 mencatat verifikasi query plan yang belum direncanakan. Timeout database operasional tidak diuji.
- API9 Inventory: not found: endpoint baru memiliki consumer dialog; T18 memperbarui dan memvalidasi Postman. Tidak ada endpoint integrasi baru.
- API10 Third-party APIs: n/a: tidak ada integrasi atau konsumsi response pihak ketiga baru.

Limitations: Review ini statis pada commit 0bc326627. Implementasi baru belum tersedia. Tes, gate, database, migrasi, browser, dan EXPLAIN tidak dijalankan sesuai instruksi. Klaim runtime F1 diturunkan dari mapper dan kontrak; tidak direproduksi dengan server. Tidak ada file yang diubah.
## Dispositions (author, 2026-11-30)

- F1 (medium): accepted. Verified `settings.service.ts:95-98` spreads the Prisma row and the web parses every settings response
  (`apps/web/src/features/forecast/settings/settings.service.ts:100-115`). Fix: new task T4b (contract compat) maps
  `auto_switch_margin` to a number before the contract SHA, with a test that parses a real response (N6).
- F2 (medium): accepted. Verified `scripts/parity/enum-parity.ts:12`. Fix: export `FORECAST_MODEL_DECISION_REASON` (singular,
  as `FORECAST_AUTO_METRIC`), `data.md` updated; T4a Verification checks that parity pairs the enum.
- F3 (medium): accepted. Fix: T4a writes `apps/api/src/test/migration/forecast-model-switch-margin.migration.test.ts` (default,
  cutoff column, unique key, cascade, each CHECK); contract ownership lists it.
- F4 (medium): accepted. Verified `docs/conventions/testing-policy.md:76-83` and rule T13. Fix: T7 adds the golden set and runner
  with the four required tags and `check:golden` (N7); the approver is a new start-bundle field.
- F5 (low): accepted. Fix: T8 and T10 Verifications add the T09 review and `EXPLAIN ANALYZE`, with the "T09 helper missing" gap.
