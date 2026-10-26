# CODE review r1 slice be — open issues batch 2 Part A

Reviewer: Codex CLI `gpt-6-luna`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5-5 execution). Reviewed commit: `8afdc6b4`. Diff: `git diff a1d94e57..8afdc6b4`, slice file list in the prompt.

## Reviewer reply

Verdict: REVISE  
Summary: Satu risiko sedang pada konfigurasi retensi dapat menghapus objek S3 sebelum masa retensi. Tes dan gate tidak dijalankan sesuai instruksi.

Findings:
- id: F1
  severity: medium
  rule: S19
  path: apps/api/src/config/env.ts:48
  evidence: `num({ default: 30 })` menerima nilai negatif. Dengan `STOCK_ATTACHMENT_RETENTION_DAYS=-1`, cutoff di [purge.service.ts:19-21] menjadi satu hari ke depan; job dapat menghapus objek lampiran yang baru dihapus, sebelum masa retensi.
  fix: Validasi env sebagai bilangan bulat nonnegatif atau positif sesuai kebijakan retensi; tolak nilai negatif dan tambahkan tes validasi.

Coverage:

### Coverage (owasp.md)
- Idempotency: not found — `create` dan `reverse` memeriksa replay sebelum alokasi dan di transaksi; tes paralel same-key ada. Purge memakai lock dan update bersyarat.
- Race conditions: not found — alokasi memakai satu `INSERT ... ON CONFLICT`; tes paralel nomor dan idempotency ada. Batas lampiran diperiksa kembali di bawah lock dokumen.
- N+1: not found — daftar Divisi memakai query list dan count; purge membaca satu batch, lalu kerja S3 dan update per baris, maksimum 200.
- A01 Access control / API1 / API5 / API7: not found — `visibility=hidden|all` memeriksa permission di service; tes 403 route/service tersedia. Tidak ada URL dari input pengguna. Tenant n/a (S09).
- A02 Misconfiguration / API8: not found — tidak ada perubahan CORS, header, atau route surface.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan token, password, atau key.
- A05 Injection: not found — SQL berparameter/tagged; tidak ada sort dinamis baru.
- A06 Insecure design / API6: found — F1 menunjukkan konfigurasi retensi negatif dapat memicu penghapusan prematur.
- A07 Authentication / API2: n/a — alur autentikasi tidak berubah.
- A08 Data integrity: not found — nomor unik, CHECK sequence, backfill, dan retensi tombstone diperiksa; F1 tercatat terpisah.
- A09 Logging and alerting: not found — purge mencatat kegagalan; worker melempar error agar BullMQ retry. Tidak ada aturan alerting di katalog.
- A10 Exceptional conditions: not found — sequence habis menghasilkan 409; kegagalan S3 menjaga row tetap belum ditandai dan memicu retry.
- API3 Object properties: not found — tidak ada field respons sensitif baru.
- API4 Resource consumption: not found — purge dibatasi 200 row; jumlah lampiran dibatasi 90; query Divisi memiliki `take` maksimum.
- API9 Inventory: n/a — tidak ada route baru.
- API10 Third-party APIs: not found — kegagalan delete S3 ditangkap per objek dan diproses ulang.

Limitations: Tes, gate, migrasi database, dan runtime S3 tidak dijalankan sesuai instruksi. File Postman besar ditinjau pada hunks yang berubah; tidak seluruh 13.631 baris. Bagian Part B belum dibangun dan tidak masuk review.



## Dispositions

- F1 (medium, S19): accepted. `STOCK_ATTACHMENT_RETENTION_DAYS` now uses an envalid `positiveInt` validator (whole number ≥ 1; probe: -1, 0, `abc` refused at startup, 7 accepted), and `purgeTombstonedAttachments` throws `RangeError` for a retention or limit below 1 or fractional before any delete. Test `refuses a retention or limit below 1 before any delete (code review r1 F1)` failed first (1 fail), then 43 reject tests pass.
