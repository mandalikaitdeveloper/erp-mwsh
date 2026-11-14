# Plan review r1: sop-review-findings

Reviewed commit: `7ac6cf462` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: Ada empat gap rencana: invariant forecast tanpa constraint DB, batch import tanpa batas ukuran, limit refresh belum pasti, dan security review wajib belum dijadwalkan.

Findings:
- id: F1
  severity: medium
  rule: D13
  path: docs/plans/2026-11-14-sop-review-findings.md:25
  evidence: Plan menolak migration karena validasi service mencegah nilai buruk masuk. D13 mewajibkan constraint DB untuk setiap invariant; penulis lain yang melewati service masih dapat menyimpan periode di luar rentang.
  fix: Tambahkan migration dengan CHECK constraint dan migration test, atau dokumentasikan alasan teknis terukur jika constraint tidak dapat diterapkan.
- id: F2
  severity: medium
  rule: D09
  path: docs/plans/2026-11-14-sop-review-findings.md:50
  evidence: Plan menyebut jumlah kategori, ukuran, dan unit tidak dibatasi selain file 10 MB, lalu merencanakan satu batched statement per jenis data (:28). File besar dapat menghasilkan batch yang melampaui batas parameter database.
  fix: Tetapkan chunk size untuk setiap batch dan verifikasi import dengan beberapa chunk.
- id: F3
  severity: medium
  rule: S15
  path: docs/plans/2026-11-14-sop-review-findings.md:94
  evidence: Limit refresh hanya “small” dengan contoh “5 per 60 s”; jumlah pasti dan ambang tes 429 belum ditentukan.
  fix: Tetapkan limit, jendela waktu, dan jumlah request pada tes 429.
- id: F4
  severity: medium
  rule: S01; backend-security-review; frontend-security-review
  path: docs/plans/2026-11-14-sop-review-findings.md:126
  evidence: Execution Context menjadwalkan CODE review, tetapi tidak mencantumkan security review atau evidence file. T2–T7 mengubah route, import worker, job, dan UI yang terkait akses.
  fix: Jadwalkan backend dan frontend security review setelah tes, sebelum CODE review; cantumkan evidence file di ledger.

Coverage: AGENTS.md, CLAUDE.md, docs/product-context.md, plan lengkap, docs/conventions/discovery.md, docs/conventions/testing-policy.md, modul Forecast, QC Handover, dan Inventory FG; backend/frontend rule catalogs dan checklist auth, code review, security review; DS-M, DS-W; OWASP report:

- Idempotency: not found — T5 mengubah penerimaan yang sudah memakai idempotency; plan mempertahankan tes yang ada.
- Race conditions: not found — T5 berada dalam transaksi; QC AB3 mencatat tes penerimaan paralel.
- N+1: found — F2.
- A01 Access control / API1 / API5 / API7: not found — plan mempertahankan auth, izin refresh, dan tidak menambah URL dari input pengguna.
- A02 Misconfiguration / API8: not found — tidak ada perubahan body limit, CORS, atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: not found — plan meminta batching; query aktual perlu dicek saat CODE review.
- A06 Insecure design / API6: found — F1 dan F3.
- A07 Authentication / API2: not found — perubahan tidak mengubah autentikasi.
- A08 Data integrity: found — F1.
- A09 Logging and alerting: not found — perubahan log tidak direncanakan.
- A10 Exceptional conditions: not found — loader menangani 503 saja; error lain diteruskan.
- API3 Object properties: n/a — kontrak wire tidak berubah.
- API4 Resource consumption: found — F2 dan F3.
- API9 Inventory: not found — T11 memperbarui Postman collection dan dokumentasi API.
- API10 Third-party APIs: n/a — tidak ada perubahan konsumsi API eksternal.

Limitations: Diff tidak tersedia dan `git` dilarang, jadi commit tidak diverifikasi. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

- F1 accepted. T0 adds `rm_forecasts_month_check` and `rm_forecasts_year_check`, the same bounds as `forecasts` (`20260728000000_harden_forecast_database_contract/migration.sql:35-36`), with a migration test and a pre-check query.
- F2 accepted. N6 sets a chunk of at most 1000 distinct values per statement; T6 tests 3 chunks with a lowered chunk size.
- F3 accepted. N2 sets 5 requests per 60 s per account, no block; T3 tests that the 6th request gets 429.
- F4 accepted. Execution Context lists both security gates, their order, and the evidence file.
