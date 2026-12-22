# CODE review of the QA final review fixes, round 1

- Reviewed commit: `868c00600` (delta `27fbc64bb..868c00600`)
- Reviewer: codex (Codex CLI 0.179.0, `codex exec -s read-only`, detached review worktree), model `gpt-6.3-astra`, effort high
- Author: Claude Code (claude-opus-5-6)
- Review worktree `git status --short`: empty after the run

## Reply

Verdict: APPROVED
Summary: [Certain] Delta menutup substansi F1–F3 dan memperbaiki komentar F4. Satu kelemahan kecil tersisa pada pembuktian notifikasi BR2. Tidak ada temuan high atau medium.

Findings:
- id: F1
  severity: low
  rule: T06, BR2
  path: apps/api/src/test/qc/incoming/incoming.routes.test.ts:352
  evidence: [Certain] Tes BR2 memeriksa nol notifikasi tanpa menyiapkan penerima yang memenuhi syarat. `setup.ts:216–249` dan `rbac.ts:85` menunjukkan izin bawaan kosong. `notification.ts:36–40` langsung mengembalikan nol ketika tidak ada penerima. Pemeriksaan receipt dan stok tetap valid.
  fix: Siapkan penerima aktif dengan `purchase:tracking:read` dan `purchase:po:local:read`. Gunakan prefix khusus BR2 dan bersihkan akun dalam `finally`.

Coverage: [Certain] Saya mencocokkan `delta4.diff` dengan `27fbc64bb..868c00600896669451b05e2788a0aa5e863c5264` untuk `apps` dan `packages`. Saya memeriksa ketiga berkas yang berubah, fixture, cleanup, izin penerima, constraint notifikasi, dan implementasi terkait.

- AC22 menguji RECHECK dan HOLD untuk kekurangan maupun kelebihan. Tes memeriksa outcome tersimpan, jumlah aktual, dan nol notifikasi. AC10 menjadi kontrol positif untuk kekurangan yang sama.
- BR2 menguji kedua posisi alasan yang hilang pada batch 60 dan 65. Kedua permintaan membawa konfirmasi dan harus menghasilkan 400 `QC_QUANTITY_MISMATCH`.
- AC18 memeriksa 409 `IDEMPOTENCY_CONFLICT` serta jumlah receipt, pergerakan stok, dan notifikasi sebelum dan sesudah konflik. Cleanup akun menggunakan `finally`.
- Komentar F4 sesuai dengan urutan validasi pada baris 295–303, pembuatan receipt pada baris 311, dan posting stok pada baris 333.

### Coverage (owasp.md)
- Idempotency: not found. AC18 memperkuat bukti konflik dan efek tunggal.
- Race conditions: n/a. Delta tidak mengubah penguncian atau transaksi.
- N+1: n/a. Tidak ada perubahan kueri produksi.
- A01 Access control / API1 / API5 / API7: not found. Izin dan pengecualian aktor diperiksa. Isolasi tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a. Konfigurasi tidak berubah.
- A03 Supply chain: n/a. Dependensi tidak berubah.
- A04 Cryptography: n/a. Mekanisme kriptografi tidak berubah.
- A05 Injection: n/a. Delta tidak menambahkan SQL mentah.
- A06 Insecure design / API6: not found. BR2 memperkuat pengujian alasan setiap batch. F1 mencatat keterbatasan bukti notifikasi.
- A07 Authentication / API2: n/a. Autentikasi tidak berubah.
- A08 Data integrity: not found. Pemeriksaan efek konflik dan hasil hitung tersimpan diperkuat.
- A09 Logging and alerting: n/a. Logging tidak berubah.
- A10 Exceptional conditions: not found. Kode kesalahan 400 dan 409 diperiksa secara eksplisit.
- API3 Object properties: n/a. Kontrak tidak berubah.
- API4 Resource consumption: n/a. Batas sumber daya tidak berubah.
- API9 Inventory: n/a. Endpoint tidak berubah.
- API10 Third-party APIs: n/a. Integrasi tidak berubah.

Limitations: [Certain] Review statis tanpa perubahan berkas, tes, atau gate. Saya menggunakan bukti mutasi dari penulis. AC22 memakai 1.792 dari 1.800 PCS sebagai substitusi 92 dari 100 kg. Keduanya menghasilkan selisih −8. `team:whoami` tidak dapat menjangkau `origin/main`. Teks laporan QA dikecualikan sesuai instruksi.

## Dispositions (QA, 2026-12-22)

- Verdict APPROVED. `868c00600` is the last commit that changes code. The records after it have their own review: `2026-12-22-qc-receive-quantity-difference-code-qa-fixes-r2.md`.
- F1 (low): accepted risk. The BR2 case seeds no eligible recipient, so its zero notification check proves nothing. The QA report claims only the receipt and the stock for that case.
