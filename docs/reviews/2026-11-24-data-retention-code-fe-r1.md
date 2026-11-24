# CODE review fe r1 — data-retention

Reviewed commit: 88f0ee828 (git diff 93084acf0..88f0ee828 -- apps/web/ docs/reviews/, bugfix/data-retention-fe) · Reviewer: Codex CLI 0.172.0, gpt-6-luna, effort high, read-only

## Reply

Verdict: APPROVED
Summary: [Certain] Implementasi memenuhi BR5, BR6, AC11, dan alur konfirmasi yang ditentukan. Ada satu temuan rendah: tes komponen belum membuktikan guard mencegah pengiriman ganda.

Findings:
- id: F1
  severity: low
  rule: FQ02
  path: apps/web/src/test/activity-log/clean-dialog.test.tsx:74
  evidence: Tes hanya mengklik konfirmasi sekali dan `toHaveBeenCalledWith` tetap lolos jika pemanggilan terjadi lebih dari sekali. Guard di `clean-dialog.tsx:83-85` tidak diuji.
  fix: Tambahkan tes untuk konfirmasi berulang dan pastikan `mutate` dipanggil tepat sekali dengan `toHaveBeenCalledTimes(1)`.

Coverage:
- Files: seluruh file pada diff tersimpan; komponen, tiga tes, bukti security, hook, service, schema frontend dan shared, ConfirmDialog, Form primitives, route, controller, serta permission yang terkait.
- Requirements: BR5, BR6, AC11, T14, T15, N5, alur ConfirmDialog, kontrak `@erp/shared`, integritas, dan tes.
- UI: DS-N01–N05, DS-A02–A05, DS-M01–M06, DS-W01–W05, DS-B01–B05; `docs/DESIGN.md`.
- Idempotency: tidak berlaku untuk kunci idempotensi karena skema request tidak memuat `idempotency_key`; guard klik ganda ada, tetapi belum diuji (F1).
- Race conditions: guard klik ganda ada; route memakai lock dan mengembalikan 409. Tes paralel atau tes guard tidak dijalankan; cakupan guard tercatat di F1.
- N+1: tidak ditemukan; aksi pembersihan memanggil satu mutasi. Tes service membandingkan panggilan `apiFetch` secara tepat.
- A01 Access control / API1 / API5 / API7: tidak ditemukan pada perubahan; lapisan `<Can>`, route guard dan izin sidebar diperiksa. Route API memakai `requirePerm("activity_log:clean")`; tidak ada URL tujuan dari input pengguna. Isolasi tenant n/a (S09).
- A02 Misconfiguration / API8: tidak ditemukan pada perubahan; konfigurasi transport dan header tidak diubah.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; token, rahasia, dan penyimpanan kredensial tidak diubah.
- A05 Injection: tidak ditemukan; judul konfirmasi dirender sebagai teks React.
- A06 Insecure design / API6: tidak ditemukan; penghapusan data permanen meminta konfirmasi sesuai DS-M03 dan DS-W04.
- A07 Authentication / API2: n/a; alur autentikasi tidak diubah.
- A08 Data integrity: n/a untuk outbox backend; perubahan hanya pada frontend. Payload membatasi `mode` dan nilai `days` melalui skema bersama.
- A09 Logging and alerting: n/a; perubahan tidak menambah logging atau alur alert.
- A10 Exceptional conditions: tidak ditemukan pada perubahan; error diteruskan melalui `handleApiFormError` dan `errorAtom`.
- API3 Object properties: tidak ditemukan; body hanya memuat `mode` dan `days`, lalu divalidasi server.
- API4 Resource consumption: tidak ditemukan; tidak ada panggilan berulang atau nilai otoritas tambahan.
- API9 Inventory: n/a; tidak ada route atau endpoint baru.
- API10 Third-party APIs: n/a; tidak ada panggilan API pihak ketiga.

Limitations: Tes, browser, dan gate tidak dijalankan sesuai instruksi. Pemeriksaan runtime interaksi dialog tidak dilakukan.
## Dispositions

- F1 (low): accepted and fixed on this branch (user preference: no deferred lows). Fix dispatch to the fe owner: assert `toHaveBeenCalledTimes(1)` and a repeated confirm click. The fix commit is covered by the CODE branch review (O7).

CODE track fe: APPROVED at 88f0ee828.
