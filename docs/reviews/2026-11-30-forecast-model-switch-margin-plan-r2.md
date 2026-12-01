# PLAN review r2 — forecast-model-switch-margin

- Reviewed commit: `473bd41d2` (delta `0bc326627..473bd41d2`)
- Reviewer: codex (Orca 1.4.283 worker `ctx_5cb417e0d67c`), model `gpt-6.1-sol`, effort `high`
- Review worktree: detached `msm-review` at `473bd41d2`; `git status --short` empty before and after
- Author: claude:claude-opus-5-5

Verdict: REVISE
Summary: [Certain] Perbaikan utama F1–F3 dan F5 ronde 1 sudah masuk rencana. F4 belum lengkap karena N7 mencatat approval sebelum nilai golden tersedia. Delta juga memiliki dua ketidaktepatan rujukan berseverity low.

Findings:
- id: F1
  severity: medium
  rule: T13
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:120
  evidence: N7 menetapkan "approved_by is the approver the start bundle names" dan "approved_on is the start bundle date". Namun T7 (:51) baru membuat kasus golden setelah T6; kasus large_value bahkan belum memiliki input atau expected value dalam rencana. Skenario: start bundle hanya menunjuk approver; executor kemudian membuat nilai large_value dan memberi tanggal approval start bundle tanpa persetujuan nilai tersebut. testing-policy.md:80–81 dan rules/testing.md:197 mewajibkan pemilik bisnis menyetujui setiap nilai. backend-testing/SKILL.md:155–158 mengurutkan penulisan kasus sebelum persetujuan nilainya. Field approver, tanggal, dan label hanya mencatat metadata; ADR 0019:124–125 membedakannya dari bukti persetujuan.
  fix: Tampilkan seluruh nilai dan langkah hitung sebelum start bundle bila approval dilakukan saat itu. Alternatifnya, tambahkan approval nilai setelah kasus T7 tersedia. Catat approver dan tanggal persetujuan sebenarnya per kasus, beserta sumber persetujuan pada change_reason.

- id: F2
  severity: low
  rule: D06, H07
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:47
  evidence: Verification T4a meminta bun run check:parity dengan klaim "its output pairs ForecastModelDecisionReason, not skipped". scripts/check-parity.ts:25–42 hanya mencetak jumlah mismatch, rincian mismatch, dan module warnings. Script tidak mencetak pasangan berhasil atau enumResult.skipped. Nama singular yang direncanakan benar, tetapi keluaran perintah tidak menyediakan bukti pairing yang diminta.
  fix: Ganti klaim keluaran dengan pemeriksaan eksplisit terhadap checkEnumParity, termasuk ketidakhadiran enum pada skipped. Gunakan assertion terarah atau mutation check yang menghapus satu nilai lalu membuktikan mismatch untuk pasangan tersebut.

- id: F3
  severity: low
  rule: "-"
  path: docs/plans/2026-11-30-forecast-model-switch-margin.md:48
  evidence: T4b membatasi perubahan pada "toResponse only"; N6 (:112–115) dan Ownership (:132) mengulang nama itu. settings.service.ts:81 mendefinisikan settingResponse, bukan toResponse. GET memanggil settingResponse pada :159; horizon dan global update memakainya pada :174 dan :250. Lokasi :95–98 memang benar, tetapi pembatasan ownership menunjuk simbol yang tidak ada.
  fix: Ganti toResponse menjadi settingResponse pada T4b, N6, dan Ownership. Pertahankan konversi Decimal dan parsing response nyata sebelum contract SHA.

Coverage: Review terikat pada HEAD 473bd41d2; perintah pertama mengonfirmasi SHA tersebut. Delta berisi data.md dan plan saja. Dispositions ronde 1 dibaca dan dicocokkan dengan sumber berikut.

