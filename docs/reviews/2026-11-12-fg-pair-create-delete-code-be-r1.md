# FG pair at create and delete option — CODE review be r1

- Reviewed commit: 6804a4ee (base 9628952e)
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort medium, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Saya menemukan satu celah injeksi log pada jalur delete dengan pelepasan RM. Kolom kode FG dan barcode dapat memuat karakter kontrol, lalu masuk ke deskripsi activity log tanpa sanitasi.

Findings:
- id: F1
  severity: medium
  rule: S26, A05
  path: apps/api/src/modules/application/inventory/fg/fg.controller.ts:92
  evidence: `pairedRmLabel` menyisipkan `rm.barcode` tanpa menghapus karakter kontrol. Nilai itu dipakai untuk log RM yang dilepas di baris 101–106. Skema barcode RM membatasi panjang, tetapi tidak melarang karakter kontrol internal; `FG_CODE_SCHEMA` juga tidak menolaknya.
  fix: Hapus karakter kontrol dari barcode dan kode FG sebelum menyusunnya ke deskripsi log, termasuk pada jalur delete.

Coverage:

### Coverage (owasp.md)
- Idempotency: n/a — create FG dan delete bukan posting stok, uang, atau dokumen; kode FG mencegah duplikasi, delete ulang menghasilkan 404.
- Race conditions: not found — create mengunci FG lalu RM; tes paralel membuat dua FG yang menautkan RM sama dan hanya satu berhasil. Delete mengunci pasangan dalam transaksi.
- N+1: not found — create/delete hanya mengakses pasangan RM dan satu item anchor group; tinjauan manual atas jalurnya tidak menunjukkan query per baris.
- A01 Access control / API1 / API5 / API7: not found — route FG dan paired-RM memakai `requirePerm`; create memeriksa permission tambahan setelah validasi. Tidak ada scope pengguna atau URL dari input.
- A02 Misconfiguration / API8: n/a — perubahan tidak mengubah konfigurasi, CORS, atau security headers.
- A03 Supply chain: n/a — tidak ada perubahan dependensi.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau penyimpanan kredensial.
- A05 Injection: found — barcode dan kode FG masuk ke activity log tanpa sanitasi karakter kontrol; lihat F1. SQL yang diperiksa memakai tagged template.
- A06 Insecure design / API6: not found — opsi delete default `true`; nilai query selain boolean ditolak.
- A07 Authentication / API2: not found — autentikasi PASETO tidak berubah; route tetap memerlukan permission.
- A08 Data integrity: not found — create dan pasangan berada dalam satu transaksi; pelepasan RM menghapus `paired_fg_id` dan item anchor group dalam transaksi.
- A09 Logging and alerting: found — deskripsi activity log menerima nilai kontrol dari barcode dan kode FG; lihat F1. Aturan alerting tidak tersedia.
- A10 Exceptional conditions: not found — kegagalan pair diterjemahkan melalui helper error; konflik lock dipetakan menjadi 409.
- API3 Object properties: not found — request tervalidasi dengan schema bersama; response delete memakai DTO; rincian RM hanya dibuka sesuai permission.
- API4 Resource consumption: not found — tidak ada list baru atau input tak berbatas pada perubahan ini.
- API9 Inventory: not found — route yang berubah tercatat di dokumentasi API; tidak ada route publik atau integrasi baru.
- API10 Third-party APIs: n/a — tidak ada API pihak ketiga baru; sinkronisasi sheet dijalankan setelah transaksi.

Limitations: Saya tidak menjalankan tes, gate, atau perintah Git sesuai instruksi. Saya mengandalkan ledger plan untuk hasil verifikasi builder; hasil tersebut tidak saya jalankan ulang.
## Dispositions

- F1 (medium, S26): accepted. `pairedRmLabel` removes control characters from the barcode; the delete and restore logs remove them from the FG code (`withoutControlChars`, the pair controller helper). Test first: the route test "the delete log keeps no control character" failed, then passed; `src/test/inventory/fg/` 560 pass; `tsc` 0. Fix commit: be9b9e1e. Lesson L139.