- Ronde 1 F1: fixed secara substantif. T4b (:48) menambahkan konversi dan parsing response nyata sebelum contract SHA. Dependensi T4a → T4b → T6 melindungi T7, T9, T13, dan T14 (:47–58). Ownership contract (:132) membatasi perubahan mapper pada T4b; ownership BE (:133) mengambil alih setelah contract SHA. Kesalahan nama simbol dicatat sebagai F3 ronde ini. settings.service.contract.test.ts memang ada; :9–63 berisi assertion ekspor dan struktur sumber. Tes parsing response harus ditambahkan sebagai perilaku baru, bukan dianggap sudah tersedia. Pola request nyata dan envelope tersedia pada settings.routes.test.ts:1–54.
- Ronde 1 F2: fixed untuk nama export. data.md:60 memakai FORECAST_MODEL_DECISION_REASON dan ForecastModelDecisionReasonEnumSchema. Normalisasi enum-parity.ts:12 menghasilkan nama yang sama dengan ForecastModelDecisionReason. Polanya sesuai FORECAST_AUTO_METRIC pada enums.ts:61,176. Kekeliruan bukti keluaran dicatat sebagai F2 ronde ini.
- Ronde 1 F3: fixed dalam rencana. T4a (:47) memiliki file migration test, owner, perintah test:migration, dan pemeriksaan default, cutoff, unique key, cascade, serta CHECK. Ownership contract (:132) mengizinkan path tersebut. Suffix .migration.test.ts sesuai contoh rm-forecast-period-check.migration.test.ts. apps/api/package.json menjalankan seluruh src/test/migration/ melalui test:migration.
- Ronde 1 F4: belum sepenuhnya fixed. T7 (:51) dan Ownership (:133) sudah mencakup JSON, runner, empat tag wajib, dan check:golden. N7 (:118–122) merujuk shape model-safety-stock.json dan label CI; Execution Context (:141) menambah approver. Golden architecture checker :35–58,99–117 memeriksa metadata, expected values, tag, dan pasangan runner. check-golden-fixtures.ts:59–78 memeriksa alasan, tanggal, dan label perubahan. Approval nilai per kasus masih kurang, seperti F1 ronde ini.
- Ronde 1 F5: fixed dalam rencana. T8 (:52) mencantumkan review batch untuk 1 dan 500 RM serta EXPLAIN ANALYZE. T10 (:54) mencantumkan EXPLAIN riwayat. Keduanya mencatat gap T09 helper missing dan bukti ledger, sesuai rules/testing.md:138–146.
- Rule katalog dalam baris yang berubah tersedia: A01, A08, C01, D01, D06, D09, D10, D11, D13, D14, E01, H01, H04, H06, H07, J01, S01, S09, T01, T07, T13. L212 adalah referensi lesson pada docs/lessons/README.md:242, bukan ID katalog backend; L247 juga merupakan lesson.
- Tidak ada temuan baru di luar delta. Pemeriksaan integritas terbatas pada perubahan rencana: ownership berurutan, uji constraint, golden approval, dan bukti N+1.

Limitations: Review ini statis dan hanya menilai delta ronde 2 beserta sumber pendukung. Implementasi, migration test baru, dan golden set baru belum tersedia pada commit ini. Tes, gate, migrasi, database, browser, serta EXPLAIN tidak dijalankan sesuai instruksi. Tidak ada file yang diubah.
## Dispositions (author, 2026-11-30)

- F1 (medium): accepted. Fix: the plan now holds `## Golden cases` G1–G14 with hand-computed inputs, steps, and expected values,
  including the `large_value` cases. The user approves the values in the start bundle; T7 copies them exactly (N7).
- F2 (low): accepted. Verified `scripts/check-parity.ts:25-42` prints mismatches only. Fix: T4a proves the pairing with a mutation
  check (remove `MANUAL`, parity exits 1, restore).
- F3 (low): accepted. Verified `settings.service.ts:81` (`settingResponse`). Fix: T4b, N6, and Ownership name `settingResponse`.
